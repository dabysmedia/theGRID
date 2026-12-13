/**
 * The routine builder: name, exercises with their target sets, optional tags
 * and cover image, and delete. Port of `RoutineEditor` in the web app's
 * src/app/workouts/page.tsx. The web shows it as a dialog over the page; here
 * it is the Workouts screen's own view, with the exercise and machine pickers
 * as sheets over it. Exercises are reordered with Up / Down, as on the web.
 *
 * Motion follows the web where it has any: chevrons turn over (`transition-transform`), tag chips shade on and
 * off (`transition-colors`), and the save button dims while it cannot save (`opacity`, 200ms). Phone-only,
 * where the web snaps: exercises and set rows rise in, fade out and glide when added, removed or moved; an
 * exercise's set editor and the details fade in and out while everything below glides; tags, name ideas, notes
 * and the delete confirmation fade or cross-fade; the cover fades in once loaded.
 */
import { Image } from "expo-image"
import * as ImagePicker from "expo-image-picker"
import { LinearGradient } from "expo-linear-gradient"
import { ArrowDown, ArrowUp, ChevronDown, Copy, ImagePlus, Plus, Trash2, X } from "lucide-react-native"
import { useState, type ReactNode } from "react"
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View, type TextInputProps } from "react-native"
import Animated, { LayoutAnimationConfig, useAnimatedStyle } from "react-native-reanimated"
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"

import { inferPickerGroupsFromText } from "@/lib/workouts/exercise-picker"
import { machineLabel } from "@/lib/workouts/machine-brands"
import {
  machineSelectionFromPick,
  supportsMachineSelection,
  type MachineSelection,
} from "@/lib/workouts/machine-selection"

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
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { AppBackground } from "~/ui/AppBackground"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { ease, enter, exit, layout } from "~/ui/motion"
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
  const [detailsOpen, setDetailsOpen] = useState(initialTags.length > 0 || initialCover != null)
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
        fd.append("file", { uri: asset.uri, name: asset.fileName ?? `cover.${ext}`, type } as unknown as Blob)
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
  const detailsSummary = [
    tags.length > 0 ? `${tags.length} tag${tags.length === 1 ? "" : "s"}` : null,
    coverImageUrl ? "Cover added" : null,
  ]
    .filter(Boolean)
    .join(" · ")
  const missingHint = !name.trim()
    ? exercises.length === 0
      ? "Name it and add at least one exercise"
      : "Give the routine a name to save it"
    : exercises.length === 0
      ? "Add at least one exercise to save it"
      : null
  const canSave = Boolean(name.trim()) && exercises.length > 0 && !saving && !deleting
  const cover = coverImageUri(coverImageUrl)

  return (
    <View style={styles.page}>
      <AppBackground />
      <SafeAreaView style={styles.fill} edges={["top", "left", "right"]}>
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <T v="lg" w="semibold" accessibilityRole="header">
                {isEdit ? "Edit Routine" : "New Routine"}
              </T>
              <T size={px(11)} c={mutedFg(0.65)} style={styles.headerNote}>
                {importAsNew
                  ? "Review exercises from your workout and save as a reusable routine"
                  : isEdit
                    ? "Change the name, exercises or target sets"
                    : "Name it, add exercises, save. Then start it in one tap."}
              </T>
            </View>
            <Press onPress={onClose} accessibilityLabel="Close" hitSlop={8} style={styles.close}>
              <X size={sp(4.5)} color={colors.foreground} strokeWidth={2} />
            </Press>
          </View>

          <ScrollView
            style={styles.fill}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
          >
            {/* Nothing below animates in on the first render: the editor arrives as one view. */}
            <LayoutAnimationConfig skipEntering>
              {/* 1. Name */}
              <View style={styles.nameBlock}>
                <Label>Name</Label>
                <Input
                  value={name}
                  onChangeText={setName}
                  placeholder="Routine name (e.g. Push Day)"
                  accessibilityLabel="Routine name"
                  autoFocus={!initial}
                  returnKeyType="done"
                  height={sp(11)}
                  style={styles.nameInput}
                />
                {!isEdit && !name.trim() ? (
                  <Animated.View entering={enter.fade} exiting={exit.fade} style={styles.chips} accessibilityLabel="Name ideas">
                    {ROUTINE_NAME_IDEAS.map((idea) => (
                      <Chip key={idea} onPress={() => setName(idea)}>
                        {idea}
                      </Chip>
                    ))}
                  </Animated.View>
                ) : null}
              </View>

              {/* 2. Exercises. Each block below glides as the ones above grow or shrink. */}
              <Animated.View layout={layout.smooth} style={styles.block}>
                <View style={styles.blockHead}>
                  <Label>Exercises</Label>
                  {exercises.length > 0 ? (
                    <T size={px(10)} c={mutedFg(0.5)} tabular>
                      {exercises.length} movement{exercises.length === 1 ? "" : "s"} · {totalSets} set
                      {totalSets === 1 ? "" : "s"}
                    </T>
                  ) : null}
                </View>

                {exercises.length === 0 ? (
                  <Animated.View entering={enter.fade} exiting={exit.fade}>
                    <T v="sm" c={mutedFg(0.7)} style={styles.noExercises}>
                      No exercises yet. Add the movements in the order you’ll do them.
                    </T>
                  </Animated.View>
                ) : null}

                <LayoutAnimationConfig skipEntering>
                  {exercises.map((ex, i) => {
                    const swatch = muscleSwatchStyles(ex.primaryMuscles?.[0]?.color)
                    const expanded = expandedExId === ex.id
                    const machine = ex.machineId ? machineLabel(ex.machineId, ex.machineName) : null
                    return (
                      <Animated.View
                        key={ex.id}
                        entering={rowIn}
                        exiting={exit.row}
                        layout={layout.smooth}
                        style={styles.exercise}
                      >
                        <Press
                          onPress={() => setExpandedExId(expanded ? null : ex.id)}
                          accessibilityState={{ expanded }}
                          pressedScale={0.99}
                          pressedOpacity={0.75}
                          style={styles.exerciseHead}
                        >
                          <View style={[styles.exerciseNumber, { backgroundColor: swatch.soft }]}>
                            <T size={px(11)} w="bold" c={swatch.dot} tabular>
                              {i + 1}
                            </T>
                          </View>
                          <View style={styles.exerciseText}>
                            <T v="sm" w="medium" numberOfLines={1} style={styles.exerciseName}>
                              {ex.name}
                            </T>
                            <T size={px(11)} c={mutedFg(0.6)} tabular numberOfLines={1} style={styles.exerciseSummary}>
                              {templateSetSummary(ex)}
                              {machine ? ` · ${machine}` : ""}
                            </T>
                          </View>
                          <Turn open={expanded}>
                            <ChevronDown size={sp(4)} color={mutedFg(0.45)} strokeWidth={2} />
                          </Turn>
                        </Press>

                        {expanded ? (
                          <Animated.View entering={enter.fade} exiting={exit.fade} style={styles.exerciseBody}>
                            {ex.primaryMuscles && ex.primaryMuscles.length > 0 ? (
                              <View style={styles.muscles}>
                                {ex.primaryMuscles.map((m) => {
                                  const tone = muscleSwatchStyles(m.color)
                                  return (
                                    <View key={m.code} style={[styles.muscle, { backgroundColor: alpha(tone.dot, 0.133) }]}>
                                      <T size={px(9)} w="medium" c={tone.dot}>
                                        {m.name}
                                      </T>
                                    </View>
                                  )
                                })}
                              </View>
                            ) : null}

                            {supportsMachineSelection(ex) ? (
                              <Press
                                onPress={() => setMachinePickerExId(ex.id)}
                                accessibilityLabel={
                                  ex.machineId
                                    ? `Change machine, currently ${machine ?? "selected"}`
                                    : `Choose a machine for ${ex.name}`
                                }
                                hitSlop={10}
                                style={[styles.machine, ex.machineId ? styles.machineSet : styles.machineEmpty]}
                              >
                                {ex.machineId ? (
                                  <>
                                    <MachineBrandMark
                                      machineId={ex.machineId}
                                      machineName={ex.machineName}
                                      size="xs"
                                      variant="plate"
                                    />
                                    <T size={px(9)} w="bold" c={fg(0.85)} numberOfLines={1} style={styles.machineText}>
                                      {machine}
                                    </T>
                                  </>
                                ) : (
                                  <>
                                    <Plus size={sp(2.5)} color={mutedFg(0.55)} strokeWidth={2.5} />
                                    <T size={px(9)} w="bold" c={mutedFg(0.55)} style={styles.machineText}>
                                      Machine
                                    </T>
                                  </>
                                )}
                              </Press>
                            ) : null}

                            <View style={styles.sets}>
                              <View style={styles.setRow}>
                                <ColumnHead style={styles.setIndex}>#</ColumnHead>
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
                                    style={[styles.setRow, styles.setRowTall]}
                                  >
                                    <T size={px(10)} w="bold" c={mutedFg(0.5)} tabular style={[styles.setIndex, styles.center]}>
                                      {si + 1}
                                    </T>
                                    <Input
                                      value={row.weight}
                                      onChangeText={(text) => updateTemplateSetRow(ex.id, row.id, "weight", text)}
                                      placeholder="-"
                                      keyboardType="decimal-pad"
                                      accessibilityLabel={`${ex.name} set ${si + 1} weight in pounds`}
                                      height={sp(8)}
                                      small
                                      wrapStyle={styles.setCell}
                                    />
                                    <Input
                                      value={row.reps}
                                      onChangeText={(text) => updateTemplateSetRow(ex.id, row.id, "reps", text)}
                                      placeholder="10"
                                      keyboardType={Platform.OS === "ios" ? "numbers-and-punctuation" : "default"}
                                      accessibilityLabel={`${ex.name} set ${si + 1} reps`}
                                      height={sp(8)}
                                      small
                                      wrapStyle={styles.setCell}
                                    />
                                    <Press
                                      onPress={() => removeTemplateSetRow(ex.id, row.id)}
                                      disabled={ex.setRows.length <= 1}
                                      accessibilityLabel={`Remove set ${si + 1}`}
                                      hitSlop={6}
                                      style={styles.setRemove}
                                    >
                                      <X size={sp(3)} color={mutedFg(0.5)} strokeWidth={2} />
                                    </Press>
                                  </Animated.View>
                                ))}
                              </LayoutAnimationConfig>
                              <Animated.View layout={layout.smooth}>
                                <Press
                                  onPress={() => addTemplateSetRow(ex.id)}
                                  feedback="light"
                                  hitSlop={6}
                                  style={styles.addSet}
                                >
                                  <Plus size={sp(3)} color={mutedFg(0.6)} strokeWidth={2} />
                                  <T size={px(10)} w="medium" c={mutedFg(0.6)}>
                                    Add set
                                  </T>
                                </Press>
                              </Animated.View>
                            </View>

                            <Animated.View layout={layout.smooth} style={styles.exerciseActions}>
                              <RowAction
                                icon={<ArrowUp size={sp(3)} color={mutedFg(0.7)} strokeWidth={2} />}
                                disabled={i === 0}
                                onPress={() => moveExercise(ex.id, -1)}
                                accessibilityLabel={`Move ${ex.name} up`}
                              >
                                Up
                              </RowAction>
                              <RowAction
                                icon={<ArrowDown size={sp(3)} color={mutedFg(0.7)} strokeWidth={2} />}
                                disabled={i === exercises.length - 1}
                                onPress={() => moveExercise(ex.id, 1)}
                                accessibilityLabel={`Move ${ex.name} down`}
                              >
                                Down
                              </RowAction>
                              <View style={styles.fill} />
                              <RowAction
                                icon={<X size={sp(3)} color={mutedFg(0.7)} strokeWidth={2} />}
                                onPress={() => removeExercise(ex.id)}
                                accessibilityLabel={`Remove ${ex.name}`}
                              >
                                Remove
                              </RowAction>
                            </Animated.View>
                          </Animated.View>
                        ) : null}
                      </Animated.View>
                    )
                  })}
                </LayoutAnimationConfig>

                <Animated.View layout={layout.smooth} style={styles.addBlock}>
                  <Press
                    onPress={() => setShowPicker(true)}
                    feedback="light"
                    style={[styles.addExercise, exercises.length === 0 ? styles.addExerciseFirst : styles.addExerciseMore]}
                  >
                    <Plus size={sp(4)} color={exercises.length === 0 ? colors.primary : mutedFg(0.6)} strokeWidth={2} />
                    <T
                      v="sm"
                      w={exercises.length === 0 ? "medium" : "regular"}
                      c={exercises.length === 0 ? colors.primary : mutedFg(0.6)}
                    >
                      {exercises.length === 0 ? "Add exercise" : "Add another exercise"}
                    </T>
                  </Press>
                </Animated.View>

                {copySources.length > 0 ? (
                  <Animated.View entering={enter.fade} exiting={exit.fade} layout={layout.smooth} style={styles.addBlock}>
                    <T size={px(10)} w="medium" c={mutedFg(0.6)}>
                      Or start from a copy of
                    </T>
                    <View style={[styles.chips, styles.copyChips]}>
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
              </Animated.View>

              {/* 3. Optional details */}
              <Animated.View layout={layout.smooth} style={styles.detailsBlock}>
                <Press
                  onPress={() => setDetailsOpen((v) => !v)}
                  accessibilityState={{ expanded: detailsOpen }}
                  pressedScale={0.99}
                  pressedOpacity={0.75}
                  style={styles.detailsHead}
                >
                  <View style={styles.detailsTitle}>
                    <Label>Tags &amp; cover image</Label>
                    <T size={px(10)} c={mutedFg(0.5)} numberOfLines={1} style={styles.detailsSummary}>
                      {detailsSummary || "Optional"}
                    </T>
                  </View>
                  <Turn open={detailsOpen}>
                    <ChevronDown size={sp(4)} color={mutedFg(0.45)} strokeWidth={2} />
                  </Turn>
                </Press>

                {detailsOpen ? (
                  <Animated.View entering={enter.fade} exiting={exit.fade} style={styles.details}>
                    <View style={styles.tagsBlock}>
                      <Label>Tags</Label>
                      <View style={styles.chips}>
                        {ROUTINE_TAG_PRESETS.map((preset) => {
                          const on = tags.some((t) => tagKey(t) === tagKey(preset))
                          return (
                            <Chip key={preset} on={on} onPress={() => togglePresetTag(preset)}>
                              {preset}
                            </Chip>
                          )
                        })}
                      </View>
                      <View style={styles.tagAdd}>
                        <Input
                          value={tagInput}
                          onChangeText={setTagInput}
                          onSubmitEditing={addTagFromInput}
                          placeholder="Add tag…"
                          accessibilityLabel="Custom tag"
                          returnKeyType="done"
                          submitBehavior="submit"
                          height={sp(11)}
                          wrapStyle={styles.fill}
                        />
                        <Press onPress={addTagFromInput} feedback="light" style={styles.outlineButton}>
                          <T v="sm" w="medium">
                            Add
                          </T>
                        </Press>
                      </View>
                      {tags.length > 0 ? (
                        <Animated.View entering={enter.fade} exiting={exit.fade} layout={layout.smooth} style={styles.chips}>
                          <LayoutAnimationConfig skipEntering>
                            {tags.map((t) => (
                              <Animated.View
                                key={t + tagKey(t)}
                                entering={popIn}
                                exiting={exit.fade}
                                layout={layout.smooth}
                                style={styles.tag}
                              >
                                <T size={px(10)} w="medium" c={CYAN_50} style={styles.chipText}>
                                  {t}
                                </T>
                                <Press
                                  onPress={() => removeTag(t)}
                                  accessibilityLabel={`Remove ${t}`}
                                  hitSlop={12}
                                  style={styles.tagRemove}
                                >
                                  <X size={sp(3)} color={alpha(CYAN_50, 0.7)} strokeWidth={2} />
                                </Press>
                              </Animated.View>
                            ))}
                          </LayoutAnimationConfig>
                        </Animated.View>
                      ) : null}
                    </View>

                    <Animated.View layout={layout.smooth} style={styles.cover}>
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
                          {coverUploading ? (
                            <T v="xs" c={mutedFg(0.7)}>
                              Uploading…
                            </T>
                          ) : (
                            <>
                              <ImagePlus size={sp(7)} color={mutedFg(0.42)} strokeWidth={2} />
                              <T v="xs" w="medium" c={mutedFg(0.7)}>
                                Add cover image
                              </T>
                              <T size={px(10)} c={mutedFg(0.5)}>
                                JPEG, PNG, or WebP · up to 8 MB
                              </T>
                            </>
                          )}
                        </Press>
                      )}
                    </Animated.View>
                    {coverError ? (
                      <Animated.View entering={enter.fade} exiting={exit.fade}>
                        <T size={px(11)} c={colors.destructive} accessibilityRole="alert">
                          {coverError}
                        </T>
                      </Animated.View>
                    ) : null}
                  </Animated.View>
                ) : null}
              </Animated.View>

              {isEdit && onDelete ? (
                <Animated.View layout={layout.smooth} style={styles.deleteBlock}>
                  <Swap swapKey={confirmDelete}>
                    {confirmDelete ? (
                      <View style={styles.deleteConfirm} accessibilityRole="alert">
                        <T v="xs" c={fg(0.85)}>
                          Delete “{initial?.name}”? Past workouts stay in your history. This can’t be undone.
                        </T>
                        <View style={styles.deleteButtons}>
                          <Press
                            onPress={() => setConfirmDelete(false)}
                            disabled={deleting}
                            feedback="light"
                            style={[styles.outlineButton, styles.fill]}
                          >
                            <T v="sm" w="medium">
                              Keep routine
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
                      <Press onPress={() => setConfirmDelete(true)} pressedOpacity={0.6} hitSlop={8} style={styles.deleteLink}>
                        <Trash2 size={sp(3.5)} color={mutedFg(0.6)} strokeWidth={2} />
                        <T size={px(11)} w="medium" c={mutedFg(0.6)}>
                          Delete routine
                        </T>
                      </Press>
                    )}
                  </Swap>
                </Animated.View>
              ) : null}
            </LayoutAnimationConfig>
          </ScrollView>

          <Animated.View
            layout={layout.smooth}
            style={[styles.footer, { paddingBottom: Math.max(rem(1), rem(0.75) + insets.bottom) }]}
          >
            <Swap swapKey={saveError ? `error:${saveError}` : (missingHint ?? "")}>
              {saveError ? (
                <T v="xs" c={colors.destructive} accessibilityRole="alert" style={styles.footerNote}>
                  {saveError}
                </T>
              ) : missingHint ? (
                <T size={px(11)} c={mutedFg(0.6)} style={styles.footerNote}>
                  {missingHint}
                </T>
              ) : null}
            </Swap>
            <Dim dim={!canSave}>
              <Press
                onPress={() => {
                  if (canSave) void handleSave()
                }}
                feedback={canSave ? "medium" : false}
                accessibilityState={{ disabled: !canSave, busy: saving }}
                style={styles.save}
              >
                <T v="base" w="medium" c={colors.primary}>
                  {saving ? "Saving…" : isEdit ? "Save Changes" : "Create Routine"}
                </T>
              </Press>
            </Dim>
          </Animated.View>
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

function Label({ children }: { children: ReactNode }) {
  return (
    <T size={px(10)} w="medium" c={mutedFg(0.75)}>
      {children}
    </T>
  )
}

function ColumnHead({ children, style }: { children: ReactNode; style: object }) {
  return (
    <T size={px(8)} w="medium" c={mutedFg(0.45)} style={[style, styles.columnHead]}>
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
        placeholderTextColor={mutedFg(0.6)}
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

/** A soft pill: a name idea, a routine to copy, a preset tag (cyan when chosen). */
function Chip({
  children,
  onPress,
  on = false,
  icon,
}: {
  children: ReactNode
  onPress: () => void
  on?: boolean
  icon?: ReactNode
}) {
  return (
    <Press
      onPress={onPress}
      accessibilityState={{ selected: on }}
      hitSlop={{ top: 4, bottom: 4 }}
      style={styles.chip}
    >
      <TintLayer on={on} off={CHIP_OFF} onTint={CHIP_ON} radius={radius.lg} />
      {icon}
      <T size={px(10)} w="medium" c={on ? CYAN_50 : colors.mutedForeground} numberOfLines={1} style={styles.chipText}>
        {children}
      </T>
    </Press>
  )
}

/** The save button's dim while the routine cannot be saved yet (the web Button's `disabled:opacity-50`). */
function Dim({ dim, children }: { dim: boolean; children: ReactNode }) {
  const on = useToggle(dim, 200, ease)
  const faded = useAnimatedStyle(() => ({ opacity: 1 - 0.5 * on.value }))
  return <Animated.View style={faded}>{children}</Animated.View>
}

function RowAction({
  children,
  icon,
  onPress,
  disabled = false,
  accessibilityLabel,
}: {
  children: ReactNode
  icon: ReactNode
  onPress: () => void
  disabled?: boolean
  accessibilityLabel: string
}) {
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      hitSlop={6}
      pressedOpacity={0.6}
      style={styles.rowAction}
    >
      {icon}
      <T size={px(10)} w="medium" c={mutedFg(disabled ? 0.35 : 0.7)}>
        {children}
      </T>
    </Press>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  center: { textAlign: "center" },

  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: sp(3),
    paddingHorizontal: sp(4),
    paddingTop: sp(4),
    paddingBottom: sp(3),
    borderBottomWidth: 1,
    borderBottomColor: RULE,
  },
  headerText: { flex: 1, minWidth: 0, gap: sp(1) },
  headerNote: { lineHeight: px(11) * 1.375 },
  close: { width: sp(9), height: sp(9), marginTop: -sp(1), marginRight: -sp(1.5), alignItems: "center", justifyContent: "center" },
  content: { paddingBottom: sp(4) },

  nameBlock: { paddingHorizontal: sp(4), paddingTop: sp(3), paddingBottom: sp(4) },
  nameInput: { fontSize: rem(1) },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: sp(1.5), marginTop: sp(2) },
  copyChips: { marginTop: sp(1.5) },
  chip: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    borderRadius: radius.lg,
    paddingHorizontal: sp(2) + 1,
    paddingVertical: sp(2) + 1,
  },
  chipText: { flexShrink: 1, lineHeight: px(10) * 1.375 },

  inputWrap: {
    justifyContent: "center",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.15),
    backgroundColor: alpha(colors.background, 0.4),
    marginTop: sp(1.5),
  },
  inputFocused: { borderColor: alpha(colors.primary, 0.5) },
  input: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 0,
    paddingHorizontal: sp(3),
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: rem(1),
    outlineWidth: 0,
  },
  inputSmall: { paddingHorizontal: sp(1.5), textAlign: "center", fontSize: rem(0.75), fontVariant: ["tabular-nums"] },

  block: { borderTopWidth: 1, borderTopColor: RULE, paddingBottom: sp(3) },
  blockHead: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: sp(3),
    paddingHorizontal: sp(4),
    paddingTop: sp(3),
    paddingBottom: sp(1),
  },
  noExercises: { paddingHorizontal: sp(4), paddingTop: sp(1), paddingBottom: sp(2) },

  exercise: { borderBottomWidth: 1, borderBottomColor: RULE },
  exerciseHead: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingHorizontal: sp(4), paddingVertical: sp(2.5) },
  exerciseNumber: { width: sp(9), height: sp(9), borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  exerciseText: { flex: 1, minWidth: 0 },
  exerciseName: { lineHeight: rem(0.875) * 1.375 },
  exerciseSummary: { marginTop: sp(0.5) },
  exerciseBody: { gap: sp(2), paddingLeft: sp(16), paddingRight: sp(4), paddingBottom: sp(3) },
  muscles: { flexDirection: "row", flexWrap: "wrap", gap: sp(1) },
  muscle: { borderRadius: 4, paddingHorizontal: sp(1.5), paddingVertical: sp(0.5) },
  machine: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: 9999,
    borderWidth: 1,
    paddingVertical: sp(0.5),
    paddingRight: sp(2),
  },
  machineSet: { paddingLeft: sp(0.5), borderColor: alpha(colors.primary, 0.2), backgroundColor: alpha(colors.primary, 0.07) },
  machineEmpty: { paddingLeft: sp(2), borderStyle: "dashed", borderColor: white(0.12) },
  machineText: { flexShrink: 1, textTransform: "uppercase", letterSpacing: px(9) * 0.025 },

  sets: { gap: sp(1) },
  setRow: { flexDirection: "row", alignItems: "center", gap: sp(1) },
  setRowTall: { minHeight: sp(11) },
  setIndex: { width: rem(1.75) },
  setCell: { flex: 1, marginTop: 0 },
  setRemove: { width: rem(1.75), height: sp(8), borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  columnHead: { textAlign: "center", textTransform: "uppercase", letterSpacing: px(8) * 0.025 },
  addSet: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1),
    marginTop: sp(1),
    paddingVertical: sp(1.5),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.09),
  },
  exerciseActions: { flexDirection: "row", alignItems: "center", gap: sp(1), paddingTop: sp(0.5) },
  rowAction: {
    height: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    borderRadius: radius.lg,
    paddingHorizontal: sp(2),
  },

  addBlock: { paddingHorizontal: sp(4), paddingTop: sp(3) },
  addExercise: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    paddingVertical: sp(3),
    borderRadius: radius.xl,
    borderWidth: 1,
  },
  addExerciseFirst: { borderColor: alpha(colors.primary, 0.25), backgroundColor: alpha(colors.primary, 0.1) },
  addExerciseMore: { borderStyle: "dashed", borderColor: white(0.1) },

  detailsBlock: { borderTopWidth: 1, borderTopColor: RULE },
  detailsHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
    paddingHorizontal: sp(4),
    paddingVertical: sp(3),
  },
  detailsTitle: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "baseline", gap: sp(2) },
  detailsSummary: { flexShrink: 1 },
  details: { gap: sp(3), paddingHorizontal: sp(4), paddingBottom: sp(4) },
  tagsBlock: {},
  tagAdd: { flexDirection: "row", alignItems: "flex-end", gap: sp(2), marginTop: sp(0.5) },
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
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(0.5),
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: alpha(CYAN_300, 0.35),
    backgroundColor: alpha(CYAN_400, 0.15),
    paddingVertical: sp(0.5),
    paddingLeft: sp(2),
    paddingRight: sp(0.5),
  },
  tagRemove: { padding: sp(0.5), borderRadius: 4 },

  cover: {
    width: "100%",
    aspectRatio: 16 / 9,
    maxHeight: 132,
    overflow: "hidden",
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: RULE,
    backgroundColor: alpha(colors.muted, 0.15),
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
    padding: sp(2),
    paddingTop: sp(8),
  },
  coverButton: { height: sp(8), alignItems: "center", justifyContent: "center", paddingHorizontal: sp(3), borderRadius: radius.lg },
  coverChange: { backgroundColor: white(0.9) },
  coverRemove: { backgroundColor: white(0.15) },
  coverEmpty: { flex: 1, minHeight: 104, alignItems: "center", justifyContent: "center", gap: sp(1.5), paddingHorizontal: sp(4) },

  deleteBlock: { borderTopWidth: 1, borderTopColor: RULE, paddingHorizontal: sp(4), paddingVertical: sp(3) },
  deleteConfirm: { gap: sp(2) },
  deleteButtons: { flexDirection: "row", gap: sp(2) },
  deleteLink: { alignSelf: "flex-start", height: sp(8), flexDirection: "row", alignItems: "center", gap: sp(1.5) },

  footer: { paddingHorizontal: sp(4), paddingTop: sp(3), borderTopWidth: 1, borderTopColor: RULE },
  footerNote: { marginBottom: sp(2), textAlign: "center" },
  save: {
    height: sp(11),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.25),
    backgroundColor: alpha(colors.primary, 0.1),
  },
})
