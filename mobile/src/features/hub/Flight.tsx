/**
 * A mark's flight from the hub header into the card of the view it opens: the
 * avatar into the profile's card, the settings cog into Settings' card, the
 * Habits glyph into Habits' card. While the view comes in, a stand-in leaves
 * the header, grows on a gentle arc to the card's photo spot and turns from the
 * header's look into the card's on the way; as the view goes, it flies back and
 * shrinks. Both real marks are hidden while it is in the air (the header's,
 * below HANDOFF.low, and the card's, below HANDOFF.high), so there is only ever
 * one.
 *
 * Drawn by hand on the view's timeline (no shared element transition): both
 * places are known from the layouts that draw them (the header's spots, and
 * PROFILE_PHOTO, which every view's card shares), the card's moved by the
 * view's scroll and by a swipe back's drag, so it is right on the UI thread
 * every frame, scrubbed by the swipe too.
 *
 * Both looks are drawn at the card's size (`to.size`); the whole stand-in is
 * shrunk to the header's size at the start.
 */
import type { ReactNode } from "react"
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native"
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated"

import { CASCADE, HANDOFF } from "~/features/profile/cascade"
import { absoluteFill } from "~/ui/layout"

export type Spot = { x: number; y: number; size: number }

/** Where on the timeline it lands (the view is fully in by 1). Numbers, for the worklets. */
const LAND = CASCADE.avatar
const LOW = HANDOFF.low
const HIGH = HANDOFF.high
/** What a view replaces is gone by here on the view's timeline (see HubScreen). */
const GIVEN_WAY = CASCADE.feedOut

export function Flight({
  reveal,
  from,
  to,
  scrollY,
  drag,
  away,
  header,
  card,
}: {
  /** The view's timeline: 0 the header, 1 the view. */
  reveal: SharedValue<number>
  /** The header's mark, on screen. */
  from: Spot
  /** The card's photo spot, on screen with the view at the top of its scroll. */
  to: Spot
  /** The view's scroll: the card moves up by it. */
  scrollY: SharedValue<number>
  /** The view's sideways drag during a swipe back. */
  drag: SharedValue<number>
  /** The timeline of a view opening over this one (Settings over the profile): the stand-in gives way with the view. */
  away?: SharedValue<number>
  /** The header's look, drawn at the card's size. */
  header: ReactNode
  /** The card's look. */
  card: ReactNode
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
    const flying = t > LOW && t < HIGH ? 1 : 0
    // Giving way with its view: as the view does (HubScreen's layers).
    const a = away ? Math.min(1, Math.max(0, away.value / GIVEN_WAY)) : 0
    return {
      opacity: flying * (1 - a) * (1 - a),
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
      <Animated.View style={[styles.layer, cardLook]}>{card}</Animated.View>
      <Animated.View style={[styles.layer, headerLook]}>{header}</Animated.View>
    </Animated.View>
  )
}

/**
 * The card's own mark (the profile's photo, Settings' cog, Habits' glyph), hidden while its stand-in is in
 * the air: there is only ever one on screen. It shows the moment the flight lands, in exactly the
 * stand-in's place.
 */
export function Landed({
  reveal,
  style,
  children,
}: {
  reveal: SharedValue<number>
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const animated = useAnimatedStyle(() => ({ opacity: reveal.value >= HIGH ? 1 : 0 }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

const styles = StyleSheet.create({
  flight: { position: "absolute", left: 0, top: 0, zIndex: 60 },
  layer: { ...absoluteFill, alignItems: "center", justifyContent: "center" },
})
