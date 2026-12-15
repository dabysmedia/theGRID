/**
 * The day as three time blocks (Morning, Afternoon, Evening) on a spine: what
 * each holds, its share of the day's goal, its foods, and the foods usually
 * eaten then. Port of src/components/calories/FoodTimeline.tsx.
 *
 * Motion: the bars grow in and the blocks fan into a deck as the area folds
 * (the web's feed-grow-x and .food-fan). Phone-only, where the web snaps: a
 * food logged or removed rises in or fades out while the rest of the block and
 * the blocks below glide to their new places, a bar glides to its new share,
 * a block's empty and filled states give way to each other in place, and the
 * loading blocks crossfade into the day.
 */
import { LinearGradient } from "expo-linear-gradient"
import { Pencil, Plus, Utensils } from "lucide-react-native"
import { useCallback, useEffect, useId, useMemo, useState } from "react"
import { ActivityIndicator, ScrollView, StyleSheet, View, type LayoutChangeEvent } from "react-native"
import Animated, {
  LayoutAnimationConfig,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated"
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
import { FEED_FAN_TUCK, feedFanStack } from "@/lib/hub-feed"

import type { FoodLogStatus, SlotGroup, SuggestionMap } from "~/features/hub/areas/food/foodLog"
import { FatSecretAttribution, showsFatSecret } from "~/features/foodlog/FatSecretAttribution"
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
import { barGlideShort, Crossfade, GlideWidth, rowIn } from "~/features/hub/areas/water/motion"
import { useFeedFold } from "~/features/hub/feed/Feed"
import { GrowX } from "~/features/hub/feed/marks"
import { alpha, colors, fg, mutedFg, px, rem, sp, ui, wash, white } from "~/theme"
import { enter, exit, layout } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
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
  // Loading, failed and the day give way to each other in place.
  return (
    <Crossfade swapKey={status}>
      {status === "loading" ? (
        <View style={styles.skeletons} accessibilityLabel="Loading food log">
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </View>
      ) : status === "error" ? (
        <Press onPress={onRetry} accessibilityLabel="Couldn't load the food log. Retry" style={styles.error}>
          <Tx size={px(12)} c={mutedFg(0.65)} style={styles.errorText}>
            Couldn&apos;t load the food log.{" "}
            <Tx size={px(12)} w="medium" c={RED[200]}>
              Retry
            </Tx>
          </Tx>
        </Press>
      ) : (
        <View>
          <TimelineBlocks
            groups={groups}
            currentSlot={currentSlot}
            suggestions={suggestions}
            quickAddPendingId={quickAddPendingId}
            target={target}
            onAdd={onAdd}
            onEditBlock={onEditBlock}
            onQuickAdd={onQuickAdd}
          />
          {/* FatSecret's terms: their food data always shows with their attribution. */}
          {showsFatSecret([
            ...groups.flatMap((group) => group.entries),
            ...Object.values(suggestions).flatMap((list) => (Array.isArray(list) ? list : [])),
          ]) ? (
            <FatSecretAttribution align="left" />
          ) : null}
        </View>
      )}
    </Crossfade>
  )
}

type Block = { top: number; height: number }
/**
 * Where each block sits in the stacked deck: how far it rises, how much of its
 * bottom is trimmed away there, how deep it lies, and the travel that finishes the deck.
 */
type Fan = { shift: number; trim: number; depth: number; saved: number }

/**
 * A block taller than the one on top of it would show its edge in the top
 * block's rounded bottom corners, so it is trimmed past the corner's curve, not
 * just the web's tuck.
 */
const TRIM_EXTRA = Math.max(0, ROUND.xl + 3 - FEED_FAN_TUCK)
/** Room around a block's trim clip for its shadow, its spine dot and the dot's ring. */
const TRIM_BLEED = 24
/** How far up a block's shadow reaches over the one it covers (its offset plus its blur). */
const SHADOW_REACH = 24

function TimelineBlocks({
  groups,
  currentSlot,
  suggestions,
  quickAddPendingId,
  target,
  onAdd,
  onEditBlock,
  onQuickAdd,
}: {
  groups: SlotGroup[]
  currentSlot: MealSlot
  suggestions: SuggestionMap
  quickAddPendingId: string | null
  target: number
  onAdd: (slot: MealSlot) => void
  onEditBlock: (slot: MealSlot) => void
  onQuickAdd: (slot: MealSlot, food: FrequentFoodSuggestion) => void
}) {
  const dayCalories = groups.reduce((sum, group) => sum + group.totals.calories, 0)
  const barScale = Math.max(target, dayCalories, 1)

  // As the area folds away, the blocks slide up into a fanned stack instead of
  // being cut off from below (the web's .food-fan): each rises to a title
  // strip's distance under the one above it, exactly as fast as the closing
  // edge, so the bottom block rides that edge and nothing is cut while the deck
  // forms. The last block ends on top.
  const lead = useFeedFold()
  const [blocks, setBlocks] = useState<Record<number, Block>>({})
  const measure = useCallback((index: number, event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout
    setBlocks((current) => {
      const was = current[index]
      if (was && Math.abs(was.top - y) < 0.5 && Math.abs(was.height - height) < 0.5) return current
      return { ...current, [index]: { top: y, height } }
    })
  }, [])
  const fans = useMemo<Array<Fan | null>>(() => {
    const laid = groups.map((_, index) => blocks[index])
    if (laid.some((block) => !block)) return groups.map(() => null)
    // With a detail height of 1, the stack's rate is 1 / the travel that completes it.
    const { shifts, trims, rate } = feedFanStack(laid as Block[], 1)
    const saved = rate > 0 ? 1 / rate : 0
    const last = groups.length - 1
    return shifts.map((shift, index) => ({
      shift,
      trim: index === last ? 0 : trims[index] + TRIM_EXTRA,
      depth: last - index,
      saved,
    }))
  }, [blocks, groups])

  return (
    <View>
      {/* Spine down the whole day, so empty blocks still read as part of it. */}
      <LinearGradient
        colors={[white(0.03), white(0.1), white(0.03)]}
        style={styles.spine}
        pointerEvents="none"
      />
      {/* What is already logged shows as it is; foods logged later rise in. */}
      <LayoutAnimationConfig skipEntering>
        <View style={styles.blocks}>
          {groups.map((group, index) => (
            <SlotBlock
              key={group.slot}
              group={group}
              index={index}
              fan={fans[index]}
              lead={lead}
              onMeasure={measure}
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
      </LayoutAnimationConfig>
    </View>
  )
}

/* ── One time block ─────────────────────────────────────────────────────── */

function SlotBlock({
  group,
  index,
  fan,
  lead,
  onMeasure,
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
  fan: Fan | null
  /** How far the area has folded, px (see useFeedFold). */
  lead: SharedValue<number>
  onMeasure: (index: number, event: LayoutChangeEvent) => void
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

  const shift = fan?.shift ?? 0
  const trim = fan?.trim ?? 0
  const saved = fan?.saved ?? 0
  const stacked = useDerivedValue(() => (saved > 0 ? Math.min(1, Math.max(0, lead.value / saved)) : 0))
  // Blocks further down the deck sit on top. The web also shrinks the ones
  // underneath a touch; a phone keeps them full size, since a scaled card's
  // text and art are resampled on iOS and go soft. The shadow gives the depth.
  const fanStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -stacked.value * shift }] }))
  // A block taller than the one on top of it is trimmed from the bottom as the
  // deck forms (the web's clip-path), so no edge of it shows past the top
  // block. Done with transforms only, so nothing is laid out again mid-fold:
  // the clip rises by the trim and the block inside it comes back down.
  const trimUp = useAnimatedStyle(() => ({ transform: [{ translateY: -stacked.value * trim }] }))
  const trimDown = useAnimatedStyle(() => ({ transform: [{ translateY: stacked.value * trim }] }))
  // The block on top casts a shadow up onto the one it covers. The first block
  // covers nothing, so it casts none (its shadow would only fall on the header).
  const casts = index > 0
  const shadowStyle = useAnimatedStyle(() => ({ shadowOpacity: casts ? stacked.value * 0.6 : 0 }))

  // The outer view glides when a food above it changes the block heights (and
  // reports where the block sits for the deck); the inner one carries the fan.
  return (
    <Animated.View layout={layout.smooth} onLayout={(event) => onMeasure(index, event)}>
      <Animated.View style={[styles.fan, fanStyle]}>
      {/* Its bleed overlaps the block above: only the block itself takes touches. */}
      <Animated.View style={[styles.trimClip, trimUp]} pointerEvents="box-none">
      <Animated.View style={[styles.block, trimDown]}>
        {/* The shadow is kept to the card's own width, so it falls on the block it covers and never out on the page. */}
        <View style={styles.shadowBand} pointerEvents="none">
          <Animated.View style={[styles.shadowPlate, shadowStyle]} />
        </View>
        <View
          style={[styles.dot, { backgroundColor: filled || isCurrent ? accent : EMPTY_DOT }, isCurrent && styles.dotCurrent]}
        />

        {/* A solid dark card washed from the corner with the block's own colour. */}
        <Animated.View
          layout={layout.smooth}
          style={[styles.card, { borderColor: isCurrent ? wash(accent, 42) : mixOverFaintWhite(accent, 22) }]}
        >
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
              <Swap swapKey={filled} style={styles.totals}>
                {filled ? (
                  <MacroRow totals={totals} />
                ) : (
                  <Tx size={px(11)} c={mutedFg(0.5)}>
                    Nothing logged yet
                  </Tx>
                )}
              </Swap>
            </View>

            {/* An empty block invites a first food; once it has one, the same
                corner opens the block for editing. */}
            <Swap swapKey={filled}>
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
            </Swap>
          </View>

          {filled ? (
            <Animated.View entering={enter.fade} exiting={exit.fade} layout={layout.smooth}>
              {/* This block's share of the day's goal; it glides when a food changes it. */}
              <View style={styles.track} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <GlideWidth
                  percent={Math.min(100, (totals.calories / barScale) * 100)}
                  config={barGlideShort}
                  style={styles.fillSlot}
                >
                  <GrowX
                    index={index}
                    {...STAGGER}
                    style={[styles.fill, { backgroundColor: accent, boxShadow: `0 0 8px ${wash(accent, 55)}` }]}
                  />
                </GlideWidth>
              </View>
              <View style={styles.entries}>
                {entries.map((entry) => (
                  <Animated.View key={entry.id} entering={rowIn} exiting={exit.row} layout={layout.smooth}>
                    <EntryRow entry={entry} slot={slot} onEditBlock={onEditBlock} />
                  </Animated.View>
                ))}
              </View>
            </Animated.View>
          ) : null}

          {showSuggestions ? (
            <Animated.View entering={enter.fade} exiting={exit.fade} layout={layout.smooth}>
              <SuggestionStrip slot={slot} suggestions={suggestions} pendingId={quickAddPendingId} onQuickAdd={onQuickAdd} />
            </Animated.View>
          ) : null}

          {!filled && suggestions.length === 0 ? (
            <Animated.View entering={enter.fade} exiting={exit.fade} layout={layout.smooth}>
              <Press onPress={() => onAdd(slot)} feedback="light" style={styles.addRow}>
                <Utensils size={sp(3.5)} color={mutedFg(0.6)} strokeWidth={2} />
                <Tx size={px(11)} c={mutedFg(0.6)}>
                  Add {label.toLowerCase()} food
                </Tx>
              </Press>
            </Animated.View>
          ) : null}
        </Animated.View>
      </Animated.View>
      </Animated.View>
      </Animated.View>
    </Animated.View>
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
        <Tx size={ui(13)} w="medium" c={fg(0.92)} numberOfLines={2} style={styles.entryName}>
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
        <Tx size={ui(13)} w="semibold" c={alpha(RED[100], 0.9)} tabular>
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
  fan: { transformOrigin: "50% 0%" },
  // Clips only at the bottom: it reaches out past the block on the other sides.
  trimClip: {
    overflow: "hidden",
    marginTop: -TRIM_BLEED,
    paddingTop: TRIM_BLEED,
    marginHorizontal: -TRIM_BLEED,
    paddingHorizontal: TRIM_BLEED,
  },
  // The strip the shadow may fall in: the card's width, reaching up over the block above.
  shadowBand: {
    position: "absolute",
    left: sp(6),
    right: 0,
    top: -SHADOW_REACH,
    bottom: 0,
    overflow: "hidden",
  },
  // A solid plate under the card that carries its shadow (the card itself clips):
  // `0 -12px 22px -8px rgb(0 0 0 / <stacked * 0.6>)` on the web; the opacity rides the fold.
  shadowPlate: {
    position: "absolute",
    left: 0,
    right: 0,
    top: SHADOW_REACH,
    bottom: 0,
    borderRadius: ROUND.xl,
    backgroundColor: CARD_GRADIENT[1],
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -12 },
    shadowRadius: 11,
    shadowOpacity: 0,
  },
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
  fillSlot: { height: "100%" },
  fill: { width: "100%", height: "100%", borderRadius: 9999 },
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
  entryName: { lineHeight: ui(13) * 1.375 },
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
