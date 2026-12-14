"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Fingerprint, LoaderCircle } from "lucide-react"
import { hapticPulse, hapticSuccess } from "@/components/onboarding/haptics"

const DIAL_TICKS = Array.from({ length: 40 }, (_, index) => index)

/** How long the print has to be held. Long enough to mean it, short enough not to drag. */
export const HOLD_TO_COMMIT_MS = 1600

type HoldToCommitProps = {
  /** Called once, when the hold completes. */
  onCommit: () => void
  /** The commit is being saved. */
  busy?: boolean
  /** The commit landed: the print stays lit. */
  done?: boolean
  disabled?: boolean
}

/**
 * A fingerprint set in the hub’s grade emblem. Press and hold: the dial fills,
 * its ticks light as the arc passes, and the print lights from the bottom up;
 * letting go early drains it. Progress is written straight to a CSS
 * custom property, so the hold never re-renders React.
 *
 * Space or Enter held down works the same way, and a plain button for assistive
 * tech sits beside it, so the gesture is never the only way through.
 */
export function HoldToCommit({ onCommit, busy = false, done = false, disabled = false }: HoldToCommitProps) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const frame = useRef(0)
  const startedAt = useRef(0)
  const lastQuarter = useRef(0)
  const firedRef = useRef(false)
  const [holding, setHolding] = useState(false)
  const locked = busy || done || disabled

  const setProgress = (progress: number) => {
    buttonRef.current?.style.setProperty("--ob-hold", progress.toFixed(4))
  }

  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current)
    frame.current = 0
    setHolding(false)
    if (!firedRef.current) setProgress(0)
  }, [])

  const start = useCallback(() => {
    if (locked || frame.current || firedRef.current) return
    startedAt.current = performance.now()
    lastQuarter.current = 0
    setHolding(true)
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt.current) / HOLD_TO_COMMIT_MS)
      setProgress(progress)
      const quarter = Math.floor(progress * 4)
      if (quarter > lastQuarter.current && quarter < 4) {
        lastQuarter.current = quarter
        hapticPulse()
      }
      if (progress >= 1) {
        frame.current = 0
        firedRef.current = true
        setHolding(false)
        hapticSuccess()
        onCommit()
        return
      }
      frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }, [locked, onCommit])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  // A failed save hands the print back for another try.
  useEffect(() => {
    if (!busy && !done && firedRef.current) {
      firedRef.current = false
      setProgress(0)
    }
  }, [busy, done])

  return (
    <button
      ref={buttonRef}
      type="button"
      className="ob-hold"
      data-holding={holding ? "" : undefined}
      data-done={done || busy ? "" : undefined}
      aria-label="Press and hold to commit to this plan"
      aria-disabled={locked || undefined}
      onPointerDown={(event) => {
        if (event.pointerType === "mouse" && event.button !== 0) return
        event.currentTarget.setPointerCapture?.(event.pointerId)
        start()
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onKeyDown={(event) => {
        if ((event.key === " " || event.key === "Enter") && !event.repeat) {
          event.preventDefault()
          start()
        }
      }}
      onKeyUp={(event) => {
        if (event.key === " " || event.key === "Enter") stop()
      }}
      onBlur={stop}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span className="ob-hold-burst" aria-hidden />
      <span className="ob-hold-burst" aria-hidden />
      <span className="ob-hold-glow" aria-hidden />
      {/* The grade emblem: tick marks, a track, and an arc the held finger fills. */}
      <svg className="ob-hold-dial" viewBox="0 0 120 120" fill="none" aria-hidden>
        {DIAL_TICKS.map((tick) => (
          <line
            key={tick}
            x1="60"
            y1="2"
            x2="60"
            y2={tick % 5 === 0 ? 6.5 : 4.5}
            stroke="oklch(0.6 0.02 250)"
            strokeWidth={tick % 5 === 0 ? 1 : 0.6}
            opacity={tick % 5 === 0 ? 0.5 : 0.25}
            transform={`rotate(${tick * 9} 60 60)`}
          />
        ))}
        <circle cx="60" cy="60" r="50" stroke="oklch(1 0 0 / 7%)" strokeWidth="7" />
        <circle
          className="ob-hold-arc"
          cx="60"
          cy="60"
          r="50"
          stroke="currentColor"
          strokeWidth="7"
          strokeLinecap="round"
          pathLength={100}
        />
      </svg>
      <svg className="ob-hold-dial ob-hold-ticks-lit" viewBox="0 0 120 120" fill="none" aria-hidden>
        {DIAL_TICKS.map((tick) => (
          <line
            key={tick}
            x1="60"
            y1="2"
            x2="60"
            y2={tick % 5 === 0 ? 6.5 : 4.5}
            stroke="currentColor"
            strokeWidth={tick % 5 === 0 ? 1.2 : 0.8}
            transform={`rotate(${tick * 9} 60 60)`}
          />
        ))}
      </svg>
      <span className="ob-hold-print" aria-hidden>
        {busy ? (
          <LoaderCircle className="ob-spin" strokeWidth={1.5} />
        ) : (
          <>
            <Fingerprint className="ob-hold-print-base" strokeWidth={1.4} />
            <Fingerprint className="ob-hold-print-lit" strokeWidth={1.4} />
            <span className="ob-hold-scan" />
          </>
        )}
      </span>
    </button>
  )
}
