/**
 * The routine builder, as a short wizard: a name, then the exercises with
 * their target sets, then a cover and tags, and save. Port of `RoutineEditor`
 * in the web app's src/app/workouts/page.tsx. The web shows one long form in
 * a dialog; here it is the Workouts screen's own view, one step at a time,
 * with the exercise and machine pickers as sheets over it. Editing a saved
 * routine opens on its exercises, and every step is a tap away in the step
 * bar, with Save on each. Exercises are reordered with up / down, as on the web.
 *
 * Motion: steps slide in the way you are going (a cross-fade in the browser
 * build) and the step bar fills as you go; chevrons turn over, tag chips
 * shade on and off, and the main button dims while it cannot go on.
 * Exercises and set rows rise in, fade out and glide when added, removed or
 * moved; an exercise's set editor fades in and out while everything below
 * glides; the cover fades in once loaded.
 */
import { Image } from "expo-image"
import * as ImagePicker from "expo-image-picker"
import { LinearGradient } from "expo-linear-gradient"
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  ImagePlus,
  Plus,
  Trash2,
  X,
} from "lucide-react-native"
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react"
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from "react-native"
import Animated, {
  FadeInLeft,
  FadeInRight,
  FadeOutLeft,
  FadeOutRight,
  LayoutAnimationConfig,
  useAnimatedStyle,
} from "react-native-reanimated"
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"

import { inferPickerGroupsFromText } from "@/lib/workouts/exercise-picker"
import { machineLabel } from "@/lib/workouts/machine-brands"
import {
  machineSelectionFromPick,
  supportsMachineSelection,
  type MachineSelection,
} from "@/lib/workouts/machine-selection"

import { localFilePart } from "~/api/filePart"
import { apiFetch } from "~/api/client"
import { coverImageUri } from "~/features/hub/areas/training/parts"
import { getRememberedMachine } from "~/features/workouts/active/storage"
import { ExercisePickerDialog, muscleSwatchStyles } from "~/features/workouts/ExercisePickerDialog"
import {
  ROUTINE_NAME_IDEAS,
  ROUTINE_TAG_PRESETS,
  migrateTemplateExercise,
  parseExercises,
  parseTemplateTags,
  templateExerciseToPersist,
  templateSetSummary,
  uid,
} from "~/features/workouts/helpers"
import { MachineBrandMark } from "~/features/workouts/MachineBrandMark"
import { MachinePickerDialog } from "~/features/workouts/MachinePickerDialog"
import type { PickedExercise, TemplateExercise, WorkoutSession, WorkoutTemplate } from "~/features/workouts/types"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, ui, white } from "~/theme"
import { AppBackground } from "~/ui/AppBackground"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { ease, easeOut, enter, exit, layout, useTimedValue } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
import { T, fontFamily } from "~/ui/Text"

import { popIn, rowIn, TintLayer, Turn, useToggle, type Tint } from "./motion"

const CYAN_400 = "#22d3ee"
const CYAN_300 = "#67e8f9"
const CYAN_50 = "#ecfeff"
/** `border-border/10`, `border-border/15`: the page's hairlines. */
const RULE = white(0.06)

const tagKey = (t: string) => t.toLowerCase()
const CHIP_OFF: Tint = { background: alpha(colors.muted, 0.25), border: alpha(CYAN_300, 0) }
const CHIP_ON: Tint = { background: alpha(CYAN_400, 0.22), border: alpha(CYAN_300, 0.45) }
/** expo-image's fade once the chosen cover has loaded. */
const COVER_FADE_MS = 240

/** The wizard's steps, in order. */
const STEPS = ["Name", "Exercises", "Finish"] as const
type Step = 0 | 1 | 2

/**
 * A step arriving from the side it is coming from, and the one it replaces leaving the other way. The browser
 * build keeps entering views with start values pinned in place (see ~/ui/motion), so there they cross-fade.
 */
const WEB = Platform.OS === "web"
const stepIn = (dir: 1 | -1) =>
  WEB ? enter.swap : (dir > 0 ? FadeInRight : FadeInLeft).duration(300).delay(40).easing(easeOut)
const stepOut = (dir: 1 | -1) => (WEB ? exit.swap : (dir > 0 ? FadeOutLeft : FadeOutRight).duration(160).easing(ease))

export function RoutineEditor({
  onClose,
  initial,
  importAsNew = false,
  onSave,
  onDelete,
  existingRoutines = [],
  historySessions,
}: {
  onClose: () => void
  /** The routine being edited; absent for a new one. Give the editor a `key` per routine. */
  initial?: WorkoutTemplate | null
  /** Pre-fill from `initial` but save a new routine. */
  importAsNew?: boolean
  onSave: (
    name: string,
    exercises: TemplateExercise[],
    id?: string,
    coverImageUrl?: string | null,
    tags?: string[],
  ) => Promise<boolean>
  /** Edit mode only: permanently remove the routine. */
  onDelete?: (id: string) => Promise<boolean>
  /** Saved routines, offered as a starting point when building a new one. */
  existingRoutines?: WorkoutTemplate[]
  /** Completed sessions: the exercise picker opens on the user's usual exercises. */
  historySessions?: WorkoutSession[]
}) {
  const insets = useSafeAreaInsets()
  const initialTags = parseTemplateTags(initial?.tags)
  const initialCover = initial?.coverImageUrl?.trim() ? initial.coverImageUrl.trim() : null

  const [name, setName] = useState(initial?.name ?? "")
  const [exercises, setExercises] = useState<TemplateExercise[]>(() =>
    initial ? parseExercises<TemplateExercise>(initial.exercises).map(migrateTemplateExercise) : [],
  )
  const [tags, setTags] = useState<string[]>(initialTags)
  const [tagInput, setTagInput] = useState("")
  const [showPicker, setShowPicker] = useState(false)
  const [machinePickerExId, setMachinePickerExId] = useState<string | null>(null)
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(initialCover)
  const [coverUploading, setCoverUploading] = useState(false)
  const [coverError, setCoverError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  /** One exercise shows its set editor at a time; the rest stay as one-line summaries. */
  const [expandedExId, setExpandedExId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const isEdit = Boolean(initial?.id && !importAsNew)
  /** Routine focus from its name / tags ("Leg Day", "Back & Biceps"): steers the exercise picker. */
  const pickerFocusGroups = inferPickerGroupsFromText([name, ...tags])

  function addExercise(picked: PickedExercise) {
    const id = uid()
    setExercises((prev) => [
      ...prev,
      {
        id,
        name: picked.name,
        notes: "",
        primaryMuscles: picked.primaryMuscles,
        ...machineSelectionFromPick(getRememberedMachine(picked.name) ?? { machineId: null, machineName: null }),
        setRows: [
          { id: uid(), reps: "8-12", weight: "" },
          { id: uid(), reps: "8-12", weight: "" },
          { id: uid(), reps: "8-12", weight: "" },
        ],
      },
    ])
    setExpandedExId(id)
  }

  function setTemplateMachine(exId: string, selection: MachineSelection) {
    const next = machineSelectionFromPick(selection)
    setExercises((prev) =>
      prev.map((e) => (e.id !== exId ? e : { ...e, machineId: next.machineId, machineName: next.machineName })),
    )
  }

  const templateMachineExercise =
    machinePickerExId != null ? (exercises.find((e) => e.id === machinePickerExId) ?? null) : null

  function removeExercise(id: string) {
    setExercises((prev) => prev.filter((e) => e.id !== id))
    setExpandedExId((prev) => (prev === id ? null : prev))
  }

  function moveExercise(id: string, delta: -1 | 1) {
    setExercises((prev) => {
      const from = prev.findIndex((e) => e.id === id)
      const to = from + delta
      if (from < 0 || to < 0 || to >= prev.length) return prev
      const next = [...prev]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return next
    })
  }

  /** Start a new routine from a copy of a saved one (fresh ids, no cover, no swap history). */
  function copyFromRoutine(source: WorkoutTemplate) {
    const copied = parseExercises<TemplateExercise>(source.exercises)
      .map(migrateTemplateExercise)
      .map((ex) => ({
        ...ex,
        id: uid(),
        preferredSubstituteName: undefined,
        recentSubstitutes: [],
        setRows: ex.setRows.map((row) => ({ ...row, id: uid() })),
      }))
    if (copied.length === 0) return
    setExercises(copied)
    setExpandedExId(null)
    setName((prev) => (prev.trim() ? prev : `${source.name} copy`))
    setTags((prev) => (prev.length > 0 ? prev : parseTemplateTags(source.tags)))
  }

  function updateTemplateSetRow(exId: string, rowId: string, field: "weight" | "reps", value: string) {
    setExercises((prev) =>
      prev.map((e) =>
        e.id !== exId ? e : { ...e, setRows: e.setRows.map((r) => (r.id === rowId ? { ...r, [field]: value } : r)) },
      ),
    )
  }

  function addTemplateSetRow(exId: string) {
    setExercises((prev) =>
      prev.map((e) => {
        if (e.id !== exId) return e
        const last = e.setRows[e.setRows.length - 1]
        return { ...e, setRows: [...e.setRows, { id: uid(), reps: last?.reps ?? "10", weight: last?.weight ?? "" }] }
      }),
    )
  }

  function removeTemplateSetRow(exId: string, rowId: string) {
    setExercises((prev) =>
      prev.map((e) => {
        if (e.id !== exId || e.setRows.length <= 1) return e
        return { ...e, setRows: e.setRows.filter((r) => r.id !== rowId) }
      }),
    )
  }

  function togglePresetTag(label: string) {
    setTags((prev) => {
      const k = tagKey(label)
      if (prev.some((t) => tagKey(t) === k)) return prev.filter((t) => tagKey(t) !== k)
      if (prev.length >= 12) return prev
      return [...prev, label]
    })
  }

  function addTagFromInput() {
    const t = tagInput.trim().slice(0, 40)
    if (!t) return
    setTags((prev) => {
      if (prev.some((x) => tagKey(x) === tagKey(t))) return prev
      if (prev.length >= 12) return prev
      return [...prev, t]
    })
    setTagInput("")
  }

  function removeTag(label: string) {
    setTags((prev) => prev.filter((x) => tagKey(x) !== tagKey(label)))
  }

  async function pickCover() {
    if (coverUploading) return
    setCoverError(null)
    let result: ImagePicker.ImagePickerResult
    try {
      result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85 })
    } catch {
      setCoverError("Could not open your photos.")
      return
    }
    const asset = result.canceled ? null : result.assets[0]
    if (!asset) return
    setCoverUploading(true)
    try {
      const fd = new FormData()
      if (Platform.OS === "web" && asset.file) {
        fd.append("file", asset.file)
      } else {
        const type = asset.mimeType ?? "image/jpeg"
        const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg"
        fd.append("file", localFilePart(asset.uri, asset.fileName ?? `cover.${ext}`, type))
      }
      const res = await apiFetch("/api/workout-templates/cover", { method: "POST", body: fd })
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
      const url = typeof data.url === "string" ? data.url : ""
      if (!res.ok || !url.startsWith("/uploads/routine-covers/")) {
        setCoverError(data.error ?? "Could not upload that image.")
        return
      }
      if (coverImageUrl?.startsWith("/uploads/routine-covers/") && coverImageUrl !== initial?.coverImageUrl) {
        await apiFetch(`/api/workout-templates/cover?url=${encodeURIComponent(coverImageUrl)}`, {
          method: "DELETE",
        }).catch(() => {})
      }
      setCoverImageUrl(url)
    } catch {
      setCoverError("Could not upload that image. Check your connection and try again.")
    } finally {
      setCoverUploading(false)
    }
  }

  async function handleSave() {
    if (saving || deleting) return
    setSaveError(null)
    setSaving(true)
    const ok = await onSave(
      name.trim(),
      exercises.map(templateExerciseToPersist),
      isEdit ? initial?.id : undefined,
      coverImageUrl,
      [...tags],
    )
    setSaving(false)
    if (ok) {
      haptic("success")
      onClose()
    } else {
      haptic("error")
      setSaveError("Could not save this routine. Check your connection and try again.")
    }
  }

  async function handleDelete() {
    if (!isEdit || !initial?.id || !onDelete || saving || deleting) return
    setSaveError(null)
    setDeleting(true)
    const ok = await onDelete(initial.id)
    setDeleting(false)
    if (ok) {
      haptic("success")
      onClose()
    } else {
      haptic("error")
      setSaveError("Could not delete this routine. Check your connection and try again.")
    }
  }

  const totalSets = exercises.reduce((sum, ex) => sum + ex.setRows.length, 0)
  const copySources =
    !isEdit && !importAsNew && exercises.length === 0
      ? existingRoutines.filter((t) => parseExercises<TemplateExercise>(t.exercises).length > 0)
      : []
  const hasName = Boolean(name.trim())
  const canSave = hasName && exercises.length > 0 && !saving && !deleting
  const cover = coverImageUri(coverImageUrl)
  /** Custom tags (not one of the presets) show as their own chips. */
  const customTags = tags.filter((t) => !ROUTINE_TAG_PRESETS.some((preset) => tagKey(preset) === tagKey(t)))

  /* ── The wizard ── */

  const [step, setStep] = useState<Step>(isEdit ? 1 : 0)
  const [dir, setDir] = useState<1 | -1>(1)
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null)
  /** How far a new routine may go: a step opens once the ones before it are done. */
  const reachable = (to: Step) =>
    isEdit || to === 0 || (to === 1 && hasName) || (to === 2 && hasName && exercises.length > 0)
  const stepTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (stepTimer.current) clearTimeout(stepTimer.current)
    },
    [],
  )
  function goTo(to: Step) {
    if (to === step || !reachable(to)) return
    haptic("select")
    // The way it goes first, so the step leaving slides out that way too; then the step itself.
    setDir(to > step ? 1 : -1)
    if (stepTimer.current) clearTimeout(stepTimer.current)
    stepTimer.current = setTimeout(() => {
      setStep(to)
      scrollRef.current?.scrollTo({ y: 0, animated: false })
    }, 0)
  }
  const canNext = step === 0 ? hasName : step === 1 ? exercises.length > 0 : canSave
  function next() {
    if (!canNext) return
    if (step < 2 && !isEdit) goTo((step + 1) as Step)
    else void handleSave()
  }
  const primaryLabel = saving ? "Saving…" : isEdit ? "Save changes" : step < 2 ? "Next" : "Create routine"

  return (
    <View style={styles.page}>
      <AppBackground />
      <SafeAreaView style={styles.fill} edges={["top", "left", "right"]}>
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={styles.header}>
            <View style={styles.headerSide}>
              {step > 0 ? (
                <Press
                  onPress={() => goTo((step - 1) as Step)}
                  accessibilityLabel={`Back to ${STEPS[step - 1].toLowerCase()}`}
                  hitSlop={8}
                  style={styles.headerButton}
                >
                  <ChevronLeft size={sp(5)} color={colors.foreground} strokeWidth={2} />
                </Press>
              ) : null}
            </View>
            <T v="sm" w="medium" c={mutedFg(0.8)} numberOfLines={1} style={styles.headerTitle}>
              {isEdit ? initial?.name || "Edit routine" : "New routine"}
            </T>
            <View style={[styles.headerSide, styles.headerSideEnd]}>
              <Press onPress={onClose} accessibilityLabel="Close" hitSlop={8} style={styles.headerButton}>
                <X size={sp(4.5)} color={colors.foreground} strokeWidth={2} />
              </Press>
            </View>
          </View>

          <StepBar step={step} reachable={reachable} onPress={goTo} />

          <ScrollView
            ref={scrollRef}
            style={styles.fill}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
          >
            {/* The first step shows as it is; the next ones slide in. */}
            <LayoutAnimationConfig skipEntering>
              <Animated.View key={step} entering={stepIn(dir)} exiting={stepOut(dir)}>
                {step === 0 ? (
                  <View style={styles.step}>
                    <Heading>Name your routine</Heading>
                    <Input
                      value={name}
                      onChangeText={setName}
                      placeholder="Push Day"
                      accessibilityLabel="Routine name"
                      autoFocus={!initial}
                      returnKeyType="next"
                      submitBehavior="submit"
                      onSubmitEditing={next}
                      height={sp(15)}
                      style={styles.nameInput}
                    />
                    {!isEdit && !hasName ? (
                      <Animated.View
                        entering={enter.fade}
                        exiting={exit.fade}
                        style={styles.chips}
                        accessibilityLabel="Name ideas"
                      >
                        {ROUTINE_NAME_IDEAS.map((idea) => (
                          <Chip key={idea} onPress={() => setName(idea)}>
                            {idea}
                          </Chip>
                        ))}
                      </Animated.View>
                    ) : null}
                  </View>
                ) : null}

                {step === 1 ? (
                  <View style={styles.step}>
                    <View style={styles.headingRow}>
                      <Heading>Exercises</Heading>
                      {exercises.length > 0 ? (
                        <T size={px(11)} c={mutedFg(0.55)} tabular>
                          {exercises.length} · {totalSets} set{totalSets === 1 ? "" : "s"}
                        </T>
                      ) : null}
                    </View>

                    <View style={styles.exercises}>
                      <LayoutAnimationConfig skipEntering>
                        {exercises.map((ex, i) => (
                          <ExerciseCard
                            key={ex.id}
                            ex={ex}
                            index={i}
                            count={exercises.length}
                            expanded={expandedExId === ex.id}
                            onToggle={() => setExpandedExId(expandedExId === ex.id ? null : ex.id)}
                            onMachine={() => setMachinePickerExId(ex.id)}
                            onSetChange={(rowId, field, value) => updateTemplateSetRow(ex.id, rowId, field, value)}
                            onAddSet={() => addTemplateSetRow(ex.id)}
                            onRemoveSet={(rowId) => removeTemplateSetRow(ex.id, rowId)}
                            onMove={(delta) => moveExercise(ex.id, delta)}
                            onRemove={() => removeExercise(ex.id)}
                          />
                        ))}
                      </LayoutAnimationConfig>

                      <Animated.View layout={layout.smooth}>
                        <Press
                          onPress={() => setShowPicker(true)}
                          feedback="light"
                          style={[
                            styles.addExercise,
                            exercises.length === 0 ? styles.addExerciseFirst : styles.addExerciseMore,
                          ]}
                        >
                          <Plus
                            size={sp(4.5)}
                            color={exercises.length === 0 ? colors.primary : mutedFg(0.7)}
                            strokeWidth={2}
                          />
                          <T
                            size={ui(15)}
                            w={exercises.length === 0 ? "semibold" : "medium"}
                            c={exercises.length === 0 ? colors.primary : mutedFg(0.75)}
                          >
                            Add exercise
                          </T>
                        </Press>
                      </Animated.View>

                      {copySources.length > 0 ? (
                        <Animated.View
                          entering={enter.fade}
                          exiting={exit.fade}
                          layout={layout.smooth}
                          style={styles.copy}
                        >
                          <T size={px(10)} w="medium" c={mutedFg(0.55)}>
                            Or copy one
                          </T>
                          <View style={styles.chips}>
                            {copySources.map((source) => (
                              <Chip
                                key={source.id}
                                icon={<Copy size={sp(3)} color={colors.mutedForeground} strokeWidth={2} />}
                                onPress={() => copyFromRoutine(source)}
                              >
                                {source.name}
                              </Chip>
                            ))}
                          </View>
                        </Animated.View>
                      ) : null}
                    </View>
                  </View>
                ) : null}

                {step === 2 ? (
                  <View style={styles.step}>
                    <Heading>Cover &amp; tags</Heading>

                    <View style={styles.cover}>
                      {cover ? (
                        <>
                          <Image
                            source={{ uri: cover }}
                            style={styles.coverFill}
                            contentFit="cover"
                            transition={COVER_FADE_MS}
                            accessible={false}
                          />
                          <LinearGradient colors={["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0.55)"]} style={styles.coverBar}>
                            <Press
                              onPress={() => void pickCover()}
                              disabled={coverUploading}
                              style={[styles.coverButton, styles.coverChange]}
                            >
                              <T v="sm" w="medium" c={colors.primaryForeground}>
                                {coverUploading ? "Uploading…" : "Change"}
                              </T>
                            </Press>
                            <Press
                              onPress={() => setCoverImageUrl(null)}
                              disabled={coverUploading}
                              style={[styles.coverButton, styles.coverRemove]}
                            >
                              <T v="sm" w="medium" c={colors.white}>
                                Remove
                              </T>
                            </Press>
                          </LinearGradient>
                        </>
                      ) : (
                        <Press
                          onPress={() => void pickCover()}
                          disabled={coverUploading}
                          pressedScale={0.99}
                          pressedOpacity={0.75}
                          style={styles.coverEmpty}
                        >
                          <ImagePlus size={sp(8)} color={mutedFg(0.45)} strokeWidth={1.75} />
                          <T v="sm" w="medium" c={mutedFg(0.75)}>
                            {coverUploading ? "Uploading…" : "Add a cover photo"}
                          </T>
                        </Press>
                      )}
                    </View>
                    {coverError ? (
                      <Animated.View entering={enter.fade} exiting={exit.fade}>
                        <T size={px(11)} c={colors.destructive} accessibilityRole="alert">
                          {coverError}
                        </T>
                      </Animated.View>
                    ) : null}

                    <View style={styles.tags}>
                      <T size={px(11)} w="medium" c={mutedFg(0.7)}>
                        Tags
                      </T>
                      <View style={styles.chips}>
                        {ROUTINE_TAG_PRESETS.map((preset) => {
                          const on = tags.some((t) => tagKey(t) === tagKey(preset))
                          return (
                            <Chip key={preset} on={on} onPress={() => togglePresetTag(preset)}>
                              {preset}
                            </Chip>
                          )
                        })}
                        <LayoutAnimationConfig skipEntering>
                          {customTags.map((t) => (
                            <Animated.View
                              key={t + tagKey(t)}
                              entering={popIn}
                              exiting={exit.fade}
                              layout={layout.smooth}
                            >
                              <Chip
                                on
                                onPress={() => removeTag(t)}
                                trailing={<X size={sp(3)} color={alpha(CYAN_50, 0.7)} strokeWidth={2} />}
                              >
                                {t}
                              </Chip>
                            </Animated.View>
                          ))}
                        </LayoutAnimationConfig>
                      </View>
                      <View style={styles.tagAdd}>
                        <Input
                          value={tagInput}
                          onChangeText={setTagInput}
                          onSubmitEditing={addTagFromInput}
                          placeholder="Your own tag"
                          accessibilityLabel="Custom tag"
                          returnKeyType="done"
                          submitBehavior="submit"
                          height={sp(11)}
                          wrapStyle={styles.fill}
                        />
                        <Press
                          onPress={addTagFromInput}
                          disabled={!tagInput.trim()}
                          feedback="light"
                          accessibilityLabel="Add tag"
                          style={styles.tagAddButton}
                        >
                          <Plus size={sp(4.5)} color={colors.foreground} strokeWidth={2} />
                        </Press>
                      </View>
                    </View>

                    {isEdit && onDelete ? (
                      <View style={styles.deleteBlock}>
                        <Swap swapKey={confirmDelete}>
                          {confirmDelete ? (
                            <View style={styles.deleteConfirm} accessibilityRole="alert">
                              <T v="sm" c={fg(0.85)}>
                                Delete “{initial?.name}”? Past workouts stay in your history.
                              </T>
                              <View style={styles.deleteButtons}>
                                <Press
                                  onPress={() => setConfirmDelete(false)}
                                  disabled={deleting}
                                  feedback="light"
                                  style={[styles.outlineButton, styles.fill]}
                                >
                                  <T v="sm" w="medium">
                                    Keep
                                  </T>
                                </Press>
                                <Press
                                  onPress={() => void handleDelete()}
                                  disabled={deleting || saving}
                                  feedback="medium"
                                  style={[styles.outlineButton, styles.fill, styles.destructiveButton]}
                                >
                                  <T v="sm" w="medium" c={colors.destructive}>
                                    {deleting ? "Deleting…" : "Delete"}
                                  </T>
                                </Press>
                              </View>
                            </View>
                          ) : (
                            <Press
                              onPress={() => setConfirmDelete(true)}
                              pressedOpacity={0.6}
                              hitSlop={8}
                              style={styles.deleteLink}
                            >
                              <Trash2 size={sp(3.5)} color={mutedFg(0.6)} strokeWidth={2} />
                              <T size={px(11)} w="medium" c={mutedFg(0.6)}>
                                Delete routine
                              </T>
                            </Press>
                          )}
                        </Swap>
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </Animated.View>
            </LayoutAnimationConfig>
          </ScrollView>

          <View style={[styles.footer, { paddingBottom: Math.max(rem(1), rem(0.75) + insets.bottom) }]}>
            {saveError ? (
              <Animated.View entering={enter.fade} exiting={exit.fade}>
                <T v="xs" c={colors.destructive} accessibilityRole="alert" style={styles.footerNote}>
                  {saveError}
                </T>
              </Animated.View>
            ) : null}
            <Dim dim={!canNext}>
              <Press
                onPress={next}
                feedback={canNext ? "medium" : false}
                accessibilityState={{ disabled: !canNext, busy: saving }}
                style={styles.primary}
              >
                <T size={ui(16)} w="semibold" c={colors.primary}>
                  {primaryLabel}
                </T>
                {!saving && (isEdit || step === 2) ? (
                  <Check size={sp(4.5)} color={colors.primary} strokeWidth={2.2} />
                ) : null}
              </Press>
            </Dim>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>

      <MachinePickerDialog
        open={templateMachineExercise != null}
        onClose={() => setMachinePickerExId(null)}
        exerciseName={templateMachineExercise?.name ?? ""}
        value={{
          machineId: templateMachineExercise?.machineId ?? null,
          machineName: templateMachineExercise?.machineName ?? null,
        }}
        onSelect={(selection) => {
          if (templateMachineExercise) setTemplateMachine(templateMachineExercise.id, selection)
        }}
      />

      <ExercisePickerDialog
        open={showPicker}
        onClose={() => setShowPicker(false)}
        onSelect={addExercise}
        focusGroups={pickerFocusGroups}
        frequencySessions={historySessions}
        currentNames={exercises.map((ex) => ex.name)}
      />
    </View>
  )
}

/* ── Small pieces ── */

/** A step's one question, large. */
function Heading({ children }: { children: ReactNode }) {
  return (
    <T size={rem(1.5)} w="semibold" accessibilityRole="header" style={styles.heading}>
      {children}
    </T>
  )
}

/** Where you are: one segment per step, filled as you go; a reachable step is a tap away. */
function StepBar({
  step,
  reachable,
  onPress,
}: {
  step: Step
  reachable: (to: Step) => boolean
  onPress: (to: Step) => void
}) {
  return (
    <View style={styles.stepBar} accessibilityRole="tablist">
      {STEPS.map((label, index) => {
        const to = index as Step
        const current = to === step
        const open = reachable(to)
        return (
          <Press
            key={label}
            onPress={() => onPress(to)}
            disabled={!open && !current}
            feedback={false}
            pressedScale={1}
            pressedOpacity={0.7}
            accessibilityRole="tab"
            accessibilityState={{ selected: current, disabled: !open }}
            accessibilityLabel={`Step ${index + 1} of ${STEPS.length}: ${label}`}
            hitSlop={{ top: 8, bottom: 8 }}
            style={styles.stepTab}
          >
            <StepFill on={to <= step} />
            <T size={px(10)} w={current ? "semibold" : "medium"} c={current ? fg(0.95) : mutedFg(open ? 0.7 : 0.4)}>
              {label}
            </T>
          </Press>
        )
      })}
    </View>
  )
}

/** A step's segment, filling from the left as the wizard reaches it. */
function StepFill({ on }: { on: boolean }) {
  const shown = useTimedValue(on ? 1 : 0, { duration: 360, easing: easeOut })
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: shown.value }] }))
  return (
    <View style={styles.stepTrack}>
      <Animated.View style={[styles.stepTrackFill, fill]} />
    </View>
  )
}

/** One exercise of the routine: its summary, and when opened its sets, machine and order. */
function ExerciseCard({
  ex,
  index,
  count,
  expanded,
  onToggle,
  onMachine,
  onSetChange,
  onAddSet,
  onRemoveSet,
  onMove,
  onRemove,
}: {
  ex: TemplateExercise
  index: number
  count: number
  expanded: boolean
  onToggle: () => void
  onMachine: () => void
  onSetChange: (rowId: string, field: "weight" | "reps", value: string) => void
  onAddSet: () => void
  onRemoveSet: (rowId: string) => void
  onMove: (delta: -1 | 1) => void
  onRemove: () => void
}) {
  const swatch = muscleSwatchStyles(ex.primaryMuscles?.[0]?.color)
  const machine = ex.machineId ? machineLabel(ex.machineId, ex.machineName) : null
  return (
    <Animated.View
      entering={rowIn}
      exiting={exit.row}
      layout={layout.smooth}
      style={[styles.card, expanded ? styles.cardOpen : null]}
    >
      <Press
        onPress={onToggle}
        accessibilityState={{ expanded }}
        accessibilityLabel={`${ex.name}, ${templateSetSummary(ex)}`}
        pressedScale={0.99}
        pressedOpacity={0.75}
        style={styles.cardHead}
      >
        <View style={[styles.cardNumber, { backgroundColor: swatch.soft }]}>
          <T size={px(11)} w="bold" c={swatch.dot} tabular>
            {index + 1}
          </T>
        </View>
        <View style={styles.cardText}>
          <T size={ui(15)} w="medium" numberOfLines={1}>
            {ex.name}
          </T>
          <T size={px(11)} c={mutedFg(0.6)} tabular numberOfLines={1} style={styles.cardSummary}>
            {templateSetSummary(ex)}
            {machine ? ` · ${machine}` : ""}
          </T>
        </View>
        <Turn open={expanded}>
          <ChevronDown size={sp(4)} color={mutedFg(0.45)} strokeWidth={2} />
        </Turn>
      </Press>

      {expanded ? (
        <Animated.View entering={enter.fade} exiting={exit.fade} style={styles.cardBody}>
          <View style={styles.sets}>
            <View style={styles.setRow}>
              <ColumnHead style={styles.setIndex}>Set</ColumnHead>
              <ColumnHead style={styles.setCell}>lb</ColumnHead>
              <ColumnHead style={styles.setCell}>Reps</ColumnHead>
              <View style={styles.setRemove} />
            </View>
            <LayoutAnimationConfig skipEntering>
              {ex.setRows.map((row, si) => (
                <Animated.View
                  key={row.id}
                  entering={rowIn}
                  exiting={exit.row}
                  layout={layout.smooth}
                  style={styles.setRow}
                >
                  <T size={px(11)} w="bold" c={mutedFg(0.5)} tabular style={[styles.setIndex, styles.center]}>
                    {si + 1}
                  </T>
                  <Input
                    value={row.weight}
                    onChangeText={(text) => onSetChange(row.id, "weight", text)}
                    placeholder="–"
                    keyboardType="decimal-pad"
                    accessibilityLabel={`${ex.name} set ${si + 1} weight in pounds`}
                    height={sp(10)}
                    small
                    wrapStyle={styles.setCell}
                  />
                  <Input
                    value={row.reps}
                    onChangeText={(text) => onSetChange(row.id, "reps", text)}
                    placeholder="10"
                    keyboardType={Platform.OS === "ios" ? "numbers-and-punctuation" : "default"}
                    accessibilityLabel={`${ex.name} set ${si + 1} reps`}
                    height={sp(10)}
                    small
                    wrapStyle={styles.setCell}
                  />
                  <Press
                    onPress={() => onRemoveSet(row.id)}
                    disabled={ex.setRows.length <= 1}
                    accessibilityLabel={`Remove set ${si + 1}`}
                    hitSlop={6}
                    style={styles.setRemove}
                  >
                    <X size={sp(3.5)} color={mutedFg(0.5)} strokeWidth={2} />
                  </Press>
                </Animated.View>
              ))}
            </LayoutAnimationConfig>
            <Animated.View layout={layout.smooth}>
              <Press onPress={onAddSet} feedback="light" hitSlop={6} style={styles.addSet}>
                <Plus size={sp(3.5)} color={mutedFg(0.65)} strokeWidth={2} />
                <T size={px(11)} w="medium" c={mutedFg(0.65)}>
                  Add set
                </T>
              </Press>
            </Animated.View>
          </View>

          <Animated.View layout={layout.smooth} style={styles.cardActions}>
            {supportsMachineSelection(ex) ? (
              <Press
                onPress={onMachine}
                accessibilityLabel={
                  ex.machineId
                    ? `Change machine, currently ${machine ?? "selected"}`
                    : `Choose a machine for ${ex.name}`
                }
                hitSlop={8}
                style={[styles.machine, ex.machineId ? styles.machineSet : styles.machineEmpty]}
              >
                {ex.machineId ? (
                  <>
                    <MachineBrandMark machineId={ex.machineId} machineName={ex.machineName} size="xs" variant="plate" />
                    <T size={px(10)} w="semibold" c={fg(0.85)} numberOfLines={1} style={styles.shrink}>
                      {machine}
                    </T>
                  </>
                ) : (
                  <>
                    <Plus size={sp(3)} color={mutedFg(0.6)} strokeWidth={2.5} />
                    <T size={px(10)} w="semibold" c={mutedFg(0.6)}>
                      Machine
                    </T>
                  </>
                )}
              </Press>
            ) : null}
            <View style={styles.fill} />
            <IconAction label={`Move ${ex.name} up`} disabled={index === 0} onPress={() => onMove(-1)}>
              <ArrowUp size={sp(4)} color={mutedFg(index === 0 ? 0.3 : 0.75)} strokeWidth={2} />
            </IconAction>
            <IconAction label={`Move ${ex.name} down`} disabled={index === count - 1} onPress={() => onMove(1)}>
              <ArrowDown size={sp(4)} color={mutedFg(index === count - 1 ? 0.3 : 0.75)} strokeWidth={2} />
            </IconAction>
            <IconAction label={`Remove ${ex.name}`} onPress={onRemove}>
              <Trash2 size={sp(4)} color={alpha(colors.destructive, 0.8)} strokeWidth={2} />
            </IconAction>
          </Animated.View>
        </Animated.View>
      ) : null}
    </Animated.View>
  )
}

function ColumnHead({ children, style }: { children: ReactNode; style: object }) {
  return (
    <T size={px(9)} w="medium" c={mutedFg(0.45)} style={[style, styles.columnHead]}>
      {children}
    </T>
  )
}

/** The web's `Input` as the editor styles it (`border-primary/15 bg-background/40`). */
function Input({
  height,
  small = false,
  wrapStyle,
  style,
  ...input
}: TextInputProps & {
  height: number
  /** The set table's centred, smaller text. */
  small?: boolean
  wrapStyle?: object
}) {
  const [focused, setFocused] = useState(false)
  return (
    <View style={[styles.inputWrap, { height }, focused ? styles.inputFocused : null, wrapStyle]}>
      <TextInput
        placeholderTextColor={mutedFg(0.5)}
        selectionColor={colors.primary}
        keyboardAppearance="dark"
        {...input}
        onFocus={(event) => {
          setFocused(true)
          input.onFocus?.(event)
        }}
        onBlur={(event) => {
          setFocused(false)
          input.onBlur?.(event)
        }}
        style={[styles.input, small ? styles.inputSmall : null, style]}
      />
    </View>
  )
}

/** A soft pill: a name idea, a routine to copy, a tag (cyan when chosen). */
function Chip({
  children,
  onPress,
  on = false,
  icon,
  trailing,
}: {
  children: ReactNode
  onPress: () => void
  on?: boolean
  icon?: ReactNode
  trailing?: ReactNode
}) {
  return (
    <Press onPress={onPress} accessibilityState={{ selected: on }} hitSlop={{ top: 4, bottom: 4 }} style={styles.chip}>
      <TintLayer on={on} off={CHIP_OFF} onTint={CHIP_ON} radius={radius.lg} />
      {icon}
      <T size={px(11)} w="medium" c={on ? CYAN_50 : colors.mutedForeground} numberOfLines={1} style={styles.chipText}>
        {children}
      </T>
      {trailing}
    </Press>
  )
}

/** The main button's dim while it cannot go on yet (the web Button's `disabled:opacity-50`). */
function Dim({ dim, children }: { dim: boolean; children: ReactNode }) {
  const on = useToggle(dim, 200, ease)
  const faded = useAnimatedStyle(() => ({ opacity: 1 - 0.5 * on.value }))
  return <Animated.View style={faded}>{children}</Animated.View>
}

function IconAction({
  children,
  label,
  onPress,
  disabled = false,
}: {
  children: ReactNode
  label: string
  onPress: () => void
  disabled?: boolean
}) {
  return (
    <Press onPress={onPress} disabled={disabled} accessibilityLabel={label} hitSlop={4} style={styles.iconAction}>
      {children}
    </Press>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  center: { textAlign: "center" },
  shrink: { flexShrink: 1 },

  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: sp(3),
    paddingTop: sp(2),
    paddingBottom: sp(1),
  },
  headerSide: { width: sp(11), flexDirection: "row" },
  headerSideEnd: { justifyContent: "flex-end" },
  headerButton: { width: sp(11), height: sp(11), alignItems: "center", justifyContent: "center" },
  headerTitle: { flex: 1, textAlign: "center" },

  stepBar: { flexDirection: "row", gap: sp(2), paddingHorizontal: sp(5), paddingTop: sp(1), paddingBottom: sp(3) },
  stepTab: { flex: 1, gap: sp(1.5) },
  stepTrack: { height: sp(1), borderRadius: radius.full, overflow: "hidden", backgroundColor: white(0.08) },
  stepTrackFill: {
    ...absoluteFill,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    transformOrigin: "left",
  },

  content: { flexGrow: 1, paddingHorizontal: sp(5), paddingTop: sp(4), paddingBottom: sp(8) },
  step: { gap: sp(4) },
  heading: { lineHeight: rem(1.5) * 1.2, letterSpacing: rem(1.5) * -0.025 },
  headingRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(3) },
  nameInput: { fontSize: rem(1.25), fontFamily: fontFamily.medium },

  chips: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
  chip: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: radius.lg,
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
  },
  chipText: { flexShrink: 1, lineHeight: px(11) * 1.375 },

  inputWrap: {
    justifyContent: "center",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.15),
    backgroundColor: alpha(colors.background, 0.4),
  },
  inputFocused: { borderColor: alpha(colors.primary, 0.5) },
  input: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 0,
    paddingHorizontal: sp(4),
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: rem(1),
    outlineWidth: 0,
  },
  inputSmall: { paddingHorizontal: sp(1.5), textAlign: "center", fontSize: rem(0.875), fontVariant: ["tabular-nums"] },

  exercises: { gap: sp(2.5) },
  card: {
    overflow: "hidden",
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.025),
  },
  cardOpen: { borderColor: alpha(colors.primary, 0.22), backgroundColor: alpha(colors.primary, 0.035) },
  cardHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    paddingHorizontal: sp(3.5),
    paddingVertical: sp(3),
  },
  cardNumber: { width: sp(9), height: sp(9), borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  cardText: { flex: 1, minWidth: 0 },
  cardSummary: { marginTop: sp(0.5) },
  cardBody: {
    gap: sp(3),
    paddingHorizontal: sp(3.5),
    paddingBottom: sp(3.5),
    borderTopWidth: 1,
    borderTopColor: RULE,
    paddingTop: sp(3),
  },

  sets: { gap: sp(1.5) },
  setRow: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  setIndex: { width: rem(2) },
  setCell: { flex: 1 },
  setRemove: { width: rem(2), height: sp(10), alignItems: "center", justifyContent: "center" },
  columnHead: { textAlign: "center", textTransform: "uppercase", letterSpacing: px(9) * 0.06 },
  addSet: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    marginTop: sp(0.5),
    height: sp(10),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.1),
  },
  cardActions: { flexDirection: "row", alignItems: "center", gap: sp(1) },
  machine: {
    maxWidth: "55%",
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: radius.full,
    borderWidth: 1,
    paddingVertical: sp(1),
    paddingRight: sp(2.5),
  },
  machineSet: {
    paddingLeft: sp(1),
    borderColor: alpha(colors.primary, 0.2),
    backgroundColor: alpha(colors.primary, 0.07),
  },
  machineEmpty: { paddingLeft: sp(2), borderStyle: "dashed", borderColor: white(0.14) },
  iconAction: {
    width: sp(10),
    height: sp(10),
    borderRadius: radius.lg,
    alignItems: "center",
    justifyContent: "center",
  },

  addExercise: {
    height: sp(14),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: radius.xl,
    borderWidth: 1,
  },
  addExerciseFirst: { borderColor: alpha(colors.primary, 0.3), backgroundColor: alpha(colors.primary, 0.1) },
  addExerciseMore: { borderStyle: "dashed", borderColor: white(0.12) },
  copy: { gap: sp(2), paddingTop: sp(2) },

  cover: {
    width: "100%",
    aspectRatio: 16 / 9,
    overflow: "hidden",
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: alpha(colors.muted, 0.2),
  },
  coverFill: { ...absoluteFill },
  coverBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: sp(1.5),
    padding: sp(2.5),
    paddingTop: sp(8),
  },
  coverButton: {
    height: sp(9),
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: sp(3.5),
    borderRadius: radius.lg,
  },
  coverChange: { backgroundColor: white(0.9) },
  coverRemove: { backgroundColor: white(0.15) },
  coverEmpty: { flex: 1, alignItems: "center", justifyContent: "center", gap: sp(2) },

  tags: { gap: sp(2.5) },
  tagAdd: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  tagAddButton: {
    width: sp(11),
    height: sp(11),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
  },

  outlineButton: {
    height: sp(11),
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: sp(3.5),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
  },
  destructiveButton: { borderColor: alpha(colors.destructive, 0.3), backgroundColor: alpha(colors.destructive, 0.1) },
  deleteBlock: { marginTop: sp(4), borderTopWidth: 1, borderTopColor: RULE, paddingTop: sp(4) },
  deleteConfirm: { gap: sp(3) },
  deleteButtons: { flexDirection: "row", gap: sp(2) },
  deleteLink: { alignSelf: "flex-start", height: sp(9), flexDirection: "row", alignItems: "center", gap: sp(1.5) },

  footer: { paddingHorizontal: sp(5), paddingTop: sp(3), borderTopWidth: 1, borderTopColor: RULE },
  footerNote: { marginBottom: sp(2), textAlign: "center" },
  primary: {
    height: sp(13),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.3),
    backgroundColor: alpha(colors.primary, 0.12),
  },
})
