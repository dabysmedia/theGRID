/**
 * A view's arrival in the hub, as one timeline. The hub drives one shared
 * value per view, `reveal`, from 0 (what the view replaces: the feed, or the
 * profile for Settings) to 1 (the view) and back; every piece of the view
 * takes its own slice of it, top first, so the view replaces what was there
 * from the top down (the profile: the athlete card, then the tab bar, then the
 * tab's content, row by row) and goes again in reverse, bottom first. A swipe
 * back scrubs the same timeline under the finger. The profile, Settings and
 * Habits all arrive this way.
 *
 *   <ViewCascade reveal={reveal}>…</ViewCascade>
 *   <Cascade at={CASCADE.card}>…</Cascade>
 *
 * Inside the provider, `Enter` (./ui) and the settings' `SectionCard` take
 * their slice from the timeline instead of playing once on mount, so the
 * content's own stagger becomes part of the sweep.
 */
import { createContext, useContext, type ReactNode } from "react"
import type { StyleProp, ViewStyle } from "react-native"
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated"

import { sp } from "~/theme"

type CascadeValue = { reveal: SharedValue<number> }

const CascadeContext = createContext<CascadeValue | null>(null)

/** The view's timeline, when the view is inside one (the hub's). */
export function useCascade(): CascadeValue | null {
  return useContext(CascadeContext)
}

export function ViewCascade({ reveal, children }: { reveal: SharedValue<number>; children: ReactNode }) {
  return <CascadeContext.Provider value={{ reveal }}>{children}</CascadeContext.Provider>
}

/**
 * Where each piece starts on the timeline (0–1). Each takes SPAN of it, on an
 * ease-out, so it lands softly. The feed is gone by the time the card is half in.
 */
export const CASCADE = {
  /** The feed (or, for Settings, the profile) fades and sinks over 0 → feedOut. */
  feedOut: 0.42,
  /** The avatar (or the cog, or the Habits glyph) flies from the header to the card over 0 → avatar. */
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

/** Between one row of a view with no tab bar (Settings' sections, Habits' cards) and the next. */
const ROW_STEP = 0.08

/**
 * Where row `n` (0 first) of a view's content starts, under its card: the first where the profile's tab
 * bar comes in, the next where its content does, then a step apart, the last ones together at the end.
 */
export function cascadeRow(n: number): number {
  if (n <= 0) return CASCADE.tabs
  return Math.min(1 - ENTER_SPAN, CASCADE.content + (n - 1) * ROW_STEP)
}

/** Eased progress of a slice of the timeline: 0 before `start`, 1 after `start + span`. */
export function sliceOf(t: number, start: number, span: number): number {
  "worklet"
  const x = Math.min(1, Math.max(0, (t - start) / span))
  return 1 - (1 - x) * (1 - x) * (1 - x)
}

/** A block of the view that drops in at its place on the timeline. */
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
