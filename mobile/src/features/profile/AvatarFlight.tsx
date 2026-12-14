/**
 * The avatar's flight between the hub header's circle and the profile card's
 * photo. While the profile comes in, a stand-in leaves the header's circle,
 * grows on a gentle arc to the card's photo and turns from the header's look
 * into the card's on the way; as the profile goes, it flies back and shrinks.
 * Both real avatars are hidden while it is in the air (HubHeader, and
 * LandedPhoto in ProfileScreen), so there is only ever one.
 *
 * Drawn by hand on the hub's timeline (no shared element transition): both
 * places are known from the layouts that draw them (`hubAvatarSpot`,
 * `PROFILE_PHOTO`), the card's moved by the profile's scroll and by a swipe
 * back's drag, so it is right on the UI thread every frame, scrubbed by the
 * swipe too.
 */
import { StyleSheet, View } from "react-native"
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated"

import type { SessionUser } from "~/api/session"
import { Avatar } from "~/components/Avatar"
import { CASCADE, HANDOFF } from "~/features/profile/cascade"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { alpha, colors, rem } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/ui/Text"

type Spot = { x: number; y: number; size: number }

/** Where on the timeline it lands (the profile is fully in by 1). A number, for the worklets. */
const LAND = CASCADE.avatar
const LOW = HANDOFF.low
const HIGH = HANDOFF.high

export function AvatarFlight({
  user,
  reveal,
  from,
  to,
  scrollY,
  drag,
}: {
  user: SessionUser
  /** The hub's timeline: 0 the feed, 1 the profile. */
  reveal: SharedValue<number>
  /** The header's circle, on screen. */
  from: Spot
  /** The card's photo, on screen with the profile at the top of its scroll. */
  to: Spot
  /** The profile's scroll: the card moves up by it. */
  scrollY: SharedValue<number>
  /** The profile's sideways drag during a swipe back. */
  drag: SharedValue<number>
}) {
  const base = to.size
  // The header's look, drawn at the card's size and shrunk to the header's at the start.
  const k0 = from.size / base
  const fromCx = from.x + from.size / 2
  const fromCy = from.y + from.size / 2
  const toCx = to.x + to.size / 2
  const toCy = to.y + to.size / 2

  const flight = useAnimatedStyle(() => {
    const t = reveal.value
    const x = Math.min(1, Math.max(0, t / LAND))
    // Ease in and out along the way; down a touch ahead of across, so the path bows.
    const k = x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
    const ky = 1 - Math.pow(1 - k, 1.35)
    const cx = fromCx + (toCx + drag.value - fromCx) * k
    const cy = fromCy + (toCy - scrollY.value - fromCy) * ky
    const scale = k0 + (1 - k0) * k
    return {
      opacity: t > LOW && t < HIGH ? 1 : 0,
      transform: [{ translateX: cx - base / 2 }, { translateY: cy - base / 2 }, { scale }],
    }
  })
  // From the header's look to the card's, over the middle of the way.
  const headerLook = useAnimatedStyle(() => {
    const x = Math.min(1, Math.max(0, (reveal.value / LAND - 0.2) / 0.55))
    return { opacity: 1 - x }
  })
  const cardLook = useAnimatedStyle(() => {
    const x = Math.min(1, Math.max(0, (reveal.value / LAND - 0.2) / 0.55))
    return { opacity: x }
  })

  return (
    <Animated.View pointerEvents="none" style={[styles.flight, { width: base, height: base }, flight]}>
      <Animated.View style={[styles.layer, cardLook]}>
        <ProfileAvatar user={user} size="lg" noPhotoStyle="color" />
      </Animated.View>
      <Animated.View
        style={[
          styles.layer,
          styles.header,
          { borderWidth: 1.5 / k0, boxShadow: `0 0 ${10 / k0}px ${alpha(colors.primary, 0.22)}` },
          headerLook,
        ]}
      >
        {user.avatarUrl ? (
          <Avatar profile={user} size={base * 0.8} />
        ) : (
          <View style={styles.initial}>
            <T size={rem(0.875) / k0} w="bold" style={{ lineHeight: rem(1.25) / k0 }}>
              {user.name.charAt(0).toUpperCase()}
            </T>
          </View>
        )}
      </Animated.View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  flight: { position: "absolute", left: 0, top: 0, zIndex: 60 },
  layer: { ...absoluteFill, alignItems: "center", justifyContent: "center" },
  // The header circle's look (HubHeader's avatar).
  header: { borderRadius: 9999, borderColor: alpha(colors.primary, 0.7), backgroundColor: "#12161b" },
  initial: { alignItems: "center", justifyContent: "center" },
})
