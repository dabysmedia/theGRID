/**
 * Food in the hub feed. The header is the whole day at a glance: calories
 * eaten, how that sits against the target, and the day's protein, fat and
 * carbs. The day's timeline (Morning, Afternoon, Evening, each with its foods)
 * grows out underneath as it scrolls in, and stacks into a deck as it folds.
 * Tapping a block opens it (add when empty, edit otherwise); the + logs food.
 *
 * Port of src/components/hub/HubFoodSection.tsx with CaloriesFocusPanel.tsx
 * and `FoodLogPausedNote` from CaloriesExpandShell.tsx. Phone-only: the web
 * heads the area with three block tiles and repeats the day's macros over the
 * timeline; on a phone both are the timeline's own job, so the header carries
 * the macros and the tiles are gone.
 *
 * Motion: the calories eaten count to their new total after a log, and the
 * macro line grows in with the day's first food and settles to new totals.
 */
import { Plus, Utensils } from "lucide-react-native"
import { useCallback, useState } from "react"
import { Platform, StyleSheet, View, useWindowDimensions } from "react-native"

import {
  FALLBACK_CALORIE_GOAL_MODE,
  calorieDayStatusLine,
  parseCalorieGoalMode,
  type CalorieGoalMode,
} from "@/lib/calorie-goal-mode"
import { MEAL_SLOT_LABEL, resolveMealSlot, type MealSlot } from "@/lib/calories/meal-slots"
import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"
import { isVacationBlockingCalendarDay } from "@/lib/vacation-mode"

import { useLogSaved } from "~/data/query"
import { EditMealSheet, type EditingMeal } from "~/features/hub/areas/food/EditMealSheet"
import { FoodTimeline } from "~/features/hub/areas/food/FoodTimeline"
import { useFoodLog, type FoodLog } from "~/features/hub/areas/food/foodLog"
import { FOOD_COLOR, MacroRow, RED, ROUND, Tx } from "~/features/hub/areas/food/parts"
import { useCountTo } from "~/features/hub/areas/water/motion"
import { useDashboard } from "~/features/hub/data"
import { FeedSection, FeedSectionHeader } from "~/features/hub/feed/Feed"
import { useQuickLog } from "~/features/quicklog/QuickLog"
import { useUser } from "~/session/SessionContext"
import { useActiveDate } from "~/state/ActiveDate"
import { alpha, mutedFg, px, sp, ui } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"
/** iOS cannot present one sheet while another is still sliding away. */
const SHEET_HANDOVER_MS = Platform.OS === "ios" ? 500 : 60

export function FoodArea() {
  const { data } = useDashboard()
  const { activeDate } = useActiveDate()
  const user = useUser()
  const { width } = useWindowDimensions()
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
  const narrow = width < 360
  const statusLine = calorieDayStatusLine(consumed, target, mode)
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
      <View style={styles.headerRow}>
        <View style={styles.headerMain}>
          <FeedSectionHeader
            icon={Utensils}
            title="Food"
            value={shownCalories > 0 ? shownCalories.toLocaleString() : "0"}
            unit="cal eaten"
            caption={
              vacationBlocked
                ? "Vacation mode — food tracking paused"
                : `${statusLine}${ready && foods > 0 && !narrow ? ` · ${foods} ${foods === 1 ? "food" : "foods"}` : ""}`
            }
            below={
              vacationBlocked ? null : (
                <Collapse open={macros}>
                  <MacroRow totals={log.dayTotals} calories={false} style={styles.macros} />
                </Collapse>
              )
            }
            color={FOOD_COLOR}
          />
        </View>
        {!vacationBlocked && (
          <Press
            onPress={() => addFood(log.currentSlot)}
            feedback="light"
            accessibilityLabel={`Log food to ${MEAL_SLOT_LABEL[log.currentSlot].toLowerCase()}`}
            hitSlop={4}
            style={styles.plus}
          >
            <Plus size={ui(18)} color={RED[200]} strokeWidth={2} />
          </Press>
        )}
      </View>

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
  headerRow: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  headerMain: { flex: 1, minWidth: 0 },
  plus: {
    width: sp(10),
    height: sp(10),
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: alpha(RED[300], 0.25),
    backgroundColor: alpha(RED[400], 0.1),
  },

  macros: { marginTop: sp(1.5) },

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
