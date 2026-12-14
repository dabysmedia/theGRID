import { describe, expect, it } from "vitest"
import {
  beginManualSync,
  createSyncGuardState,
  MANUAL_SYNC_COOLDOWN_MS,
  syncGuardKey,
  tryBeginSync,
  wearableSyncGuard,
} from "@/lib/wearables/sync-guard"

const key = syncGuardKey("garmin", "user-1")
const T0 = Date.parse("2026-12-13T09:00:00Z")

describe("tryBeginSync", () => {
  it("lets one run hold a profile+provider at a time, and frees it on release", () => {
    const state = createSyncGuardState()
    const release = tryBeginSync(state, key)
    expect(release).toBeTypeOf("function")
    expect(tryBeginSync(state, key)).toBeNull()
    // Another provider or profile is independent.
    expect(tryBeginSync(state, syncGuardKey("strava", "user-1"))).not.toBeNull()
    expect(tryBeginSync(state, syncGuardKey("garmin", "user-2"))).not.toBeNull()
    release!()
    expect(tryBeginSync(state, key)).not.toBeNull()
  })

  it("ignores a second release, so it can't free someone else's run", () => {
    const state = createSyncGuardState()
    const release = tryBeginSync(state, key)!
    release()
    const next = tryBeginSync(state, key)
    release()
    expect(tryBeginSync(state, key)).toBeNull()
    next!()
  })
})

describe("beginManualSync", () => {
  it("runs when nothing synced recently", () => {
    const state = createSyncGuardState()
    const start = beginManualSync(state, key, { now: T0, lastSyncAt: null })
    expect(start.run).toBe(true)
  })

  it("skips while the same provider is syncing (manual or scheduled)", () => {
    const state = createSyncGuardState()
    const scheduled = tryBeginSync(state, key)!
    expect(beginManualSync(state, key, { now: T0 })).toMatchObject({ run: false, reason: "in-flight" })
    scheduled()
    expect(beginManualSync(state, key, { now: T0 }).run).toBe(true)
  })

  it("skips a second manual sync within the cooldown, even after the first finished", () => {
    const state = createSyncGuardState()
    const first = beginManualSync(state, key, { now: T0 })
    if (!first.run) throw new Error("expected a run")
    first.release()
    expect(beginManualSync(state, key, { now: T0 + 30_000 })).toEqual({
      run: false,
      reason: "cooldown",
      retryInMs: MANUAL_SYNC_COOLDOWN_MS - 30_000,
    })
    expect(beginManualSync(state, key, { now: T0 + MANUAL_SYNC_COOLDOWN_MS }).run).toBe(true)
  })

  it("counts any recent sync (scheduler, Settings, app-open) from lastSyncAt", () => {
    const state = createSyncGuardState()
    const lastSyncAt = new Date(T0 - 10_000).toISOString()
    expect(beginManualSync(state, key, { now: T0, lastSyncAt })).toMatchObject({
      run: false,
      reason: "cooldown",
    })
    expect(
      beginManualSync(state, key, { now: T0, lastSyncAt: new Date(T0 - 61_000) }).run,
    ).toBe(true)
  })

  it("treats a lastSyncAt in the future (clock skew) as just synced", () => {
    const state = createSyncGuardState()
    const start = beginManualSync(state, key, { now: T0, lastSyncAt: new Date(T0 + 5_000) })
    expect(start).toEqual({ run: false, reason: "cooldown", retryInMs: MANUAL_SYNC_COOLDOWN_MS })
  })

  it("ignores an unreadable lastSyncAt", () => {
    const state = createSyncGuardState()
    expect(beginManualSync(state, key, { now: T0, lastSyncAt: "not a date" }).run).toBe(true)
  })

  it("keeps cooldowns per profile and provider", () => {
    const state = createSyncGuardState()
    const first = beginManualSync(state, key, { now: T0 })
    if (first.run) first.release()
    expect(beginManualSync(state, syncGuardKey("garmin", "user-2"), { now: T0 }).run).toBe(true)
    expect(beginManualSync(state, syncGuardKey("whoop", "user-1"), { now: T0 }).run).toBe(true)
  })
})

describe("wearableSyncGuard", () => {
  it("is one shared state for the whole process", () => {
    expect(wearableSyncGuard()).toBe(wearableSyncGuard())
  })
})
