/**
 * The profile's arrival in the hub, as one timeline. The hub drives a single
 * shared value, `reveal`, from 0 (the feed) to 1 (the profile) and back; every
 * piece of the profile takes its own slice of it, top first, so the profile
 * replaces the feed from the top down (the athlete card, then the tab bar,
 * then the tab's content, row by row) and goes again in reverse, bottom first.
 * A swipe back scrubs the same timeline under the finger.
 *
 *   <ProfileCascade reveal={reveal}>…</ProfileCascade>
 *   <Cascade at={CASCADE.card}>…</Cascade>
 *
 * Inside the provider, `Enter` (./ui) takes its slice from its `delay` instead
 * of playing once on mount, so the content's own stagger becomes part of the
 * sweep.
 */
import { createContext, useContext, type ReactNode } from "react"
import type { StyleProp, ViewStyle } from "react-native"
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated"

import { sp } from "~/theme"

type CascadeValue = { reveal: SharedValue<number> }

const CascadeContext = createContext<CascadeValue | null>(null)

/** The profile's timeline, when the profile is inside one (the hub's). */
export function useCascade(): CascadeValue | null {
  return useContext(CascadeContext)
}

export function ProfileCascade({ reveal, children }: { reveal: SharedValue<number>; children: ReactNode }) {
  return <CascadeContext.Provider value={{ reveal }}>{children}</CascadeContext.Provider>
}

/**
 * Where each piece starts on the timeline (0–1). Each takes SPAN of it, on an
 * ease-out, so it lands softly. The feed is gone by the time the card is half in.
 */
export const CASCADE = {
  /** The feed fades and sinks over 0 → feedOut. */
  feedOut: 0.42,
  /** The avatar flies from the header to the card over 0 → avatar. */
  avatar: 0.78,
  card: 0.14,
  tabs: 0.26,
  content: 0.36,
} as const
export const CASCADE_SPAN = 0.5
/**
 * The avatar hands over between its stand-in and the real ones here: below LOW the header shows its own,
 * above HIGH the card shows its own, and in between the stand-in flies. The stand-in is at the header,
 * or at the card (it lands at CASCADE.avatar), before these, so the hand-over is never seen; and the
 * timeline always ends at exactly 0 or 1, past both. Past HIGH the card's camera badge fades in.
 */
export const HANDOFF = { low: 0.02, high: 0.84 } as const
/** How far a piece drops in from (it comes from above, as the sweep does). A number, for the worklets. */
export const CASCADE_DROP = sp(4)

/** Where an `Enter` with this delay (ms) starts: after the content's own start, by its delay, never ending past 1. */
export function enterStart(delay: number): number {
  return CASCADE.content + Math.min(1, Math.max(0, delay / 700)) * (1 - CASCADE.content - ENTER_SPAN)
}
export const ENTER_SPAN = 0.4

/** Eased progress of a slice of the timeline: 0 before `start`, 1 after `start + span`. */
export function sliceOf(t: number, start: number, span: number): number {
  "worklet"
  const x = Math.min(1, Math.max(0, (t - start) / span))
  return 1 - (1 - x) * (1 - x) * (1 - x)
}

/** A block of the profile that drops in at its place on the timeline. */
export function Cascade({
  at,
  span = CASCADE_SPAN,
  drop = CASCADE_DROP,
  style,
  children,
}: {
  at: number
  span?: number
  drop?: number
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const cascade = useCascade()
  const reveal = cascade?.reveal ?? null
  const animated = useAnimatedStyle(() => {
    if (!reveal) return { opacity: 1, transform: [{ translateY: 0 }] }
    const p = sliceOf(reveal.value, at, span)
    return { opacity: p, transform: [{ translateY: -drop * (1 - p) }] }
  })
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}
