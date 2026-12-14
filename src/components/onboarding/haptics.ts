/**
 * Light vibration feedback for the setup wizard. Android only in practice: iOS
 * Safari has no Vibration API, so every call is a silent no-op there.
 */

function vibrate(pattern: number | number[]) {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return
  if (document.documentElement.classList.contains("grid-reduce-motion")) return
  try {
    navigator.vibrate(pattern)
  } catch {
    /* blocked until the page has had a user gesture */
  }
}

let lastTick = 0

/** One ruler tick. Rate-limited so a fast flick is a purr, not a buzz. */
export function hapticTick() {
  const now = Date.now()
  if (now - lastTick < 28) return
  lastTick = now
  vibrate(4)
}

/** A choice was made. */
export function hapticSelect() {
  vibrate(10)
}

/** The hold-to-commit ring passed a quarter mark. */
export function hapticPulse() {
  vibrate(14)
}

/** The plan is locked in. */
export function hapticSuccess() {
  vibrate([18, 60, 28, 60, 60])
}
