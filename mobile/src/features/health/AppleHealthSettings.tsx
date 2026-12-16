/**
 * Settings → Connections → Apple Health (iPhone only). Off, Connect goes straight to iOS's own
 * Health sheet (what theGRID reads is in the privacy policy and on that sheet), then the first
 * sync. On, it shows when it last synced, what each metric fills (or which connection has it
 * instead), Sync now and Turn off.
 *
 * A server without Apple Health (the route answers 404) shows nothing here.
 */
import { useQueryClient } from "@tanstack/react-query"
import { format } from "date-fns"
import { HeartPulse, Link2, Link2Off, RefreshCw, X } from "lucide-react-native"
import { useEffect, useRef, useState } from "react"
import { StyleSheet, View } from "react-native"

import {
  APPLE_HEALTH_METRICS,
  APPLE_HEALTH_METRIC_LABELS,
  type AppleHealthMetric,
  type AppleHealthOwnership,
  type AppleHealthStatus,
} from "@/lib/apple-health/types"

import { ApiError, apiJson } from "~/api/client"
import { useApi, useLogSaved } from "~/data/query"
import {
  APPLE_HEALTH_PATH,
  FULL_SYNC_DAYS,
  appleHealthAvailable,
  appleHealthNeedsPermission,
  appleHealthOnHere,
  askAppleHealthPermission,
  setAppleHealthOnHere,
  syncAppleHealthNow,
} from "~/features/health/appleHealth"
import { Reveal, useHeld } from "~/features/profile/motion"
import { BlockHeading, Hairline, Note, Small, confirmAction, tones } from "~/features/settings/parts"
import { useUser } from "~/session/SessionContext"
import { alpha, colors, mutedFg, radius, sp, white } from "~/theme"
import { Button } from "~/ui/Button"
import { haptic } from "~/ui/haptics"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"

type Message = { kind: "ok" | "err" | "warn"; text: string }

/** The count a sync reports, per metric. */
const COUNTED: Record<AppleHealthMetric, [one: string, many: string]> = {
  steps: ["step day", "step days"],
  sleep: ["night", "nights"],
  workouts: ["cardio session", "cardio sessions"],
  weight: ["weigh-in", "weigh-ins"],
  heart: ["heart-rate day", "heart-rate days"],
}

const HEALTH_SHARING = "Health app → Sharing → Apps → theGRID"

function listOf(items: string[]): string {
  if (items.length <= 1) return items.join("")
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`
}

/** "Sleep and heart rate come from Whoop." for the metrics another connection has. */
function ownedLine(ownership: AppleHealthOwnership | undefined): string | null {
  if (!ownership) return null
  const byOwner = new Map<string, string[]>()
  for (const metric of APPLE_HEALTH_METRICS) {
    const owner = ownership[metric].owner
    if (!owner) continue
    byOwner.set(owner, [...(byOwner.get(owner) ?? []), APPLE_HEALTH_METRIC_LABELS[metric].toLowerCase()])
  }
  if (byOwner.size === 0) return null
  const sentences = [...byOwner].map(([owner, metrics]) => {
    const what = listOf(metrics)
    return `${what.charAt(0).toUpperCase()}${what.slice(1)} ${metrics.length === 1 ? "comes" : "come"} from ${owner}.`
  })
  return sentences.join(" ")
}

/** What a finished sync tells the member. */
function syncedMessage(status: AppleHealthStatus): Message {
  const parts: string[] = []
  let written = 0
  let kept = 0
  for (const metric of APPLE_HEALTH_METRICS) {
    const r = status.lastResult[metric]
    if (!r?.imported) continue
    written += r.written
    kept += r.keptManual
    const [one, many] = COUNTED[metric]
    parts.push(`${r.written} ${r.written === 1 ? one : many}`)
  }
  if (status.lastSyncError) {
    return { kind: "err", text: `Some of Apple Health couldn't be saved (${status.lastSyncError}). Try Sync now again.` }
  }
  // Nothing was Apple Health's to bring: another connection has every metric.
  if (parts.length === 0) {
    const owned = ownedLine(status.ownership)
    return {
      kind: "ok",
      text: `Apple Health is connected. ${owned ?? "Another connection already brings everything it reads."} Apple Health fills in anything a connection stops bringing.`,
    }
  }
  if (written === 0) {
    return {
      kind: "warn",
      text: `Nothing came in from Apple Health. If you didn't allow theGRID when iOS asked, open the ${HEALTH_SHARING} and turn on what you want to share, then tap Sync now.`,
    }
  }
  const keptNote = kept > 0 ? ` ${kept} ${kept === 1 ? "entry" : "entries"} you logged by hand stayed as you left ${kept === 1 ? "it" : "them"}.` : ""
  return { kind: "ok", text: `Synced ${listOf(parts)}.${keptNote}` }
}

export function AppleHealthSettings() {
  // Only an iPhone has Apple Health: everywhere else the block isn't drawn.
  if (!appleHealthAvailable()) return null
  return <AppleHealthBlock />
}

function AppleHealthBlock() {
  const user = useUser()
  const { data: status, isLoading, error } = useApi<AppleHealthStatus>(APPLE_HEALTH_PATH)
  const logSaved = useLogSaved()
  const [here, setHere] = useState<boolean | null>(null)
  const [busy, setBusy] = useState<"connect" | "sync" | "off" | null>(null)
  const [message, setMessage] = useState<Message | null>(null)
  /** Where a connect or sync is: waiting on iOS's sheet, or reading Health and sending it. */
  const [stage, setStage] = useState<"asking" | "reading" | null>(null)
  const attempt = useRef(0)
  const shownMessage = useHeld(message)

  useEffect(() => {
    let live = true
    void appleHealthOnHere(user.id).then((on) => {
      if (live) setHere(on)
    })
    return () => {
      live = false
    }
  }, [user.id])

  // The server's answer to a sync or turn-off is the block's new status at once (no refetch in
  // between that could show the old one). Turned off from elsewhere, the block shows off, and the
  // next automatic sync stops this phone sending (syncAppleHealthIfOn).
  const client = useQueryClient()
  const keep = (next: AppleHealthStatus) => client.setQueryData(["api", user.id, APPLE_HEALTH_PATH], next)

  // A server from before Apple Health: nothing to show.
  if (error instanceof ApiError && error.status === 404) return null

  const fail = (caught: unknown, fallback: string) => {
    setMessage({ kind: "err", text: caught instanceof ApiError && caught.message ? caught.message : fallback })
    haptic("error")
  }

  const finish = async (result: AppleHealthStatus) => {
    keep(result)
    const next = syncedMessage(result)
    setMessage(next)
    haptic(next.kind === "ok" ? "success" : "warning")
    // Every screen picks the synced days up, and this block its new "Last synced".
    await logSaved()
  }

  /** Asks iOS when it must, then reads and sends. A newer attempt (or Cancel) makes this one stale. */
  const askThenSync = async (kind: "connect" | "sync") => {
    const mine = ++attempt.current
    const stale = () => attempt.current !== mine
    setBusy(kind)
    setMessage(null)
    try {
      // A first connect, or a new build reading something new: iOS asks for just that.
      if (await appleHealthNeedsPermission()) {
        setStage("asking")
        await askAppleHealthPermission()
      }
      if (stale()) return
      setStage("reading")
      const result = await syncAppleHealthNow(FULL_SYNC_DAYS, status?.ownership)
      if (stale()) return
      if (kind === "connect") {
        keep(result)
        await setAppleHealthOnHere(user.id, true)
        setHere(true)
      }
      await finish(result)
    } catch (caught) {
      if (!stale()) fail(caught, kind === "connect" ? "Apple Health couldn't be read. Try again." : "Sync failed. Try again.")
    } finally {
      if (!stale()) {
        setBusy(null)
        setStage(null)
      }
    }
  }
  const connect = () => askThenSync("connect")
  const syncNow = () => askThenSync("sync")

  /** Stops waiting: whatever is still running is ignored when it ends. */
  const cancel = () => {
    attempt.current++
    const asking = stage === "asking"
    setBusy(null)
    setStage(null)
    setMessage({
      kind: "warn",
      text: asking
        ? "Stopped. iOS didn't show its Apple Health sheet. Tap Connect Apple Health to try again."
        : "Stopped. Nothing was changed.",
    })
  }

  const turnOff = async () => {
    const sure = await confirmAction({
      title: "Turn off Apple Health?",
      message: "theGRID stops reading Apple Health. What it already brought in stays.",
      confirmLabel: "Turn off",
    })
    if (!sure) return
    setBusy("off")
    setMessage(null)
    try {
      keep(await apiJson<AppleHealthStatus>(APPLE_HEALTH_PATH, { method: "DELETE" }))
      await setAppleHealthOnHere(user.id, false)
      setHere(false)
      setMessage({
        kind: "ok",
        text: `Apple Health is off. What it brought in stays. To remove theGRID's access in iOS too, open the ${HEALTH_SHARING}.`,
      })
      haptic("success")
      await logSaved()
    } catch (caught) {
      fail(caught, "Couldn't turn Apple Health off. Try again.")
    } finally {
      setBusy(null)
    }
  }

  const on = here === true && status?.connected === true
  const lastSync = status?.lastSyncAt ? format(new Date(status.lastSyncAt), "MMM d, yyyy · h:mm a") : null
  const phase = isLoading || here == null ? "loading" : !status ? "error" : on ? "on" : "off"

  return (
    <>
    <View style={styles.block}>
      <BlockHeading icon={HeartPulse} title="Apple Health" badge="Read-only">
        Steps, workouts, sleep, weight and heart rate from your iPhone and Apple Watch. theGRID only reads Health, never
        writes to it.
      </BlockHeading>

      <Swap swapKey={phase}>
        {phase === "loading" ? (
          <Small c={mutedFg(0.7)}>Checking Apple Health…</Small>
        ) : phase === "error" ? (
          <Note kind="err">Couldn&apos;t load Apple Health. Check your connection and open Settings again.</Note>
        ) : phase === "on" && status ? (
          <View style={styles.connected}>
            <View style={styles.statusCard}>
              <T v="xs" w="medium">
                On · this iPhone
              </T>
              <Small c={mutedFg(0.75)} style={styles.lastSync}>
                {lastSync ? `Last synced ${lastSync}` : "Not synced yet"}
              </Small>
              {status.lastSyncError ? (
                <Small c={alpha(colors.destructive, 0.9)} style={styles.syncError}>
                  {status.lastSyncError}
                </Small>
              ) : null}
              <View style={styles.metrics}>
                {APPLE_HEALTH_METRICS.map((metric) => {
                  const owner = status.ownership[metric].owner
                  return (
                    <View key={metric} style={styles.metricRow}>
                      <Small c={colors.foreground}>{APPLE_HEALTH_METRIC_LABELS[metric]}</Small>
                      <Small c={owner ? mutedFg(0.7) : tones.emerald}>{owner ? `From ${owner}` : "From Apple Health"}</Small>
                    </View>
                  )
                })}
              </View>
              <Small c={mutedFg(0.7)} leading="relaxed" style={styles.syncError}>
                Syncs when you open the app and when you pull down on Home. What you log or edit by hand in theGRID
                always wins.
              </Small>
            </View>
            <View style={styles.actions}>
              <Button icon={RefreshCw} onPress={() => void syncNow()} disabled={busy != null} loading={busy === "sync"}>
                {busy === "sync" ? (stage === "asking" ? "Waiting for iOS…" : "Syncing…") : "Sync now"}
              </Button>
              {busy === "sync" ? (
                <Button variant="ghost" icon={X} onPress={cancel}>
                  Cancel
                </Button>
              ) : (
                <Button variant="ghost" icon={Link2Off} onPress={() => void turnOff()} disabled={busy != null} loading={busy === "off"}>
                  Turn off
                </Button>
              )}
            </View>
          </View>
        ) : (
          <View style={styles.actions}>
            <Button
              icon={Link2}
              // Settings is a view in the hub, not a Modal, so iOS can show its Health sheet at once.
              onPress={() => void connect()}
              disabled={busy != null}
              loading={busy === "connect"}
            >
              {busy === "connect" ? (stage === "reading" ? "Reading Apple Health…" : "Waiting for iOS…") : "Connect Apple Health"}
            </Button>
            {busy === "connect" ? (
              <Button variant="ghost" icon={X} onPress={cancel}>
                Cancel
              </Button>
            ) : null}
          </View>
        )}
      </Swap>

      <Reveal open={message != null} gap={BLOCK_GAP}>
        {shownMessage ? <Note kind={shownMessage.kind}>{shownMessage.text}</Note> : null}
      </Reveal>

    </View>
    {/* The line to the next connection belongs to this block: no block, no line. */}
    <Hairline />
    </>
  )
}

const BLOCK_GAP = sp(4)

const styles = StyleSheet.create({
  block: { gap: BLOCK_GAP },
  connected: { gap: sp(3) },
  statusCard: {
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.02),
    backgroundColor: alpha(colors.muted, 0.1),
  },
  lastSync: { marginTop: sp(0.5) },
  syncError: { marginTop: sp(1) },
  metrics: { marginTop: sp(2), gap: sp(1) },
  metricRow: { flexDirection: "row", justifyContent: "space-between", gap: sp(3) },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
})
