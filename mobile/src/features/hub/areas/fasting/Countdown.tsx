/**
 * The only part of the Fasting area that ticks every second: the countdown to
 * the next turn (or, for a fast kept going, the time past its goal). The rest
 * of the area reads the time once a minute (data.ts).
 */
import { useEffect, useState } from "react"
import type { StyleProp, TextStyle } from "react-native"

import { formatCountdown } from "@/lib/fasting-cycle"

import { T } from "~/ui/Text"

function useSecond(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/** "3 hours 46 minutes", for VoiceOver, which shouldn't hear every second go by. */
function spoken(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  const parts = [h ? `${h} ${h === 1 ? "hour" : "hours"}` : "", m || !h ? `${m} ${m === 1 ? "minute" : "minutes"}` : ""]
  return parts.filter(Boolean).join(" ")
}

export function Countdown({
  to,
  since,
  size,
  color,
  prefix = "",
  style,
}: {
  /** Counts down to this instant… */
  to?: number
  /** …or up from this one. */
  since?: number
  size: number
  color?: string
  /** "+" for time past a goal. */
  prefix?: string
  style?: StyleProp<TextStyle>
}) {
  const now = useSecond()
  const ms = to != null ? to - now : since != null ? now - since : 0
  const text = prefix + formatCountdown(ms)
  // `size` fits "9:59:59" in the dial; longer strings ("13:59:59", "+1:02:03") come down to that width.
  const fit = size * Math.min(1, 7 / text.length)
  return (
    <T
      size={fit}
      w="bold"
      c={color}
      tabular
      numberOfLines={1}
      adjustsFontSizeToFit
      accessibilityLabel={`${prefix ? "plus " : ""}${spoken(ms)}`}
      style={[{ lineHeight: size * 1.15, letterSpacing: fit * -0.02 }, style]}
    >
      {text}
    </T>
  )
}
