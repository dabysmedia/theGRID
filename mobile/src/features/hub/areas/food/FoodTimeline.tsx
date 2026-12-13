/**
 * The day as three time blocks (Morning, Afternoon, Evening) on a spine: what
 * each holds, its share of the day's goal, its foods, and the foods usually
 * eaten then. Port of src/components/calories/FoodTimeline.tsx.
 */
import { LinearGradient } from "expo-linear-gradient"
import { Pencil, Plus, Utensils } from "lucide-react-native"
import { useEffect, useId } from "react"
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native"
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated"
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg"

import type { FrequentFoodSuggestion } from "@/lib/calories/frequent-foods"
import type { CalorieEntry } from "@/lib/calories/log-food"
import { formatFoodPortion } from "@/lib/calories/measurements"
import {
  MEAL_SLOT_ACCENT,
  MEAL_SLOT_LABEL,
  MEAL_SLOT_RANGE_LABEL,
  type MealSlot,
} from "@/lib/calories/meal-slots"

import type { FoodLogStatus, SlotGroup, SuggestionMap } from "~/features/hub/areas/food/foodLog"
import {
  FoodThumb,
  MACRO_COLOR,
  MacroPill,
  MacroRow,
  RED,
  ROUND,
  RoundIconButton,
  Tx,
} from "~/features/hub/areas/food/parts"
import { GrowX } from "~/features/hub/feed/marks"
import { alpha, colors, fg, mutedFg, px, rem, sp, wash, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/** The web's --feed-step / --feed-span for the three blocks' bars. */
const STAGGER = { step: 0.14, span: 0.28 }
/** `linear-gradient(180deg, oklch(0.19 0.014 258), oklch(0.15 0.012 258))`. */
const CARD_GRADIENT = ["#10141a", "#080b10"] as const
const EMPTY_DOT = "#2a323d"

/** CSS `color-mix(in srgb, <hex> <pct>%, rgb(255 255 255 / 5%))`: a block's resting border. */
function mixOverFaintWhite(hex: string, pct: number): string {
  const h = hex.replace("#", "")
  const share = pct / 100
  const rest = (1 - share) * 0.05
  const a = share + rest
  const channel = (offset: number) => Math.round((share * parseInt(h.slice(offset, offset + 2), 16) + rest * 255) / a)
  return `rgba(${channel(0)}, ${channel(2)}, ${channel(4)}, ${Math.round(a * 1000) / 1000})`
}

export function FoodTimeline({
  groups,
  status,
  currentSlot,
  suggestions,
  quickAddPendingId,
  target,
  onAdd,
  onEditBlock,
  onQuickAdd,
  onRetry,
}: {
  groups: SlotGroup[]
  status: FoodLogStatus
  /** Block the user is living in right now: highlighted on the rail. */
  currentSlot: MealSlot
  suggestions: SuggestionMap
  quickAddPendingId: string | null
  /** Daily calorie goal: each block's bar shows its share of it. */
  target: number
  onAdd: (slot: MealSlot) => void
  /** Opens the whole block for editing: change amounts, remove, or add to it. */
  onEditBlock: (slot: MealSlot) => void
  onQuickAdd: (slot: MealSlot, food: FrequentFoodSuggestion) => void
  onRetry: () => void
}) {
  if (status === "loading") {
    return (
      <View style={styles.skeletons} accessibilityLabel="Loading food log">
        <Skeleton />
        <Skeleton />
        <Skeleton />
      </View>
    )
  }

  if (status === "error") {
    return (
      <Press onPress={onRetry} accessibilityLabel="Couldn't load the food log. Retry" style={styles.error}>
        <Tx size={px(12)} c={mutedFg(0.65)} style={styles.errorText}>
          Couldn&apos;t load the food log.{" "}
          <Tx size={px(12)} w="medium" c={RED[200]}>
            Retry
          </Tx>
        </Tx>
      </Press>
    )
  }

  const dayCalories = groups.reduce((sum, group) => sum + group.totals.calories, 0)
  const barScale = Math.max(target, dayCalories, 1)

  return (
    <View>
      {/* Spine down the whole day, so empty blocks still read as part of it. */}
      <LinearGradient
        colors={[white(0.03), white(0.1), white(0.03)]}
        style={styles.spine}
        pointerEvents="none"
      />
      <View style={styles.blocks}>
        {groups.map((group, index) => (
          <SlotBlock
            key={group.slot}
            group={group}
            index={index}
            isCurrent={group.slot === currentSlot}
            suggestions={suggestions[group.slot] ?? []}
            quickAddPendingId={quickAddPendingId}
            barScale={barScale}
            onAdd={onAdd}
            onEditBlock={onEditBlock}
            onQuickAdd={onQuickAdd}
          />
        ))}
      </View>
    </View>
  )
}

/* ── One time block ─────────────────────────────────────────────────────── */

function SlotBlock({
  group,
  index,
  isCurrent,
  suggestions,
  quickAddPendingId,
  barScale,
  onAdd,
  onEditBlock,
  onQuickAdd,
}: {
  group: SlotGroup
  index: number
  isCurrent: boolean
  suggestions: FrequentFoodSuggestion[]
  quickAddPendingId: string | null
  barScale: number
  onAdd: (slot: MealSlot) => void
  onEditBlock: (slot: MealSlot) => void
  onQuickAdd: (slot: MealSlot, food: FrequentFoodSuggestion) => void
}) {
  const { slot, entries, totals } = group
  const accent = MEAL_SLOT_ACCENT[slot]
  const label = MEAL_SLOT_LABEL[slot]
  const filled = entries.length > 0
  // Offer the memory where it helps: the block you are in, and any block
  // still waiting to be filled.
  const showSuggestions = (!filled || isCurrent) && suggestions.length > 0
  // SVG ids are global on the web build, so each block needs its own.
  const washId = "slot" + useId().replace(/[^a-zA-Z0-9]/g, "")

  return (
    <View style={styles.block}>
      <View
        style={[styles.dot, { backgroundColor: filled || isCurrent ? accent : EMPTY_DOT }, isCurrent && styles.dotCurrent]}
      />

      {/* A solid dark card washed from the corner with the block's own colour. */}
      <View style={[styles.card, { borderColor: isCurrent ? wash(accent, 42) : mixOverFaintWhite(accent, 22) }]}>
        <LinearGradient colors={CARD_GRADIENT} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient
              id={washId}
              cx="0"
              cy="0"
              r="1"
              gradientUnits="objectBoundingBox"
              gradientTransform="scale(1.2 1.5)"
            >
              <Stop offset="0" stopColor={accent} stopOpacity={isCurrent ? 0.26 : 0.15} />
              <Stop offset="0.64" stopColor={accent} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${washId})`} />
        </Svg>

        <View style={styles.head}>
          <View style={styles.headText}>
            <View style={styles.titleLine}>
              <Tx size={px(10)} w="semibold" c={accent} accessibilityRole="header" style={styles.slotTitle}>
                {label.toUpperCase()}
              </Tx>
              <Tx size={px(9)} c={mutedFg(0.45)} style={styles.range}>
                {MEAL_SLOT_RANGE_LABEL[slot].toUpperCase()}
              </Tx>
              {isCurrent ? (
                <View style={styles.now}>
                  <Tx size={px(8)} w="bold" c={alpha(RED[200], 0.85)} style={styles.nowText}>
                    NOW
                  </Tx>
                </View>
              ) : null}
            </View>
            {filled ? (
              <MacroRow totals={totals} style={styles.totals} />
            ) : (
              <Tx size={px(11)} c={mutedFg(0.5)} style={styles.totals}>
                Nothing logged yet
              </Tx>
            )}
          </View>

          {/* An empty block invites a first food; once it has one, the same
              corner opens the block for editing. */}
          {filled ? (
            <RoundIconButton icon={Pencil} onPress={() => onEditBlock(slot)} label={`Edit ${label.toLowerCase()}`} />
          ) : (
            <RoundIconButton
              icon={Plus}
              iconSize={18}
              onPress={() => onAdd(slot)}
              label={`Add food to ${label.toLowerCase()}`}
            />
          )}
        </View>

        {filled ? (
          <>
            {/* This block's share of the day's goal. */}
            <View style={styles.track} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <GrowX
                index={index}
                {...STAGGER}
                style={[
                  styles.fill,
                  {
                    width: `${Math.min(100, (totals.calories / barScale) * 100)}%`,
                    backgroundColor: accent,
                    boxShadow: `0 0 8px ${wash(accent, 55)}`,
                  },
                ]}
              />
            </View>
            <View style={styles.entries}>
              {entries.map((entry) => (
                <EntryRow key={entry.id} entry={entry} slot={slot} onEditBlock={onEditBlock} />
              ))}
            </View>
          </>
        ) : null}

        {showSuggestions ? (
          <SuggestionStrip slot={slot} suggestions={suggestions} pendingId={quickAddPendingId} onQuickAdd={onQuickAdd} />
        ) : null}

        {!filled && suggestions.length === 0 ? (
          <Press onPress={() => onAdd(slot)} feedback="light" style={styles.addRow}>
            <Utensils size={sp(3.5)} color={mutedFg(0.6)} strokeWidth={2} />
            <Tx size={px(11)} c={mutedFg(0.6)}>
              Add {label.toLowerCase()} food
            </Tx>
          </Press>
        ) : null}
      </View>
    </View>
  )
}

/* ── One logged food ────────────────────────────────────────────────────── */

function EntryRow({
  entry,
  slot,
  onEditBlock,
}: {
  entry: CalorieEntry
  slot: MealSlot
  onEditBlock: (slot: MealSlot) => void
}) {
  const portion = formatFoodPortion(entry.portionAmount, entry.portionUnit)
  const hasMacros = entry.protein != null || entry.fat != null || entry.carbs != null
  const label = entry.description?.trim() || "Logged entry"

  return (
    <Press
      onPress={() => onEditBlock(slot)}
      pressedOpacity={0.7}
      accessibilityLabel={`Edit ${MEAL_SLOT_LABEL[slot].toLowerCase()} — ${label}, ${entry.calories.toLocaleString()} calories`}
      style={styles.entry}
    >
      <FoodThumb imageUrl={entry.imageUrl} label={label} size={sp(9)} radius={ROUND["2xl"]} />
      <View style={styles.entryText}>
        <Tx size={13} w="medium" c={fg(0.92)} numberOfLines={2} style={styles.entryName}>
          {label}
        </Tx>
        <View style={styles.entryMeta}>
          {entry.protein != null ? <MacroPill value={entry.protein} letter="P" color={MACRO_COLOR.protein} /> : null}
          {entry.fat != null ? <MacroPill value={entry.fat} letter="F" color={MACRO_COLOR.fat} /> : null}
          {entry.carbs != null ? <MacroPill value={entry.carbs} letter="C" color={MACRO_COLOR.carbs} /> : null}
          {portion ? (
            <Tx size={px(10)} c={mutedFg(0.48)} tabular numberOfLines={1} style={styles.portion}>
              {hasMacros ? "· " : ""}
              {portion}
            </Tx>
          ) : null}
          {!hasMacros && !portion ? (
            <Tx size={px(10)} c={mutedFg(0.55)}>
              No macros logged
            </Tx>
          ) : null}
        </View>
      </View>
      <View style={styles.entryCalories}>
        <Tx size={13} w="semibold" c={alpha(RED[100], 0.9)} tabular>
          {entry.calories.toLocaleString()}
        </Tx>
        <Tx size={px(8)} w="semibold" c={mutedFg(0.45)} style={styles.entryCalUnit}>
          CAL
        </Tx>
      </View>
    </Press>
  )
}

/* ── "What you usually eat now" ─────────────────────────────────────────── */

function SuggestionStrip({
  slot,
  suggestions,
  pendingId,
  onQuickAdd,
}: {
  slot: MealSlot
  suggestions: FrequentFoodSuggestion[]
  pendingId: string | null
  onQuickAdd: (slot: MealSlot, food: FrequentFoodSuggestion) => void
}) {
  return (
    <View style={styles.suggestions}>
      <T v="hudMicro" c={mutedFg(0.45)}>
        You usually eat
      </T>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={styles.chipScroll}
        contentContainerStyle={styles.chips}
      >
        {suggestions.slice(0, 6).map((food) => {
          const pending = pendingId === food.id
          return (
            <Press
              key={food.id}
              disabled={pending}
              onPress={() => onQuickAdd(slot, food)}
              feedback="light"
              hitSlop={{ top: 8, bottom: 8 }}
              accessibilityLabel={`Add ${food.name}, ${food.calories} calories, to ${MEAL_SLOT_LABEL[slot].toLowerCase()}`}
              accessibilityState={{ busy: pending, disabled: pending }}
              style={styles.chip}
            >
              {pending ? (
                <ActivityIndicator size="small" color={mutedFg(0.6)} style={styles.chipSpinner} />
              ) : (
                <Plus size={sp(3.5)} color={mutedFg(0.5)} strokeWidth={2} />
              )}
              <Tx size={px(11)} w="medium" c={fg(0.8)} numberOfLines={1} style={styles.chipName}>
                {food.name}
              </Tx>
              <Tx size={px(10)} c={mutedFg(0.5)} tabular>
                {food.calories}
              </Tx>
            </Press>
          )
        })}
      </ScrollView>
    </View>
  )
}

/* ── Loading ────────────────────────────────────────────────────────────── */

/** A dim block the size of a time block, breathing while the log loads. */
function Skeleton() {
  const pulse = useSharedValue(1)
  useEffect(() => {
    pulse.value = withRepeat(withTiming(0.55, { duration: 800 }), -1, true)
  }, [pulse])
  const animated = useAnimatedStyle(() => ({ opacity: pulse.value }))
  return <Animated.View style={[styles.skeleton, animated]} />
}

const DOT = 13

const styles = StyleSheet.create({
  skeletons: { gap: sp(2) },
  skeleton: { height: sp(24), borderRadius: rem(0.875), backgroundColor: "rgba(44, 48, 56, 0.45)" },
  error: {
    borderRadius: ROUND["2xl"],
    borderWidth: 1,
    borderColor: alpha(RED[400], 0.1),
    backgroundColor: alpha(RED[400], 0.04),
    paddingHorizontal: sp(4),
    paddingVertical: sp(5),
  },
  errorText: { textAlign: "center", lineHeight: px(12) * 1.625 },

  spine: { position: "absolute", left: 6, top: sp(3), bottom: sp(3), width: 1 },
  blocks: { gap: sp(2) },
  block: { paddingLeft: sp(6) },
  dot: {
    position: "absolute",
    left: 0,
    top: 13,
    width: DOT,
    height: DOT,
    borderRadius: 9999,
    borderWidth: 3,
    borderColor: colors.background,
  },
  dotCurrent: { boxShadow: "0 0 0 3px rgba(239, 68, 68, 0.14)" },
  card: {
    overflow: "hidden",
    borderRadius: ROUND.xl,
    borderWidth: 1,
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
    boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.05)",
  },
  head: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  headText: { flex: 1, minWidth: 0 },
  titleLine: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: sp(2), rowGap: sp(0.5) },
  slotTitle: { letterSpacing: px(10) * 0.14 },
  range: { letterSpacing: px(9) * 0.05 },
  now: {
    borderRadius: 9999,
    backgroundColor: alpha(RED[400], 0.12),
    paddingHorizontal: sp(1.5),
    paddingVertical: 1,
  },
  nowText: { letterSpacing: px(8) * 0.1 },
  totals: { marginTop: sp(1) },

  track: { marginTop: sp(2), height: sp(1), borderRadius: 9999, overflow: "hidden", backgroundColor: white(0.06) },
  fill: { height: "100%", borderRadius: 9999 },
  entries: { marginTop: sp(1.5), gap: sp(0.5) },

  entry: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2.5),
    borderRadius: ROUND.lg,
    paddingHorizontal: sp(1.5),
    paddingVertical: sp(1.5),
  },
  entryText: { flex: 1, minWidth: 0 },
  entryName: { lineHeight: 13 * 1.375 },
  entryMeta: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: sp(2),
    rowGap: sp(0.5),
    marginTop: sp(0.5),
  },
  portion: { flexShrink: 1 },
  entryCalories: { alignItems: "flex-end" },
  entryCalUnit: { letterSpacing: px(8) * 0.12 },

  suggestions: { paddingTop: sp(1), gap: sp(1.5) },
  chipScroll: { marginHorizontal: -sp(1) },
  chips: { gap: sp(1.5), paddingHorizontal: sp(1), paddingBottom: sp(1) },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
    paddingVertical: sp(1.5),
    paddingLeft: sp(2),
    paddingRight: sp(3),
  },
  chipSpinner: { width: sp(3.5), height: sp(3.5), transform: [{ scale: 0.6 }] },
  chipName: { maxWidth: rem(10) },

  addRow: {
    marginTop: sp(2),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    borderRadius: ROUND.xl,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.1),
    paddingVertical: sp(2.5),
  },
})
