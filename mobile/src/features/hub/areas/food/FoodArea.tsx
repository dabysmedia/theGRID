/**
 * Food in the hub feed: calories eaten and three small blocks (Morning,
 * Afternoon, Evening) head the area, and the day's full timeline grows out
 * underneath as it scrolls in. Tapping a block opens it (add when empty, edit
 * otherwise); the + logs food. The timeline is already the whole day, so Food
 * has no More view, as on the web.
 *
 * Port of src/components/hub/HubFoodSection.tsx with CaloriesFocusPanel.tsx
 * and `FoodLogPausedNote` from CaloriesExpandShell.tsx.
 *
 * Motion: each block's bar glides to its new share (the web's
 * `transition-[width] duration-500 ease-out`). Phone-only, where the web swaps
 * the numbers: the calories eaten count to their new total after a log, a
 * block's total settles in, and the timeline's macro line and status line
 * fade in with the day's first food.
 */
import { Plus, Utensils } from "lucide-react-native"
import { useCallback, useState } from "react"
import { Platform, StyleSheet, View, useWindowDimensions } from "react-native"
import Animated, { LayoutAnimationConfig } from "react-native-reanimated"

import {
  FALLBACK_CALORIE_GOAL_MODE,
  calorieDayStatusLine,
  parseCalorieGoalMode,
  type CalorieGoalMode,
} from "@/lib/calorie-goal-mode"
import { MEAL_SLOT_ACCENT, MEAL_SLOT_LABEL, resolveMealSlot, type MealSlot } from "@/lib/calories/meal-slots"
import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"
import { isVacationBlockingCalendarDay } from "@/lib/vacation-mode"

import { useLogSaved } from "~/data/query"
import { EditMealSheet, type EditingMeal } from "~/features/hub/areas/food/EditMealSheet"
import { FoodTimeline } from "~/features/hub/areas/food/FoodTimeline"
import { useFoodLog, type FoodLog, type SlotGroup } from "~/features/hub/areas/food/foodLog"
import { FOOD_COLOR, MacroRow, RED, ROUND, Tx } from "~/features/hub/areas/food/parts"
import { barGlideShort, GlideWidth, Settle, useCountTo } from "~/features/hub/areas/water/motion"
import { useDashboard } from "~/features/hub/data"
import { FeedSection, FeedSectionHeader } from "~/features/hub/feed/Feed"
import { useQuickLog } from "~/features/quicklog/QuickLog"
import { useUser } from "~/session/SessionContext"
import { useActiveDate } from "~/state/ActiveDate"
import { alpha, colors, mutedFg, px, sp, ui, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { enter, exit } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"

const EMPTY_TILE_DOT = "#3a4350"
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

  const { groups, entries: dayEntries } = log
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
  const barScale = Math.max(target, ...groups.map((group) => group.totals.calories), 1)
  const statusLine = calorieDayStatusLine(consumed, target, mode)

  return (
    <FeedSection
      label="Food"
      accent={FOOD_COLOR}
      deck
      detail={
        vacationBlocked ? (
          <FoodLogPausedNote />
        ) : (
          <FoodDetail
            log={log}
            consumed={consumed}
            target={target}
            mode={mode}
            onAdd={addFood}
            onEditBlock={editBlock}
          />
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

      {!vacationBlocked && (
        <View style={[styles.tiles, narrow && styles.tilesNarrow]} accessibilityLabel="Food by time of day">
          {groups.map((group) => (
            <SlotTile
              key={group.slot}
              group={group}
              isCurrent={group.slot === log.currentSlot}
              ready={ready}
              barScale={barScale}
              narrow={narrow}
              onPress={() => editBlock(group.slot)}
            />
          ))}
        </View>
      )}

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

/* ── Header blocks ──────────────────────────────────────────────────────── */

function SlotTile({
  group,
  isCurrent,
  ready,
  barScale,
  narrow,
  onPress,
}: {
  group: SlotGroup
  isCurrent: boolean
  ready: boolean
  barScale: number
  /** Phones under 360pt wide: the web drops the dot and tightens the type. */
  narrow: boolean
  onPress: () => void
}) {
  const { slot, entries, totals } = group
  const accent = MEAL_SLOT_ACCENT[slot]
  const label = MEAL_SLOT_LABEL[slot]
  const count = entries.length
  const countLabel = `${count} ${count === 1 ? "food" : "foods"}`

  return (
    <Press
      onPress={onPress}
      accessibilityLabel={
        count > 0
          ? `Edit ${label.toLowerCase()}: ${totals.calories.toLocaleString()} calories, ${countLabel}`
          : `Add food to ${label.toLowerCase()}`
      }
      style={[styles.tile, isCurrent ? styles.tileCurrent : styles.tileIdle, narrow && styles.tileNarrow]}
    >
      <View style={styles.tileLabel}>
        {!narrow && (
          <View style={[styles.tileDot, { backgroundColor: count > 0 || isCurrent ? accent : EMPTY_TILE_DOT }]} />
        )}
        <Tx
          size={narrow ? px(8) : px(9)}
          w="semibold"
          c={accent}
          numberOfLines={1}
          style={[styles.tileLabelText, { letterSpacing: narrow ? 0 : px(9) * 0.05 }]}
        >
          {label.toUpperCase()}
        </Tx>
      </View>
      <Settle value={count > 0 ? totals.calories : -1} rise={3} style={styles.tileValue}>
        <T v="sm" w="semibold" tabular numberOfLines={1}>
          {count > 0 ? totals.calories.toLocaleString() : ready ? "—" : "·"}
          {count > 0 && (
            <Tx size={px(10)} w="medium" c={colors.mutedForeground}>
              {" "}
              cal
            </Tx>
          )}
        </T>
      </Settle>
      <Tx size={narrow ? px(9) : px(10)} c={mutedFg(0.7)} numberOfLines={1}>
        {count > 0 ? countLabel : isCurrent ? "Now · add" : "Empty"}
      </Tx>
      <View style={styles.tileTrack}>
        <GlideWidth
          percent={Math.min(100, (totals.calories / barScale) * 100)}
          config={barGlideShort}
          style={[styles.tileFill, { backgroundColor: accent }]}
        />
      </View>
    </Press>
  )
}

/* ── Detail: the day's macros, then the timeline ────────────────────────── */

function FoodDetail({
  log,
  consumed,
  target,
  mode,
  onAdd,
  onEditBlock,
}: {
  log: FoodLog
  consumed: number
  target: number
  /** Calorie goal mode: decides whether going over or under reads as a miss. */
  mode: CalorieGoalMode
  onAdd: (slot: MealSlot) => void
  onEditBlock: (slot: MealSlot) => void
}) {
  const hasFood = log.status === "ready" && log.entries.length > 0
  return (
    <View style={styles.detail} accessibilityLabel="Food timeline">
      <View style={styles.detailHead}>
        <T v="hudMicro" accessibilityRole="header">
          Today&apos;s timeline
        </T>
        <Swap swapKey={hasFood}>
          {hasFood ? (
            <MacroRow totals={log.dayTotals} />
          ) : (
            <T v="hudCaption" style={styles.plainCaption}>
              Morning · Afternoon · Evening
            </T>
          )}
        </Swap>
      </View>

      <LayoutAnimationConfig skipEntering>
        {hasFood ? (
          <Animated.View entering={enter.fade} exiting={exit.fade}>
            <Tx size={px(11)} c={mutedFg(0.75)} tabular style={styles.statusLine}>
              {calorieDayStatusLine(consumed, target, mode)}
            </Tx>
          </Animated.View>
        ) : null}
      </LayoutAnimationConfig>

      <View style={styles.timeline}>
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

  tiles: { flexDirection: "row", gap: sp(2), marginTop: sp(3) },
  tilesNarrow: { gap: sp(1.5) },
  tile: {
    flex: 1,
    minWidth: 0,
    borderRadius: ROUND.xl,
    borderWidth: 1,
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(2),
  },
  tileNarrow: { paddingHorizontal: sp(2) },
  tileCurrent: { borderColor: white(0.12), backgroundColor: white(0.035) },
  tileIdle: { borderColor: white(0.07), backgroundColor: "rgba(0, 0, 0, 0.15)" },
  tileLabel: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  tileDot: { width: sp(1.5), height: sp(1.5), borderRadius: 9999 },
  tileLabelText: { flexShrink: 1 },
  tileValue: { marginTop: sp(1) },
  tileTrack: { marginTop: sp(1.5), height: sp(1), borderRadius: 9999, overflow: "hidden", backgroundColor: white(0.06) },
  tileFill: { height: "100%", borderRadius: 9999 },

  detail: { paddingHorizontal: sp(0.5) },
  detailHead: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: sp(3),
    rowGap: sp(1),
  },
  plainCaption: { letterSpacing: 0 },
  statusLine: { paddingTop: sp(1.5) },
  timeline: { marginTop: sp(3) },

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
