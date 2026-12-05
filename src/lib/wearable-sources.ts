/**
 * One wearable source per profile, so the same night, session or step can't
 * count twice — with a single carve-out: Whoop records no steps, so a Whoop
 * profile may also connect Google Health in a steps-only mode.
 *
 * Pure policy, shared by every connect path and the Google Health sync.
 */

/** Window event fired when a wearable is connected/disconnected in Settings. */
export const WEARABLES_CHANGED_EVENT = "grid:wearables-changed"

export type WearableProvider = "garmin" | "google-health" | "strava" | "whoop"

const LABEL: Record<WearableProvider, string> = {
  garmin: "Garmin",
  "google-health": "Google Health",
  strava: "Strava",
  whoop: "Whoop",
}

/** Checked in this order so the reported conflict stays stable. */
const ORDER: WearableProvider[] = ["garmin", "google-health", "strava", "whoop"]

/** Whoop + Google Health may coexist; Google Health is then limited to steps. */
function isStepsOnlyPair(a: WearableProvider, b: WearableProvider): boolean {
  return (a === "whoop" && b === "google-health") || (a === "google-health" && b === "whoop")
}

/**
 * The message to refuse connecting `target` with, or null when it's allowed.
 * `connected` is every provider already linked to the profile.
 */
export function wearableConnectBlocker(
  target: WearableProvider,
  connected: Iterable<WearableProvider>,
): string | null {
  const existing = new Set(connected)
  for (const other of ORDER) {
    if (other === target || !existing.has(other)) continue
    if (isStepsOnlyPair(target, other)) continue
    return `Disconnect ${LABEL[other]} on this profile before connecting ${LABEL[target]}.`
  }
  return null
}

/** Google Health syncs steps and nothing else while Whoop is connected on the profile. */
export function googleHealthStepsOnly(whoopConnected: boolean): boolean {
  return whoopConnected
}

export type GoogleHealthMetrics = {
  steps: boolean
  sleep: boolean
  weight: boolean
  vitals: boolean
  cardio: boolean
}

/** Applies the steps-only carve-out on top of whatever metrics the caller asked for. */
export function effectiveGoogleHealthMetrics(
  requested: GoogleHealthMetrics,
  stepsOnly: boolean,
): GoogleHealthMetrics {
  if (!stepsOnly) return requested
  return { steps: requested.steps, sleep: false, weight: false, vitals: false, cardio: false }
}
