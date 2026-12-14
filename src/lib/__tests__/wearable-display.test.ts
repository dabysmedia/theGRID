import { describe, expect, it } from "vitest"
import {
  attentionReason,
  joinProviderLabels,
  syncedAgo,
  syncingLabel,
  wearableSyncLine,
} from "@/lib/wearables/display"

const NOW = Date.parse("2026-12-13T12:00:00Z")
const ago = (ms: number) => new Date(NOW - ms).toISOString()
const MIN = 60_000
const HOUR = 60 * MIN

describe("syncedAgo", () => {
  it("words the time since a sync", () => {
    expect(syncedAgo(ago(20_000), NOW)).toBe("just now")
    expect(syncedAgo(ago(MIN), NOW)).toBe("1 min ago")
    expect(syncedAgo(ago(4 * MIN + 59_000), NOW)).toBe("4 min ago")
    expect(syncedAgo(ago(59 * MIN), NOW)).toBe("59 min ago")
    expect(syncedAgo(ago(HOUR), NOW)).toBe("1 h ago")
    expect(syncedAgo(ago(2 * HOUR + 40 * MIN), NOW)).toBe("2 h ago")
    expect(syncedAgo(ago(23 * HOUR), NOW)).toBe("23 h ago")
    expect(syncedAgo(ago(26 * HOUR), NOW)).toBe("1 d ago")
    expect(syncedAgo(ago(9 * 24 * HOUR), NOW)).toBe("9 d ago")
  })

  it("reads a time a little in the future as just now, and nothing as null", () => {
    expect(syncedAgo(ago(-30_000), NOW)).toBe("just now")
    expect(syncedAgo(null, NOW)).toBeNull()
    expect(syncedAgo("garbage", NOW)).toBeNull()
    expect(syncedAgo(new Date(NOW - 5 * MIN), NOW)).toBe("5 min ago")
  })
})

describe("wearableSyncLine", () => {
  it("is plain while the last sync is recent and clean", () => {
    expect(
      wearableSyncLine({ label: "Garmin", lastSyncAt: ago(4 * MIN), needsAttention: false }, NOW),
    ).toEqual({ text: "Garmin · synced 4 min ago", warn: false, detail: null })
  })

  it("turns amber once nothing has synced for over two hours", () => {
    expect(
      wearableSyncLine({ label: "Garmin", lastSyncAt: ago(2 * HOUR), needsAttention: false }, NOW),
    ).toMatchObject({ text: "Garmin · synced 2 h ago", warn: false })
    expect(
      wearableSyncLine(
        { label: "Garmin", lastSyncAt: ago(2 * HOUR + MIN), needsAttention: false },
        NOW,
      ),
    ).toEqual({ text: "Garmin · synced 2 h ago · overdue", warn: true, detail: null })
  })

  it("turns amber with a short reason when the sync needs attention", () => {
    expect(
      wearableSyncLine(
        {
          label: "Garmin",
          lastSyncAt: ago(5 * MIN),
          needsAttention: true,
          lastError: "Some Garmin data did not sync: HRV, sleep. Try again later.",
        },
        NOW,
      ),
    ).toEqual({
      text: "Garmin · synced 5 min ago · needs attention",
      warn: true,
      detail: "Some Garmin data did not sync: HRV, sleep. Try again later.",
    })
    expect(
      wearableSyncLine(
        {
          label: "Garmin",
          lastSyncAt: ago(3 * 24 * HOUR),
          needsAttention: true,
          lastError: "Garmin key could not be read. Reconnect Garmin in Settings.",
        },
        NOW,
      ).text,
    ).toBe("Garmin · synced 3 d ago · reconnect in Settings")
  })

  it("waits for the first sync without warning, unless it failed", () => {
    expect(
      wearableSyncLine({ label: "Whoop", lastSyncAt: null, needsAttention: false }, NOW),
    ).toEqual({ text: "Whoop · waiting for first sync", warn: false, detail: null })
    // The crew payload has no error text: the reason stays generic.
    expect(
      wearableSyncLine({ label: "Whoop", lastSyncAt: null, needsAttention: true }, NOW),
    ).toEqual({ text: "Whoop · needs attention", warn: true, detail: null })
    expect(
      wearableSyncLine(
        {
          label: "Garmin",
          lastSyncAt: null,
          needsAttention: true,
          lastError: "Garmin key could not be read. Reconnect Garmin in Settings.",
        },
        NOW,
      ).text,
    ).toBe("Garmin · reconnect in Settings")
  })
})

describe("attentionReason", () => {
  it("asks to reconnect when the stored error says the link is broken", () => {
    expect(attentionReason("Strava rejected the access token. Reconnect Strava.")).toBe(
      "reconnect in Settings",
    )
    expect(attentionReason("Garmin denied access. Check that your Personal API key is active.")).toBe(
      "reconnect in Settings",
    )
    expect(attentionReason("Whoop rate limit reached. Sync will retry automatically.")).toBe(
      "needs attention",
    )
    expect(attentionReason(null)).toBe("needs attention")
  })
})

describe("syncingLabel", () => {
  it("names what is syncing, or falls back to Refreshing", () => {
    expect(syncingLabel([])).toBe("Refreshing")
    expect(syncingLabel(["Garmin"])).toBe("Syncing Garmin")
    expect(syncingLabel(["Whoop", "Google Health"])).toBe("Syncing Whoop and Google Health")
    expect(joinProviderLabels(["A", "B", "C"])).toBe("A, B and C")
  })
})
