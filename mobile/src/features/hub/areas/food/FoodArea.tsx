/**
 * Food in the hub feed. The header is the whole day at a glance in two short
 * lines beside the area's icon, no taller than the icon itself, so it never
 * pushes the feed down: the name, calories eaten and what is left on the
 * first; the day's protein, fat and carbs and the week's average on the
 * second. The day's timeline (Morning, Afternoon, Evening, each with its foods)
 * grows out underneath as it scrolls in, and stacks into a deck as it folds.
 * Tapping a block opens it (add when empty, edit otherwise), so logging lives
 * in the blocks and the header needs no + of its own.
 *
 * Port of src/components/hub/HubFoodSection.tsx with CaloriesFocusPanel.tsx
 * and `FoodLogPausedNote` from CaloriesExpandShell.tsx. Phone-only: the web
 * heads the area with three block tiles and repeats the day's macros over the
 * timeline; on a phone both are the timeline's own job, so the header carries
 * the macros and the tiles are gone. The macros are the day's amounts alone
 * (no "/180" targets: those are the timeline's), and the week's average is one
 * quiet figure ("Week avg 2,140 cal/day": Monday to yesterday, logged days
 * only, context that never feeds grades; none on a Monday or before anything
 * is logged).
 *
 * Motion: the calories eaten count to their new total after a log, and the
 * macro line grows in with the day's first food and settles to new totals.
 */
import { ArrowDown, ArrowUp, Check, Utensils } from "lucide-react-native"
import { useCallback, useState } from "react"
import { Platform, StyleSheet, View } from "react-native"

import {
  FALLBACK_CALORIE_GOAL_MODE,
  isCalorieGoalHit,
  parseCalorieGoalMode,
  type CalorieGoalMode,
} from "@/lib/calorie-goal-mode"
import { resolveMealSlot, type MealSlot } from "@/lib/calories/meal-slots"
import type { WeekCalorieAverage } from "@/lib/calories/week-average"
import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"
import { isVacationBlockingCalendarDay } from "@/lib/vacation-mode"

import { useLogSaved } from "~/data/query"
import { EditMealSheet, type EditingMeal } from "~/features/hub/areas/food/EditMealSheet"
import { FoodTimeline } from "~/features/hub/areas/food/FoodTimeline"
import { useFoodLog, type FoodLog, type SlotTotals } from "~/features/hub/areas/food/foodLog"
import { FOOD_COLOR, MacroRow, ROUND, Tx } from "~/features/hub/areas/food/parts"
import { useCountTo } from "~/features/hub/areas/water/motion"
import { useDashboard, type DashboardData } from "~/features/hub/data"
import { FeedAreaTitle, FeedIconTile, FeedSection } from "~/features/hub/feed/Feed"
import { useQuickLog } from "~/features/quicklog/QuickLog"
import { useUser } from "~/session/SessionContext"
import { useActiveDate } from "~/state/ActiveDate"
import { alpha, colors, mutedFg, px, rem, sp, ui } from "~/theme"
import { haptic } from "~/ui/haptics"
import { T } from "~/ui/Text"
/** iOS cannot present one sheet while another is still sliding away. */
const SHEET_HANDOVER_MS = Platform.OS === "ios" ? 500 : 60

export function FoodArea() {
  const { data } = useDashboard()
  const { activeDate } = useActiveDate()
  const user = useUser()
  const { openQuickLog } = useQuickLog()
  const logSaved = useLogSaved()
  const log = useFoodLog()

  const consumed = data.calories.todayValue
  // Counts to the new total after a log instead of jumping (phone-only).
  const countedCalories = useCountTo(Math.round(consumed))
  const shownCalories = Math.round(countedCalories)
  const target = data.calories.goal ?? TRACKING_TARGET_DEFAULTS.calories
  const mode = parseCalorieGoalMode(data.calories.mode) ?? FALLBACK_CALORIE_GOAL_MODE
  const vacationBlocked = isVacationBlockingCalendarDay(user.vacationResumeDate, activeDate)
  // The dashboard's week so far (Monday → yesterday, logged days); context only, never grades.
  const calorieSummary: DashboardData["calories"] & { weekAvg?: WeekCalorieAverage | null } = data.calories
  const weekAverage = calorieSummary.weekAvg ?? null

  // The block being edited. It stays set while the sheet slides away; the
  // session remounts the sheet so each opening starts from that block's foods.
  const [editing, setEditing] = useState<{ meal: EditingMeal; session: number } | null>(null)
  const [editOpen, setEditOpen] = useState(false)

  const addFood = useCallback((slot: MealSlot) => openQuickLog("calories", { mealSlot: slot }), [openQuickLog])

  const { entries: dayEntries } = log
  const editBlock = useCallback(
    (slot: MealSlot) => {
      // Newest first, the order the log arrives in, as the web composer lists them.
      const entries = dayEntries.filter((entry) => resolveMealSlot(entry) === slot)
      if (entries.length === 0) {
        addFood(slot)
        return
      }
      setEditing((current) => ({ meal: { mealSlot: slot, entries }, session: (current?.session ?? 0) + 1 }))
      setEditOpen(true)
    },
    [dayEntries, addFood],
  )

  const ready = log.status === "ready"
  const foods = log.entries.length
  // The day's macros, once a food with them is in.
  const macros = ready && foods > 0 && log.dayTotals.hasMacros

  return (
    <FeedSection
      label="Food"
      accent={FOOD_COLOR}
      deck
      detail={
        vacationBlocked ? (
          <FoodLogPausedNote />
        ) : (
          <FoodDetail log={log} target={target} onAdd={addFood} onEditBlock={editBlock} />
        )
      }
    >
      <FoodHeader
        vacation={vacationBlocked}
        calories={shownCalories}
        status={compactCalorieStatus(consumed, target, mode)}
        totals={macros ? log.dayTotals : null}
        weekAverage={weekAverage}
      />

      {editing ? (
        <EditMealSheet
          key={editing.session}
          open={editOpen}
          meal={editing.meal}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            setEditOpen(false)
            haptic("success")
            void logSaved()
          }}
          onAddFood={() => {
            setEditOpen(false)
            void logSaved()
            setTimeout(() => addFood(editing.meal.mealSlot), SHEET_HANDOVER_MS)
          }}
        />
      ) : null}
    </FeedSection>
  )
}

/**
 * The area's header: the icon tile, and beside it two lines that together are
 * no taller than the tile. First the name, the calories eaten and, at the end,
 * what is left; then the day's macros (once a food with them is in; they
 * settle in and to new totals) and the week's average, both small.
 */
function FoodHeader({
  vacation,
  calories,
  status,
  totals,
  weekAverage,
}: {
  vacation: boolean
  calories: number
  status: CalorieStatus
  totals: SlotTotals | null
  weekAverage: WeekCalorieAverage | null
}) {
  const second = vacation || totals != null || weekAverage != null
  return (
    <View style={styles.header}>
      <FeedIconTile icon={Utensils} color={FOOD_COLOR} />
      <View style={styles.headerText}>
        <View style={styles.headerTop}>
          <FeedAreaTitle color={FOOD_COLOR}>Food</FeedAreaTitle>
          {vacation ? null : (
            <>
              <View style={styles.eaten} accessible accessibilityLabel={`${calories.toLocaleString()} calories eaten`}>
                <T v="lg" w="semibold" tabular style={styles.eatenNumber}>
                  {calories > 0 ? calories.toLocaleString() : "0"}
                </T>
                <T v="xs" c={colors.mutedForeground}>
                  cal
                </T>
              </View>
              <CalorieStatusMark status={status} />
            </>
          )}
        </View>
        {second ? (
          <View style={styles.headerSub}>
            {vacation ? (
              <Tx size={px(10)} c={mutedFg(0.7)} numberOfLines={1}>
                Vacation mode — food tracking paused
              </Tx>
            ) : (
              <>
                {totals ? <MacroRow totals={totals} calories={false} style={styles.macros} /> : null}
                {weekAverage ? <WeekAverage average={weekAverage} /> : null}
              </>
            )}
          </View>
        ) : null}
      </View>
    </View>
  )
}

/** This week's average, one quiet figure: "Week avg 2,140 cal/day". */
function WeekAverage({ average }: { average: WeekCalorieAverage }) {
  return (
    <Tx
      size={px(10)}
      c={mutedFg(0.62)}
      tabular
      numberOfLines={1}
      style={styles.weekAverage}
      accessibilityLabel={`This week, average ${average.average.toLocaleString()} calories a day`}
    >
      Week avg {average.average.toLocaleString()} cal/day
    </Tx>
  )
}

type CalorieStatus = { amount: number | null; label: string; dir: "up" | "down" | "hit"; color: string }

/** An arrow (above or below the target, or a tick on it), the amount and its word, in the status's colour. */
function CalorieStatusMark({ status }: { status: CalorieStatus }) {
  const Icon = status.dir === "up" ? ArrowUp : status.dir === "down" ? ArrowDown : Check
  const amount = status.amount != null ? status.amount.toLocaleString() : null
  return (
    <View style={styles.status} accessible accessibilityLabel={amount ? `${amount} ${status.label}` : status.label}>
      <View style={styles.statusIcon}>
        <Icon size={STATUS_ICON} color={status.color} strokeWidth={2.75} />
      </View>
      {amount ? (
        <Tx size={rem(0.8125)} w="semibold" c={status.color} tabular>
          {amount}
        </Tx>
      ) : null}
      <Tx size={px(10)} w="bold" c={alpha(status.color, 0.85)}>
        {status.label}
      </Tx>
    </View>
  )
}

const STATUS_ICON = rem(0.6875)

/**
 * The web's day status line (calorieDayStatusLine), cut down to fit the
 * header's one line: "1,620 left", "520 over", "830 to go", "on target".
 * Green when the day is where the goal wants it, red past a cut's target,
 * amber while a bulk still has a way to go.
 */
function compactCalorieStatus(consumed: number, target: number, mode: CalorieGoalMode): CalorieStatus {
  const over = Math.max(0, Math.round(consumed - target))
  const left = Math.max(0, Math.round(target - consumed))
  if (mode === "bulk") {
    if (consumed >= target) {
      return over > 0
        ? { amount: over, label: "over", dir: "up", color: colors.positive }
        : { amount: null, label: "target hit", dir: "hit", color: colors.positive }
    }
    return { amount: left, label: "to go", dir: "down", color: colors.amber }
  }
  if (mode === "maintain" && isCalorieGoalHit(consumed, target, mode)) {
    return { amount: null, label: "on target", dir: "hit", color: colors.positive }
  }
  return over > 0
    ? { amount: over, label: "over", dir: "up", color: colors.negative }
    : { amount: left, label: "left", dir: "down", color: colors.positive }
}

/* ── Detail: the day's timeline ─────────────────────────────────────── */

function FoodDetail({
  log,
  target,
  onAdd,
  onEditBlock,
}: {
  log: FoodLog
  target: number
  onAdd: (slot: MealSlot) => void
  onEditBlock: (slot: MealSlot) => void
}) {
  return (
    <View style={styles.detail} accessibilityLabel="Food timeline">
      <FoodTimeline
        groups={log.groups}
        target={target}
        status={log.status}
        currentSlot={log.currentSlot}
        suggestions={log.suggestions}
        quickAddPendingId={log.quickAddPendingId}
        onAdd={onAdd}
        onEditBlock={onEditBlock}
        onQuickAdd={(slot, food) => void log.onQuickAdd(slot, food)}
        onRetry={log.onRetry}
      />
    </View>
  )
}

/** Shown instead of the timeline while vacation mode pauses food tracking. */
function FoodLogPausedNote() {
  return (
    <View style={styles.paused}>
      <View>
        <T v="hudSubsection">Calories</T>
        <T v="hudCaption" c={mutedFg(0.7)} style={[styles.plainCaption, styles.pausedCaption]}>
          Vacation mode — intake tracking paused.
        </T>
      </View>
      <View style={styles.pausedBox}>
        <Tx size={px(12)} c="rgba(254, 243, 199, 0.9)" style={styles.pausedText}>
          Food logging is paused until vacation ends.
        </Tx>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  // The feed's header block (FeedSectionHeader): the icon and the text level with its middle.
  header: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingHorizontal: sp(1), paddingVertical: sp(1) },
  headerText: { flex: 1, minWidth: 0 },
  headerTop: { flexDirection: "row", alignItems: "baseline", gap: sp(2.5) },
  // Pulled up to the line above, so the two lines sit inside the icon's height.
  headerSub: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: sp(3), marginTop: -sp(0.5) },
  macros: { columnGap: sp(2.5) },
  eaten: { flexDirection: "row", alignItems: "baseline", gap: sp(1) },
  eatenNumber: { lineHeight: rem(1.5), letterSpacing: rem(1.125) * -0.025 },
  // At the end of the first line.
  status: { marginLeft: "auto", flexShrink: 0, flexDirection: "row", alignItems: "baseline", gap: sp(1) },
  // A shape has no baseline, so it sits on the text's: nudged down to centre on the figures.
  statusIcon: { transform: [{ translateY: ui(1.5) }] },
  weekAverage: { marginLeft: "auto", flexShrink: 1 },

  detail: { paddingHorizontal: sp(0.5) },
  plainCaption: { letterSpacing: 0 },

  paused: { gap: sp(3), paddingHorizontal: sp(0.5) },
  pausedCaption: { marginTop: sp(1) },
  pausedBox: {
    borderRadius: ROUND.xl,
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.2)",
    backgroundColor: "rgba(245, 158, 11, 0.05)",
    paddingHorizontal: sp(3),
    paddingVertical: sp(3),
  },
  pausedText: { lineHeight: px(12) * 1.625 },
})
