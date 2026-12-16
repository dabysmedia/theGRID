/**
 * The hub: one scrolling feed of areas under a floating header. Port of the web
 * app's HubDashboard + WeeklyHero. Each area is its own component that reads
 * the shared dashboard data, so the order here is the whole composition.
 *
 * The profile shows here too, in place of the feed rather than as a screen of
 * its own. One timeline, the profile's (0 the feed, 1 the profile), drives it
 * all: the feed fades and sinks away (it stays mounted underneath, its scroll,
 * open areas and motion untouched), the profile arrives from the top down
 * (card, tab bar, then its content row by row, see features/profile/cascade),
 * the avatar flies from the header's circle into the card (AvatarFlight) while
 * the circle becomes the settings gear, and the wordmark turns into "‹ HUB".
 * Going back plays the same timeline in reverse. A swipe in from the left edge
 * scrubs the timeline back under the finger.
 *
 * Two tiers deep (features/hub/hubView): Settings replaces the profile on its
 * own timeline exactly the way the profile replaces the feed (the profile
 * fades and sinks, kept underneath; the cog flies from the header's circle to
 * the photo's spot in Settings' card; the wordmark turns into "‹ PROFILE"),
 * and Habits replaces the feed the same way (its glyph flies from the Habits
 * button). Each view has its own timeline, swipe back and flight; the feed
 * gives way to whichever of the profile and Habits is coming in.
 *
 * Someone else's profile ("person", features/hub/hubView openPerson) replaces
 * the feed or your profile the same way, laid out like your own profile. Your
 * avatar stays in the header's circle through it (nothing flies), and tapping
 * it brings your own profile in over theirs; back ("‹ HUB") always goes to the feed.
 *
 * Every view is built ahead, hidden, while nobody is touching the app (the
 * profile, then Settings, then Habits), or with the tap that opens it if that
 * comes first, and stays mounted, so every opening is only the motion and
 * each view opens where it was left.
 */
import { useQueryClient } from "@tanstack/react-query"
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react"
import { Platform, RefreshControl, StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native"
import { GestureDetector, usePanGesture, type PanGestureConfig } from "react-native-gesture-handler"
import Animated, {
  Easing,
  ReduceMotion,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { SecureAccountBanner } from "~/features/auth/SecureAccountBanner"
import { CardioArea } from "~/features/hub/areas/cardio/CardioArea"
import { FastingArea } from "~/features/hub/areas/fasting/FastingArea"
import { FoodArea } from "~/features/hub/areas/food/FoodArea"
import { CrewArea } from "~/features/hub/areas/grade/CrewArea"
import { GradeArea } from "~/features/hub/areas/grade/GradeArea"
import { HeartArea } from "~/features/hub/areas/heart/HeartArea"
import { RingsArea } from "~/features/hub/areas/RingsArea"
import { SleepArea } from "~/features/hub/areas/SleepArea"
import { StepsArea } from "~/features/hub/areas/steps/StepsArea"
import { TrainingArea } from "~/features/hub/areas/training/TrainingArea"
import { WaterArea } from "~/features/hub/areas/water/WaterArea"
import { WeightArea } from "~/features/hub/areas/weight/WeightArea"
import { FeedFollowDay, FeedScroll, useFeedScroll } from "~/features/hub/feed/Feed"
import { Flight } from "~/features/hub/Flight"
import { GearLook, HUB_BAR, HUB_HABITS_GLYPH, HabitsGlyph, HubHeader, hubAvatarSpot, hubHabitsSpot } from "~/features/hub/HubHeader"
import { backFrom, hubView, useHubView, useViewedPerson, type HubView } from "~/features/hub/hubView"
import { HubLayoutFooter } from "~/features/hub/layout/HubLayoutFooter"
import { useHubLayout, type HubArea } from "~/features/hub/layout/hubLayout"
import { PHOTO_SPOT, PROFILE_PHOTO_SPOT } from "~/features/hub/viewCard"
import { syncWearablesNow } from "~/features/hub/wearableSync"
import { HabitsMark, HabitsView } from "~/features/habits/HabitsView"
import { InboxTray } from "~/features/inbox/InboxTray"
import { inboxTray } from "~/features/inbox/tray"
import { AvatarFlight } from "~/features/profile/AvatarFlight"
import { CASCADE } from "~/features/profile/cascade"
import { PersonView } from "~/features/profile/PersonProfile"
import { ProfileView } from "~/features/profile/ProfileScreen"
import { useAppPreferences } from "~/features/settings/appPreferences"
import { SettingsCog, SettingsView } from "~/features/settings/SettingsView"
import { useAuthFlags } from "~/session/AuthConfig"
import { useUser } from "~/session/SessionContext"
import { IdleDateProvider } from "~/state/ActiveDate"
import { colors, sp } from "~/theme"
import { HubBackground } from "~/features/hub/HubBackground"
import { useArrival } from "~/ui/Defer"
import { haptic } from "~/ui/haptics"
import { idleJobsWaiting, whenIdle } from "~/ui/idle"
import { absoluteFill } from "~/ui/layout"

/** Each movable area's component. */
const AREAS: Record<HubArea, () => React.ReactNode> = {
  food: FoodArea,
  training: TrainingArea,
  steps: StepsArea,
  sleep: SleepArea,
  weight: WeightArea,
  readiness: HeartArea,
  cardio: CardioArea,
  water: WaterArea,
  fasting: FastingArea,
}

/** Side gutter: the web hub card's inset plus its own padding on a phone. */
export const HUB_GUTTER = sp(5.5)

/*
 * The way in runs at an even pace: each piece eases its own slice of it. The whole way in takes
 * OPEN_MS, out CLOSE_MS (less for a part of the way). With motion reduced it lands at once.
 */
const OPEN_MS = 680
const CLOSE_MS = 560
const LINEAR = Easing.linear
/*
 * The way back starts quickly and slows into the feed: played back at an even pace, the pieces (each
 * easing into place on the way in) would hang for a moment before they went.
 */
const CLOSE_EASE = Easing.out(Easing.cubic)
const SYSTEM = ReduceMotion.System
/** How far the feed (or the profile, under Settings) sinks as it gives way, and by where on the timeline of the view coming in it is gone. Numbers, for the worklets. */
const FEED_SINK = sp(5)
const FEED_OUT = CASCADE.feedOut
/** Where a swipe back can start: this close to the left edge, as with a pushed screen. */
const EDGE = 30
/** How long after the hub appears the profile is built, hidden (the hub's own data has landed by then), at the first idle moment after it. */
const PROFILE_PREBUILD_MS = 3000
/** Breathing room after one view is built before the next (Settings after the profile, Habits after Settings). */
const NEXT_PREBUILD_MS = 1500
/** The browser build: there a hidden layer is taken out of hit testing altogether (see layerStyle). */
const WEB = Platform.OS === "web"

/**
 * Hands the feed's scroll (and its way back to the top) out to the hub, which
 * draws the header and the top grid outside the feed so they stay while the
 * feed gives way to the profile.
 */
function FeedScrollBridge({ scrolled, toTopRef }: { scrolled: SharedValue<number>; toTopRef: RefObject<() => void> }) {
  const feed = useFeedScroll()
  const source = feed.scrolled
  useAnimatedReaction(
    () => source.value,
    (value) => {
      scrolled.set(value)
    },
  )
  const scrollToTop = feed.scrollToTop
  useEffect(() => {
    toTopRef.current = scrollToTop
  }, [scrollToTop, toTopRef])
  return null
}

type HubFeedProps = {
  topInset: number
  /** Where the feed's scroll is handed out to. */
  scrolled: SharedValue<number>
  /** Where its way back to the top is handed out to. */
  toTopRef: RefObject<() => void>
}

/**
 * The feed itself. Its own component, kept from re-rendering when the hub
 * around it does (the profile opening or closing): every prop is stable.
 */
const HubFeed = memo(function HubFeed({ topInset, scrolled, toTopRef }: HubFeedProps) {
  const client = useQueryClient()
  const { prefs } = useAppPreferences()
  // The reader's areas wait the instant the stored layout takes to load, so a
  // hidden area never mounts and a moved one never jumps.
  const { visible, ready: layoutReady } = useHubLayout()
  const [refreshing, setRefreshing] = useState(false)
  const refresh = useCallback(() => {
    setRefreshing(true)
    haptic("light")
    // Pulls the latest from the reader's wearables first, then reloads every view.
    void syncWearablesNow(client).finally(() => setRefreshing(false))
  }, [client])

  return (
    <FeedScroll
      topInset={topInset}
      chrome={<FeedScrollBridge scrolled={scrolled} toTopRef={toTopRef} />}
      contentStyle={styles.content}
      refreshControl={
        prefs.pullToRefresh ? (
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />
        ) : undefined
      }
    >
      {/* The day as a grade and the crew come first, then the rings. Below
          them the areas the reader has kept, in their order (by default
          from most used to least: food, training, steps, sleep, weight,
          readiness, cardio, water, fasting). */}
      <GradeArea />
      <CrewArea />
      <RingsArea />
      {/* Each follows a picked day at once only near the screen (FeedFollowDay). */}
      {layoutReady &&
        visible.map((area) => {
          const Area = AREAS[area]
          return (
            <FeedFollowDay key={area}>
              <Area />
            </FeedFollowDay>
          )
        })}
      {layoutReady && <HubLayoutFooter />}
    </FeedScroll>
  )
})

/**
 * `whenIdle`, but after everything already waiting its turn: the last view's late parts (its `Defer`s,
 * queued as it was built) are built before the next view is.
 */
function whenIdleAfterQueue(job: () => void, wait: number): () => void {
  let cancel = whenIdle(function run() {
    if (idleJobsWaiting() > 0) {
      cancel = whenIdle(run)
      return
    }
    job()
  }, wait)
  return () => cancel()
}

/**
 * One view's timeline in the hub: 0 what it replaces (the feed, or the profile for Settings), 1 the view.
 * `glide` plays it to either end at an even pace (the way in) or slowing into place (the way back); a part
 * of the way takes only that part of the time. `drag` is the view's sideways travel during a swipe back.
 */
function useTimeline(on: boolean) {
  const t = useSharedValue(on ? 1 : 0)
  const drag = useSharedValue(0)
  /** Where `t` is headed, so a change already under way is not started over. */
  const heading = useRef(on ? 1 : 0)
  const glide = useCallback(
    (to: 0 | 1) => {
      if (heading.current === to) return
      heading.current = to
      const from = t.get()
      if (to === 1) {
        drag.set(0)
        // At an even pace: turning back part of the way takes only that part of the time.
        const duration = Math.max(120, OPEN_MS * (1 - from))
        t.set(withTiming(1, { duration, easing: LINEAR, reduceMotion: SYSTEM }))
        return
      }
      const duration = Math.max(120, CLOSE_MS * from)
      t.set(
        withTiming(0, { duration, easing: CLOSE_EASE, reduceMotion: SYSTEM }, (done) => {
          if (done) drag.set(0)
        }),
      )
    },
    [t, drag],
  )
  // Shown or put away from elsewhere (a link, a swipe), and the first opening: that waits for the view's
  // first frame to be built, so nothing in it starts part of the way in.
  useEffect(() => {
    glide(on ? 1 : 0)
  }, [on, glide])
  return { t, drag, heading, glide }
}

type Timeline = ReturnType<typeof useTimeline>

/**
 * The swipe back from the left edge, on the view in front: the view follows the finger and its timeline
 * runs back as it goes (its content first); let go far enough, or flung, and it goes the rest of the way.
 */
function useSwipeBack(enabled: boolean, timeline: Timeline, width: number, onBack: () => void) {
  const { t, drag, heading } = timeline
  // A swipe back that went far enough: the motion is already under way on the UI thread.
  const swipedBack = useCallback(() => {
    heading.current = 0
    onBack()
  }, [heading, onBack])
  const config = useMemo<PanGestureConfig>(
    () => ({
      enabled,
      hitSlop: { left: 0, width: EDGE },
      activeOffsetX: 8,
      failOffsetY: [-14, 14],
      onUpdate: (event) => {
        "worklet"
        const dx = Math.max(0, event.translationX)
        t.set(1 - Math.min(1, dx / Math.max(1, width * 0.75)))
        drag.set(dx)
      },
      onDeactivate: (event) => {
        "worklet"
        const far = event.translationX > width * 0.33
        const flung = event.velocityX > 700
        const now = t.get()
        if ((far && event.velocityX > -300) || flung) {
          const duration = Math.max(160, CLOSE_MS * now)
          drag.set(withTiming(drag.get() + width * 0.12, { duration, easing: LINEAR, reduceMotion: SYSTEM }))
          t.set(
            withTiming(0, { duration, easing: LINEAR, reduceMotion: SYSTEM }, (done) => {
              if (done) drag.set(0)
            }),
          )
          runOnJS(swipedBack)()
        } else {
          const duration = Math.max(160, OPEN_MS * (1 - now))
          drag.set(withTiming(0, { duration, easing: LINEAR, reduceMotion: SYSTEM }))
          t.set(withTiming(1, { duration, easing: LINEAR, reduceMotion: SYSTEM }))
        }
      },
    }),
    [enabled, width, t, drag, swipedBack],
  )
  return usePanGesture(config)
}

/**
 * A view's layer over the feed: drawn only while its timeline is under way or done (it brings its own
 * pieces in, see cascade), following a swipe back's drag, and, for the profile, giving way to Settings
 * the way the feed gives way to it (and the profile and Habits to each other, when one is opened from the
 * other: what goes gives way instead of playing its own way out over what comes). Hidden, it takes no touch (on iOS `none` covers the whole layer; the
 * browser build lets a descendant marked `auto` or `box-none` take touches back, so there a hidden
 * layer is also left out of hit testing, by `visibility`) and is out of VoiceOver's way.
 */
function ViewLayer({
  active,
  timeline,
  away,
  swipe,
  children,
}: {
  /** The view in front (or on its way in). */
  active: boolean
  timeline: Timeline
  /** The timeline of a view that replaces this one (Settings over the profile; the profile and Habits, each other). */
  away?: SharedValue<number>
  swipe: ReturnType<typeof usePanGesture>
  children: ReactNode
}) {
  const { t, drag } = timeline
  const style = useAnimatedStyle(() => {
    // Giving way as the feed does (feedStyle below).
    const x = away ? Math.min(1, Math.max(0, away.value / FEED_OUT)) : 0
    const q = 1 - (1 - x) * (1 - x)
    const drawn = t.value > 0.0005 && q < 0.9995
    const shown: ViewStyle = {
      opacity: drawn ? 1 - q : 0,
      transform: [{ translateX: drag.value }, { translateY: FEED_SINK * q }],
    }
    if (WEB) (shown as Record<string, unknown>).visibility = drawn ? "visible" : "hidden"
    return shown
  })
  return (
    <GestureDetector gesture={swipe}>
      <Animated.View
        style={[styles.layer, style]}
        pointerEvents={active ? "auto" : "none"}
        accessibilityElementsHidden={!active}
        importantForAccessibility={active ? "auto" : "no-hide-descendants"}
      >
        {children}
      </Animated.View>
    </GestureDetector>
  )
}

export function HubScreen() {
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const chrome = insets.top + HUB_BAR

  /* ── The views in place of the feed ── */
  const view = useHubView()
  const profileOn = view === "profile" || view === "settings"
  const settingsOn = view === "settings"
  const habitsOn = view === "habits"
  const personOn = view === "person"
  const viewed = useViewedPerson()

  // Each view is mounted on its first opening, then kept (hidden) so the next one costs nothing.
  const [profileMounted, setProfileMounted] = useState(profileOn)
  if (profileOn && !profileMounted) setProfileMounted(true)
  const [settingsMounted, setSettingsMounted] = useState(settingsOn)
  if (settingsOn && !settingsMounted) setSettingsMounted(true)
  const [habitsMounted, setHabitsMounted] = useState(habitsOn)
  if (habitsOn && !habitsMounted) setHabitsMounted(true)
  // Someone's profile is built only when one is first opened (there is nobody to build it for before).
  const [personMounted, setPersonMounted] = useState(personOn)
  if (personOn && !personMounted) setPersonMounted(true)
  // Or built ahead, hidden, once the hub has settled and nobody is touching it (building one with the
  // first tap held that opening back by a beat): the profile, then Settings (it opens from the profile),
  // then Habits, one at a time.
  useEffect(() => {
    if (profileMounted) return
    return whenIdle(() => setProfileMounted(true), PROFILE_PREBUILD_MS)
  }, [profileMounted])
  useEffect(() => {
    if (!profileMounted || settingsMounted) return
    return whenIdleAfterQueue(() => setSettingsMounted(true), NEXT_PREBUILD_MS)
  }, [profileMounted, settingsMounted])
  useEffect(() => {
    if (!settingsMounted || habitsMounted) return
    return whenIdleAfterQueue(() => setHabitsMounted(true), NEXT_PREBUILD_MS)
  }, [settingsMounted, habitsMounted])
  // When each was first shown: until then a view built ahead builds its late parts only while idle.
  const settingsArrival = useArrival(settingsOn)
  const habitsArrival = useArrival(habitsOn)

  /** The timelines. Profile: 0 the feed, 1 the profile. Settings: 0 the profile, 1 Settings. Habits: 0 the feed, 1 Habits. */
  const profile = useTimeline(profileOn)
  const settings = useTimeline(settingsOn)
  const habits = useTimeline(habitsOn)
  const person = useTimeline(personOn)
  // Leaving the hub altogether (signing out) leaves the next visit on the feed.
  useEffect(() => () => hubView.show("feed"), [])
  // The bell's tray belongs to the page it dropped over: going anywhere else takes it up (a banner may have asked for it on the feed).
  useEffect(() => {
    inboxTray.viewChanged(view === "feed")
  }, [view])
  useEffect(() => () => inboxTray.close(), [])

  // Once a view is built, its motion starts with the tap itself (the timelines' effects only catch up);
  // one still to be built starts once its first frame is.
  const go = useCallback(
    (next: HubView) => {
      const to = (on: boolean) => (on ? 1 : 0)
      const nextProfile = next === "profile" || next === "settings"
      if (profileMounted || !nextProfile) profile.glide(to(nextProfile))
      if (settingsMounted || next !== "settings") settings.glide(to(next === "settings"))
      if (habitsMounted || next !== "habits") habits.glide(to(next === "habits"))
      if (personMounted || next !== "person") person.glide(to(next === "person"))
      hubView.show(next)
    },
    [profileMounted, settingsMounted, habitsMounted, personMounted, profile, settings, habits, person],
  )
  const openProfile = useCallback(() => go("profile"), [go])
  const openSettings = useCallback(() => go("settings"), [go])
  const openHabits = useCallback(() => go("habits"), [go])
  const scrollFeedToTop = useRef<() => void>(() => {})
  const onWordmark = useCallback(() => {
    const current = hubView.current()
    if (current === "feed") scrollFeedToTop.current()
    else go(backFrom(current))
  }, [go])

  // Swiped back far enough: the view goes the rest of the way on the UI thread, the hub follows.
  const toFeed = useCallback(() => hubView.show("feed"), [])
  const toProfile = useCallback(() => hubView.show("profile"), [])
  const profileSwipe = useSwipeBack(view === "profile", profile, width, toFeed)
  const settingsSwipe = useSwipeBack(settingsOn, settings, width, toProfile)
  const habitsSwipe = useSwipeBack(habitsOn, habits, width, toFeed)
  const personSwipe = useSwipeBack(personOn, person, width, toFeed)

  // What gives way to what: the profile to Settings, and the profile and Habits to each other (the one
  // opened from the other comes in over it the way it would over the feed).
  const profileAway = useDerivedValue(() => Math.max(settings.t.value, habits.t.value, person.t.value))
  const habitsAway = useDerivedValue(() => Math.max(profile.t.value, person.t.value))
  const personAway = useDerivedValue(() => Math.max(profile.t.value, habits.t.value))

  // The feed gives way first: it fades and sinks, gone before the view's card is half in. Two views over it
  // at once (one giving way to the other) keep it gone.
  const feedStyle = useAnimatedStyle(() => {
    const over = 1 - (1 - profile.t.value) * (1 - habits.t.value) * (1 - person.t.value)
    const x = Math.min(1, Math.max(0, over / FEED_OUT))
    const q = 1 - (1 - x) * (1 - x)
    return { opacity: 1 - q, transform: [{ translateY: FEED_SINK * q }] }
  })

  // What the header and the top grid follow: the feed's scroll, or the view's while it shows.
  const feedScrolled = useSharedValue(0)
  const profileScrolled = useSharedValue(0)
  const settingsScrolled = useSharedValue(0)
  const habitsScrolled = useSharedValue(0)
  const personScrolled = useSharedValue(0)
  const scrolled = useDerivedValue(() => {
    let y = feedScrolled.value
    y += (profileScrolled.value - y) * profile.t.value
    y += (settingsScrolled.value - y) * settings.t.value
    y += (habitsScrolled.value - y) * habits.t.value
    y += (personScrolled.value - y) * person.t.value
    return y
  })

  // The marks' places: the header's circle (the avatar, then the gear) and the Habits button's glyph, and
  // the photo's spot at the top of every view's card.
  const user = useUser()
  const { accountLogin } = useAuthFlags()
  const circle = hubAvatarSpot(width, insets.top)
  const [habitsWidth, setHabitsWidth] = useState(0)
  const habitsGlyph = hubHabitsSpot(width, insets.top, habitsWidth)
  const photo = { x: PHOTO_SPOT.x, y: chrome + PHOTO_SPOT.y, size: PHOTO_SPOT.size }
  // The profile's photo sits lower and bigger, on its banner's edge.
  const profilePhoto = { x: PROFILE_PHOTO_SPOT.x, y: chrome + PROFILE_PHOTO_SPOT.y, size: PROFILE_PHOTO_SPOT.size }

  return (
    <View style={styles.screen}>
      <HubBackground scrolled={scrolled} />
      <View style={[styles.fill, { paddingLeft: insets.left, paddingRight: insets.right }]}>
        {/* Kept mounted while a view shows: hidden, untouchable and out of VoiceOver's way. */}
        <Animated.View
          style={[styles.fill, feedStyle]}
          pointerEvents={view === "feed" ? "auto" : "none"}
          accessibilityElementsHidden={view !== "feed"}
          importantForAccessibility={view === "feed" ? "auto" : "no-hide-descendants"}
        >
          {/* The header floats over the feed, which scrolls up under it. */}
          <HubFeed topInset={chrome} scrolled={feedScrolled} toTopRef={scrollFeedToTop} />
        </Animated.View>
        {profileMounted && (
          <ViewLayer active={view === "profile"} timeline={profile} away={profileAway} swipe={profileSwipe}>
            {/* Put away, it follows a day picked on the hub only while the app is idle. */}
            <IdleDateProvider live={view === "profile"}>
              <ProfileView topInset={chrome} scrollY={profileScrolled} reveal={profile.t} />
            </IdleDateProvider>
          </ViewLayer>
        )}
        {habitsMounted && (
          <ViewLayer active={habitsOn} timeline={habits} away={habitsAway} swipe={habitsSwipe}>
            <HabitsView
              topInset={chrome}
              scrollY={habitsScrolled}
              reveal={habits.t}
              arrivedAt={habitsArrival}
              active={habitsOn}
            />
          </ViewLayer>
        )}
        {personMounted && viewed && (
          <ViewLayer active={personOn} timeline={person} away={personAway} swipe={personSwipe}>
            <PersonView
              key={viewed}
              personId={viewed}
              topInset={chrome}
              scrollY={personScrolled}
              reveal={person.t}
              active={personOn}
            />
          </ViewLayer>
        )}
        {settingsMounted && (
          <ViewLayer active={settingsOn} timeline={settings} swipe={settingsSwipe}>
            <SettingsView topInset={chrome} scrollY={settingsScrolled} reveal={settings.t} arrivedAt={settingsArrival} />
          </ViewLayer>
        )}
        <HubHeader
          height={chrome}
          scrolled={scrolled}
          profile={profile.t}
          settings={settings.t}
          habits={habits.t}
          person={person.t}
          view={view}
          onWordmark={onWordmark}
          onProfile={openProfile}
          onSettings={openSettings}
          onHabits={openHabits}
          onHabitsWidth={setHabitsWidth}
        />
        {/* The bell's tray: its dim under the header, the tray itself over it. */}
        <InboxTray />
      </View>
      {profileMounted && (
        <AvatarFlight
          user={user}
          reveal={profile.t}
          from={circle}
          to={profilePhoto}
          scrollY={profileScrolled}
          drag={profile.drag}
          away={settings.t}
        />
      )}
      {settingsMounted && (
        <Flight
          reveal={settings.t}
          from={circle}
          to={photo}
          scrollY={settingsScrolled}
          drag={settings.drag}
          header={<GearLook scale={photo.size / circle.size} />}
          card={<SettingsCog />}
        />
      )}
      {habitsMounted && habitsWidth > 0 && (
        <Flight
          reveal={habits.t}
          from={habitsGlyph}
          to={photo}
          scrollY={habitsScrolled}
          drag={habits.drag}
          header={<HabitsGlyph scale={photo.size / HUB_HABITS_GLYPH} />}
          card={<HabitsMark />}
        />
      )}
      {/* "Secure your account", while accounts are rolling out: floats over the feed, outside it. */}
      {accountLogin && <SecureAccountBanner key={user.id} onFeed={view === "feed"} />}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  layer: { ...absoluteFill },
  content: { paddingHorizontal: HUB_GUTTER, paddingTop: sp(2), paddingBottom: sp(16) },
})
