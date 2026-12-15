/**
 * The weekly planning wizard's steps: plan setup's first week (onboarding's StepWeek). On the
 * hub a day is planned in place instead (DayPlanner, which shares the choices here). Three steps, each on the same week widget (a disc
 * per day of the week or the rotation):
 *
 *   1. Lifts: tap a day, then pick what you're doing (one of your routines, or a split day).
 *      Tap another day, pick again, until the week looks right. "Repeat every week" saves it
 *      as the repeating one: each new week is filled in from it and the hub stops asking.
 *   2. Cardio: tap a day, pick the minutes (and, on a lifting day, before or after the lift).
 *   3. Review, then save.
 *
 * Colour stays where it means something: lime marks a lift, blue marks cardio; headings, cards
 * and text are the app's neutrals. All the editing is the pure draft in @/lib/week-plan-draft;
 * this file only draws it.
 */
import { format } from "date-fns"
import { CalendarCheck, Check, Dumbbell, HeartPulse, Repeat, type LucideIcon } from "lucide-react-native"
import { useState, type ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { useAnimatedStyle } from "react-native-reanimated"

import { PLANNED_CARDIO_PRESETS } from "@/lib/cardio-plan"
import {
  cardioPlanText,
  type CardioPlacement,
  type WeekPlanDay,
  type WeekPlanResponse,
  type WeekPlanSlot,
} from "@/lib/week-plan"
import {
  draftCount,
  draftToSave,
  initialDraft,
  isEditable,
  isOption,
  planOptions,
  restDay,
  setDayCardio,
  setDayWorkout,
  setRepeat,
  type PlanDraft,
  type PlanOption,
} from "@/lib/week-plan-draft"

import { ApiError } from "~/api/client"
import { apiSend } from "~/data/query"
import { AreaProvider, AreaSegmented, CardHeading, IconTile, Reading, Tick, rise, useArea } from "~/features/onboarding/parts"
import { LIME } from "~/features/hub/areas/training/palette"
import { Toggle } from "~/features/settings/parts"
import { parseDayKey } from "~/state/ActiveDate"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, tint, wash, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { ease, easeOut, enter, useTimedValue } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/** Cardio's colour in the planner: blue, so it never reads as a lift. */
export const CARDIO_BLUE = "#60a5fa"

export const PLANNER_STEPS = ["days", "cardio", "review"] as const
export type PlannerStep = (typeof PLANNER_STEPS)[number]

/** Each step's name on the rail, its icon and its colour. */
export const PLANNER_STEP_INFO: Record<PlannerStep, { title: string; icon: LucideIcon; color: string }> = {
  days: { title: "Lifts", icon: Dumbbell, color: LIME },
  cardio: { title: "Cardio", icon: HeartPulse, color: CARDIO_BLUE },
  review: { title: "Review", icon: CalendarCheck, color: LIME },
}

export type WeekPlanner = NonNullable<ReturnType<typeof useWeekPlanner>>

type PlannerState = { key: string | null; draft: PlanDraft | null; step: number }

/**
 * The wizard's state: the draft (started from `data`, and started over when another period, a
 * new day or a new `session` comes), the step, and the save. A refetch of the same week keeps
 * the edits. Null until `data` is in. `onSaved` gets the week as the server now has it.
 */
export function useWeekPlanner(
  data: WeekPlanResponse | undefined,
  onSaved: (saved: WeekPlanResponse) => void,
  session: string | number = 0,
  /** Onboarding starts with "Repeat every week" on. */
  { repeat }: { repeat?: boolean } = {},
) {
  const key = data ? `${session}:${data.period.startDate}:${data.today}` : null
  const start = (week: WeekPlanResponse) => {
    const draft = initialDraft(week)
    return repeat ? setRepeat(draft, true) : draft
  }
  const [state, setState] = useState<PlannerState>(() => ({ key, draft: data ? start(data) : null, step: 0 }))
  const fresh = data != null && state.key !== key
  if (fresh) setState({ key, draft: start(data), step: 0 })
  const draft = fresh ? start(data) : state.draft
  const step = fresh ? 0 : state.step
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  if (!data || !draft) return null
  const week = data
  const plan = draft

  const edit = (change: (draft: PlanDraft) => PlanDraft) => {
    setError("")
    setState((current) => (current.draft ? { ...current, draft: change(current.draft) } : current))
  }
  const goTo = (next: number) => {
    setError("")
    setState((current) => ({ ...current, step: Math.max(0, Math.min(PLANNER_STEPS.length - 1, next)) }))
  }

  async function save() {
    if (saving) return
    setSaving(true)
    setError("")
    try {
      const saved = await apiSend<WeekPlanResponse>("PUT", "/api/week-plan", draftToSave(week, plan))
      haptic("success")
      onSaved(saved)
    } catch (saveError) {
      haptic("error")
      setError(saveError instanceof ApiError || saveError instanceof Error ? saveError.message : "Couldn’t save your week.")
    } finally {
      setSaving(false)
    }
  }

  return {
    data: week,
    draft: plan,
    step: PLANNER_STEPS[step]!,
    stepIndex: step,
    last: step === PLANNER_STEPS.length - 1,
    saving,
    error,
    edit,
    next: () => goTo(step + 1),
    back: () => goTo(step - 1),
    save,
  }
}

/** The big button: on to the next step by name, then the save. */
export function plannerAction(planner: WeekPlanner): { label: string; onPress: () => void; last: boolean } {
  const noun = periodNoun(planner.data)
  if (planner.last) {
    return {
      label: planner.saving ? "Saving…" : planner.draft.repeat ? `Plan every ${noun}` : `Plan my ${noun}`,
      onPress: () => void planner.save(),
      last: true,
    }
  }
  const next = PLANNER_STEPS[planner.stepIndex + 1]!
  return { label: `Next: ${PLANNER_STEP_INFO[next].title}`, onPress: planner.next, last: false }
}

/** "week" or "rotation". */
export function periodNoun(data: Pick<WeekPlanResponse, "period">): string {
  return data.period.mode === "rotation" ? "rotation" : "week"
}

/** "Dec 14 – 20", or "Dec 28 – Jan 3" across a month. */
export function shortRange(startKey: string, endKey: string): string {
  const start = parseDayKey(startKey)
  const end = parseDayKey(endKey)
  return start.getMonth() === end.getMonth()
    ? `${format(start, "MMM d")} – ${format(end, "d")}`
    : `${format(start, "MMM d")} – ${format(end, "MMM d")}`
}

/* ── The steps ──────────────────────────────────────────────────────────── */

/** One step of the planner, heading and all, in its own colour. `step` draws another than the current (a pane on its way out). */
export function PlannerStepView({ planner, step = planner.step }: { planner: WeekPlanner; step?: PlannerStep }) {
  return (
    <AreaProvider step="week" color={PLANNER_STEP_INFO[step].color}>
      <View style={styles.step}>
        {step === "days" && <LiftsStep planner={planner} />}
        {step === "cardio" && <CardioStep planner={planner} />}
        {step === "review" && <ReviewStep planner={planner} />}
        {planner.error && step === planner.step ? (
          <Animated.View entering={enter.fade} style={styles.error}>
            <T v="xs" c={colors.destructive} accessibilityRole="alert">
              {planner.error}
            </T>
          </Animated.View>
        ) : null}
      </View>
    </AreaProvider>
  )
}

/** The current step, settling in afresh each time the step changes (onboarding's first week). */
export function PlannerBody({ planner }: { planner: WeekPlanner }) {
  return (
    <View key={planner.step}>
      <PlannerStepView planner={planner} />
    </View>
  )
}

/** A step's head: its icon in a tile, the question in plain white, a line under it. */
function PlanHeading({ icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <View style={styles.heading}>
      <Animated.View entering={rise(0)} style={styles.headingRow}>
        <IconTile icon={icon} size={sp(10)} />
        <T size={rem(1.25)} w="semibold" style={styles.title} accessibilityRole="header">
          {title}
        </T>
      </Animated.View>
      {children ? (
        <Animated.View entering={rise(1)}>
          <T size={px(13)} c={colors.mutedForeground} style={styles.lead}>
            {children}
          </T>
        </Animated.View>
      ) : null}
    </View>
  )
}

/**
 * Which day's picker is open: tapping a day opens it, tapping it again closes it. Keeps the
 * last day drawn while the picker folds away.
 */
function usePicking() {
  const [picking, setPicking] = useState<number | null>(null)
  const [shown, setShown] = useState<number | null>(null)
  if (picking != null && picking !== shown) setShown(picking)
  return {
    picking,
    shown,
    tap: (index: number) => {
      setPicking((current) => (current === index ? null : index))
    },
    close: () => setPicking(null),
  }
}

/** "today", "on Thursday" or, on a rotation, "on N2 (Thu)". */
function dayPhrase(day: WeekPlanDay): string {
  if (day.today) return "today"
  const weekday = format(parseDayKey(day.date), "EEEE")
  return /^[DNO]\d+$/.test(day.label) ? `on ${day.label} (${weekday.slice(0, 3)})` : `on ${weekday}`
}

const slotNames = (slot: WeekPlanSlot | undefined) => (slot?.workouts ?? []).map((workout) => workout.name).join(" + ")

/* Lifts ────────────────────────────────────────────────────────────────── */

function LiftsStep({ planner }: { planner: WeekPlanner }) {
  const { data, draft, edit } = planner
  const noun = periodNoun(data)
  const count = draftCount(data, draft)
  const pick = usePicking()
  const options = planOptions(data)
  const shownDay = pick.shown != null ? data.days[pick.shown] : undefined
  const countLine =
    count.workouts === count.goal
      ? `Right on your goal of ${count.goal}.`
      : count.workouts < count.goal
        ? `${count.goal - count.workouts} to go for your goal of ${count.goal}.`
        : `${count.workouts - count.goal} over your goal of ${count.goal}. Fine by us.`
  return (
    <>
      <PlanHeading icon={PLANNER_STEP_INFO.days.icon} title="What are you training?">
        Tap a day, then pick what you’re doing. Tap another day and pick again until it looks right.
      </PlanHeading>

      <Animated.View entering={rise(2)} style={styles.card} accessibilityLiveRegion="polite">
        <CardHeading title={shortRange(data.period.startDate, data.period.endDate)}>
          <Tick value={count.workouts}>
            <T size={px(11)} w="semibold" tabular>
              {count.workouts}
            </T>
          </Tick>
          <Reading> / {count.goal} workouts</Reading>
        </CardHeading>

        <WeekDiscs
          data={data}
          draft={draft}
          picking={pick.picking}
          onTap={pick.tap}
          lit={(slot) => (slot?.workouts.length ?? 0) > 0}
          caption={(slot, day) => slotNames(slot) || (day.done.workouts.length > 0 ? "Done" : "Rest")}
          describe={(slot) => slotNames(slot) || "rest"}
        />

        <Collapse open={pick.picking != null}>
          {shownDay && pick.shown != null ? (
            <Animated.View key={shownDay.date} entering={enter.fade} style={styles.picker}>
              <T v="sm" w="semibold">
                What are you doing {dayPhrase(shownDay)}?
              </T>
              <LiftChoices
                options={options}
                slot={draft.slots[pick.shown]}
                onPick={(option) => {
                  const index = pick.shown!
                  edit((current) => setDayWorkout(current, index, option))
                  pick.close()
                }}
                onRest={() => {
                  const index = pick.shown!
                  edit((current) => restDay(current, index))
                  pick.close()
                }}
              />
            </Animated.View>
          ) : null}
        </Collapse>

        <GoalBars goal={count.goal} count={count.workouts} />
        <T v="xs" c={colors.mutedForeground} style={styles.note}>
          {countLine}
        </T>
      </Animated.View>

      <Animated.View entering={rise(3)}>
        <RepeatCard
          on={draft.repeat}
          noun={noun}
          past={data.days.some((day) => day.past)}
          onChange={(on) => edit((current) => setRepeat(current, on))}
        />
      </Animated.View>
    </>
  )
}

/** Your routines first, then your split's days, then Rest. */
export function LiftChoices({
  options,
  slot,
  onPick,
  onRest,
}: {
  options: PlanOption[]
  slot: WeekPlanSlot | undefined
  onPick: (option: PlanOption) => void
  onRest: () => void
}) {
  const routines = options.filter((option) => option.templateId != null)
  const split = options.filter((option) => option.templateId == null)
  const picked = (option: PlanOption) => (slot?.workouts ?? []).some((workout) => isOption(workout, option))
  const resting = (slot?.workouts.length ?? 0) === 0
  return (
    <View style={styles.choiceGroups}>
      {routines.length > 0 ? (
        <View style={styles.choiceGroup}>
          <T v="hudMicro">Your routines</T>
          <View style={styles.options}>
            {routines.map((option) => (
              <OptionPill key={option.key} label={option.name} selected={picked(option)} onPress={() => onPick(option)} />
            ))}
          </View>
        </View>
      ) : null}
      {split.length > 0 ? (
        <View style={styles.choiceGroup}>
          <T v="hudMicro">{routines.length > 0 ? "Or a split day" : "Your split"}</T>
          <View style={styles.options}>
            {split.map((option) => (
              <OptionPill key={option.key} label={option.name} selected={picked(option)} onPress={() => onPick(option)} />
            ))}
          </View>
        </View>
      ) : null}
      <View style={styles.options}>
        <OptionPill label="Rest day" quiet selected={resting} onPress={onRest} />
      </View>
    </View>
  )
}

/* Cardio ───────────────────────────────────────────────────────────────── */

export const PLACEMENTS: { value: CardioPlacement; label: string }[] = [
  { value: "before", label: "Before lift" },
  { value: "after", label: "After lift" },
  { value: "separate", label: "Own session" },
]

function CardioStep({ planner }: { planner: WeekPlanner }) {
  const { data, draft, edit } = planner
  const pick = usePicking()
  const total = draft.slots.reduce(
    (sum, slot, index) => sum + (data.days[index] && isEditable(draft, data.days[index]) ? (slot.cardio?.minutes ?? 0) : 0),
    0,
  )
  const shownDay = pick.shown != null ? data.days[pick.shown] : undefined
  const slot = pick.shown != null ? draft.slots[pick.shown] : undefined
  const lifting = (slot?.workouts.length ?? 0) > 0
  const cardio = slot?.cardio ?? null
  const custom = cardio != null && !(PLANNED_CARDIO_PRESETS as readonly number[]).includes(cardio.minutes)
  const minuteOptions = [
    { value: 0, label: "None" },
    ...PLANNED_CARDIO_PRESETS.map((minutes) => ({ value: minutes, label: `${minutes}`, sub: "min", accessibilityLabel: `${minutes} minutes` })),
    ...(custom ? [{ value: cardio.minutes, label: `${cardio.minutes}`, sub: "min", accessibilityLabel: `${cardio.minutes} minutes` }] : []),
  ]
  return (
    <>
      <PlanHeading icon={PLANNER_STEP_INFO.cardio.icon} title="Any cardio?">
        Optional. Tap a day and pick how long. On a lifting day, say if it comes before or after the lift.
      </PlanHeading>

      <Animated.View entering={rise(2)} style={styles.card}>
        <CardHeading title={shortRange(data.period.startDate, data.period.endDate)}>
          <Tick value={total}>
            <T size={px(11)} w="semibold" tabular>
              {total}
            </T>
          </Tick>
          <Reading> min planned</Reading>
        </CardHeading>

        <WeekDiscs
          data={data}
          draft={draft}
          picking={pick.picking}
          onTap={pick.tap}
          lit={(daySlot) => daySlot?.cardio != null}
          caption={(daySlot) => (daySlot?.cardio ? `${daySlot.cardio.minutes} min` : slotNames(daySlot) || "—")}
          describe={(daySlot) => (daySlot?.cardio ? cardioPlanText(daySlot.cardio.minutes, daySlot.cardio.placement) : "no cardio")}
        />

        <Collapse open={pick.picking != null}>
          {shownDay && pick.shown != null ? (
            <Animated.View key={shownDay.date} entering={enter.fade} style={styles.picker}>
              <T v="sm" w="semibold">
                Cardio {dayPhrase(shownDay)}?
                {lifting ? (
                  <T v="sm" c={colors.mutedForeground}>
                    {" "}
                    ({slotNames(slot)} day)
                  </T>
                ) : null}
              </T>
              <AreaSegmented
                label={`Cardio ${dayPhrase(shownDay)}`}
                value={cardio?.minutes ?? 0}
                onChange={(minutes) => {
                  const index = pick.shown!
                  edit((current) =>
                    minutes === 0
                      ? setDayCardio(current, index, null, null)
                      : setDayCardio(current, index, minutes, cardio?.placement ?? (lifting ? "after" : "separate")),
                  )
                }}
                options={minuteOptions}
              />
              <Collapse open={cardio != null && lifting}>
                <View style={styles.placement}>
                  <AreaSegmented
                    label="When the cardio happens"
                    value={cardio?.placement ?? "separate"}
                    onChange={(placement) => {
                      const index = pick.shown!
                      if (cardio) edit((current) => setDayCardio(current, index, cardio.minutes, placement))
                    }}
                    options={PLACEMENTS}
                  />
                </View>
              </Collapse>
            </Animated.View>
          ) : null}
        </Collapse>
      </Animated.View>
    </>
  )
}

/* Review ───────────────────────────────────────────────────────────────── */

function ReviewStep({ planner }: { planner: WeekPlanner }) {
  const { data, draft } = planner
  const noun = periodNoun(data)
  const count = draftCount(data, draft)
  const status =
    count.workouts === count.goal
      ? "on goal"
      : count.workouts < count.goal
        ? `${count.goal - count.workouts} to go`
        : `${count.workouts - count.goal} over goal`
  return (
    <>
      <PlanHeading icon={PLANNER_STEP_INFO.review.icon} title={`Your ${noun}, planned`}>
        {draft.repeat
          ? `It repeats: each new ${noun} is filled in from this one and the hub stops asking.`
          : `Just this ${noun}; the hub asks again next ${noun}.`}{" "}
        Plans never cost you a grade. A missed day only asks where it should go.
      </PlanHeading>

      <Animated.View entering={rise(2)} style={styles.card}>
        <CardHeading title={shortRange(data.period.startDate, data.period.endDate)}>
          <T size={px(11)} w="semibold" tabular>
            {count.workouts}
          </T>
          <Reading>
            {" "}
            / {count.goal} workouts · {status}
            {draft.repeat ? ` · every ${noun}` : ""}
          </Reading>
        </CardHeading>
        <View style={styles.timeline}>
          {data.days.map((day, index) => (
            <TimelineRow
              key={day.date}
              day={day}
              slot={draft.slots[index]}
              repeat={draft.repeat}
              index={index}
              last={index === data.days.length - 1}
            />
          ))}
        </View>
      </Animated.View>
    </>
  )
}

type RowKind = "lift" | "cardio" | "done" | "rest"

/** One day on the review's line: the day, a node (lime for a lift, blue for cardio), what's on. */
function TimelineRow({
  day,
  slot,
  repeat,
  index,
  last,
}: {
  day: WeekPlanDay
  slot: WeekPlanSlot | undefined
  repeat: boolean
  index: number
  last: boolean
}) {
  const lifts = slotNames(slot)
  const cardio = slot?.cardio ? cardioPlanText(slot.cardio.minutes, slot.cardio.placement) : ""
  // A day gone by shows what happened, unless it's only shaping the repeat.
  const gone = day.past && !repeat
  const done = day.done.workouts.join(" + ")
  const kind: RowKind = gone ? (done ? "done" : "rest") : lifts ? "lift" : cardio ? "cardio" : "rest"
  // A plan gone by without a workout reads quietly: the bell is where it gets sorted.
  const title = gone ? done || lifts || "Rest" : lifts || (cardio ? "Cardio" : "Rest")
  const detail = gone ? (done ? "Done" : lifts ? "Didn’t happen" : "") : lifts ? cardio : slot?.cardio ? `${slot.cardio.minutes} min` : ""
  const node =
    kind === "lift"
      ? { backgroundColor: LIME, boxShadow: `0 0 8px ${wash(LIME, 40)}` }
      : kind === "done"
        ? { backgroundColor: wash(LIME, 45) }
        : kind === "cardio"
          ? { backgroundColor: CARDIO_BLUE, boxShadow: `0 0 8px ${wash(CARDIO_BLUE, 40)}` }
          : { width: sp(2.5), height: sp(2.5), borderWidth: 1, borderColor: white(0.18), backgroundColor: colors.background }
  return (
    <Animated.View
      entering={rise(3 + index)}
      style={styles.row}
      accessible
      accessibilityLabel={`${format(parseDayKey(day.date), "EEEE")}${day.today ? ", today" : ""}: ${title}${detail ? `, ${detail}` : ""}`}
    >
      <View style={styles.rowDay}>
        <T size={px(11)} w="semibold" c={day.today ? colors.primary : kind === "rest" ? mutedFg(0.6) : fg(0.9)}>
          {day.label}
        </T>
        <T size={px(10)} c={mutedFg(0.5)} tabular>
          {day.today ? "Today" : format(parseDayKey(day.date), "MMM d")}
        </T>
      </View>
      <View style={styles.rail}>
        {!last ? <View style={styles.railLine} /> : null}
        <View style={styles.nodeSlot}>
          <View style={[styles.node, node]} />
        </View>
      </View>
      <View style={styles.rowText}>
        <T v="sm" w={kind === "rest" ? "regular" : "semibold"} c={kind === "rest" ? mutedFg(0.55) : fg(0.92)} numberOfLines={2}>
          {title}
        </T>
        {detail ? (
          <T size={px(11)} c={cardio && !gone ? tint(CARDIO_BLUE, 40) : mutedFg(0.7)} style={styles.rowDetail}>
            {detail}
          </T>
        ) : null}
      </View>
    </Animated.View>
  )
}

/* The week widget ──────────────────────────────────────────────────────── */

/**
 * The period as a row of discs (two even rows for an eight-day rotation): the date on each, lit
 * in the step's colour where `lit` says, ringed while its picker is open, a caption under it.
 */
function WeekDiscs({
  data,
  draft,
  picking,
  onTap,
  lit,
  caption,
  describe,
}: {
  data: WeekPlanResponse
  draft: PlanDraft
  picking: number | null
  onTap: (index: number) => void
  lit: (slot: WeekPlanSlot | undefined) => boolean
  caption: (slot: WeekPlanSlot | undefined, day: WeekPlanDay) => string
  describe: (slot: WeekPlanSlot | undefined) => string
}) {
  return (
    <View style={styles.discGrid}>
      {dayRows(data.days.length).map((row) => (
        <View key={row[0]} style={styles.discRow}>
          {row.map((index) => {
            const day = data.days[index]
            if (!day) return <View key={`gap${index}`} style={styles.discSlot} />
            const slot = draft.slots[index]
            return (
              <DayDisc
                key={day.date}
                day={day}
                lit={lit(slot)}
                picking={picking === index}
                caption={caption(slot, day)}
                description={describe(slot)}
                editable={isEditable(draft, day)}
                onPress={() => onTap(index)}
              />
            )
          })}
        </View>
      ))}
    </View>
  )
}

/**
 * The days' indexes in even rows of at most seven (a week is one row; an eight-day rotation two
 * of four). A short last row is padded with indexes past the end, drawn as empty space.
 */
function dayRows(count: number): number[][] {
  const rows = Math.max(1, Math.ceil(count / 7))
  const per = Math.ceil(count / rows)
  return Array.from({ length: rows }, (_, row) => Array.from({ length: per }, (_, at) => row * per + at))
}

function DayDisc({
  day,
  lit,
  picking,
  caption,
  description,
  editable,
  onPress,
}: {
  day: WeekPlanDay
  lit: boolean
  picking: boolean
  caption: string
  description: string
  editable: boolean
  onPress: () => void
}) {
  const { color, ink } = useArea()
  const done = day.done.workouts.length > 0
  const date = parseDayKey(day.date)
  // A tapped day lights at once, before its picker is answered: the tap itself is the reward.
  const on = lit || picking
  const shown = useTimedValue(on ? 1 : 0, { duration: 320, easing: ease })
  const bloom = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ scale: 0.78 + shown.value * 0.22 }] }))
  const label = picking && !lit ? "Pick one" : caption
  return (
    <Press
      onPress={onPress}
      disabled={!editable}
      feedback="select"
      pressedScale={0.9}
      accessibilityRole="button"
      accessibilityState={{ disabled: !editable, expanded: picking }}
      accessibilityLabel={`${format(date, "EEEE, MMMM d")}${day.today ? ", today" : ""}${done ? `, trained ${day.done.workouts.join(" and ")}` : ""}, ${description}`}
      style={[styles.discSlot, !editable ? styles.locked : null]}
    >
      <T size={px(10)} w={day.today ? "bold" : "medium"} c={day.today ? colors.primary : mutedFg(0.7)} numberOfLines={1}>
        {day.label}
      </T>
      <View style={styles.disc}>
        <View style={[styles.discRing, day.today ? styles.discToday : null]}>
          <T size={px(13)} w="medium" c={mutedFg(0.85)} tabular>
            {format(date, "d")}
          </T>
        </View>
        <Animated.View
          style={[
            styles.discLit,
            {
              backgroundColor: color,
              backgroundImage: `linear-gradient(160deg, ${tint(color, 62)}, ${color})`,
              boxShadow: `0 0 14px ${wash(color, 40)}`,
            },
            bloom,
          ]}
        >
          <T size={px(13)} w="bold" c="#0b0d10" tabular>
            {format(date, "d")}
          </T>
        </Animated.View>
        {done ? (
          <Animated.View entering={enter.pop} style={[styles.doneMark, { borderColor: colors.background }]}>
            <Check size={sp(2.25)} color="#0b0d10" strokeWidth={3.4} />
          </Animated.View>
        ) : null}
      </View>
      <Tick value={label}>
        <T size={px(9)} w="semibold" c={on ? ink : mutedFg(0.45)} numberOfLines={1} style={styles.discCaption}>
          {label}
        </T>
      </Tick>
    </Press>
  )
}

/** One bar per workout the goal asks for, filled as the week fills; any past the goal in a lighter tint. */
function GoalBars({ goal, count }: { goal: number; count: number }) {
  const total = Math.max(goal, count, 1)
  return (
    <View style={styles.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: total }, (_, index) => (
        <GoalBar key={index} on={index < count} over={index >= goal} index={index} />
      ))}
    </View>
  )
}

function GoalBar({ on, over, index }: { on: boolean; over: boolean; index: number }) {
  const { color } = useArea()
  const fill = useTimedValue(on ? 1 : 0, { duration: 420 + index * 30, easing: easeOut })
  const grow = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value }] }))
  return (
    <View style={[styles.bar, over ? styles.barOver : null]}>
      <Animated.View style={[styles.barFill, { backgroundColor: over ? tint(color, 55) : color }, grow]} />
    </View>
  )
}

/** "Repeat every week", a card with a switch. */
function RepeatCard({
  on,
  noun,
  past,
  onChange,
}: {
  on: boolean
  noun: string
  /** Some of the period is behind us (it can still shape the repeat). */
  past: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <Press
      onPress={() => onChange(!on)}
      feedback="select"
      pressedScale={0.985}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`Repeat every ${noun}`}
      style={styles.repeat}
    >
      <IconTile icon={Repeat} size={sp(10)} quiet />
      <View style={styles.repeatText}>
        <T v="sm" w="semibold">
          Repeat every {noun}
        </T>
        <T v="xs" c={colors.mutedForeground} style={styles.note}>
          {on
            ? `Each new ${noun} is filled in from this one, and the hub stops asking.${past ? " Days already gone only shape the repeat." : ""}`
            : `Just this ${noun}. Turn on and every ${noun} plans itself.`}
        </T>
      </View>
      <Toggle value={on} onValueChange={onChange} label={`Repeat every ${noun}`} />
    </Press>
  )
}

export function OptionPill({
  label,
  selected,
  quiet = false,
  onPress,
}: {
  label: string
  selected: boolean
  quiet?: boolean
  onPress: () => void
}) {
  const { color, ink } = useArea()
  const on = quiet
    ? { borderColor: white(0.3), backgroundColor: white(0.08) }
    : { borderColor: wash(color, 55), backgroundColor: wash(color, 12) }
  return (
    <Press
      onPress={onPress}
      feedback="select"
      pressedScale={0.95}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={[styles.pill, selected ? on : null]}
    >
      <T size={px(13)} w="semibold" c={selected ? (quiet ? colors.foreground : ink) : fg(0.85)} numberOfLines={1}>
        {label}
      </T>
    </Press>
  )
}

const DISC = sp(9.5)
const NODE = sp(3)

const styles = StyleSheet.create({
  step: { gap: sp(3), paddingBottom: sp(6) },
  heading: { marginBottom: sp(2) },
  headingRow: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  title: { flex: 1, minWidth: 0, lineHeight: rem(1.25) * 1.2, letterSpacing: rem(1.25) * -0.015 },
  lead: { marginTop: sp(2.5), lineHeight: px(13) * 1.6 },
  note: { lineHeight: rem(0.75) * 1.5 },
  card: {
    gap: sp(3),
    padding: sp(3.5),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.03),
    boxShadow: `inset 0 1px 0 ${white(0.05)}`,
  },

  discGrid: { gap: sp(3) },
  discRow: { flexDirection: "row", gap: sp(1) },
  discSlot: { flex: 1, minWidth: 0, alignItems: "center", gap: sp(1.25) },
  locked: { opacity: 0.45 },
  disc: { width: DISC, height: DISC },
  discRing: {
    ...absoluteFill,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.025),
    alignItems: "center",
    justifyContent: "center",
  },
  discToday: { borderColor: alpha(colors.primary, 0.6), borderWidth: 1.5 },
  discLit: { ...absoluteFill, borderRadius: 9999, alignItems: "center", justifyContent: "center" },
  doneMark: {
    position: "absolute",
    top: -sp(0.75),
    right: -sp(0.75),
    width: sp(4),
    height: sp(4),
    borderRadius: 9999,
    borderWidth: 2,
    backgroundColor: "#e5ecaa",
    alignItems: "center",
    justifyContent: "center",
  },
  discCaption: { maxWidth: "100%", letterSpacing: px(9) * -0.02 },

  picker: { gap: sp(3), paddingTop: sp(3), borderTopWidth: 1, borderTopColor: white(0.07) },
  choiceGroups: { gap: sp(3) },
  choiceGroup: { gap: sp(1.5) },
  options: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
  pill: {
    minHeight: sp(10),
    maxWidth: "100%",
    justifyContent: "center",
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
    paddingHorizontal: sp(3.5),
  },
  placement: { paddingTop: sp(2) },

  bars: { flexDirection: "row", gap: sp(1) },
  bar: { flex: 1, height: rem(0.25), borderRadius: 999, overflow: "hidden", backgroundColor: white(0.08) },
  barOver: { backgroundColor: white(0.04) },
  barFill: { flex: 1, borderRadius: 999, transformOrigin: "left" },

  repeat: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.025),
    padding: sp(3.5),
  },
  repeatText: { flex: 1, minWidth: 0, gap: sp(1) },

  timeline: { marginTop: sp(1) },
  row: { flexDirection: "row", alignItems: "stretch", gap: sp(2.5), minHeight: sp(11) },
  rowDay: { width: sp(12), paddingTop: sp(0.25) },
  rail: { width: sp(3.5), alignItems: "center" },
  railLine: { position: "absolute", top: sp(2.5), bottom: -sp(2.5), width: 1, backgroundColor: white(0.09) },
  nodeSlot: { height: sp(5), justifyContent: "center", alignItems: "center" },
  node: { width: NODE, height: NODE, borderRadius: 9999 },
  rowText: { flex: 1, minWidth: 0, paddingTop: sp(0.25), paddingBottom: sp(2.5) },
  rowDetail: { marginTop: sp(0.5), lineHeight: px(11) * 1.4 },

  error: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(colors.destructive, 0.25),
    backgroundColor: alpha(colors.destructive, 0.06),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
  },
})
