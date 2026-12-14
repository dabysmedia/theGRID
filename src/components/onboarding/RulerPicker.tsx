"use client"

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties } from "react"
import { hapticTick } from "@/components/onboarding/haptics"

type RulerPickerProps = {
  value: number
  onChange: (value: number) => void
  min: number
  max: number
  /** Value of one tick. */
  step: number
  /** Pixels between ticks. */
  tickPx?: number
  /** A tall tick every this many ticks. */
  majorEvery: number
  /** A medium tick every this many ticks. Defaults to none. */
  midEvery?: number
  /** A label every this many ticks. Defaults to `majorEvery`. */
  labelEvery?: number
  formatLabel?: (value: number) => string
  /** Accessible name, e.g. "Weight". */
  label: string
  /** Spoken value, e.g. "183.4 pounds". */
  valueText?: string
}

/** Labels are only rendered this many ticks either side of the needle. */
const LABEL_WINDOW_PX = 520
const SNAP_DELAY_MS = 110

function decimalsOf(step: number): number {
  const text = String(step)
  const dot = text.indexOf(".")
  return dot < 0 ? 0 : text.length - dot - 1
}

/**
 * A horizontal ruler you scroll under a fixed needle, the way a scale reads.
 * Native scrolling does the momentum; ticks are a CSS background, so a ruler
 * with thousands of ticks is still one element.
 */
export function RulerPicker({
  value,
  onChange,
  min,
  max,
  step,
  tickPx = 9,
  majorEvery,
  midEvery,
  labelEvery = majorEvery,
  formatLabel = String,
  label,
  valueText,
}: RulerPickerProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const count = Math.round((max - min) / step)
  const decimals = decimalsOf(step)

  const toIndex = useCallback(
    (v: number) => Math.max(0, Math.min(count, Math.round((v - min) / step))),
    [count, min, step],
  )
  const toValue = useCallback(
    (index: number) => Number((min + index * step).toFixed(decimals)),
    [decimals, min, step],
  )

  /** Index the needle currently reports, so our own scrolling never echoes back. */
  const indexRef = useRef(toIndex(value))
  const touchingRef = useRef(false)
  const snapTimer = useRef(0)
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  // A value set from outside (typed in, or a different default) moves the ruler.
  useLayoutEffect(() => {
    const track = trackRef.current
    if (!track) return
    const index = toIndex(value)
    if (index === indexRef.current && Math.abs(track.scrollLeft - index * tickPx) < tickPx) return
    indexRef.current = index
    track.scrollLeft = index * tickPx
  }, [tickPx, toIndex, value])

  const snap = useCallback(() => {
    const track = trackRef.current
    if (!track || touchingRef.current) return
    const target = indexRef.current * tickPx
    if (Math.abs(track.scrollLeft - target) > 0.5) {
      track.scrollTo({ left: target, behavior: "smooth" })
    }
  }, [tickPx])

  const scheduleSnap = useCallback(() => {
    window.clearTimeout(snapTimer.current)
    snapTimer.current = window.setTimeout(snap, SNAP_DELAY_MS)
  }, [snap])

  useEffect(() => () => window.clearTimeout(snapTimer.current), [])

  const onScroll = () => {
    const track = trackRef.current
    if (!track) return
    const index = Math.max(0, Math.min(count, Math.round(track.scrollLeft / tickPx)))
    if (index !== indexRef.current) {
      indexRef.current = index
      hapticTick()
      onChangeRef.current(toValue(index))
    }
    scheduleSnap()
  }

  // Mouse drag, for desktops where there is no touch scrolling.
  const drag = useRef<{ x: number; left: number } | null>(null)
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return
    const track = trackRef.current
    if (!track) return
    drag.current = { x: event.clientX, left: track.scrollLeft }
    track.setPointerCapture(event.pointerId)
    track.setAttribute("data-dragging", "")
    touchingRef.current = true
  }
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current
    if (!drag.current || !track) return
    track.scrollLeft = drag.current.left - (event.clientX - drag.current.x)
  }
  const endDrag = () => {
    if (!drag.current) return
    drag.current = null
    trackRef.current?.removeAttribute("data-dragging")
    touchingRef.current = false
    scheduleSnap()
  }

  const stepBy = (ticks: number) => {
    const index = Math.max(0, Math.min(count, indexRef.current + ticks))
    if (index === indexRef.current) return
    indexRef.current = index
    trackRef.current?.scrollTo({ left: index * tickPx, behavior: "smooth" })
    onChangeRef.current(toValue(index))
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const jump = event.shiftKey ? majorEvery : 1
    if (event.key === "ArrowRight" || event.key === "ArrowUp") stepBy(jump)
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") stepBy(-jump)
    else if (event.key === "PageUp") stepBy(majorEvery)
    else if (event.key === "PageDown") stepBy(-majorEvery)
    else if (event.key === "Home") stepBy(-count)
    else if (event.key === "End") stepBy(count)
    else return
    event.preventDefault()
  }

  const currentIndex = toIndex(value)
  const labels = useMemo(() => {
    const reach = Math.ceil(LABEL_WINDOW_PX / tickPx / labelEvery) * labelEvery
    const first = Math.max(0, Math.ceil((currentIndex - reach) / labelEvery) * labelEvery)
    const last = Math.min(count, currentIndex + reach)
    const out: { index: number; text: string }[] = []
    for (let index = first; index <= last; index += labelEvery) {
      out.push({ index, text: formatLabel(toValue(index)) })
    }
    return out
  }, [count, currentIndex, formatLabel, labelEvery, tickPx, toValue])

  return (
    <div className="ob-ruler">
      <div
        ref={trackRef}
        className="ob-ruler-track"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-orientation="horizontal"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={valueText}
        onScroll={onScroll}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onTouchStart={() => {
          touchingRef.current = true
        }}
        onTouchEnd={() => {
          touchingRef.current = false
          scheduleSnap()
        }}
        onTouchCancel={() => {
          touchingRef.current = false
          scheduleSnap()
        }}
      >
        <div className="ob-ruler-inner">
          <div
            className="ob-ruler-ticks"
            style={
              {
                width: count * tickPx,
                "--ob-tick": `${tickPx}px`,
                "--ob-mid": `${tickPx * (midEvery ?? majorEvery)}px`,
                "--ob-major": `${tickPx * majorEvery}px`,
              } as CSSProperties
            }
          >
            {labels.map(({ index, text }) => (
              <span key={index} className="ob-ruler-label" style={{ left: index * tickPx }}>
                {text}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="ob-ruler-needle" aria-hidden />
    </div>
  )
}
