/**
 * The hub: one scrolling feed of areas under a floating header. Port of the web
 * app's HubDashboard + WeeklyHero. Each area is its own component that reads
 * the shared dashboard data, so the order here is the whole composition.
 *
 * The profile shows here too, in place of the feed rather than as a screen of
 * its own. One timeline, `shown` (0 the feed, 1 the profile), drives it all:
 * the feed fades and sinks away (it stays mounted underneath, its scroll, open
 * areas and motion untouched), the profile arrives from the top down (card,
 * tab bar, then its content row by row, see features/profile/cascade), the
 * avatar flies from the header's circle into the card (AvatarFlight) while
 * the circle becomes the settings gear, and the wordmark turns into "‹ HUB".
 * Going back plays the same timeline in reverse. The profile mounts on its
 * first opening and stays mounted, so every later opening is only the motion.
 * A swipe in from the left edge scrubs the timeline back under the finger.
 */
import { useQueryClient } from "@tanstack/react-query"
import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react"
import { RefreshControl, StyleSheet, useWindowDimensions, View } from "react-native"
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

import { CardioArea } from "~/features/hub/areas/cardio/CardioArea"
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
import { FeedScroll, useFeedScroll } from "~/features/hub/feed/Feed"
import { HUB_BAR, HubHeader, hubAvatarSpot } from "~/features/hub/HubHeader"
import { HubLayoutFooter } from "~/features/hub/layout/HubLayoutFooter"
import { useHubLayout, type HubArea } from "~/features/hub/layout/hubLayout"
import { usePrebuiltScreens } from "~/features/hub/prebuiltScreens"
import { syncWearablesNow } from "~/features/hub/wearableSync"
import { AvatarFlight } from "~/features/profile/AvatarFlight"
import { CASCADE } from "~/features/profile/cascade"
import { PROFILE_PHOTO, ProfileView } from "~/features/profile/ProfileScreen"
import { profileView, useProfileShown } from "~/features/profile/profileView"
import { useAppPreferences } from "~/features/settings/appPreferences"
import { useUser } from "~/session/SessionContext"
import { colors, sp } from "~/theme"
import { AppBackground, TopGrid } from "~/ui/AppBackground"
import { haptic } from "~/ui/haptics"
import { whenIdle } from "~/ui/idle"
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
/** How far the feed sinks as it gives way. A number, for the worklets. */
const FEED_SINK = sp(5)
const FEED_OUT = CASCADE.feedOut
/** Where a swipe back can start: this close to the left edge, as with a pushed screen. */
const EDGE = 30
/** How long after the hub appears the profile is built, hidden (the hub's own data has landed by then), at the first idle moment after it. */
const PROFILE_PREBUILD_MS = 3000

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
          readiness, cardio, water). */}
      <GradeArea />
      <CrewArea />
      <RingsArea />
      {layoutReady &&
        visible.map((area) => {
          const Area = AREAS[area]
          return <Area key={area} />
        })}
      {layoutReady && <HubLayoutFooter />}
    </FeedScroll>
  )
})

export function HubScreen() {
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const chrome = insets.top + HUB_BAR

  /* ── The profile in place of the feed ── */
  const profileShown = useProfileShown()
  // Mounted on the first opening, then kept (hidden) so the next one costs nothing.
  const [profileMounted, setProfileMounted] = useState(profileShown)
  if (profileShown && !profileMounted) setProfileMounted(true)
  // Or built ahead, hidden, once the hub has settled and nobody is touching it: building it on the
  // first tap held that opening back by a beat (about 0.4 s on a phone running a dev build).
  useEffect(() => {
    if (profileMounted) return
    return whenIdle(() => setProfileMounted(true), PROFILE_PREBUILD_MS)
  }, [profileMounted])
  // Then Settings and Habits, the same way, behind the hub.
  usePrebuiltScreens(profileMounted)
  /** The timeline. 0: the feed. 1: the profile. */
  const shown = useSharedValue(profileShown ? 1 : 0)
  /** The profile's sideways travel while a swipe back is under the finger. */
  const drag = useSharedValue(0)
  /** Where `shown` is headed, so a change already under way is not started over. */
  const heading = useRef(profileShown ? 1 : 0)
  const glide = useCallback(
    (to: 0 | 1) => {
      if (heading.current === to) return
      heading.current = to
      const from = shown.get()
      if (to === 1) {
        drag.set(0)
        // At an even pace: turning back part of the way takes only that part of the time.
        const duration = Math.max(120, OPEN_MS * (1 - from))
        shown.set(withTiming(1, { duration, easing: LINEAR, reduceMotion: SYSTEM }))
        return
      }
      const duration = Math.max(120, CLOSE_MS * from)
      shown.set(
        withTiming(0, { duration, easing: CLOSE_EASE, reduceMotion: SYSTEM }, (done) => {
          if (done) drag.set(0)
        }),
      )
    },
    [shown, drag],
  )
  // Shown or put away from elsewhere (a link to /profile, the swipe below), and the first opening: that
  // waits for the profile's first frame to be built, so nothing in it starts part of the way in.
  useEffect(() => {
    glide(profileShown ? 1 : 0)
  }, [profileShown, glide])
  // Leaving the hub altogether (signing out) leaves the next visit on the feed.
  useEffect(() => () => profileView.hide(), [])

  // Once the profile is built, the motion starts with the tap itself.
  const openProfile = useCallback(() => {
    if (profileMounted) glide(1)
    profileView.show()
  }, [glide, profileMounted])
  const closeProfile = useCallback(() => {
    glide(0)
    profileView.hide()
  }, [glide])
  const scrollFeedToTop = useRef<() => void>(() => {})
  const onWordmark = useCallback(() => {
    if (profileView.isShown()) closeProfile()
    else scrollFeedToTop.current()
  }, [closeProfile])
  // A swipe back that went far enough: the motion is already under way on the UI thread.
  const swipedBack = useCallback(() => {
    heading.current = 0
    profileView.hide()
  }, [])

  const swipeConfig = useMemo<PanGestureConfig>(
    () => ({
      enabled: profileShown,
      hitSlop: { left: 0, width: EDGE },
      activeOffsetX: 8,
      failOffsetY: [-14, 14],
      onUpdate: (event) => {
        "worklet"
        // The profile follows the finger; the timeline runs back as it goes (its content first).
        const dx = Math.max(0, event.translationX)
        shown.set(1 - Math.min(1, dx / Math.max(1, width * 0.75)))
        drag.set(dx)
      },
      onDeactivate: (event) => {
        "worklet"
        const far = event.translationX > width * 0.33
        const flung = event.velocityX > 700
        const t = shown.get()
        if ((far && event.velocityX > -300) || flung) {
          const duration = Math.max(160, CLOSE_MS * t)
          drag.set(withTiming(drag.get() + width * 0.12, { duration, easing: LINEAR, reduceMotion: SYSTEM }))
          shown.set(
            withTiming(0, { duration, easing: LINEAR, reduceMotion: SYSTEM }, (done) => {
              if (done) drag.set(0)
            }),
          )
          runOnJS(swipedBack)()
        } else {
          const duration = Math.max(160, OPEN_MS * (1 - t))
          drag.set(withTiming(0, { duration, easing: LINEAR, reduceMotion: SYSTEM }))
          shown.set(withTiming(1, { duration, easing: LINEAR, reduceMotion: SYSTEM }))
        }
      },
    }),
    [profileShown, width, shown, drag, swipedBack],
  )
  const swipeBack = usePanGesture(swipeConfig)

  // The feed gives way first: it fades and sinks, gone before the profile's card is half in. The
  // profile's pieces bring themselves in (cascade); the layer only follows a swipe, and is not drawn at
  // all while the feed shows.
  const feedStyle = useAnimatedStyle(() => {
    const x = Math.min(1, Math.max(0, shown.value / FEED_OUT))
    const q = 1 - (1 - x) * (1 - x)
    return { opacity: 1 - q, transform: [{ translateY: FEED_SINK * q }] }
  })
  const profileStyle = useAnimatedStyle(() => ({
    opacity: shown.value > 0.0005 ? 1 : 0,
    transform: [{ translateX: drag.value }],
  }))

  // What the header and the top grid follow: the feed's scroll, or the profile's while it shows.
  const feedScrolled = useSharedValue(0)
  const profileScrolled = useSharedValue(0)
  const scrolled = useDerivedValue(() => feedScrolled.value + (profileScrolled.value - feedScrolled.value) * shown.value)

  // The avatar's two places: the header's circle, and the card's photo at the top of the profile.
  const user = useUser()
  const avatarFrom = hubAvatarSpot(width, insets.top)
  const avatarTo = { x: PROFILE_PHOTO.x, y: chrome + PROFILE_PHOTO.y, size: PROFILE_PHOTO.size }

  return (
    <View style={styles.screen}>
      <AppBackground />
      <View style={[styles.fill, { paddingLeft: insets.left, paddingRight: insets.right }]}>
        {/* The full-width grid over the top of the page, gone as what is under the header scrolls. */}
        <TopGrid scrolled={scrolled} />
        {/* Kept mounted while the profile shows: hidden, untouchable and out of VoiceOver's way. */}
        <Animated.View
          style={[styles.fill, feedStyle]}
          pointerEvents={profileShown ? "none" : "auto"}
          accessibilityElementsHidden={profileShown}
          importantForAccessibility={profileShown ? "no-hide-descendants" : "auto"}
        >
          {/* The header floats over the feed, which scrolls up under it. */}
          <HubFeed topInset={chrome} scrolled={feedScrolled} toTopRef={scrollFeedToTop} />
        </Animated.View>
        {profileMounted && (
          <GestureDetector gesture={swipeBack}>
            <Animated.View
              style={[styles.layer, profileStyle]}
              pointerEvents={profileShown ? "auto" : "none"}
              accessibilityElementsHidden={!profileShown}
              importantForAccessibility={profileShown ? "auto" : "no-hide-descendants"}
            >
              <ProfileView topInset={chrome} scrollY={profileScrolled} reveal={shown} />
            </Animated.View>
          </GestureDetector>
        )}
        <HubHeader
          height={chrome}
          scrolled={scrolled}
          profile={shown}
          profileShown={profileShown}
          onWordmark={onWordmark}
          onProfile={openProfile}
        />
      </View>
      {profileMounted && (
        <AvatarFlight user={user} reveal={shown} from={avatarFrom} to={avatarTo} scrollY={profileScrolled} drag={drag} />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  layer: { ...absoluteFill },
  content: { paddingHorizontal: HUB_GUTTER, paddingTop: sp(2), paddingBottom: sp(16) },
})
