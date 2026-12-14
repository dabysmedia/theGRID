/**
 * The Profile screen's Progress tab: streaks, the viewed day's board, the
 * 16-week consistency heatmap, each track's 30-day rate and the milestones.
 * Port of src/components/progress/ProgressScreen.tsx.
 */
import { LinearGradient } from "expo-linear-gradient"
import {
  Activity,
  CheckSquare,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Hexagon,
  Moon,
  NotebookPen,
  Sparkles,
  Trophy,
  Weight,
  type LucideIcon,
} from "lucide-react-native"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from "react-native"
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated"

import { TRACK_META, type HeatmapCell, type ProgressSnapshot, type TrackKey } from "@/lib/grid-progress"

import { DailyGradeBadge } from "~/features/hub/areas/grade/GradeBadge"
import { GradeRulesInfo } from "~/features/hub/areas/grade/GradeRules"
import { CASCADE, useCascade } from "~/features/profile/cascade"
import { Pulse, ValueChange } from "~/features/profile/motion"
import { EASE, Enter, Skeleton, leading, text } from "~/features/profile/ui"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T, kellySlab } from "~/ui/Text"
import { useMotionReduced } from "~/ui/motion"

const TRACK_ICONS: Record<TrackKey, LucideIcon> = {
  calories: Flame,
  steps: Footprints,
  sleep: Moon,
  training: Dumbbell,
  cardio: Activity,
  weight: Weight,
  water: Droplets,
  habits: CheckSquare,
  journal: NotebookPen,
}

const WEEKDAY_MARKS = ["M", "", "W", "", "F", "", "S"] as const

/** The web's oklch heat steps, quietest to brightest. */
const INTENSITY_FILL = [
  "rgba(93, 99, 107, 0.38)",
  "rgba(134, 132, 38, 0.45)",
  "rgba(170, 168, 20, 0.7)",
  "rgba(193, 192, 26, 0.88)",
  "rgb(217, 218, 42)",
] as const

const ORANGE_200 = "#fed7aa"
const ORANGE_300 = "#fdba74"
/** An unlogged track's icon and dot (`oklch(0.55 0.01 250)`, `oklch(0.35 0.01 250 / 50%)`). */
const IDLE_ICON = "#70767d"
const IDLE_DOT = "rgba(58, 63, 69, 0.5)"

function formatShortDate(ymd: string): string {
  const [, m, d] = ymd.split("-")
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  return `${months[Number(m) - 1] ?? m} ${Number(d)}`
}

export function ProgressTab({ snapshot, loading }: { snapshot: ProgressSnapshot | null; loading: boolean }) {
  if (loading && !snapshot) return <ProgressSkeleton />
  if (!snapshot) {
    return (
      <View style={styles.empty}>
        <Hexagon size={sp(8)} color={mutedFg(0.4)} strokeWidth={2} />
        <T v="hudTitle" c={mutedFg(0.7)} style={styles.emptyTitle}>
          No signal yet
        </T>
        <T size={px(12)} c={mutedFg(0.55)} style={styles.emptyText}>
          Log a meal, steps, or sleep to light the grid.
        </T>
      </View>
    )
  }
  return (
    <View style={styles.screen}>
      <StatStrip snapshot={snapshot} />
      <Card>
        <TodayBoard snapshot={snapshot} />
      </Card>
      <Card>
        <HeatmapCard snapshot={snapshot} />
      </Card>
      <Card>
        <TracksCard snapshot={snapshot} />
      </Card>
      <Card>
        <MilestonesCard snapshot={snapshot} />
      </Card>
    </View>
  )
}

function ProgressSkeleton() {
  return (
    <View style={styles.skeleton} accessibilityLabel="Loading progression" accessibilityState={{ busy: true }}>
      {/* Only the ring breathes (`motion-safe:animate-pulse`); the rest are still placeholders. */}
      <Pulse>
        <Skeleton sweep={false} style={styles.skeletonRing} />
      </Pulse>
      <Skeleton sweep={false} style={styles.skeletonLine} />
      <View style={styles.row2}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} sweep={false} style={styles.skeletonTile} />
        ))}
      </View>
      <Skeleton sweep={false} style={styles.skeletonBlock} />
    </View>
  )
}

/** A Progress card: settles in as it mounts (`.grid-progress-card`). */
function Card({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <Enter delay={delay} distance={12} duration={720} style={[styles.card, style]}>
      {children}
    </Enter>
  )
}

/**
 * A bar's fill, growing out from the left once (`.grid-progress-xp-bar`). In the hub's profile it grows
 * with the profile's arrival instead (late in it, once its card is in), and draws back as the profile leaves.
 */
function Fill({ width, children, style }: { width: DimensionValue; children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useMotionReduced()
  const reveal = useCascade()?.reveal ?? null
  const p = useSharedValue(reduced || reveal ? 1 : 0)
  useEffect(() => {
    if (reveal) return
    p.value = reduced ? 1 : withDelay(80, withTiming(1, { duration: 900, easing: EASE }))
  }, [p, reduced, reveal])
  const animated = useAnimatedStyle(() => {
    let grown = p.value
    if (reveal) {
      const x = Math.min(1, Math.max(0, (reveal.value - FILL_START) / FILL_SPAN))
      grown = 1 - (1 - x) * (1 - x) * (1 - x)
    }
    return { transform: [{ scaleX: Math.max(0.001, grown) }] }
  })
  return <Animated.View style={[styles.fill, { width }, style, animated]}>{children}</Animated.View>
}

/** Where on the profile's timeline the bars grow. Numbers, for the worklets. */
const FILL_START = CASCADE.content + 0.15
const FILL_SPAN = 1 - FILL_START

function StatStrip({ snapshot }: { snapshot: ProgressSnapshot }) {
  const items = [
    {
      label: snapshot.streak.atRisk ? "At risk" : "Streak",
      value: snapshot.streak.current > 0 ? `${snapshot.streak.current}d` : "—",
      detail: snapshot.streak.atRisk ? "Log today" : "Check-ins",
      warn: snapshot.streak.atRisk,
    },
    { label: "Best", value: snapshot.streak.best > 0 ? `${snapshot.streak.best}d` : "—", detail: "Longest run", warn: false },
    { label: "30-day", value: `${snapshot.consistency30}%`, detail: "Consistency", warn: false },
  ]
  return (
    <View style={styles.row2}>
      {items.map((item, i) => (
        <Card key={item.label} delay={80 + i * 70} style={styles.statCard}>
          <View accessible accessibilityLabel={`${item.label}: ${item.value}. ${item.detail}`} style={styles.center}>
            <T v="hudMicro" c={item.warn ? alpha(ORANGE_300, 0.8) : undefined}>
              {item.label}
            </T>
            <T size={text.xl} c={item.warn ? ORANGE_200 : colors.foreground} tabular style={styles.statValue}>
              {item.value}
            </T>
            <T size={px(10)} c={mutedFg(0.45)} style={styles.statDetail}>
              {item.detail}
            </T>
          </View>
        </Card>
      ))}
    </View>
  )
}

function TodayBoard({ snapshot }: { snapshot: ProgressSnapshot }) {
  const { today } = snapshot
  const pct = today.maxXp > 0 ? today.xp / today.maxXp : 0
  const rows = chunk(today.tracks, 4)
  return (
    <>
      <View style={styles.todayHead}>
        <View style={styles.grow}>
          <T v="hudTitle" accessibilityRole="header">
            {snapshot.isCurrent ? "Today" : formatShortDate(snapshot.asOf)}
          </T>
          <T size={px(12)} c={mutedFg(0.7)} style={styles.cue}>
            {today.cue}
          </T>
        </View>
        <View style={styles.todayGrade}>
          {today.grade ? (
            <DailyGradeBadge grade={today.grade} />
          ) : (
            <T size={text.sm} c={colors.mutedForeground} style={{ lineHeight: rem(1.25) }}>
              No daily grade
            </T>
          )}
          <T size={px(11)} c={colors.mutedForeground} tabular>
            {today.xp} XP
          </T>
        </View>
      </View>
      <View
        style={styles.xpTrack}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`${today.xp} of ${today.maxXp} XP`}
      >
        <Fill width={`${Math.min(100, Math.round(pct * 100))}%`}>
          <LinearGradient
            colors={["#9aaa20", "#c4d632", "#e8f27a"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.gradient}
          />
        </Fill>
      </View>
      {/* The grade folder's (i) opens the one explainer; the label beside it is the web's text trigger. */}
      <View style={styles.rules}>
        <GradeRulesInfo />
        <T size={text.xs} c={colors.mutedForeground} style={styles.rulesLabel}>
          How daily grades work
        </T>
      </View>
      <View style={styles.chips}>
        {rows.map((row, r) => (
          <View key={r} style={styles.chipRow}>
            {row.map((track, i) => {
              if (!track) return <View key={`gap-${i}`} style={styles.chipSlot} />
              const Icon = TRACK_ICONS[track.key]
              const meta = TRACK_META[track.key]
              const state = track.goalHit ? "goal hit" : track.logged ? "logged" : "not logged"
              return (
                <Enter key={track.key} delay={120 + (r * 4 + i) * 45} distance={12} duration={720} style={styles.chipSlot}>
                  <View
                    accessible
                    accessibilityLabel={`${meta.label}: ${state}`}
                    style={[
                      styles.chip,
                      track.goalHit ? styles.chipHit : track.logged ? styles.chipLogged : styles.chipIdle,
                    ]}
                  >
                    <Icon size={sp(3.5)} color={track.logged ? meta.color : IDLE_ICON} strokeWidth={2} />
                    <T size={px(9)} w="medium" c={mutedFg(0.7)} numberOfLines={1} style={styles.chipLabel}>
                      {meta.label}
                    </T>
                    <View
                      style={[
                        styles.chipDot,
                        {
                          backgroundColor: track.goalHit ? meta.color : track.logged ? alpha(meta.color, 0.4) : IDLE_DOT,
                          boxShadow: track.goalHit ? `0 0 7px ${meta.color}` : undefined,
                        },
                      ]}
                    />
                  </View>
                </Enter>
              )
            })}
          </View>
        ))}
      </View>
    </>
  )
}

/**
 * The 16-week heatmap. The cells are plain views under one touch surface (a
 * tap picks the cell under the finger by position) and one selection ring
 * that glides to the picked day: 112 tappable, animated cells cost most of
 * the time the profile took to open. VoiceOver reads the grid as one
 * adjustable element: swipe up or down to move through the days.
 */
function HeatmapCard({ snapshot }: { snapshot: ProgressSnapshot }) {
  const [selected, setSelected] = useState<string | null>(null)
  const [gridWidth, setGridWidth] = useState(0)
  const weeks = snapshot.heatmap
  const days = weeks.flatMap((week) => week.days).filter((cell) => cell.inRange)
  const active = (selected != null ? days.find((cell) => cell.date === selected) : undefined) ?? days.at(-1) ?? null
  const columns = Math.max(1, weeks.length)
  const size = gridWidth > 0 ? (gridWidth - (columns - 1) * HEAT_GAP) / columns : 0
  const pitch = size + HEAT_GAP
  const where = active ? findCell(weeks, active.date) : null

  const pick = (x: number, y: number) => {
    if (size <= 0) return
    const col = Math.min(columns - 1, Math.max(0, Math.floor(x / pitch)))
    const week = weeks[col]?.days ?? []
    const cell = week[Math.min(week.length - 1, Math.max(0, Math.floor(y / pitch)))]
    if (!cell?.inRange || cell.date === active?.date) return
    haptic("select")
    setSelected(cell.date)
  }
  const step = (by: number) => {
    const index = active ? days.findIndex((cell) => cell.date === active.date) : -1
    const next = days[Math.min(days.length - 1, Math.max(0, index + by))]
    if (next) setSelected(next.date)
  }

  return (
    <>
      <View style={styles.cardHead}>
        <T v="hudTitle" accessibilityRole="header">
          Consistency
        </T>
        <T v="hudEyebrow" tabular>
          {snapshot.daysLogged} days lit
        </T>
      </View>
      <View style={styles.heat}>
        <View style={styles.heatMarks}>
          {WEEKDAY_MARKS.map((label, i) => (
            <View key={i} style={styles.heatMark}>
              <T size={px(8)} c={mutedFg(0.4)} style={{ lineHeight: px(8) * 1.2 }}>
                {label}
              </T>
            </View>
          ))}
        </View>
        <Press
          onPress={(event) => pick(event.nativeEvent.locationX, event.nativeEvent.locationY)}
          feedback={false}
          pressedScale={1}
          onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}
          style={styles.heatGrid}
          accessibilityRole="adjustable"
          accessibilityLabel={`Consistency, last ${weeks.length} weeks. Swipe up or down to move through the days`}
          accessibilityValue={{ text: active ? describeDay(active) : "No days yet" }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(event) => step(event.nativeEvent.actionName === "increment" ? 1 : -1)}
        >
          {/* Not touch targets themselves, so a tap's position is read against the whole grid. */}
          <HeatCells weeks={weeks} />
          {where && size > 0 ? <HeatRing x={where.col * pitch} y={where.row * pitch} size={size} /> : null}
        </Press>
      </View>
      <View style={styles.heatFoot}>
        <ValueChange value={active?.date ?? ""} style={styles.grow}>
        <T size={px(11)} c={mutedFg(0.65)} numberOfLines={1}>
          {active?.inRange ? (
            <>
              <T size={px(11)} c={fg(0.8)} tabular>
                {formatShortDate(active.date)}
              </T>
              <T size={px(11)} c={mutedFg(0.4)}>
                {" · "}
              </T>
              {active.xp} XP
              {active.perfect ? " · Perfect" : active.checkIn ? " · Check-in" : " · Quiet"}
            </>
          ) : (
            "Tap a day"
          )}
        </T>
        </ValueChange>
        <View style={styles.legend} accessible accessibilityLabel="Heat scale, less to more">
          <T size={px(9)} c={mutedFg(0.4)} style={styles.legendWord}>
            Less
          </T>
          {INTENSITY_FILL.map((fill, i) => (
            <View key={fill} style={[styles.legendCell, { backgroundColor: fill, opacity: i === 0 ? 0.7 : 1 }]} />
          ))}
          <T size={px(9)} c={mutedFg(0.4)} style={styles.legendWord}>
            More
          </T>
        </View>
      </View>
    </>
  )
}

const HEAT_GAP = 3

/** The cells themselves: plain views, drawn once (a new pick only moves the ring). */
function HeatCells({ weeks }: { weeks: ProgressSnapshot["heatmap"] }) {
  return (
    <View style={styles.heatCells} pointerEvents="none">
      {weeks.map((week, wi) => (
        <View key={wi} style={styles.heatWeek}>
          {week.days.map((cell) => (
            <View
              key={cell.date}
              style={[
                styles.heatCell,
                {
                  backgroundColor: INTENSITY_FILL[cell.intensity],
                  boxShadow: cell.perfect ? "0 0 6px rgba(193, 192, 26, 0.55)" : undefined,
                },
              ]}
            />
          ))}
        </View>
      ))}
    </View>
  )
}

/** The ring around the picked day: glides from cell to cell and pops as it lands (the web cell's press scale). */
function HeatRing({ x, y, size }: { x: number; y: number; size: number }) {
  const reduced = useMotionReduced()
  const left = useSharedValue(x)
  const top = useSharedValue(y)
  const scale = useSharedValue(1)
  const placed = useRef(false)
  useEffect(() => {
    // The first place (and every place, with motion reduced) is taken at once.
    if (!placed.current || reduced) {
      placed.current = true
      left.value = x
      top.value = y
      return
    }
    left.value = withTiming(x, RING_GLIDE)
    top.value = withTiming(y, RING_GLIDE)
    scale.value = withSequence(withTiming(1.25, RING_POP), withTiming(1, RING_SETTLE))
  }, [x, y, reduced, left, top, scale])
  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: left.value }, { translateY: top.value }, { scale: scale.value }],
  }))
  return <Animated.View pointerEvents="none" style={[styles.heatRing, { width: size, height: size }, animated]} />
}

const RING_GLIDE = { duration: 220, easing: EASE, reduceMotion: ReduceMotion.System }
const RING_POP = { duration: 90, easing: EASE, reduceMotion: ReduceMotion.System }
const RING_SETTLE = { duration: 200, easing: EASE, reduceMotion: ReduceMotion.System }

function findCell(weeks: ProgressSnapshot["heatmap"], date: string): { col: number; row: number } | null {
  for (let col = 0; col < weeks.length; col++) {
    const row = weeks[col].days.findIndex((cell) => cell.date === date)
    if (row >= 0) return { col, row }
  }
  return null
}

function describeDay(cell: HeatmapCell): string {
  return `${formatShortDate(cell.date)}: ${cell.xp} XP${cell.perfect ? ", perfect" : cell.checkIn ? ", checked in" : ""}`
}

function TracksCard({ snapshot }: { snapshot: ProgressSnapshot }) {
  return (
    <>
      <T v="hudTitle" accessibilityRole="header" style={styles.cardTitle}>
        Tracks
      </T>
      <View style={styles.tracks}>
        {snapshot.tracks.map((track, i) => {
          const Icon = TRACK_ICONS[track.key]
          return (
            <Enter key={track.key} delay={90 + i * 55} distance={12} duration={720}>
              <View
                accessible
                accessibilityLabel={`${track.label}: ${track.streak > 0 ? `${track.streak} day streak` : "no streak"}, ${track.rate30}% over 30 days`}
              >
                <View style={styles.trackHead}>
                  <Icon size={sp(3.5)} color={track.color} strokeWidth={2} />
                  <T size={px(12)} w="medium" c={fg(0.9)} numberOfLines={1} style={styles.grow}>
                    {track.label}
                  </T>
                  <T size={px(10)} c={mutedFg(0.55)} tabular>
                    {track.streak > 0 ? `${track.streak}d` : "—"}
                    <T size={px(10)} c={mutedFg(0.3)}>
                      {" · "}
                    </T>
                    {track.rate30}%
                  </T>
                </View>
                <View style={styles.trackBar}>
                  <Fill width={`${track.rate30}%`} style={{ backgroundColor: track.color, opacity: 0.85 }} />
                </View>
              </View>
            </Enter>
          )
        })}
      </View>
    </>
  )
}

function MilestonesCard({ snapshot }: { snapshot: ProgressSnapshot }) {
  const rows = chunk(snapshot.milestones, 2)
  return (
    <>
      <T v="hudTitle" accessibilityRole="header" style={styles.cardTitle}>
        Milestones
      </T>
      <View style={styles.miles}>
        {rows.map((row, r) => (
          <View key={r} style={styles.row2}>
            {row.map((mile, i) => {
              if (!mile) return <View key={`gap-${i}`} style={styles.grow} />
              return (
                <Enter key={mile.id} delay={100 + (r * 2 + i) * 50} distance={12} duration={720} style={styles.mileSlot}>
                  <View
                    accessible
                    accessibilityLabel={`${mile.name}: ${mile.description}. ${mile.earned ? "Earned" : `${Math.round(mile.progress * 100)}% there`}`}
                    style={[styles.mile, mile.earned ? styles.mileEarned : styles.mileOpen]}
                  >
                    <View style={styles.mileHead}>
                      {mile.earned ? (
                        <Trophy size={sp(3.5)} color={colors.primary} strokeWidth={2} />
                      ) : (
                        <Sparkles size={sp(3.5)} color={mutedFg(0.45)} strokeWidth={2} />
                      )}
                      <T size={px(12)} w="semibold" c={fg(0.9)} numberOfLines={1} style={styles.grow}>
                        {mile.name}
                      </T>
                    </View>
                    <T size={px(10)} c={mutedFg(0.55)} style={{ lineHeight: leading.snug(px(10)) }}>
                      {mile.description}
                    </T>
                    {!mile.earned && (
                      <View style={styles.mileBar}>
                        <View style={[styles.mileFill, { width: `${Math.round(mile.progress * 100)}%` }]} />
                      </View>
                    )}
                  </View>
                </Enter>
              )
            })}
          </View>
        ))}
      </View>
    </>
  )
}

/** Rows of `size`, the last one padded with nulls so its cells keep the column width. */
function chunk<V>(items: V[], size: number): (V | null)[][] {
  const rows: (V | null)[][] = []
  for (let i = 0; i < items.length; i += size) {
    const row: (V | null)[] = items.slice(i, i + size)
    while (row.length < size) row.push(null)
    rows.push(row)
  }
  return rows
}

const RULES_OVERHANG = (sp(11) - sp(5)) / 2

const styles = StyleSheet.create({
  screen: { gap: sp(5) },
  grow: { flex: 1, minWidth: 0 },
  center: { alignItems: "center" },
  row2: { flexDirection: "row", gap: sp(2), alignSelf: "stretch" },
  empty: { alignItems: "center", justifyContent: "center", paddingHorizontal: sp(6), paddingVertical: sp(10) },
  emptyTitle: { marginTop: sp(3) },
  emptyText: { marginTop: sp(2), textAlign: "center" },
  skeleton: { alignItems: "center", gap: sp(5), paddingTop: sp(2) },
  skeletonRing: { width: rem(8.5), height: rem(8.5), borderRadius: radius.full, backgroundColor: white(0.04) },
  skeletonLine: { width: sp(28), height: sp(3), borderRadius: radius.full, backgroundColor: white(0.05) },
  skeletonTile: { flex: 1, height: rem(4.25), borderRadius: radius["2xl"], backgroundColor: white(0.04) },
  skeletonBlock: { alignSelf: "stretch", height: sp(24), borderRadius: radius["2xl"], backgroundColor: white(0.04) },
  card: {
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: white(0.03),
    padding: sp(3.5),
  },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: sp(3) },
  cardTitle: { marginBottom: sp(3) },
  statCard: { flex: 1, minWidth: 0, paddingHorizontal: sp(2.5), paddingVertical: sp(2.5) },
  statValue: { fontFamily: kellySlab, lineHeight: text.xl, letterSpacing: text.xl * -0.025, marginTop: sp(1) },
  statDetail: { marginTop: sp(1) },
  fill: { height: "100%", borderRadius: radius.full, overflow: "hidden", transformOrigin: "left" },
  gradient: { flex: 1 },
  todayHead: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: sp(3), marginBottom: sp(3) },
  cue: { marginTop: sp(1), lineHeight: leading.snug(px(12)) },
  todayGrade: { alignItems: "flex-end", flexShrink: 0 },
  xpTrack: { height: sp(1.5), borderRadius: radius.full, backgroundColor: white(0.06), overflow: "hidden", marginBottom: sp(3) },
  // The trigger is a 44pt target around its icon: pulled out so the icon sits on the card's edge and the
  // row takes the height of its text.
  rules: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    marginLeft: -(sp(11) - sp(4)) / 2,
    marginTop: -RULES_OVERHANG,
    marginBottom: sp(3) - RULES_OVERHANG,
  },
  rulesLabel: { lineHeight: rem(1), marginLeft: -sp(1) },
  chips: { gap: sp(1.5) },
  chipRow: { flexDirection: "row", gap: sp(1.5) },
  chipSlot: { flex: 1, minWidth: 0 },
  chip: {
    alignItems: "center",
    gap: sp(1),
    borderRadius: radius.xl,
    borderWidth: 1,
    paddingHorizontal: sp(1),
    paddingVertical: sp(2),
  },
  chipHit: { borderColor: white(0.1), backgroundColor: white(0.05) },
  chipLogged: { borderColor: white(0.06), backgroundColor: white(0.03) },
  chipIdle: { borderColor: white(0.04), opacity: 0.55 },
  chipLabel: { textTransform: "uppercase", letterSpacing: px(9) * 0.12 },
  chipDot: { width: sp(1.5), height: sp(1.5), borderRadius: radius.full },
  heat: { flexDirection: "row", gap: HEAT_GAP },
  heatMarks: { gap: HEAT_GAP, paddingRight: sp(0.5) + HEAT_GAP },
  heatMark: { flex: 1, justifyContent: "center" },
  heatGrid: { flex: 1, minWidth: 0 },
  heatCells: { flexDirection: "row", gap: HEAT_GAP },
  heatWeek: { flex: 1, gap: HEAT_GAP },
  heatCell: { aspectRatio: 1, borderRadius: 3, borderWidth: 1, borderColor: white(0.05) },
  heatRing: {
    position: "absolute",
    left: 0,
    top: 0,
    borderRadius: 3,
    boxShadow: `0 0 0 1px ${colors.background}, 0 0 0 2px ${alpha(colors.primary, 0.8)}`,
  },
  heatFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(2), marginTop: sp(3) },
  legend: { flexDirection: "row", alignItems: "center", gap: sp(1) },
  legendWord: { textTransform: "uppercase", letterSpacing: px(9) * 0.12 },
  legendCell: { width: sp(2), height: sp(2), borderRadius: 2 },
  tracks: { gap: sp(2.5) },
  trackHead: { flexDirection: "row", alignItems: "center", gap: sp(2), marginBottom: sp(1) },
  trackBar: { height: sp(1), borderRadius: radius.full, backgroundColor: white(0.06), overflow: "hidden" },
  miles: { gap: sp(2) },
  mileSlot: { flex: 1, minWidth: 0 },
  mile: { flex: 1, borderRadius: radius.xl, borderWidth: 1, paddingHorizontal: sp(2.5), paddingVertical: sp(2.5) },
  mileEarned: { borderColor: alpha(colors.primary, 0.25), backgroundColor: alpha(colors.primary, 0.07) },
  mileOpen: { borderColor: white(0.05), backgroundColor: white(0.02), opacity: 0.7 },
  mileHead: { flexDirection: "row", alignItems: "center", gap: sp(1.5), marginBottom: sp(1.5) },
  mileBar: { height: sp(1), borderRadius: radius.full, backgroundColor: white(0.06), overflow: "hidden", marginTop: sp(2) },
  mileFill: { height: "100%", borderRadius: radius.full, backgroundColor: white(0.25) },
})
