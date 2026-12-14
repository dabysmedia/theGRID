/**
 * Where the start screen should open after the app signs out on purpose: switching to a
 * profile that signs in with email signs this one out first, and the start screen should then
 * open on email sign-in rather than the picker. Read once by the start screen.
 */
export type StartHint = {
  /** Open on email sign-in. */
  view: "account"
  /** A line to show above the form ("Marcel signs in with email now."). */
  note?: string
}

let pending: StartHint | null = null

export function setStartHint(hint: StartHint): void {
  pending = hint
}

/** The hint left for the start screen, without using it up (see `clearStartHint`). */
export function peekStartHint(): StartHint | null {
  return pending
}

export function clearStartHint(): void {
  pending = null
}
