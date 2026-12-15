/**
 * The trophy case on the profile: the trophies won, standing on a lit shelf you swipe through
 * sideways. The three pinned to the front come first (until any are pinned, the best three), so
 * they are what shows before you start scrolling. "See all" opens the whole collection in place,
 * shelf by shelf; the trophies still to win live behind "Show locked" (LockedTrophies). Tapping
 * any trophy opens it (TrophyViewer).
 */
import { LinearGradient } from "expo-linear-gradient"
import { ChevronDown, Lock, Pin, Trophy as TrophyGlyph } from "lucide-react-native"
import { useState } from "react"
import { ScrollView, StyleSheet, View, type LayoutChangeEvent } from "react-native"
import Animated, { useAnimatedStyle, useDerivedValue, withTiming } from "react-native-reanimated"
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg"

import { SHOWCASE_SIZE } from "@/lib/trophies"

import { progressOf, shelfOrder, type TrophyEntry } from "~/features/trophies/data"
import { Trophy, trophyHeight } from "~/features/trophies/Trophy"
import { EASE, MOTION_BASE, Panel, SectionHeading, Skeleton } from "~/features/profile/ui"
import { Reveal } from "~/features/profile/motion"
import { alpha, colors, mutedFg, radius, sp, ui, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/** How many cells the shelf shows across: the three at the front, and a glimpse of the next. */
const ACROSS = 3.35
/** The trophy's width in its cell. */
const FILL = 0.74

/** The won trophies in the case's order: the pinned ones first, then new, rarest, newest. */
export function caseOrder(entries: TrophyEntry[], showcase: string[]): TrophyEntry[] {
  const won = entries.filter((entry) => entry.state.earned)
  const front = showcase
    .map((id) => won.find((entry) => entry.trophy.id === id))
    .filter((entry): entry is TrophyEntry => entry != null)
  return [...front, ...shelfOrder(won.filter((entry) => !showcase.includes(entry.trophy.id)))]
}

export function TrophyCaseSection({
  entries,
  showcase,
  pinned,
  loading,
  error,
  retry,
  open,
  onToggle,
  onOpen,
  onLocked,
}: {
  entries: TrophyEntry[]
  /** The ids at the front, in order. */
  showcase: string[]
  /** Whether the member chose them (they wear a pin) or they are the best three, picked for them. */
  pinned: boolean
  loading: boolean
  error: boolean
  retry: () => void
  /** The whole collection, shelf by shelf, instead of the one shelf. */
  open: boolean
  onToggle: () => void
  onOpen: (id: string) => void
  onLocked: () => void
}) {
  const [width, setWidth] = useState(0)
  const won = caseOrder(entries, showcase)
  const locked = entries.length - won.length
  const fresh = won.filter((entry) => entry.state.isNew).length
  const cell = width / ACROSS
  const pins = pinned ? new Set(showcase.slice(0, SHOWCASE_SIZE)) : new Set<string>()
  const turn = useDerivedValue(() => withTiming(open ? 1 : 0, { duration: MOTION_BASE, easing: EASE }), [open])
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }))

  return (
    <Panel style={styles.panel} accessibilityLabel="Trophy case">
      <SectionHeading
        icon={TrophyGlyph}
        title="Trophy case"
        description={loading ? "Polishing the shelf…" : fresh ? `${won.length} won · ${fresh} new` : `${won.length} won`}
        trailing={
          won.length > SHOWCASE_SIZE ? (
            <Press
              onPress={onToggle}
              accessibilityLabel={open ? "Show one shelf" : "See every trophy won"}
              accessibilityState={{ expanded: open }}
              style={styles.chip}
              hitSlop={6}
              pressedScale={0.96}
            >
              <T v="xs" w="medium" c={colors.foreground}>
                {open ? "Less" : "See all"}
              </T>
              <Animated.View style={chevron}>
                <ChevronDown size={sp(3.5)} color={mutedFg(0.8)} strokeWidth={2} />
              </Animated.View>
            </Press>
          ) : null
        }
      />

      <View style={styles.bleed} onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}>
        {error ? (
          <Press onPress={retry} accessibilityLabel="Retry loading trophies" pressedOpacity={0.6} style={styles.retry}>
            <T v="xs" c={colors.mutedForeground}>
              Couldn&apos;t load your trophies. <T v="xs" w="medium" c={colors.primary}>Retry</T>
            </T>
          </Press>
        ) : loading || width === 0 ? (
          <View style={styles.skeletons}>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} style={styles.skeleton} />
            ))}
          </View>
        ) : won.length === 0 ? (
          <Empty width={width} entries={entries} onLocked={onLocked} />
        ) : (
          <>
            <Reveal open={!open} duration={MOTION_BASE}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={cell}>
                <View style={styles.row}>
                  {won.map((entry) => (
                    <Cell key={entry.trophy.id} entry={entry} width={cell} pinned={pins.has(entry.trophy.id)} onOpen={onOpen} />
                  ))}
                  {locked > 0 ? <LockedCell width={cell} count={locked} entries={entries} onPress={onLocked} /> : null}
                </View>
              </ScrollView>
            </Reveal>
            <Reveal open={open} duration={MOTION_BASE}>
              <Cabinet won={won} cell={width / 3} pins={pins} onOpen={onOpen} />
            </Reveal>
          </>
        )}
      </View>

      {locked > 0 && won.length > 0 ? (
        <Press onPress={onLocked} accessibilityLabel={`Show ${locked} locked trophies`} style={styles.lockedButton} pressedScale={0.98}>
          <Lock size={sp(3.5)} color={mutedFg(0.9)} strokeWidth={2} />
          <T v="xs" w="medium" c={colors.foreground}>
            Show locked
          </T>
          <View style={styles.countPill}>
            <T size={ui(10)} w="medium" c={colors.mutedForeground} tabular>
              {locked}
            </T>
          </View>
        </Press>
      ) : null}
    </Panel>
  )
}

/** One trophy standing on the shelf, lit from above, its name under the ledge. */
function Cell({
  entry,
  width,
  pinned,
  onOpen,
}: {
  entry: TrophyEntry
  width: number
  pinned: boolean
  onOpen: (id: string) => void
}) {
  const { trophy, state } = entry
  const size = width * FILL
  const standHeight = trophyHeight(size) + sp(3)
  return (
    <Press
      onPress={() => onOpen(trophy.id)}
      accessibilityLabel={`${trophy.name}${pinned ? ", pinned" : ""}${state.isNew ? ", new" : ""}`}
      style={{ width }}
      pressedScale={0.95}
    >
      <Spotlight width={width} height={standHeight} />
      <View style={[styles.stand, { height: standHeight }]}>
        <Trophy trophy={trophy} size={size} earned />
      </View>
      <Ledge />
      <T v="xs" c={colors.foreground} numberOfLines={1} style={styles.name}>
        {trophy.name}
      </T>
      {pinned ? (
        <View style={styles.pin} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Pin size={sp(2.75)} color={colors.primaryForeground} strokeWidth={2.6} />
        </View>
      ) : null}
      {state.isNew ? (
        <View style={styles.newTag}>
          <T size={ui(9)} w="bold" c={colors.primaryForeground} style={styles.newText}>
            NEW
          </T>
        </View>
      ) : null}
    </Press>
  )
}

/** The end of the shelf: the next few still to win, and how many more. */
function LockedCell({ width, count, entries, onPress }: { width: number; count: number; entries: TrophyEntry[]; onPress: () => void }) {
  const next = closestLocked(entries, 3)
  const size = width * 0.42
  return (
    <Press onPress={onPress} accessibilityLabel={`${count} locked trophies`} style={{ width }} pressedScale={0.95}>
      <View style={[styles.stand, styles.lockedStand, { height: trophyHeight(width * FILL) + sp(3) }]}>
        <View style={styles.lockedStack}>
          {next.map((entry, i) => (
            <Trophy
              key={entry.trophy.id}
              trophy={entry.trophy}
              size={size}
              earned={false}
              progress={progressOf(entry.state)}
              style={{ marginLeft: i === 0 ? 0 : -size * 0.5, opacity: 1 - i * 0.2, zIndex: 3 - i }}
            />
          ))}
        </View>
        <View style={styles.lockedCount}>
          <Lock size={sp(3)} color={mutedFg(0.9)} strokeWidth={2} />
          <T v="xs" w="medium" c={colors.foreground} tabular>
            {count} more
          </T>
        </View>
      </View>
      <Ledge />
      <T v="xs" c={colors.mutedForeground} numberOfLines={1} style={styles.name}>
        Locked
      </T>
    </Press>
  )
}

/** Every trophy won, three to a shelf. */
function Cabinet({ won, cell, pins, onOpen }: { won: TrophyEntry[]; cell: number; pins: Set<string>; onOpen: (id: string) => void }) {
  const shelves: TrophyEntry[][] = []
  for (let i = 0; i < won.length; i += 3) shelves.push(won.slice(i, i + 3))
  return (
    <View style={styles.cabinet}>
      {shelves.map((shelf) => (
        <View key={shelf[0].trophy.id} style={styles.row}>
          {shelf.map((entry) => (
            <Cell key={entry.trophy.id} entry={entry} width={cell} pinned={pins.has(entry.trophy.id)} onOpen={onOpen} />
          ))}
          {/* An empty place on the last shelf still has its stretch of glass. */}
          {Array.from({ length: 3 - shelf.length }, (_, i) => (
            <View key={i} style={{ width: cell }}>
              <Ledge />
              <T v="xs" style={styles.name}>
                {" "}
              </T>
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}

/** Nothing won yet: the three closest to being won, in the dark, and a word on how to start. */
function Empty({ width, entries, onLocked }: { width: number; entries: TrophyEntry[]; onLocked: () => void }) {
  const next = closestLocked(entries, 3)
  const cell = width / 3
  return (
    <View>
      <View style={styles.row}>
        {next.map((entry) => (
          <Press key={entry.trophy.id} onPress={onLocked} style={{ width: cell }} accessibilityLabel={`${entry.trophy.name}, locked`}>
            <View style={[styles.stand, { height: trophyHeight(cell * 0.6) + sp(3) }]}>
              <Trophy trophy={entry.trophy} size={cell * 0.6} earned={false} progress={progressOf(entry.state)} />
            </View>
            <Ledge />
          </Press>
        ))}
      </View>
      <View style={styles.emptyText}>
        <T v="sm" c={colors.foreground}>
          Nothing on the shelf yet
        </T>
        <T v="xs" c={colors.mutedForeground} style={styles.center}>
          Log a run, a ride, a workout or a day of food, and your first trophy lands here.
        </T>
      </View>
    </View>
  )
}

/** The locked trophies closest to being won. */
export function closestLocked(entries: TrophyEntry[], count: number) {
  return entries
    .filter((entry) => !entry.state.earned)
    .sort((a, b) => progressOf(b.state) - progressOf(a.state))
    .slice(0, count)
}

/** A soft pool of light on the shelf, falling from above. */
function Spotlight({ width, height }: { width: number; height: number }) {
  return (
    <View pointerEvents="none" style={[styles.spot, { width, height }]}>
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id="case-spot" cx="0.5" cy="0.95" rx="0.5" ry="0.8">
            <Stop offset="0" stopColor="#ffffff" stopOpacity={0.1} />
            <Stop offset="1" stopColor="#ffffff" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={width / 2} cy={height * 0.95} rx={width / 2} ry={height * 0.8} fill="url(#case-spot)" />
      </Svg>
    </View>
  )
}

/** The glass shelf: a lit front edge over its shadow. */
function Ledge() {
  return (
    <View style={styles.ledge}>
      <View style={styles.ledgeTop} />
      <LinearGradient colors={["rgba(0,0,0,0.5)", "rgba(0,0,0,0)"]} style={styles.ledgeShadow} />
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { padding: sp(4), gap: sp(3) },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(1.25),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.04),
  },
  // Out to the panel's edges, so the shelf runs under its border as it scrolls.
  bleed: { marginHorizontal: -sp(4) },
  row: { flexDirection: "row", alignItems: "flex-end" },
  stand: { alignItems: "center", justifyContent: "flex-end" },
  spot: { position: "absolute", left: 0, top: 0 },
  ledge: { height: sp(3) },
  ledgeTop: { height: 2, backgroundColor: white(0.16), borderTopWidth: 1, borderTopColor: white(0.28) },
  ledgeShadow: { height: sp(2.5) },
  name: { textAlign: "center", paddingHorizontal: sp(1), marginTop: -sp(1) },
  center: { textAlign: "center" },
  pin: {
    position: "absolute",
    top: sp(1),
    right: sp(2),
    width: sp(5),
    height: sp(5),
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
  },
  newTag: {
    position: "absolute",
    top: sp(1),
    left: sp(2),
    paddingHorizontal: sp(1.5),
    paddingVertical: 1,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
  },
  newText: { letterSpacing: 0.8 },
  lockedStand: { gap: sp(2) },
  lockedStack: { flexDirection: "row", alignItems: "flex-end" },
  lockedCount: { flexDirection: "row", alignItems: "center", gap: sp(1) },
  cabinet: { gap: sp(1) },
  emptyText: { alignItems: "center", gap: sp(1), paddingHorizontal: sp(6), paddingTop: sp(2) },
  lockedButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    alignSelf: "stretch",
    paddingVertical: sp(2.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: alpha("#ffffff", 0.03),
  },
  countPill: { paddingHorizontal: sp(1.5), borderRadius: radius.full, backgroundColor: white(0.08) },
  retry: { paddingHorizontal: sp(4), paddingVertical: sp(3) },
  skeletons: { flexDirection: "row", gap: sp(3), paddingHorizontal: sp(4) },
  skeleton: { flex: 1, height: ui(120), borderRadius: radius.xl },
})
