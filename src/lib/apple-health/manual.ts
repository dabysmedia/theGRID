import { APPLE_HEALTH_SOURCE } from "@/lib/apple-health/policy"

/**
 * Fields that make a synced row the member's own when they edit it by hand. Only Apple Health
 * rows change hands: the row keeps its externalId, so the next sync finds it, sees a manual row
 * and leaves it alone. Other sources keep their existing behaviour.
 */
export function manualTakeover(source: string | null | undefined): { source?: null } {
  return source === APPLE_HEALTH_SOURCE ? { source: null } : {}
}
