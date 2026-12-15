/**
 * Planning one day (today or later) for the signed-in user, in place: the
 * training-split focus grid, saved routines, "Clear workout", and the planned
 * cardio picks. Port of CommunityPlanDay.tsx (its `inline` form, the one the
 * hub uses) with PlanDayOptions.tsx and PlanCardioOptions.tsx. Saving goes
 * through the web app's own `replacePlannedDay` / `setPlannedCardio`.
 */
import { Activity, Plus, X } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { StyleSheet, TextInput, View } from "react-native"
import Animated from "react-native-reanimated"

import {
  DEFAULT_PLANNED_CARDIO_MINUTES,
  MAX_PLANNED_CARDIO_MINUTES,
  PLANNED_CARDIO_PRESETS,
  setPlannedCardio,
  type PlannedCardioRow,
} from "@/lib/cardio-plan"
import { utcCalendarDayKeyFromIso } from "@/lib/dateStorage"
import {
  isPlannableDay,
  replacePlannedDay,
  sameWorkoutName,
  type PlanDayChoice,
  type PlannedWorkoutRow,
  type PlanRoutine,
} from "@/lib/workouts/plan-day"
import {
  TRAINING_SPLIT_DEFINITIONS,
  normalizeTrainingSplit,
  trainingSplitFocuses,
  type TrainingSplitFocus,
} from "@/lib/workouts/training-split"

import { glassControl } from "~/features/hub/glass"
import { apiFetch } from "~/api/client"
import { useLogSaved } from "~/data/query"
import { CARDIO, round } from "~/features/hub/areas/grade/palette"
import { ColorLayer } from "~/features/hub/areas/grade/parts"
import { alpha, colors, mutedFg, px, rem, sp, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { enter } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
import { T } from "~/features/hub/areas/grade/Text"
import { fontFamily } from "~/ui/Text"

export function PlanDay({
  date,
  userId,
  trainingSplit,
  timeZone,
}: {
  date: string
  userId: string
  trainingSplit?: string | null
  timeZone?: string | null
}) {
  const [plans, setPlans] = useState<PlannedWorkoutRow[]>([])
  const [cardio, setCardio] = useState<PlannedCardioRow | null>(null)
  const [templates, setTemplates] = useState<PlanRoutine[]>([])
  const [loading, setLoading] = useState(true)
  /** The day the options on screen belong to: moving to another day keeps them up (not tappable)
   *  until that day has loaded (taps wait for it), so the planner never empties or jumps between days. */
  const [shownDate, setShownDate] = useState<string | null>(null)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [error, setError] = useState("")
  const logSaved = useLogSaved()

  const loadPlans = useCallback(
    async (isStale: () => boolean = () => false) => {
      setError("")
      try {
        const [response, cardioResponse] = await Promise.all([
          apiFetch(`/api/workout-plans?from=${date}&to=${date}&_=${Date.now()}`),
          apiFetch(`/api/cardio-plans?from=${date}&to=${date}&_=${Date.now()}`),
        ])
        const data = (await response.json().catch(() => ({}))) as { plans?: PlannedWorkoutRow[]; error?: string }
        const cardioData = (await cardioResponse.json().catch(() => ({}))) as {
          plans?: PlannedCardioRow[]
          error?: string
        }
        if (!response.ok) throw new Error(data.error ?? "Could not load workout plans.")
        if (!cardioResponse.ok) throw new Error(cardioData.error ?? "Could not load planned cardio.")
        if (isStale()) return
        setShownDate(date)
        setCardio(
          (Array.isArray(cardioData.plans) ? cardioData.plans : []).find(
            (plan) => utcCalendarDayKeyFromIso(plan.date) === date,
          ) ?? null,
        )
        setPlans(
          (Array.isArray(data.plans) ? data.plans : []).filter((plan) => utcCalendarDayKeyFromIso(plan.date) === date),
        )
      } catch (loadError) {
        if (isStale()) return
        setShownDate(date)
        setPlans([])
        setCardio(null)
        setError(loadError instanceof Error ? loadError.message : "Could not load workout plans.")
      } finally {
        if (!isStale()) setLoading(false)
      }
    },
    [date],
  )

  useEffect(() => {
    let stale = false
    void loadPlans(() => stale)
    return () => {
      stale = true
    }
  }, [loadPlans, userId])

  useEffect(() => {
    let stale = false
    void apiFetch(`/api/workout-templates?_=${Date.now()}`)
      .then(async (response) => {
        const data: unknown = await response.json().catch(() => [])
        if (!response.ok) throw new Error("Could not load routines.")
        if (stale) return
        setTemplates(Array.isArray(data) ? (data as PlanRoutine[]).map(({ id, name }) => ({ id, name })) : [])
      })
      .catch(() => {
        if (!stale) setError((value) => value || "Could not load saved routines.")
      })
    return () => {
      stale = true
    }
  }, [userId])

  const split = normalizeTrainingSplit(trainingSplit)
  const focuses = trainingSplitFocuses(split)
  const splitLabel = TRAINING_SPLIT_DEFINITIONS[split].label

  const current = shownDate === date

  async function choose(choice: PlanDayChoice, key: string) {
    if (savingKey != null || !current || !isPlannableDay(date, new Date(), timeZone)) return
    setSavingKey(key)
    setError("")
    try {
      const created = await replacePlannedDay({ date, existing: plans, choice, templates, fetcher: apiFetch })
      setPlans(created ? [created] : [])
      haptic("success")
      // The calendar cell, your card and the grade all refetch on this.
      void logSaved()
    } catch (saveError) {
      haptic("error")
      setError(saveError instanceof Error ? saveError.message : "Could not schedule workout.")
      void loadPlans()
    } finally {
      setSavingKey(null)
    }
  }

  async function chooseCardio(minutes: number | null) {
    if (savingKey != null || !current || !isPlannableDay(date, new Date(), timeZone)) return
    setSavingKey(minutes == null ? "cardio:clear" : "cardio:" + minutes)
    setError("")
    try {
      setCardio(await setPlannedCardio({ date, existing: cardio, minutes, fetcher: apiFetch }))
      haptic("success")
      void logSaved()
    } catch (saveError) {
      haptic("error")
      setError(saveError instanceof Error ? saveError.message : "Could not plan cardio.")
      void loadPlans()
    } finally {
      setSavingKey(null)
    }
  }

  return (
    <View style={styles.planDay}>
      {/* The day's options fade in over "Loading…" rather than replacing it outright. */}
      <Swap swapKey={loading}>
        {loading ? (
          <T v="xs" c={colors.mutedForeground} accessibilityLiveRegion="polite">
            Loading…
          </T>
        ) : (
          <View style={styles.planDay}>
            <WorkoutOptions
              focuses={focuses}
              splitLabel={splitLabel}
              plans={plans}
              busy={savingKey != null}
              onFocus={(focus) => void choose({ kind: "focus", focus }, focus.id)}
              onClear={() => void choose(null, "clear")}
              routines={templates}
              onRoutine={(routine) => void choose({ kind: "routine", routine }, "routine:" + routine.id)}
            />
            <CardioOptions planned={cardio} busy={savingKey != null} onPick={(minutes) => void chooseCardio(minutes)} />
          </View>
        )}
      </Swap>
      {error ? (
        <Animated.View entering={enter.fade} style={styles.error}>
          <T v="xs" c={colors.destructive} accessibilityRole="alert">
            {error}
          </T>
        </Animated.View>
      ) : null}
    </View>
  )
}

/** The focus grid, the saved routines and "Clear workout". */
function WorkoutOptions({
  focuses,
  splitLabel,
  plans,
  busy,
  onFocus,
  onClear,
  routines,
  onRoutine,
}: {
  focuses: TrainingSplitFocus[]
  splitLabel: string
  plans: readonly Pick<PlannedWorkoutRow, "name">[]
  busy: boolean
  onFocus: (focus: TrainingSplitFocus) => void
  onClear: () => void
  routines: readonly PlanRoutine[]
  onRoutine: (routine: PlanRoutine) => void
}) {
  return (
    <View style={styles.group}>
      <View>
        <T v="hudSubsection" accessibilityRole="header">
          What are you hitting?
        </T>
        <T size={px(11)} c={mutedFg(0.6)} style={styles.splitLabel}>
          {splitLabel}
        </T>
      </View>
      <View style={styles.grid}>
        {focuses.map((focus, index) => {
          const active = plans.some((plan) => sameWorkoutName(plan.name, focus.label))
          // An odd one out at the end takes the whole row.
          const wide = focuses.length === 1 || (focuses.length % 2 === 1 && index === focuses.length - 1)
          return (
            <Press
              key={focus.id}
              disabled={busy}
              onPress={() => onFocus(focus)}
              accessibilityState={{ selected: active, disabled: busy }}
              feedback="light"
              style={[styles.focus, wide ? styles.whole : styles.half]}
            >
              {/* transition-colors: the picked option's wash eases in and out. */}
              <ColorLayer bg={active ? OPTION_ON : OPTION_OFF} style={styles.optionFace} />
              <T v="sm" w="semibold" c={active ? colors.primary : colors.foreground}>
                {focus.label}
              </T>
              <T size={px(11)} c={mutedFg(0.65)} style={styles.hint}>
                {focus.hint}
              </T>
            </Press>
          )
        })}
      </View>
      {routines.length > 0 ? (
        <View style={styles.routines}>
          <T v="hudSubsection" accessibilityRole="header">
            Your routines
          </T>
          <View style={styles.grid}>
            {routines.map((routine) => {
              const active = plans.some((plan) => sameWorkoutName(plan.name, routine.name))
              return (
                <Press
                  key={routine.id}
                  disabled={busy}
                  onPress={() => onRoutine(routine)}
                  accessibilityState={{ selected: active, disabled: busy }}
                  feedback="light"
                  style={[styles.routine, styles.half]}
                >
                  <ColorLayer bg={active ? OPTION_ON : OPTION_OFF} style={styles.optionFace} />
                  <T v="sm" w="semibold" c={active ? colors.primary : colors.foreground} numberOfLines={1}>
                    {routine.name}
                  </T>
                </Press>
              )
            })}
          </View>
        </View>
      ) : null}
      {plans.length > 0 ? (
        <Animated.View entering={enter.fade} style={styles.clear}>
          <Press disabled={busy} onPress={onClear} hitSlop={12} pressedOpacity={0.7}>
            <T size={px(11)} w="semibold" c={mutedFg(0.55)} style={styles.clearText}>
              CLEAR WORKOUT
            </T>
          </Press>
        </Animated.View>
      ) : null}
    </View>
  )
}

/**
 * Cardio half of a day plan: quick minute presets, a custom-minutes input and
 * a remove control. Picking the planned duration again unplans it.
 */
function CardioOptions({
  planned,
  busy,
  onPick,
}: {
  planned: PlannedCardioRow | null
  busy: boolean
  /** Minutes to plan, or `null` to remove the planned cardio. */
  onPick: (minutes: number | null) => void
}) {
  const [custom, setCustom] = useState("")
  const amount = Number(custom)
  // Empty input plans the default duration (only when nothing is planned yet, so the
  // add button never silently toggles a plan off); otherwise whole minutes in range.
  const emptyCustom = custom.trim() === ""
  const validCustom = emptyCustom
    ? planned == null
    : Number.isFinite(amount) && amount >= 1 && amount <= MAX_PLANNED_CARDIO_MINUTES
  const customPlanned = planned != null && !(PLANNED_CARDIO_PRESETS as readonly number[]).includes(planned.minutes)
  const submit = () => {
    if (!validCustom || busy) return
    onPick(emptyCustom ? DEFAULT_PLANNED_CARDIO_MINUTES : Math.round(amount))
    setCustom("")
  }

  return (
    <View style={styles.cardio}>
      <View style={styles.cardioHead}>
        <T v="hudSubsection" accessibilityRole="header">
          Cardio
        </T>
        <T size={px(11)} c={mutedFg(0.6)}>
          {planned ? `${planned.minutes} min planned` : "Separate from your lift"}
        </T>
      </View>
      <View style={styles.presets}>
        {PLANNED_CARDIO_PRESETS.map((minutes) => {
          const active = planned?.minutes === minutes
          const text = active ? CARDIO.text : colors.foreground
          return (
            <Press
              key={minutes}
              disabled={busy}
              onPress={() => onPick(minutes)}
              accessibilityState={{ selected: active, disabled: busy }}
              accessibilityLabel={
                active ? `Unplan ${minutes} minutes of cardio` : `Plan ${minutes} minutes of cardio`
              }
              feedback="light"
              style={styles.preset}
            >
              <ColorLayer bg={active ? PRESET_ON : OPTION_OFF} style={styles.optionFace} />
              <Activity size={sp(3.5)} color={text} strokeWidth={2} opacity={0.7} />
              <T v="sm" w="semibold" c={text} tabular numberOfLines={1}>
                {minutes} min
              </T>
            </Press>
          )
        })}
      </View>
      <View style={styles.customRow}>
        <View style={styles.inputWrap}>
          <ColorLayer bg={INPUT_BG} border={customPlanned ? INPUT_PLANNED : INPUT_BORDER} style={styles.inputFace} />
          <TextInput
            value={custom}
            onChangeText={(text) => setCustom(text.replace(/[^0-9]/g, ""))}
            onSubmitEditing={submit}
            keyboardType="number-pad"
            returnKeyType="done"
            maxLength={3}
            accessibilityLabel="Custom planned cardio minutes"
            placeholder={
              customPlanned && planned
                ? `${planned.minutes} min planned`
                : `Custom (default ${DEFAULT_PLANNED_CARDIO_MINUTES})`
            }
            placeholderTextColor={mutedFg(0.45)}
            selectionColor={CARDIO.fill}
            keyboardAppearance="dark"
            style={styles.input}
          />
          <T size={px(10)} c={colors.mutedForeground}>
            MIN
          </T>
        </View>
        <Press
          disabled={!validCustom || busy}
          onPress={submit}
          accessibilityLabel={
            emptyCustom ? `Plan cardio (${DEFAULT_PLANNED_CARDIO_MINUTES} minutes)` : "Plan custom cardio duration"
          }
          feedback="light"
          hitSlop={4}
          style={styles.add}
        >
          <Plus size={sp(4)} color={CARDIO.text} strokeWidth={2} />
        </Press>
      </View>
      {planned ? (
        <Animated.View entering={enter.fade} style={styles.clear}>
          <Press disabled={busy} onPress={() => onPick(null)} hitSlop={12} pressedOpacity={0.7} style={styles.remove}>
            <X size={sp(3)} color={mutedFg(0.55)} strokeWidth={2} />
            <T size={px(11)} w="semibold" c={mutedFg(0.55)} style={styles.clearText}>
              REMOVE CARDIO
            </T>
          </Press>
        </Animated.View>
      ) : null}
    </View>
  )
}

const OPTION_OFF = white(0.04)
const OPTION_ON = alpha(colors.primary, 0.15)
const PRESET_ON = alpha(CARDIO.fill, 0.15)
const INPUT_BG = "rgba(0, 0, 0, 0.15)"
const INPUT_BORDER = white(0.09)
const INPUT_PLANNED = alpha(CARDIO.fill, 0.3)

const styles = StyleSheet.create({
  planDay: { gap: sp(4) },
  group: { gap: sp(3) },
  splitLabel: { marginTop: sp(1) },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
  // Two columns with one gap between them.
  half: { flexBasis: "40%", flexGrow: 1, minWidth: 0 },
  whole: { flexBasis: "100%" },
  focus: {
    minHeight: sp(14),
    justifyContent: "center",
    borderRadius: round["2xl"],
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
  },
  hint: { marginTop: sp(0.5), lineHeight: px(11) * 1.375 },
  routines: { gap: sp(2) },
  routine: {
    minHeight: sp(11),
    justifyContent: "center",
    borderRadius: round["2xl"],
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
  },
  optionFace: { ...glassControl("#8c9aaa"), borderRadius: round["2xl"] },
  clear: { alignSelf: "flex-start" },
  clearText: { letterSpacing: px(11) * 0.1 },
  cardio: { gap: sp(2) },
  cardioHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(2) },
  presets: { flexDirection: "row", gap: sp(2) },
  preset: {
    flex: 1,
    minHeight: sp(11),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1),
    borderRadius: round["2xl"],
    paddingHorizontal: sp(1),
    paddingVertical: sp(2),
  },
  customRow: { flexDirection: "row", gap: sp(2) },
  inputWrap: {
    flex: 1,
    minWidth: 0,
    height: sp(10),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    borderRadius: round.xl,
    borderWidth: 1,
    borderColor: "transparent",
    paddingHorizontal: sp(3),
  },
  inputFace: { top: -1, left: -1, right: -1, bottom: -1, borderRadius: round.xl, borderWidth: 1 },
  input: {
    flex: 1,
    minWidth: 0,
    height: "100%",
    padding: 0,
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: rem(0.875),
    fontVariant: ["tabular-nums"],
  },
  add: {
    width: sp(10),
    height: sp(10),
    borderRadius: round.xl,
    alignItems: "center",
    justifyContent: "center",
    ...glassControl(CARDIO.fill, true),
  },
  remove: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: sp(1) },
  error: {
    borderRadius: round.xl,
    borderWidth: 1,
    borderColor: alpha(colors.destructive, 0.25),
    backgroundColor: alpha(colors.destructive, 0.06),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
  },
})
