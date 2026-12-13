/**
 * The Profile screen: the athlete card (photo, name, plan, level, streak,
 * rank, the settings gear), then the Progress / Program / Stats tabs. Port of
 * src/components/hub/ProfilePanel.tsx. The tab bar pins under the header once
 * the card has scrolled away, and each tab keeps its own scroll position.
 */
import { useRouter } from "expo-router"
import {
  Activity,
  Camera,
  ChartNoAxesColumnIncreasing,
  Dumbbell,
  Settings,
  Target,
  Trophy,
  UserRound,
  type LucideIcon,
} from "lucide-react-native"
import { useEffect, useId, useRef, useState, type ComponentRef, type ReactNode } from "react"
import {
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native"
import Animated, { useAnimatedStyle, useDerivedValue, useSharedValue, withTiming } from "react-native-reanimated"
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg"

import type { ProgressSnapshot } from "@/lib/grid-progress"
import { TRAINING_SPLIT_DEFINITIONS, normalizeTrainingSplit } from "@/lib/workouts/training-split"
import { TRAINING_STYLE_DEFINITIONS, normalizeTrainingStyle } from "@/lib/workouts/training-style"

import type { SessionUser } from "~/api/session"
import { formatNumber, useOverview, useProgressSnapshot, type Overview } from "~/features/profile/data"
import { PhotoSettings } from "~/features/profile/PhotoSettings"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { ProfileSwitcher } from "~/features/profile/ProfileSwitcher"
import { ProgressTab } from "~/features/profile/ProgressTab"
import { TrackingTargetSettings } from "~/features/profile/TargetSettings"
import { TrainingSplitSettings, TrainingStyleSettings } from "~/features/profile/TrainingSettings"
import {
  Btn,
  Disclosure,
  EASE,
  Enter,
  HudDivider,
  MOTION_BASE,
  Panel,
  SectionHeading,
  Skeleton,
  StatTile,
  Tabs,
  leading,
  text,
  type TabOption,
} from "~/features/profile/ui"
import { Reveal, useHeld } from "~/features/profile/motion"
import { useUser } from "~/session/SessionContext"
import { alpha, colors, radius, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { Press } from "~/ui/Press"
import { SCREEN_GUTTER, Screen } from "~/ui/Screen"
import { T, kellySlab } from "~/ui/Text"
import { timing, useMotionReduced } from "~/ui/motion"

type ProfileView = "progress" | "program" | "stats"

const VIEWS: readonly TabOption<ProfileView>[] = [
  { value: "progress", label: "Progress", icon: ChartNoAxesColumnIncreasing },
  { value: "program", label: "Program", icon: Dumbbell },
  { value: "stats", label: "Stats", icon: Activity },
]

const ORANGE_200 = "#fed7aa"
const ORANGE_400 = "#fb923c"
/** `--motion-stagger`: the delay between one section's entrance and the next. */
const STAGGER = 60

export function ProfileScreen() {
  const user = useUser()
  return <ProfileContent key={user.id} user={user} />
}

function ProfileContent({ user }: { user: SessionUser }) {
  const router = useRouter()
  const { snapshot, loading } = useProgressSnapshot()
  const { overview, error, retry } = useOverview()
  const [view, setViewState] = useState<ProfileView>("progress")
  // Views mount on first visit and then stay mounted (hidden), so flipping between tabs never tears down
  // and rebuilds a whole settings tree.
  const [visited, setVisited] = useState<ReadonlySet<ProfileView>>(() => new Set<ProfileView>(["progress"]))
  const [pinned, setPinned] = useState(false)
  const [viewport, setViewport] = useState(0)
  const [tabsHeight, setTabsHeight] = useState(0)

  const scroller = useRef<ComponentRef<typeof ScrollView>>(null)
  const scrollY = useRef(0)
  /** Where the tab bar starts: past this offset it is pinned. */
  const tabsTop = useRef(0)
  const savedY = useRef<Partial<Record<ProfileView, number>>>({})
  const scrollTarget = useRef<number | null>(null)

  const setView = (next: ProfileView, toTabs = false) => {
    const y = scrollY.current
    if (next !== view) savedY.current[view] = y
    // With the card still showing the page stays where it is; once the tabs are pinned each tab returns
    // to where it was left (a tab not opened yet starts at its top).
    const isPinned = y >= tabsTop.current - 1
    scrollTarget.current = toTabs
      ? tabsTop.current
      : isPinned && next !== view
        ? Math.max(savedY.current[next] ?? 0, tabsTop.current)
        : null
    setViewState(next)
    setVisited((current) => (current.has(next) ? current : new Set(current).add(next)))
    if (next === view && scrollTarget.current != null) {
      scroller.current?.scrollTo({ y: scrollTarget.current, animated: true })
      scrollTarget.current = null
    }
  }

  // Once the newly shown tab has been laid out, move to its remembered position.
  useEffect(() => {
    const target = scrollTarget.current
    if (target == null) return
    scrollTarget.current = null
    const frame = requestAnimationFrame(() => scroller.current?.scrollTo({ y: target, animated: false }))
    return () => cancelAnimationFrame(frame)
  }, [view])

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y
    scrollY.current = y
    const next = y >= tabsTop.current - 1 && tabsTop.current > 0
    if (next !== pinned) setPinned(next)
  }

  // Held so the level block, which grows in once the snapshot lands, never empties while it shows.
  const level = useHeld(snapshot?.level)
  const streak = snapshot?.goalStreak?.current ?? 0
  const ranks = overview?.ranks
  const split = TRAINING_SPLIT_DEFINITIONS[normalizeTrainingSplit(user.trainingSplit)]
  const style = TRAINING_STYLE_DEFINITIONS[normalizeTrainingStyle(user.trainingStyle)]
  const accent = /^#[0-9a-f]{6}$/i.test(user.avatarColor) ? user.avatarColor : "#c4d632"
  const photoLabel = user.avatarUrl ? "Change profile photo" : "Add a profile photo"

  return (
    <Screen title="Profile" scroll={false}>
      <ScrollView
        ref={scroller}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onLayout={(event: LayoutChangeEvent) => setViewport(event.nativeEvent.layout.height)}
        stickyHeaderIndices={[1]}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* The tab bar pins once this has scrolled away, so its foot is measured here (a pinned bar reports where it is stuck, not where it starts). */}
        <View
          style={styles.heroWrap}
          onLayout={(event: LayoutChangeEvent) => {
            tabsTop.current = event.nativeEvent.layout.y + event.nativeEvent.layout.height
          }}
        >
        <Enter>
          <View style={styles.hero} accessibilityLabel="Athlete profile">
            <HeroWash accent={accent} />
            <View style={styles.heroTop}>
              <Press
                onPress={() => setView("program", true)}
                accessibilityLabel={photoLabel}
                pressedScale={0.95}
                style={styles.avatarButton}
              >
                <ProfileAvatar user={user} size="lg" noPhotoStyle="color" />
                <View style={styles.cameraBadge}>
                  <Camera size={sp(3)} color={colors.mutedForeground} strokeWidth={2} />
                </View>
              </Press>
              <View style={styles.heroText}>
                <T size={text["2xl"]} accessibilityRole="header" style={styles.name}>
                  {user.name}
                </T>
                <T size={text.sm} c={colors.mutedForeground} style={styles.plan}>
                  {split.label} · {style.label}
                </T>
              </View>
              <Btn size="icon" variant="outline" icon={Settings} onPress={() => router.push({ pathname: "/settings", params: { from: "profile" } })} accessibilityLabel="Open settings" />
            </View>

            <Reveal open={snapshot?.level != null}>
            {level && (
              <View style={styles.level}>
                <View style={styles.levelRow}>
                  <T size={text.lg} c={colors.primary} style={styles.levelName}>
                    Level {level.level}{" "}
                    <T size={text.sm} c={colors.mutedForeground} style={styles.kelly}>
                      · {level.name}
                    </T>
                  </T>
                  <T size={text.xs} c={colors.mutedForeground} tabular style={{ lineHeight: leading.snug(text.xs) }}>
                    {formatNumber(level.xp)} total XP
                  </T>
                </View>
                <View
                  style={styles.xpTrack}
                  accessible
                  accessibilityRole="progressbar"
                  accessibilityLabel={`XP toward level ${level.level + 1}`}
                  accessibilityValue={{ min: 0, max: level.xpForNext, now: level.xpIntoLevel }}
                >
                  <View
                    style={[
                      styles.xpFill,
                      { width: `${Math.max(0, Math.min(100, (level.xpIntoLevel / Math.max(level.xpForNext, 1)) * 100))}%` },
                    ]}
                  />
                </View>
                <T size={text.xs} c={colors.mutedForeground} style={styles.xpLeft}>
                  {formatNumber(level.xpForNext - level.xpIntoLevel)} XP to level {level.level + 1}
                </T>
              </View>
            )}
            </Reveal>

            <View style={styles.heroTiles}>
              <View style={[styles.heroTile, styles.streakTile]} accessible accessibilityLabel={`Goal streak: ${streak} ${streak === 1 ? "day" : "days"}`}>
                <T size={text.xs} c={ORANGE_200} style={{ lineHeight: leading.snug(text.xs) }}>
                  🔥 Goal streak
                </T>
                <T size={text.lg} tabular style={styles.heroTileValue}>
                  {streak} {streak === 1 ? "day" : "days"}
                </T>
              </View>
              <View
                style={[styles.heroTile, styles.rankTile]}
                accessible
                accessibilityLabel={`Community rank: ${ranks?.season == null ? "none yet" : `number ${ranks.season}`}`}
              >
                <View style={styles.rankLabel}>
                  <Trophy size={sp(3.5)} color={colors.primary} strokeWidth={2} />
                  <T size={text.xs} c={colors.primary} style={{ lineHeight: leading.snug(text.xs) }}>
                    Community rank
                  </T>
                </View>
                <T size={text.lg} tabular style={styles.heroTileValue}>
                  {ranks?.season == null ? "—" : `#${ranks.season}`}
                </T>
              </View>
            </View>
          </View>
        </Enter>
        </View>

        <View
          style={styles.tabsBar}
          onLayout={(event: LayoutChangeEvent) => setTabsHeight(event.nativeEvent.layout.height)}
        >
          <PinnedBacking pinned={pinned} />
          <Tabs label="Profile view" value={view} onChange={(next) => setView(next)} options={VIEWS} />
        </View>

        {/* Tall enough that the pinned position can always be reached, however short the tab. */}
        <View style={[styles.panes, { minHeight: Math.max(0, viewport - tabsHeight) }]}>
          {visited.has("progress") && (
            <Pane visible={view === "progress"}>
              <ProgressTab snapshot={snapshot} loading={loading} />
            </Pane>
          )}
          {visited.has("program") && (
            <Pane visible={view === "program"}>
              <Enter delay={STAGGER}>
                <PhotoSettings />
              </Enter>
              <Enter delay={STAGGER * 2}>
                <Disclosure title="Training plan" description={`${split.label} · ${style.label}`} icon={Dumbbell}>
                  <TrainingSplitSettings />
                  <HudDivider />
                  <TrainingStyleSettings />
                </Disclosure>
              </Enter>
              <Enter delay={STAGGER * 3}>
                <Disclosure title="Goals & targets" description="Steps, nutrition, sleep, cardio and more" icon={Target}>
                  <TrackingTargetSettings />
                </Disclosure>
              </Enter>
              <Enter delay={STAGGER * 4}>
                <Disclosure title="Account" description="Switch profiles or add someone new" icon={UserRound}>
                  <ProfileSwitcher />
                </Disclosure>
              </Enter>
            </Pane>
          )}
          {visited.has("stats") && (
            <Pane visible={view === "stats"}>
              <StatsTab snapshot={snapshot} overview={overview} error={error} retry={retry} />
            </Pane>
          )}
        </View>
      </ScrollView>
    </Screen>
  )
}

/** The profile colour falling in from the card's top-left corner. */
function HeroWash({ accent }: { accent: string }) {
  const id = useId()
  return (
    <View style={styles.fill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          {/* `radial-gradient(ellipse at 0% 0%, accent 22%, transparent 65%)`: the ellipse reaches the far corner. */}
          <RadialGradient id={id} cx="0" cy="0" r="1" gradientUnits="objectBoundingBox" gradientTransform="scale(1.4142)">
            <Stop offset="0" stopColor={accent} stopOpacity={0.22} />
            <Stop offset="0.65" stopColor={accent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  )
}

/** The pinned bar's solid backing and hairline, fading in as it pins and out as it lets go. */
function PinnedBacking({ pinned }: { pinned: boolean }) {
  const shown = useDerivedValue(() => withTiming(pinned ? 1 : 0, timing.fast), [pinned])
  const animated = useAnimatedStyle(() => ({ opacity: shown.value }))
  return <Animated.View pointerEvents="none" style={[styles.fill, styles.tabsBarPinned, animated]} />
}

/** One tab's content: kept mounted while hidden, and settling in each time it is shown (`.ui-view-enter`). */
function Pane({ visible, children }: { visible: boolean; children: ReactNode }) {
  const reduced = useMotionReduced()
  const p = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    if (!visible) return
    if (reduced) {
      p.value = 1
      return
    }
    p.value = 0
    p.value = withTiming(1, { duration: MOTION_BASE, easing: EASE })
  }, [visible, reduced, p])
  const animated = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * 6 }] }))
  return (
    <Animated.View
      style={[styles.pane, visible ? null : styles.hidden, animated]}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
    >
      {children}
    </Animated.View>
  )
}

function StatsTab({
  snapshot,
  overview,
  error,
  retry,
}: {
  snapshot: ProgressSnapshot | null
  overview: Overview | null
  error: boolean
  retry: () => void
}) {
  const stats = overview?.stats
  const ranks = overview?.ranks
  const track = (key: string) => snapshot?.today.tracks.find((entry) => entry.key === key)?.value ?? 0
  const rank = (value: number | null) => (value == null ? "—" : "#" + value)
  return (
    <>
      {snapshot && (
        <Stats
          index={1}
          title={snapshot.isCurrent ? "Today’s stats" : "Selected day"}
          icon={Activity}
          values={[
            ["Steps", formatNumber(track("steps"))],
            ["Workouts", formatNumber(track("training"))],
            ["Cardio minutes", formatNumber(track("cardio"))],
            ["Sleep hours", formatNumber(track("sleep"), 1)],
          ]}
        />
      )}
      {error && (
        <Enter>
        <View style={styles.statsError} accessibilityRole="alert">
          <T v="hudCaption" c={colors.mutedForeground} style={styles.statsErrorText}>
            Could not load profile stats.
          </T>
          <Press onPress={retry} hitSlop={12} pressedOpacity={0.6} accessibilityLabel="Retry loading profile stats">
            <T v="hudCaption" w="medium" c={colors.primary} style={styles.statsErrorText}>
              Retry
            </T>
          </Press>
        </View>
        </Enter>
      )}
      {!overview && !error && (
        <View style={styles.skeletons} accessibilityLabel="Loading profile stats" accessibilityState={{ busy: true }}>
          {[0, 1].map((i) => (
            <Skeleton key={i} style={styles.skeleton} />
          ))}
        </View>
      )}
      {ranks && (
        <Stats
          index={2}
          title="Community standings"
          icon={Trophy}
          values={[
            ["Today", rank(ranks.day)],
            ["This week", rank(ranks.week)],
            ["This month", rank(ranks.month)],
            ["All-time XP", rank(ranks.season)],
          ]}
        />
      )}
      {stats && (
        <>
          <Stats
            index={3}
            title="All-time training"
            icon={Dumbbell}
            values={[
              ["Steps", formatNumber(stats.steps)],
              ["Workouts", formatNumber(stats.workouts)],
              ["Cardio minutes", formatNumber(stats.cardioMinutes)],
              ["Miles run", formatNumber(stats.runMiles, 1)],
            ]}
          />
          <Stats
            index={4}
            title="Recovery & check-ins"
            icon={Activity}
            values={[
              ["Average sleep", stats.sleepAverage == null ? "—" : formatNumber(stats.sleepAverage, 1) + " hr"],
              ["Nights tracked", formatNumber(stats.nights)],
              ["Nutrition days", formatNumber(stats.nutritionDays)],
              ["Water logged", formatNumber(stats.waterOz, 1) + " oz"],
              ["Habit completions", formatNumber(stats.habits)],
              ["Journal entries", formatNumber(stats.journal)],
              ["Weigh-ins", formatNumber(stats.weighIns)],
            ]}
          />
        </>
      )}
    </>
  )
}

/** Read-only stat group: a section heading over two columns of stat tiles. */
function Stats({ index, title, icon, values }: { index: number; title: string; icon: LucideIcon; values: [string, string][] }) {
  const rows: [string, string][][] = []
  for (let i = 0; i < values.length; i += 2) rows.push(values.slice(i, i + 2))
  return (
    <Enter delay={STAGGER * index}>
      <Panel style={styles.stats}>
        <SectionHeading icon={icon} title={title} />
        <HudDivider />
        <View style={styles.statRows}>
          {rows.map((row) => (
            <View key={row[0][0]} style={styles.statRow}>
              {row.map(([label, value]) => (
                <StatTile key={label} label={label} value={value} />
              ))}
              {row.length === 1 ? <View style={styles.statGap} /> : null}
            </View>
          ))}
        </View>
      </Panel>
    </Enter>
  )
}

const styles = StyleSheet.create({
  fill: { ...absoluteFill },
  content: { paddingHorizontal: SCREEN_GUTTER, paddingTop: sp(4), paddingBottom: sp(16) },
  hero: {
    borderRadius: radius["3xl"],
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: colors.card,
    padding: sp(4),
    overflow: "hidden",
  },
  // With the tab bar's own padding this makes the web's 1rem between the card, the tabs and the tab's content.
  heroWrap: { paddingBottom: sp(2) },
  heroTop: { flexDirection: "row", alignItems: "flex-start", gap: sp(3.5) },
  avatarButton: { borderRadius: radius.full },
  cameraBadge: {
    position: "absolute",
    right: -sp(0.5),
    bottom: -sp(0.5),
    width: sp(5),
    height: sp(5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  heroText: { flex: 1, minWidth: 0 },
  kelly: { fontFamily: kellySlab, letterSpacing: 0 },
  name: { fontFamily: kellySlab, letterSpacing: 0, lineHeight: leading.tight(text["2xl"]) },
  plan: { marginTop: sp(1), lineHeight: leading.snug(text.sm) },
  level: { marginTop: sp(5), paddingTop: sp(4), borderTopWidth: 1, borderTopColor: white(0.1) },
  levelRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: sp(3),
    rowGap: sp(1),
  },
  levelName: { fontFamily: kellySlab, letterSpacing: 0, lineHeight: leading.snug(text.lg) },
  xpTrack: { marginTop: sp(2), height: sp(1.5), borderRadius: radius.full, backgroundColor: white(0.1), overflow: "hidden" },
  xpFill: { height: "100%", borderRadius: radius.full, backgroundColor: colors.primary },
  xpLeft: { marginTop: sp(1), lineHeight: leading.snug(text.xs) },
  heroTiles: { flexDirection: "row", gap: sp(2), marginTop: sp(4) },
  heroTile: { flex: 1, minWidth: 0, borderRadius: radius.xl, borderWidth: 1, padding: sp(2.5) },
  streakTile: { borderColor: alpha(ORANGE_400, 0.15), backgroundColor: alpha(ORANGE_400, 0.1) },
  rankTile: { borderColor: alpha(colors.primary, 0.15), backgroundColor: alpha(colors.primary, 0.1) },
  rankLabel: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  heroTileValue: { fontFamily: kellySlab, letterSpacing: 0, lineHeight: leading.snug(text.lg), marginTop: sp(1) },
  // Full-bleed so that, pinned, it covers what scrolls under it from edge to edge.
  tabsBar: { marginHorizontal: -SCREEN_GUTTER, paddingHorizontal: SCREEN_GUTTER, paddingVertical: sp(2) },
  tabsBarPinned: { backgroundColor: colors.background, borderBottomWidth: 1, borderBottomColor: white(0.07) },
  panes: { paddingTop: sp(2) },
  pane: { gap: sp(4) },
  hidden: { display: "none" },
  stats: { padding: sp(4), gap: sp(5) },
  statRows: { gap: sp(2) },
  statRow: { flexDirection: "row", gap: sp(2) },
  statGap: { flex: 1 },
  statsError: { flexDirection: "row", alignItems: "center", gap: sp(1.5), paddingHorizontal: sp(1) },
  statsErrorText: { letterSpacing: 0 },
  skeletons: { gap: sp(4) },
  skeleton: { height: sp(36), borderRadius: radius["2xl"] },
})
