/**
 * The profile, social first: a card with your banner and photo, name, level, the line you wrote
 * about yourself, your community, and three figures (goal streak, rank, trophies), with Edit
 * profile beside the photo. Below it the trophy case (a shelf you swipe through, the three you
 * pinned at the front; the locked ones in their own sheet), then the Progress / Program / Stats
 * tabs, and at the foot the account: Sign out and Delete.
 * Grew out of src/components/hub/ProfilePanel.tsx.
 * It is not a screen of its own: the hub shows it in place of its feed, under
 * the hub's floating header (see HubScreen and features/hub/hubView), whose
 * avatar slot holds the settings gear meanwhile. It arrives from the top down
 * on its timeline in the hub (./cascade), its photo flown in from the header
 * (./AvatarFlight), and gives way to Settings the way the feed gives way to it. It scrolls under the header the way the feed does, the tab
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
  Palmtree,
  PenLine,
  Target,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react-native"
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react"
import { StyleSheet, View, type LayoutChangeEvent } from "react-native"
import Animated, {
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated"

import type { ProgressSnapshot } from "@/lib/grid-progress"
import { TRAINING_SPLIT_DEFINITIONS, normalizeTrainingSplit } from "@/lib/workouts/training-split"
import { TRAINING_STYLE_DEFINITIONS, normalizeTrainingStyle } from "@/lib/workouts/training-style"

import type { SessionUser } from "~/api/session"
import { CommunitiesSettings } from "~/features/communities/CommunitiesSettings"
import { Landed } from "~/features/hub/Flight"
import { useHubView } from "~/features/hub/hubView"
import { CardWash, CARD_PAD, COVER_H, PROFILE_PHOTO_SIZE, PROFILE_PHOTO_SPOT, VIEW_TOP, cardStyles } from "~/features/hub/viewCard"
import { PlanSetupRow } from "~/features/onboarding/PlanSetupRow"
import { formatNumber, useOverview, useProgressSnapshot, type Overview } from "~/features/profile/data"
import { Cover } from "~/features/profile/Cover"
import { EditProfile } from "~/features/profile/EditProfile"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { AccountFooter } from "~/features/profile/AccountFooter"
import { ProgressTab } from "~/features/profile/ProgressTab"
import { TrackingTargetSettings } from "~/features/profile/TargetSettings"
import { TrainingSplitSettings, TrainingStyleSettings } from "~/features/profile/TrainingSettings"
import {
  VACATION_PATH,
  VacationModeSettings,
  vacationSummary,
  type VacationState,
} from "~/features/settings/VacationModeSettings"
import { useApi } from "~/data/query"
import { useCommunities } from "~/features/communities/api"
import { useTrophyCase } from "~/features/trophies/data"
import { LockedTrophies } from "~/features/trophies/LockedTrophies"
import { TrophyCaseSection } from "~/features/trophies/TrophyCase"
import { TrophyViewer } from "~/features/trophies/TrophyViewer"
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
import { CASCADE, CASCADE_SPAN, Cascade, HANDOFF, ViewCascade } from "~/features/profile/cascade"
import { Reveal, useHeld } from "~/features/profile/motion"
import { useUser } from "~/session/SessionContext"
import { alpha, colors, mutedFg, px, radius, sp, white } from "~/theme"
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

/** `--motion-stagger`: the delay between one section's entrance and the next. */
const STAGGER = 60

/**
 * Where the card's photo sits, from the left of the profile and from the top of its content (add the
 * header's height, take away the scroll): the avatar flies here from the header, onto the banner's edge.
 */
export const PROFILE_PHOTO = PROFILE_PHOTO_SPOT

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
    <ViewCascade reveal={reveal}>
      <ProfileContent key={user.id} user={user} topInset={topInset} scrollY={scrollY} reveal={reveal} />
    </ViewCascade>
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
  const trophies = useTrophyCase()
  const [openTrophy, setOpenTrophy] = useState<string | null>(null)
  const [caseOpen, setCaseOpen] = useState(false)
  const [lockedOpen, setLockedOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const communities = useCommunities().data
  const community = communities?.communities.find((entry) => entry.id === communities.activeCommunityId)
  // Kept built while the feed (or Settings, over it) shows (HubScreen): nothing in it may take a touch then.
  const shown = useHubView() === "profile"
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
  /** Where the trophy case starts, in the scroll's content (the Trophies figure brings it up). */
  const caseY = useRef(0)
  const heroY = useRef(0)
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
  const vacationLine = vacationSummary(useApi<VacationState>(VACATION_PATH).data)
  const accent = /^#[0-9a-f]{6}$/i.test(user.avatarColor) ? user.avatarColor : "#c4d632"
  const joined = overview?.joinedAt
    ? new Date(overview.joinedAt).toLocaleDateString(undefined, { month: "short", year: "numeric" })
    : null
  const identity = [community?.name, joined ? `Since ${joined}` : null].filter(Boolean).join(" · ")
  const openEntry = trophies.entries.find((entry) => entry.trophy.id === openTrophy) ?? null
  const showcase = trophies.data?.showcase ?? []
  // What the member pinned themselves. Until they pin any, the front holds their best three, picked
  // for them; pinning then starts from nothing rather than asking which of those to swap out.
  const pinnedIds = trophies.data?.showcasePinned ? showcase : []
  // The Trophies figure on the card: bring the case up under the header.
  const toCase = () => {
    scroller.current?.scrollTo({ y: Math.max(0, heroY.current + caseY.current - topInset - VIEW_TOP), animated: true })
  }

  return (
    <>
      <Animated.ScrollView
        ref={scroller}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onLayout={(event: LayoutChangeEvent) => setViewport(event.nativeEvent.layout.height)}
        contentContainerStyle={[styles.content, { paddingTop: topInset + VIEW_TOP }]}
        scrollIndicatorInsets={{ top: topInset }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* The tab bar pins once this has scrolled up under the header: its foot is where the bar starts. */}
        <View
          style={styles.heroWrap}
          onLayout={(event: LayoutChangeEvent) => {
            heroY.current = event.nativeEvent.layout.y
            pinAt.set(Math.max(0, event.nativeEvent.layout.y + event.nativeEvent.layout.height - topInset))
          }}
        >
        <Cascade at={CASCADE.card}>
          <View style={[cardStyles.card, styles.card]} accessibilityLabel="Your profile">
            <CardWash accent={accent} />
            <Cover preset={user.coverPreset} photo={user.coverUrl} style={styles.cover} />
            <View style={styles.cardBody}>
              <View style={styles.photoRow}>
                <Press onPress={() => setEditing(true)} accessibilityLabel="Edit profile photo and banner" pressedScale={0.95} style={styles.avatarButton}>
                  {/* The photo is the header's avatar, flown here: it shows once the flight has landed. */}
                  <Landed reveal={reveal}>
                    <View style={styles.avatarRing}>
                      <ProfileAvatar user={user} size="xl" noPhotoStyle="color" />
                    </View>
                  </Landed>
                  {/* The badge is the card's own: it fades in on the photo once that has landed. */}
                  <Cascade at={LANDED} span={BADGE_SPAN} drop={0} style={styles.cameraBadge}>
                    <Camera size={sp(3)} color={colors.mutedForeground} strokeWidth={2} />
                  </Cascade>
                </Press>
                <Btn size="sm" variant="outline" icon={PenLine} onPress={() => setEditing(true)} style={styles.editButton}>
                  Edit profile
                </Btn>
              </View>

              <T size={text["2xl"]} accessibilityRole="header" numberOfLines={2} style={styles.name}>
                {user.name}
              </T>
              <Reveal open={level != null}>
                {level ? (
                  <View style={styles.levelRow}>
                    <View style={styles.levelChip}>
                      <T size={px(11)} w="bold" c={colors.primary} style={styles.levelChipNumber} tabular>
                        LVL {level.level}
                      </T>
                      <T size={text.xs} c={colors.foreground} style={styles.kelly}>
                        {level.name}
                      </T>
                    </View>
                    {identity ? (
                      <T size={text.xs} c={colors.mutedForeground} numberOfLines={1} style={styles.identity}>
                        {identity}
                      </T>
                    ) : null}
                  </View>
                ) : null}
              </Reveal>
              {user.bio ? (
                <T size={text.sm} c={colors.foreground} style={styles.bio}>
                  {user.bio}
                </T>
              ) : (
                <Press onPress={() => setEditing(true)} accessibilityLabel="Add a bio" pressedOpacity={0.6} style={styles.addBio} hitSlop={6}>
                  <T size={text.sm} c={mutedFg(0.7)}>
                    Add a line about yourself
                  </T>
                </Press>
              )}

              <Reveal open={snapshot?.level != null}>
                {level && (
                  <View style={styles.level}>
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
                    <View style={styles.xpRow}>
                      <T size={text.xs} c={colors.mutedForeground} tabular style={styles.xpText}>
                        {formatNumber(level.xp)} XP
                      </T>
                      <T size={text.xs} c={colors.mutedForeground} tabular style={styles.xpText}>
                        {formatNumber(level.xpForNext - level.xpIntoLevel)} to level {level.level + 1}
                      </T>
                    </View>
                  </View>
                )}
              </Reveal>

              <View style={styles.figures}>
                <Figure value={String(streak)} label="Goal streak" a11y={`Goal streak: ${streak} ${streak === 1 ? "day" : "days"}`} />
                <View style={styles.figureRule} />
                <Figure
                  value={ranks?.season == null ? "—" : `#${ranks.season}`}
                  label="Rank"
                  a11y={`Community rank: ${ranks?.season == null ? "none yet" : `number ${ranks.season}`}`}
                />
                <View style={styles.figureRule} />
                <Figure
                  value={trophies.loading ? "—" : String(trophies.earned)}
                  label="Trophies"
                  a11y={`Trophies: ${trophies.earned} won. Show the trophy case.`}
                  onPress={toCase}
                />
              </View>
            </View>
          </View>
        </Cascade>
        <Cascade at={CASCADE.tabs} style={styles.case}>
          <View onLayout={(event: LayoutChangeEvent) => (caseY.current = event.nativeEvent.layout.y)}>
            <TrophyCaseSection
              entries={trophies.entries}
              showcase={showcase}
              pinned={trophies.data?.showcasePinned ?? false}
              loading={trophies.loading}
              error={trophies.error}
              retry={trophies.retry}
              open={caseOpen}
              onToggle={() => setCaseOpen((open) => !open)}
              onOpen={setOpenTrophy}
              onLocked={() => setLockedOpen(true)}
            />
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
                <PlanSetupRow />
              </Enter>
              <Enter delay={STAGGER * 2}>
                <Disclosure lazy title="Training plan" description={`${split.label} · ${style.label}`} icon={Dumbbell}>
                  <TrainingSplitSettings />
                  <HudDivider />
                  <TrainingStyleSettings />
                </Disclosure>
              </Enter>
              <Enter delay={STAGGER * 2.5}>
                <Disclosure lazy title="Vacation mode" description={vacationLine} icon={Palmtree}>
                  <VacationModeSettings heading={false} />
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
            </Pane>
          )}
          {visited.has("stats") && (
            <Pane visible={view === "stats"}>
              <StatsTab snapshot={snapshot} overview={overview} error={error} retry={retry} />
            </Pane>
          )}
        </Cascade>
        <Cascade at={CASCADE.content}>{contentReady ? <AccountFooter /> : null}</Cascade>
      </Animated.ScrollView>
      <TrophyViewer entry={openEntry} showcase={pinnedIds} onClose={() => setOpenTrophy(null)} />
      <LockedTrophies visible={lockedOpen} entries={trophies.entries} showcase={pinnedIds} onClose={() => setLockedOpen(false)} />
      <EditProfile visible={editing} onClose={() => setEditing(false)} />
    </>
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

/** One of the card's three figures: the number over its label. Tappable when it leads somewhere. */
function Figure({ value, label, a11y, onPress }: { value: string; label: string; a11y: string; onPress?: () => void }) {
  const body = (
    <>
      <T size={text.lg} tabular numberOfLines={1} style={styles.figureValue}>
        {value}
      </T>
      <T size={text.xs} c={colors.mutedForeground} style={{ lineHeight: leading.snug(text.xs) }}>
        {label}
      </T>
    </>
  )
  return onPress ? (
    <Press onPress={onPress} style={styles.figure} accessibilityLabel={a11y} pressedOpacity={0.6}>
      {body}
    </Press>
  ) : (
    <View style={styles.figure} accessible accessibilityLabel={a11y}>
      {body}
    </View>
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
  // With the tab bar's own padding this makes the web's 1rem between the card, the tabs and the tab's content.
  heroWrap: { paddingBottom: sp(2) },
  // The card's own padding goes under the banner instead, which runs edge to edge.
  card: { padding: 0 },
  cover: { height: COVER_H },
  cardBody: { paddingHorizontal: CARD_PAD, paddingBottom: CARD_PAD },
  // Half over the banner's foot (PROFILE_PHOTO_SPOT): the photo's middle on its edge.
  photoRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", marginTop: -PROFILE_PHOTO_SIZE / 2 },
  avatarButton: { borderRadius: radius.full },
  avatarRing: { borderRadius: radius.full, boxShadow: `0 0 0 3px ${colors.card}` },
  // Clear of the banner, level with the lower half of the photo.
  editButton: { marginTop: PROFILE_PHOTO_SIZE / 2 + sp(2.5) },
  cameraBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: sp(5),
    height: sp(5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  kelly: { fontFamily: kellySlab, letterSpacing: 0 },
  name: { fontFamily: kellySlab, letterSpacing: 0, lineHeight: leading.tight(text["2xl"]), marginTop: sp(3) },
  levelRow: { flexDirection: "row", alignItems: "center", gap: sp(2), marginTop: sp(1.5) },
  levelChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: sp(1.5),
    paddingHorizontal: sp(2),
    paddingVertical: sp(0.5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.3),
    backgroundColor: alpha(colors.primary, 0.08),
  },
  levelChipNumber: { letterSpacing: 0.8, lineHeight: leading.snug(px(11)) },
  identity: { flexShrink: 1, lineHeight: leading.snug(text.xs) },
  bio: { marginTop: sp(3), lineHeight: leading.relaxed(text.sm) },
  addBio: { alignSelf: "flex-start", marginTop: sp(3) },
  level: { marginTop: sp(4) },
  xpTrack: { height: sp(1), borderRadius: radius.full, backgroundColor: white(0.08), overflow: "hidden" },
  xpFill: { height: "100%", borderRadius: radius.full, backgroundColor: colors.primary },
  xpRow: { flexDirection: "row", justifyContent: "space-between", marginTop: sp(1.5) },
  xpText: { lineHeight: leading.snug(text.xs) },
  figures: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: sp(4),
    paddingTop: sp(3),
    borderTopWidth: 1,
    borderTopColor: white(0.07),
  },
  figure: { flex: 1, alignItems: "center", gap: sp(0.5) },
  figureRule: { width: 1, height: sp(7), backgroundColor: white(0.08) },
  figureValue: { fontFamily: kellySlab, letterSpacing: 0, lineHeight: leading.snug(text.lg) },
  case: { marginTop: sp(4) },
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
