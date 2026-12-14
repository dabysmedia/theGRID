/**
 * The profile: the athlete card (photo, name, plan, level, streak, rank), then
 * the Progress / Program / Stats tabs. Port of src/components/hub/ProfilePanel.tsx.
 * It is not a screen of its own: the hub shows it in place of its feed, under
 * the hub's floating header (see HubScreen and ./profileView), whose avatar
 * slot holds the settings gear meanwhile. It arrives from the top down on the
 * hub's timeline (./cascade), its photo flown in from the header
 * (./AvatarFlight). It scrolls under the header the way the feed does, the tab
 * bar pins just below it once the card has scrolled away, and each tab keeps
 * its own scroll position.
 *
 * Opening it should cost little: the card and the tab bar mount first and the
 * tab's content a frame later, each tab mounts on its first visit, and the
 * Program tab's settings cards build their forms when first opened.
 */
import {
  Activity,
  Camera,
  ChartNoAxesColumnIncreasing,
  Dumbbell,
  Target,
  Trophy,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react-native"
import { useEffect, useId, useRef, useState, type ComponentRef, type ReactNode } from "react"
import { StyleSheet, View, type LayoutChangeEvent } from "react-native"
import Animated, {
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated"
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg"

import type { ProgressSnapshot } from "@/lib/grid-progress"
import { TRAINING_SPLIT_DEFINITIONS, normalizeTrainingSplit } from "@/lib/workouts/training-split"
import { TRAINING_STYLE_DEFINITIONS, normalizeTrainingStyle } from "@/lib/workouts/training-style"

import type { SessionUser } from "~/api/session"
import { CommunitiesSettings } from "~/features/communities/CommunitiesSettings"
import { PlanSetupRow } from "~/features/onboarding/PlanSetupRow"
import { formatNumber, useOverview, useProgressSnapshot, type Overview } from "~/features/profile/data"
import { PhotoSettings } from "~/features/profile/PhotoSettings"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { ProfileSwitcher } from "~/features/profile/ProfileSwitcher"
import { ProgressTab } from "~/features/profile/ProgressTab"
import { TrackingTargetSettings } from "~/features/profile/TargetSettings"
import { TrainingSplitSettings, TrainingStyleSettings } from "~/features/profile/TrainingSettings"
import {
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
import { CASCADE, CASCADE_SPAN, Cascade, HANDOFF, ProfileCascade } from "~/features/profile/cascade"
import { Reveal, useHeld } from "~/features/profile/motion"
import { useProfileShown } from "~/features/profile/profileView"
import { useUser } from "~/session/SessionContext"
import { alpha, colors, radius, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { Press } from "~/ui/Press"
import { SCREEN_GUTTER } from "~/ui/Screen"
import { T, kellySlab } from "~/ui/Text"
import { timing, useMotionReduced } from "~/ui/motion"

type ProfileTab = "progress" | "program" | "stats"

const VIEWS: readonly TabOption<ProfileTab>[] = [
  { value: "progress", label: "Progress", icon: ChartNoAxesColumnIncreasing },
  { value: "program", label: "Program", icon: Dumbbell },
  { value: "stats", label: "Stats", icon: Activity },
]

const ORANGE_200 = "#fed7aa"
const ORANGE_400 = "#fb923c"
/** `--motion-stagger`: the delay between one section's entrance and the next. */
const STAGGER = 60

/** The card's padding and the space above it: the photo's place (PROFILE_PHOTO) is worked out from them. */
const CONTENT_TOP = sp(4)
const HERO_PAD = sp(4)
const HERO_BORDER = 1

/**
 * Where the card's photo sits, from the left of the profile and from the top of its content (add the
 * header's height, take away the scroll): the avatar flies here from the header. Kept in step with the
 * styles below (`content`, `hero`, `heroTop`) and ProfileAvatar's `lg` size.
 */
export const PROFILE_PHOTO = {
  x: SCREEN_GUTTER + HERO_BORDER + HERO_PAD,
  y: CONTENT_TOP + HERO_BORDER + HERO_PAD,
  size: sp(14),
} as const

/**
 * The profile as the hub shows it. `topInset` is the height of the hub's
 * floating header (the content starts below it and scrolls up under it);
 * `scrollY` receives the scroll offset, for the header's frost and the
 * avatar's flight; `reveal` is the hub's timeline, 0 (the feed) to 1.
 */
export function ProfileView({
  topInset,
  scrollY,
  reveal,
}: {
  topInset: number
  scrollY: SharedValue<number>
  reveal: SharedValue<number>
}) {
  const user = useUser()
  return (
    <ProfileCascade reveal={reveal}>
      <ProfileContent key={user.id} user={user} topInset={topInset} scrollY={scrollY} reveal={reveal} />
    </ProfileCascade>
  )
}

function ProfileContent({
  user,
  topInset,
  scrollY,
  reveal,
}: {
  user: SessionUser
  topInset: number
  scrollY: SharedValue<number>
  reveal: SharedValue<number>
}) {
  const { snapshot, loading } = useProgressSnapshot()
  const { overview, error, retry } = useOverview()
  // Kept built while the feed shows (HubScreen): nothing in it may take a touch then.
  const shown = useProfileShown()
  const [view, setViewState] = useState<ProfileTab>("progress")
  // Views mount on first visit and then stay mounted (hidden), so flipping between tabs never tears down
  // and rebuilds a whole settings tree.
  const [visited, setVisited] = useState<ReadonlySet<ProfileTab>>(() => new Set<ProfileTab>(["progress"]))
  const [viewport, setViewport] = useState(0)
  const [tabsHeight, setTabsHeight] = useState(0)
  // The card and the tab bar go up first; the tab's content follows a frame later, so the profile is
  // on screen at once instead of after everything in it has been built.
  const [contentReady, setContentReady] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setContentReady(true))
    return () => cancelAnimationFrame(frame)
  }, [])

  const scroller = useRef<ComponentRef<typeof Animated.ScrollView>>(null)
  /** The scroll offset at which the tab bar pins (just under the hub's header); 0 until measured. */
  const pinAt = useSharedValue(0)
  const savedY = useRef<Partial<Record<ProfileTab, number>>>({})
  const scrollTarget = useRef<number | null>(null)

  // A new profile (another one signed in) starts at the top.
  useEffect(() => {
    scrollY.set(0)
  }, [scrollY])
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.set(event.contentOffset.y)
    },
  })
  // Past the pin line the tab bar is carried down by as much as the page has scrolled on.
  const tabsPin = useAnimatedStyle(() => ({
    transform: [{ translateY: pinAt.value > 0 ? Math.max(0, scrollY.value - pinAt.value) : 0 }],
  }))

  const setView = (next: ProfileTab, toTabs = false) => {
    const y = scrollY.get()
    const pin = pinAt.get()
    if (next !== view) savedY.current[view] = y
    // With the card still showing the page stays where it is; once the tabs are pinned each tab returns
    // to where it was left (a tab not opened yet starts at its top).
    const isPinned = y >= pin - 1
    scrollTarget.current = toTabs
      ? pin
      : isPinned && next !== view
        ? Math.max(savedY.current[next] ?? 0, pin)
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

  // Held so the level block, which grows in once the snapshot lands, never empties while it shows.
  const level = useHeld(snapshot?.level)
  const streak = snapshot?.goalStreak?.current ?? 0
  const ranks = overview?.ranks
  const split = TRAINING_SPLIT_DEFINITIONS[normalizeTrainingSplit(user.trainingSplit)]
  const style = TRAINING_STYLE_DEFINITIONS[normalizeTrainingStyle(user.trainingStyle)]
  const accent = /^#[0-9a-f]{6}$/i.test(user.avatarColor) ? user.avatarColor : "#c4d632"
  const photoLabel = user.avatarUrl ? "Change profile photo" : "Add a profile photo"

  return (
      <Animated.ScrollView
        ref={scroller}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onLayout={(event: LayoutChangeEvent) => setViewport(event.nativeEvent.layout.height)}
        contentContainerStyle={[styles.content, { paddingTop: topInset + CONTENT_TOP }]}
        scrollIndicatorInsets={{ top: topInset }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* The tab bar pins once this has scrolled up under the header: its foot is where the bar starts. */}
        <View
          style={styles.heroWrap}
          onLayout={(event: LayoutChangeEvent) => {
            pinAt.set(Math.max(0, event.nativeEvent.layout.y + event.nativeEvent.layout.height - topInset))
          }}
        >
        <Cascade at={CASCADE.card}>
          <View style={styles.hero} accessibilityLabel="Athlete profile">
            <HeroWash accent={accent} />
            <View style={styles.heroTop}>
              <Press
                onPress={() => setView("program", true)}
                accessibilityLabel={photoLabel}
                pressedScale={0.95}
                style={styles.avatarButton}
              >
                {/* The photo is the header's avatar, flown here: it shows once the flight has landed. */}
                <LandedPhoto reveal={reveal}>
                  <ProfileAvatar user={user} size="lg" noPhotoStyle="color" />
                </LandedPhoto>
                {/* The badge is the card's own: it fades in on the photo once that has landed. */}
                <Cascade at={LANDED} span={BADGE_SPAN} drop={0} style={styles.cameraBadge}>
                  <Camera size={sp(3)} color={colors.mutedForeground} strokeWidth={2} />
                </Cascade>
              </Press>
              <View style={styles.heroText}>
                <T size={text["2xl"]} accessibilityRole="header" style={styles.name}>
                  {user.name}
                </T>
                <T size={text.sm} c={colors.mutedForeground} style={styles.plan}>
                  {split.label} · {style.label}
                </T>
              </View>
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
        </Cascade>
        </View>

        {/* It stops just under the hub's header, carried down on the UI thread as the page scrolls on
            (as the feed holds its headers). The scroll view's own sticky headers would stop at its top
            edge, which is behind the header. */}
        <Animated.View
          style={[styles.tabsBar, tabsPin]}
          // box-none lets a touch beside the tabs reach the page; while the profile is put away, none at
          // all (the browser build would otherwise hand the tabs touches meant for the feed above them).
          pointerEvents={shown ? "box-none" : "none"}
          onLayout={(event: LayoutChangeEvent) => setTabsHeight(event.nativeEvent.layout.height)}
        >
          <PinnedBacking scrollY={scrollY} pinAt={pinAt} reveal={reveal} />
          <Cascade at={CASCADE.tabs}>
            <Tabs label="Profile view" value={view} onChange={(next) => setView(next)} options={VIEWS} />
          </Cascade>
        </Animated.View>

        {/* Tall enough that the pinned position can always be reached, however short the tab. */}
        <Cascade at={CASCADE.content} style={[styles.panes, { minHeight: Math.max(0, viewport - topInset - tabsHeight) }]}>
          {visited.has("progress") && contentReady && (
            <Pane visible={view === "progress"}>
              <ProgressTab snapshot={snapshot} loading={loading} />
            </Pane>
          )}
          {visited.has("program") && (
            <Pane visible={view === "program"}>
              <Enter delay={STAGGER}>
                <PhotoSettings />
              </Enter>
              <Enter delay={STAGGER * 1.5}>
                <PlanSetupRow />
              </Enter>
              <Enter delay={STAGGER * 2}>
                <Disclosure lazy title="Training plan" description={`${split.label} · ${style.label}`} icon={Dumbbell}>
                  <TrainingSplitSettings />
                  <HudDivider />
                  <TrainingStyleSettings />
                </Disclosure>
              </Enter>
              <Enter delay={STAGGER * 3}>
                <Disclosure lazy title="Goals & targets" description="Steps, nutrition, sleep, cardio and more" icon={Target}>
                  <TrackingTargetSettings />
                </Disclosure>
              </Enter>
              <Enter delay={STAGGER * 4}>
                <Disclosure lazy title="Communities" description="Who sees your activity: your crews, invites and organizers" icon={Users}>
                  <CommunitiesSettings />
                </Disclosure>
              </Enter>
              <Enter delay={STAGGER * 5}>
                <Disclosure lazy title="Account" description="Switch profiles or add someone new" icon={UserRound}>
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
        </Cascade>
      </Animated.ScrollView>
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

/**
 * The pinned bar's solid backing and hairline, fading in as it pins and out as it lets go. Watched on the
 * UI thread, so scrolling sends nothing to JS. Comes and goes with the tab bar as the profile does.
 */
function PinnedBacking({
  scrollY,
  pinAt,
  reveal,
}: {
  scrollY: SharedValue<number>
  pinAt: SharedValue<number>
  reveal: SharedValue<number>
}) {
  const shown = useSharedValue(0)
  useAnimatedReaction(
    () => pinAt.value > 0 && scrollY.value >= pinAt.value - 1,
    (pinned, was) => {
      if (pinned !== was) shown.value = withTiming(pinned ? 1 : 0, timing.fast)
    },
  )
  const animated = useAnimatedStyle(() => {
    const x = Math.min(1, Math.max(0, (reveal.value - TABS_AT) / CASCADE_SPAN))
    return { opacity: shown.value * (1 - (1 - x) * (1 - x) * (1 - x)) }
  })
  return <Animated.View pointerEvents="none" style={[styles.fill, styles.tabsBarPinned, animated]} />
}

/** For the worklets: where the tab bar comes in on the timeline, and where the photo has landed. */
const TABS_AT = CASCADE.tabs
const LANDED = HANDOFF.high
/** The camera badge fades in over the rest of the way once the photo has landed. */
const BADGE_SPAN = 1 - LANDED

/**
 * The card's photo, hidden while its stand-in is in the air (AvatarFlight): there is only ever one on
 * screen. It shows the moment the flight lands, in exactly the stand-in's place.
 */
function LandedPhoto({ reveal, children }: { reveal: SharedValue<number>; children: ReactNode }) {
  const animated = useAnimatedStyle(() => ({ opacity: reveal.value >= LANDED ? 1 : 0 }))
  return <Animated.View style={animated}>{children}</Animated.View>
}

/**
 * One tab's content: kept mounted while hidden, and settling in each time it is shown again
 * (`.ui-view-enter`). The first showing is the profile's own arrival, so it has no motion of its own.
 */
function Pane({ visible, children }: { visible: boolean; children: ReactNode }) {
  const reduced = useMotionReduced()
  const p = useSharedValue(1)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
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
  content: { paddingHorizontal: SCREEN_GUTTER, paddingBottom: sp(16) },
  hero: {
    borderRadius: radius["3xl"],
    borderWidth: HERO_BORDER,
    borderColor: white(0.1),
    backgroundColor: colors.card,
    padding: HERO_PAD,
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
  // Above the panes, which scroll up under it once it is pinned.
  tabsBar: { marginHorizontal: -SCREEN_GUTTER, paddingHorizontal: SCREEN_GUTTER, paddingVertical: sp(2), zIndex: 1 },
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
