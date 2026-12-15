/**
 * The set table of the live workout (src/app/workouts/page.tsx, the rows inside `ActiveWorkout`): a row to
 * type weight and reps into, the same row once it is logged, and the "How hard was that?" prompt a hard set
 * turns into before it is saved. A row swipes left to remove its set; the set number cycles the set's type.
 *
 * Motion: the web's `aw-row-swap` / `aw-set-logged` / `aw-check-pop` when a set is logged, the active row's
 * 300ms colour change and the check's 200ms one. Phone-only: added sets rise into place and removed ones fade
 * while the rows around them glide, a swiped row leaves from where the finger let go, and a row coming back
 * from logged or from the effort prompt settles in like the logged one does.
 */
import { LinearGradient } from "expo-linear-gradient"
import { Check, HeartPulse, Trash2, TriangleAlert, X } from "lucide-react-native"
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react"
import {
  InputAccessoryView,
  Keyboard,
  PanResponder,
  Platform,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  LayoutAnimationConfig,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated"

import type { ExerciseSet, SessionExercise } from "~/features/workouts/types"
import { alpha, colors, mutedFg, px, radius, rem, sp, ui, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { exit, layout } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { fontFamily, T } from "~/ui/Text"

import { rowIn, rowSwapIn, TintLayer, useTint, useToggle, type Tint } from "../motion"

import { EFFORT_CHOICES, effortLabel, SET_TYPE_LABELS } from "./helpers"
import { ctaSurface, lime, primary, Rise, SURFACE } from "./ui"

const EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1)
const ACCESSORY_ID = "aw-number-entry"
const ROSE_300 = "#fda4af"
const ROSE_400 = "#fb7185"
const ROSE_500 = "#f43f5e"
const AMBER_300 = "#fcd34d"
const AMBER_400 = "#fbbf24"
const TRAY = alpha(colors.destructive, 0.15)
const TRAY_ARMED = alpha(colors.destructive, 0.35)
const FLASH_FROM = alpha(colors.primary, 0.26)
const FLASH_TO = alpha(colors.primary, 0)
const SPRING_BACK = { duration: 200, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System }
const ROW_IDLE: Tint = { background: SURFACE, border: lime(0) }
const ROW_ACTIVE: Tint = { background: "#14191a", border: "#50572d" }
const FLAG_OFF: Tint = { background: alpha(AMBER_400, 0), border: white(0.08) }
const FLAG_TECHNIQUE: Tint = { background: alpha(AMBER_400, 0.15), border: alpha(AMBER_400, 0.4) }
const FLAG_PAIN: Tint = { background: alpha(ROSE_500, 0.15), border: alpha(ROSE_500, 0.4) }

// Keep header, input and completed values aligned as the phone width changes.
const columns = { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8 } as const

/** A mounted number field. */
export type NumberInput = ComponentRef<typeof TextInput>

export type EffortFlags = { technique: boolean; pain: boolean }

type Field = "weight" | "reps"

export function SetTable({
  exercise,
  prevSets,
  logSetId,
  lastLoggedSetId,
  ghostSetIds,
  effortSetId,
  effortFlags,
  targetRir,
  restFlash,
  onCycleType,
  onCopyPrevious,
  onChange,
  onTouch,
  onCheck,
  onRemove,
  onToggleFlag,
  onCancelEffort,
  onLogEffort,
  onFieldFocus,
}: {
  exercise: SessionExercise
  /** The same movement's sets from the last session it was logged in. */
  prevSets: ExerciseSet[] | undefined
  /** The set waiting to be logged. */
  logSetId: string | null
  lastLoggedSetId: string | null
  /** Sets pre-filled by the coach, shown muted until edited. */
  ghostSetIds: Set<string>
  /** The set whose row is asking for an effort rating. */
  effortSetId: string | null
  effortFlags: EffortFlags
  targetRir: number
  restFlash: boolean
  onCycleType: (setId: string) => void
  onCopyPrevious: (setId: string, prev: ExerciseSet) => void
  onChange: (setId: string, field: Field, value: number | null) => void
  onTouch: (setId: string) => void
  onCheck: (set: ExerciseSet) => void
  onRemove: (setId: string) => void
  onToggleFlag: (flag: keyof EffortFlags) => void
  onCancelEffort: () => void
  onLogEffort: (setId: string, rir: number | null) => void
  /** A number field took focus: the host keeps it clear of the keyboard. */
  onFieldFocus: (input: NumberInput | null) => void
}) {
  const repsInputs = useRef(new Map<string, NumberInput>())
  const [focused, setFocused] = useState<{ setId: string; field: Field } | null>(null)
  const canSwipe = exercise.sets.length > 1

  return (
    <View>
      <View style={styles.head} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <T style={[styles.headText, styles.colSet]}>Set</T>
        <T style={[styles.headText, styles.colLast]}>Last</T>
        <T style={[styles.headText, styles.colWeight]}>lb</T>
        <T style={[styles.headText, styles.colReps]}>Reps</T>
        <T style={[styles.headText, styles.colCheck]}>Log</T>
      </View>
      {/* Rows already here when the movement appears do not animate in; sets added later do. */}
      <LayoutAnimationConfig skipEntering>
        <View style={styles.rows}>
          {exercise.sets.map((set) => {
            const prevSet = prevSets?.[set.setNumber - 1]
            const rating = !set.completed && effortSetId === set.id
            return (
              <Animated.View key={set.id} entering={rowIn} exiting={exit.row} layout={layout.smooth}>
                {/* A row changing state animates on its own (below); this keeps its first appearance still. */}
                <LayoutAnimationConfig skipEntering>
                  {rating ? (
                    <EffortRow
                      set={set}
                      flags={effortFlags}
                      targetRir={targetRir}
                      onToggleFlag={onToggleFlag}
                      onCancel={onCancelEffort}
                      onLog={(rir) => onLogEffort(set.id, rir)}
                    />
                  ) : (
                    <SwipeRow enabled={canSwipe} onRemove={() => onRemove(set.id)}>
                      {set.completed ? (
                        <LoggedRow
                          set={set}
                          prevSet={prevSet}
                          justLogged={lastLoggedSetId === set.id}
                          onUndo={() => onCheck(set)}
                        />
                      ) : (
                        <Animated.View key="edit" entering={rowSwapIn}>
                          <EditRow
                            set={set}
                            prevSet={prevSet}
                            active={logSetId === set.id}
                            ghost={ghostSetIds.has(set.id)}
                            restFlash={restFlash && logSetId === set.id}
                            onCycleType={() => onCycleType(set.id)}
                            onCopyPrevious={() => prevSet && onCopyPrevious(set.id, prevSet)}
                            onChange={(field, value) => onChange(set.id, field, value)}
                            onFocus={(field, input) => {
                              onTouch(set.id)
                              setFocused({ setId: set.id, field })
                              onFieldFocus(input)
                            }}
                            onBlur={(field) =>
                              setFocused((current) =>
                                current?.setId === set.id && current.field === field ? null : current,
                              )
                            }
                            onNext={() => repsInputs.current.get(set.id)?.focus()}
                            registerReps={(input) => {
                              if (input) repsInputs.current.set(set.id, input)
                              else repsInputs.current.delete(set.id)
                            }}
                            onCheck={() => onCheck(set)}
                          />
                        </Animated.View>
                      )}
                    </SwipeRow>
                  )}
                </LayoutAnimationConfig>
              </Animated.View>
            )
          })}
        </View>
      </LayoutAnimationConfig>
      {Platform.OS === "ios" ? (
        // The decimal pad has no return key, so the bar above it carries "Next" and "Done".
        <InputAccessoryView nativeID={ACCESSORY_ID}>
          <View style={styles.accessory}>
            {focused?.field === "weight" ? (
              <Press
                onPress={() => repsInputs.current.get(focused.setId)?.focus()}
                style={styles.accessoryButton}
                accessibilityLabel="Next: reps"
              >
                <T size={ui(15)} w="semibold" c={colors.primary}>
                  Next
                </T>
              </Press>
            ) : null}
            <Press onPress={() => Keyboard.dismiss()} style={styles.accessoryButton} accessibilityLabel="Done">
              <T size={ui(15)} w="semibold" c={colors.primary}>
                Done
              </T>
            </Press>
          </View>
        </InputAccessoryView>
      ) : null}
    </View>
  )
}

function setLabelOf(set: ExerciseSet): string {
  return set.type === "working" ? String(set.setNumber) : SET_TYPE_LABELS[set.type].short
}

function loadLabelOf(set: ExerciseSet): string {
  return `${set.weight ?? "BW"}${set.weight != null ? " lb" : ""} × ${set.reps ?? "—"}`
}

/**
 * Swipe a row left past 64pt to remove its set (the web's pointer drag). A removed row stays where the finger
 * left it while it fades, instead of springing back first; the bin behind it fades in with the drag and deepens
 * past the threshold.
 */
function SwipeRow({ enabled, onRemove, children }: { enabled: boolean; onRemove: () => void; children: ReactNode }) {
  const dx = useSharedValue(0)
  const live = useRef({ enabled, onRemove })
  useEffect(() => {
    live.current = { enabled, onRemove }
  })
  const [handlers] = useState(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          live.current.enabled && gesture.dx < -8 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, gesture) => {
          dx.value = Math.min(0, Math.max(-120, gesture.dx))
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dx < -64 && live.current.enabled) {
            live.current.onRemove()
            return
          }
          dx.value = withTiming(0, SPRING_BACK)
        },
        onPanResponderTerminate: () => {
          dx.value = withTiming(0, SPRING_BACK)
        },
      }).panHandlers,
  )
  const row = useAnimatedStyle(() => ({ transform: [{ translateX: dx.value }] }))
  const tray = useAnimatedStyle(() => ({
    opacity: interpolate(dx.value, [-28, -16], [1, 0], "clamp"),
    backgroundColor: interpolateColor(dx.value, [-72, -56], [TRAY_ARMED, TRAY]),
  }))
  return (
    <View style={styles.swipe} {...handlers}>
      <Animated.View style={[styles.tray, tray]} pointerEvents="none">
        <Trash2 size={sp(4)} color={colors.destructive} strokeWidth={2} />
      </Animated.View>
      <Animated.View style={row}>{children}</Animated.View>
    </View>
  )
}

/** A weight or reps field. Holds its own text while focused, so "12." is not eaten on the way to "12.5". */
function NumberCell({
  active,
  value,
  decimal,
  ghost,
  label,
  onChange,
  onFocus,
  onBlur,
  onSubmit,
  register,
}: {
  active: boolean
  value: number | null
  decimal: boolean
  ghost: boolean
  label: string
  onChange: (value: number | null) => void
  onFocus: (input: NumberInput | null) => void
  onBlur: () => void
  onSubmit: () => void
  register?: (input: NumberInput | null) => void
}) {
  const input = useRef<NumberInput | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const focused = draft != null
  return (
    <TextInput
      ref={(node) => {
        input.current = node
        register?.(node)
      }}
      value={draft ?? (value == null ? "" : String(value))}
      onChangeText={(text) => {
        const clean = decimal
          ? text
              .replace(/,/g, ".")
              .replace(/[^0-9.]/g, "")
              .replace(/(\..*)\./g, "$1")
          : text.replace(/[^0-9]/g, "")
        setDraft(clean)
        const parsed = clean ? (decimal ? parseFloat(clean) : parseInt(clean, 10)) : null
        onChange(parsed != null && Number.isFinite(parsed) ? parsed : null)
      }}
      onFocus={() => {
        setDraft(value == null ? "" : String(value))
        onFocus(input.current)
      }}
      onBlur={() => {
        setDraft(null)
        onBlur()
      }}
      onSubmitEditing={onSubmit}
      submitBehavior={decimal ? "submit" : "blurAndSubmit"}
      keyboardType={decimal ? "decimal-pad" : "number-pad"}
      inputMode={decimal ? "decimal" : "numeric"}
      returnKeyType={decimal ? "next" : "done"}
      keyboardAppearance="dark"
      selectTextOnFocus
      maxLength={7}
      placeholder="—"
      placeholderTextColor="#828b91"
      selectionColor={colors.primary}
      inputAccessoryViewID={Platform.OS === "ios" ? ACCESSORY_ID : undefined}
      accessibilityLabel={label}
      maxFontSizeMultiplier={1.25}
      style={[
        styles.input,
        active && styles.inputActive,
        String(draft ?? value ?? "").length > 4 && styles.longInput,
        ghost && !focused ? styles.inputGhost : null,
        focused ? styles.inputFocused : null,
      ]}
    />
  )
}

function EditRow({
  set,
  prevSet,
  active,
  ghost,
  restFlash,
  onCycleType,
  onCopyPrevious,
  onChange,
  onFocus,
  onBlur,
  onNext,
  registerReps,
  onCheck,
}: {
  set: ExerciseSet
  prevSet: ExerciseSet | undefined
  active: boolean
  ghost: boolean
  restFlash: boolean
  onCycleType: () => void
  onCopyPrevious: () => void
  onChange: (field: Field, value: number | null) => void
  onFocus: (field: Field, input: NumberInput | null) => void
  onBlur: (field: Field) => void
  onNext: () => void
  registerReps: (input: NumberInput | null) => void
  onCheck: () => void
}) {
  const empty = set.weight == null && set.reps == null
  // `transition-[background-color,box-shadow] duration-300` on the row, `duration-200` on the check.
  const surface = useTint(active, ROW_IDLE, ROW_ACTIVE, 300)
  const checkOn = useToggle(active, 200)
  const checkOnIcon = useAnimatedStyle(() => ({ opacity: checkOn.value }))
  return (
    <Animated.View style={[styles.row, active && styles.currentRow, surface]}>
      {active && (
        <LinearGradient
          pointerEvents="none"
          colors={["#1c2118", "#14191a", "#14191a", "#202513"]}
          locations={[0, 0.38, 0.74, 1]}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={styles.rowLight}
        />
      )}
      {active && <View pointerEvents="none" style={styles.marker} />}
      {restFlash ? <RestDonePulse /> : null}
      <Press
        onPress={onCycleType}
        style={[styles.colSet, styles.setButton]}
        hitSlop={3}
        accessibilityLabel={`Set ${set.setNumber}, ${set.type}. Tap to change type`}
      >
        <T size={17} w="semibold" tabular c={active && set.type === "working" ? "#e3ed19" : SET_TYPE_LABELS[set.type].color}>
          {setLabelOf(set)}
        </T>
      </Press>
      <Press
        onPress={onCopyPrevious}
        disabled={!prevSet}
        feedback={prevSet ? "select" : false}
        style={[styles.colLast, styles.lastButton]}
        accessibilityLabel={
          prevSet
            ? `Last time ${prevSet.weight ?? "no weight"} by ${prevSet.reps ?? "no"} reps. Tap to copy`
            : "No previous set"
        }
      >
        <T size={14} tabular c="#a3abb2" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {prevSet ? `${prevSet.weight ?? "—"} × ${prevSet.reps ?? "—"}` : "—"}
        </T>
      </Press>
      <View style={styles.colWeight}>
        <NumberCell
          active={active}
          value={set.weight}
          decimal
          ghost={ghost}
          label={`Weight for set ${set.setNumber} in pounds`}
          onChange={(value) => onChange("weight", value)}
          onFocus={(input) => onFocus("weight", input)}
          onBlur={() => onBlur("weight")}
          onSubmit={onNext}
        />
      </View>
      <View style={styles.colReps}>
        <NumberCell
          active={active}
          value={set.reps}
          decimal={false}
          ghost={ghost}
          label={`Reps for set ${set.setNumber}`}
          onChange={(value) => onChange("reps", value)}
          onFocus={(input) => onFocus("reps", input)}
          onBlur={() => onBlur("reps")}
          onSubmit={() => Keyboard.dismiss()}
          register={registerReps}
        />
      </View>
      <View style={styles.colCheck}>
        <Press
          onPress={onCheck}
          disabled={empty}
          feedback={false}
          pressedScale={0.9}
          style={[styles.check, { opacity: empty ? 0.4 : 1 }]}
          accessibilityLabel={`Log set ${set.setNumber}`}
          accessibilityState={{ disabled: empty, checked: false }}
        >
          <Check size={21} color="#50585e" strokeWidth={2.2} />
          <Animated.View pointerEvents="none" style={[styles.checkOn, checkOnIcon]}>
            <LinearGradient colors={["#f6ffb4", "#bbd14a", "#718126", "#baca51"]} style={styles.rim}>
              <LinearGradient
                colors={["#758348", "#3e4921", "#2a3315", "#495221"]}
                locations={[0, 0.24, 0.62, 1]}
                start={{ x: 0.15, y: 0 }} end={{ x: 0.8, y: 1 }}
                style={styles.glass}
              >
                <Check size={23} color="#ecff54" strokeWidth={2.8} />
              </LinearGradient>
            </LinearGradient>
          </Animated.View>
        </Press>
      </View>
    </Animated.View>
  )
}

/** The web's `aw-rest-done`: a ring that swells off the next set twice when the rest is up. */
function RestDonePulse() {
  const pulse = useSharedValue(0)
  useEffect(() => {
    pulse.value = withRepeat(
      withTiming(1, { duration: 900, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System }),
      2,
      false,
    )
  }, [pulse])
  const ring = useAnimatedStyle(() => ({
    opacity: 0.55 * (1 - pulse.value),
    transform: [{ scaleX: 1 + pulse.value * 0.05 }, { scaleY: 1 + pulse.value * 0.3 }],
  }))
  return <Animated.View pointerEvents="none" style={[styles.pulse, ring]} />
}

function LoggedRow({
  set,
  prevSet,
  justLogged,
  onUndo,
}: {
  set: ExerciseSet
  prevSet: ExerciseSet | undefined
  justLogged: boolean
  onUndo: () => void
}) {
  // `aw-row-swap` and `aw-set-logged` play once, on the row that was just logged.
  const [animate] = useState(justLogged)
  const swap = useSharedValue(animate ? 0 : 1)
  const flash = useSharedValue(animate ? 0 : 1)
  const pop = useSharedValue(animate ? 0.6 : 1)
  useEffect(() => {
    if (!animate) return
    swap.value = withTiming(1, { duration: 260, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
    flash.value = withTiming(1, { duration: 900, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
    pop.value = withSequence(
      ReduceMotion.System,
      withTiming(1.18, { duration: 230, easing: EASE_OUT }),
      withTiming(1, { duration: 190, easing: EASE_OUT }),
    )
  }, [animate, swap, flash, pop])
  const row = useAnimatedStyle(() => ({
    opacity: swap.value,
    transform: [{ scale: 0.97 + swap.value * 0.03 }],
  }))
  const wash = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(flash.value, [0, 1], [FLASH_FROM, FLASH_TO]),
  }))
  const check = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }))
  const effort = effortLabel(set)
  const failure = set.rir === 0

  return (
    <Animated.View style={[styles.logged, row]}>
      {justLogged ? <Animated.View pointerEvents="none" exiting={exit.fade} style={[styles.loggedWash, wash]} /> : null}
      <View style={styles.loggedValues}>
        <T size={17} w="semibold" tabular c="#9aa3aa" style={[styles.colSet, styles.loggedNumber]}>{setLabelOf(set)}</T>
        <T size={14} tabular c="#929ba2" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.colLast}>
          {prevSet ? `${prevSet.weight ?? "—"} × ${prevSet.reps ?? "—"}` : "—"}
        </T>
        <T size={17} tabular c="#a3abb2" numberOfLines={1} adjustsFontSizeToFit style={[styles.colWeight, styles.loggedNumber]}>
          {set.weight ?? "BW"}
        </T>
        <T size={17} tabular c="#a3abb2" style={[styles.colReps, styles.loggedNumber]}>{set.reps ?? "—"}</T>
        <Animated.View style={[styles.colCheck, check]}>
          <Press
            onPress={onUndo}
            feedback="light"
            pressedScale={0.9}
            style={styles.checkDone}
            accessibilityLabel={`Undo set ${set.setNumber}`}
            accessibilityState={{ checked: true }}
          >
            <Check size={22} color="#a9b988" strokeWidth={2.2} />
          </Press>
        </Animated.View>
      </View>
      {effort || set.techniqueFlag || set.painFlag ? (
        <View style={styles.loggedFlags}>
          {effort ? (
            <View style={[styles.effortChip, { backgroundColor: failure ? alpha(ROSE_500, 0.12) : primary(0.1) }]}>
              <T size={px(11)} w="bold" tabular c={failure ? ROSE_300 : primary(0.9)}>
                {effort}
              </T>
            </View>
          ) : null}
          {set.techniqueFlag ? (
            <TriangleAlert size={sp(3.5)} color={alpha(AMBER_400, 0.9)} strokeWidth={2} accessibilityLabel="Form slipped" />
          ) : null}
          {set.painFlag ? (
            <HeartPulse size={sp(3.5)} color={alpha(ROSE_400, 0.9)} strokeWidth={2} accessibilityLabel="Pain" />
          ) : null}
        </View>
      ) : null}
    </Animated.View>
  )
}

function EffortRow({
  set,
  flags,
  targetRir,
  onToggleFlag,
  onCancel,
  onLog,
}: {
  set: ExerciseSet
  flags: EffortFlags
  targetRir: number
  onToggleFlag: (flag: keyof EffortFlags) => void
  onCancel: () => void
  onLog: (rir: number | null) => void
}) {
  const swap = useSharedValue(0)
  useEffect(() => {
    swap.value = withTiming(1, { duration: 260, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
  }, [swap])
  const row = useAnimatedStyle(() => ({ opacity: swap.value, transform: [{ scale: 0.97 + swap.value * 0.03 }] }))
  return (
    <Animated.View style={[styles.effort, row]} accessibilityLabel={`Rate effort for set ${set.setNumber}`}>
      <View style={styles.effortHead}>
        <T size={ui(15)} w="bold" tabular c={colors.primary} style={styles.effortSet}>
          {setLabelOf(set)}
        </T>
        <View style={styles.effortTitle}>
          <T size={ui(15)} w="semibold" tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {loadLabelOf(set)}
          </T>
          <T size={px(11)} c={mutedFg(0.6)} numberOfLines={2}>
            How hard was that?
          </T>
        </View>
        <Press
          onPress={() => onToggleFlag("technique")}
          style={styles.flag}
          accessibilityState={{ selected: flags.technique }}
        >
          <TintLayer on={flags.technique} off={FLAG_OFF} onTint={FLAG_TECHNIQUE} radius={radius.full} />
          <TriangleAlert size={sp(3.5)} color={flags.technique ? AMBER_300 : mutedFg(0.55)} strokeWidth={2} />
          <T size={px(11)} w="semibold" c={flags.technique ? AMBER_300 : mutedFg(0.55)}>
            Form
          </T>
        </Press>
        <Press
          onPress={() => onToggleFlag("pain")}
          style={styles.flag}
          accessibilityState={{ selected: flags.pain }}
        >
          <TintLayer on={flags.pain} off={FLAG_OFF} onTint={FLAG_PAIN} radius={radius.full} />
          <HeartPulse size={sp(3.5)} color={flags.pain ? ROSE_300 : mutedFg(0.55)} strokeWidth={2} />
          <T size={px(11)} w="semibold" c={flags.pain ? ROSE_300 : mutedFg(0.55)}>
            Pain
          </T>
        </Press>
        <Press onPress={onCancel} style={styles.effortCancel} accessibilityLabel="Cancel, keep editing this set">
          <X size={sp(4)} color={mutedFg(0.55)} strokeWidth={2} />
        </Press>
      </View>
      <View style={styles.choices}>
        {EFFORT_CHOICES.map((choice, index) => {
          const target = choice.rir === targetRir
          return (
            <Rise key={choice.rir} delay={index * 35} style={styles.choiceCell}>
              <Press
                onPress={() => onLog(choice.rir)}
                feedback={false}
                pressedScale={0.95}
                style={[styles.choice, target ? ctaSurface : styles.choicePlain]}
              >
                <T size={ui(14)} w="bold" c={target ? colors.primary : colors.foreground} style={styles.choiceLabel}>
                  {choice.label}
                </T>
                <T size={px(10)} w="medium" c={target ? primary(0.75) : mutedFg(0.55)} style={styles.choiceHint}>
                  {target ? "Target" : choice.hint}
                </T>
              </Press>
            </Rise>
          )
        })}
      </View>
      <Press onPress={() => onLog(null)} feedback={false} style={styles.skipRating}>
        <T size={px(11)} w="medium" c={mutedFg(0.45)}>
          Log without rating
        </T>
      </Press>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  head: { ...columns, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: white(0.1) },
  headText: {
    fontSize: 11,
    lineHeight: 16,
    fontFamily: fontFamily.semibold,
    letterSpacing: 1.1,
    textTransform: "uppercase",
    color: "#929ba2",
    textAlign: "center",
  },
  colSet: { width: 38 },
  colLast: { flex: 1, minWidth: 0, textAlign: "left", paddingLeft: sp(1) },
  colWeight: { width: "20%" },
  colReps: { width: "19%" },
  colCheck: { width: 48, alignItems: "center" },
  rows: { gap: 2 },
  swipe: { borderRadius: radius["2xl"], overflow: "hidden" },
  tray: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 0,
    width: sp(24),
    borderRadius: radius["2xl"],
    alignItems: "flex-end",
    justifyContent: "center",
    paddingRight: sp(5),
  },
  row: {
    ...columns, paddingHorizontal: 7, minHeight: 60, borderRadius: 19,
    borderWidth: 1, borderColor: "transparent", backgroundColor: SURFACE,
  },
  currentRow: { minHeight: 68 },
  rowLight: { ...absoluteFill, borderRadius: 18 },
  marker: { position: "absolute", left: 3, width: 2.5, height: 22, borderRadius: 2, backgroundColor: "#e3ed19" },
  pulse: { ...absoluteFill, borderRadius: radius["2xl"], borderWidth: 2, borderColor: colors.primary },
  setButton: { height: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.xl },
  lastButton: { height: 44, justifyContent: "center", borderRadius: radius.xl, paddingHorizontal: sp(1) },
  input: {
    height: 44, borderRadius: 13, borderWidth: 1, borderColor: white(0.06), backgroundColor: "#101418",
    paddingHorizontal: 2, paddingVertical: 0, textAlign: "center", fontSize: 20, fontFamily: fontFamily.medium,
    fontVariant: ["tabular-nums"], color: "#c8cfd2",
  },
  inputActive: { backgroundColor: "#090d0f", borderColor: white(0.15), color: "#f3f5f5", fontFamily: fontFamily.semibold },
  longInput: { fontSize: 14 },
  inputGhost: { borderStyle: "dashed", borderColor: white(0.12), backgroundColor: "transparent", color: "#a3abb2" },
  inputFocused: { borderColor: primary(0.5), backgroundColor: primary(0.06) },
  check: { width: 44, height: 44, borderRadius: 13, borderWidth: 1, borderColor: "#343b40", alignItems: "center", justifyContent: "center" },
  checkOn: { position: "absolute", width: 48, height: 46, borderRadius: 15, boxShadow: "0 0 15px rgba(221,247,53,0.13)" },
  rim: { flex: 1, padding: 1, borderRadius: 15 },
  glass: { flex: 1, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  logged: { borderRadius: 18, backgroundColor: SURFACE, overflow: "hidden" },
  loggedValues: { ...columns, minHeight: 54 },
  loggedWash: { ...absoluteFill },
  loggedNumber: { textAlign: "center" },
  loggedFlags: { marginTop: -6, paddingBottom: 6, paddingLeft: 58, flexDirection: "row", alignItems: "center", gap: 8 },
  effortChip: { borderRadius: radius.full, paddingHorizontal: sp(2), paddingVertical: sp(0.5) },
  choiceLabel: { lineHeight: ui(15) },
  checkDone: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  effort: {
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: lime(0.22),
    backgroundColor: "#0c1015",
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(2),
    boxShadow: `0 18px 40px -24px ${lime(0.35)}`,
  },
  effortHead: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  effortSet: { width: sp(7), textAlign: "center" },
  effortTitle: { flex: 1, minWidth: 0 },
  flag: {
    height: sp(9),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    borderRadius: radius.full,
    // The 1pt ring is drawn by the tint layer underneath.
    paddingHorizontal: sp(2.5) + 1,
  },
  effortCancel: { width: sp(9), height: sp(9), borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  choices: { marginTop: sp(2), flexDirection: "row", gap: sp(1.5) },
  choiceCell: { flex: 1 },
  choice: { height: rem(3.4), borderRadius: radius.xl, alignItems: "center", justifyContent: "center" },
  choicePlain: { borderWidth: 1, borderColor: white(0.07), backgroundColor: white(0.035) },
  choiceHint: { marginTop: sp(1), lineHeight: px(10) * 1.1 },
  skipRating: { marginTop: sp(1), height: sp(8), alignItems: "center", justifyContent: "center" },
  accessory: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: sp(2),
    paddingHorizontal: sp(3),
    paddingVertical: sp(1.5),
    backgroundColor: "#12161c",
    borderTopWidth: 1,
    borderTopColor: white(0.08),
  },
  accessoryButton: { minWidth: sp(16), height: sp(10), alignItems: "center", justifyContent: "center", paddingHorizontal: sp(3) },
})
