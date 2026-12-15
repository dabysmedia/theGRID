/**
 * Settings → Connections: Google Health / Fitbit, Strava and Whoop. Ports of
 * src/components/GoogleHealthSettings.tsx, StravaSettings.tsx and WhoopSettings.tsx, which
 * are one flow with three wordings: the connection's status from the server, Sync now,
 * Disconnect, and Connect.
 *
 * Connect asks the server for the provider's sign-in address exactly as the web does, then
 * opens it in the in-app browser (the web navigates the page itself). The provider sends the
 * browser back to the web server, which finishes the connection; when the browser closes the
 * status is read again.
 */
import { format } from "date-fns"
import * as WebBrowser from "expo-web-browser"
import type { LucideIcon } from "lucide-react-native"
import { Bike, Link2, Link2Off, RefreshCw, Watch } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import { ApiError } from "~/api/client"
import { useApi, useLogSaved } from "~/data/query"
import { Reveal, useHeld } from "~/features/profile/motion"
import { request, serverError } from "~/features/settings/api"
import { BlockHeading, Note, Small, confirmAction } from "~/features/settings/parts"
import { alpha, colors, mutedFg, radius, sp, white } from "~/theme"
import { Button } from "~/ui/Button"
import { haptic } from "~/ui/haptics"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"

type Message = { kind: "ok" | "err"; text: string }

type BaseStatus = {
  configured: boolean
  connected: boolean
  lastSyncAt: string | null
  lastSyncError: string | null
}

type Provider<S extends BaseStatus, R> = {
  /** "/api/strava": status, connect, sync and disconnect live under it. */
  base: string
  /** The name in sentences: "Disconnect Strava?". */
  name: string
  icon: LucideIcon
  title: string
  badge?: (status: S | undefined) => string | null
  description: (status: S | undefined) => string
  notConfigured: string
  /** "Connected · Jane Doe". */
  connectedLine: (status: S) => string
  connectLabel: (status: S) => string
  disconnectLabel: string
  disconnected: string
  /** What a finished sync reports. */
  synced: (result: Partial<R>) => Message
}

const countList = (counts: Record<string, number> | undefined) =>
  Object.entries(counts ?? {})
    .sort((a, b) => b[1] - a[1])
    .map(([type, n]) => `${type} ×${n}`)
    .join(", ")

function Connection<S extends BaseStatus, R>({ provider }: { provider: Provider<S, R> }) {
  const { data: status, isLoading, refetch } = useApi<S>(`${provider.base}/status`)
  const logSaved = useLogSaved()
  const [busy, setBusy] = useState<"connect" | "sync" | "disconnect" | null>(null)
  const [message, setMessage] = useState<Message | null>(null)

  const fail = (text: string) => {
    setMessage({ kind: "err", text })
    haptic("error")
  }
  const unreachable = (error: unknown) =>
    fail(error instanceof ApiError ? error.message : "Could not reach the server. Try again.")

  const connect = async () => {
    setBusy("connect")
    setMessage(null)
    try {
      const reply = await request<{ url: string }>("GET", `${provider.base}/connect`)
      if (!reply.ok || !reply.data.url) {
        fail(serverError(reply, `Could not start ${provider.name === "Google Health" ? "Google" : provider.name} sign-in.`))
        return
      }
      const browser = await WebBrowser.openBrowserAsync(reply.data.url)
      const fresh = await refetch()
      if (fresh.data?.connected) {
        setMessage({ kind: "ok", text: `${provider.name} connected.` })
        haptic("success")
        void logSaved()
      } else if (browser.type !== "opened") {
        // The browser was closed and nothing was connected. Its session is separate from the
        // app, so the web server may have asked for the profile to be unlocked there first.
        setMessage({
          kind: "err",
          text: "Not connected yet. If the browser asked you to sign in, unlock this profile there, then tap Connect again.",
        })
      }
    } catch (error) {
      unreachable(error)
    } finally {
      setBusy(null)
    }
  }

  const syncNow = async () => {
    setBusy("sync")
    setMessage(null)
    try {
      const reply = await request<R>("POST", `${provider.base}/sync`, { days: 30 })
      if (!reply.ok) {
        fail(serverError(reply, "Sync failed."))
      } else {
        const result = provider.synced(reply.data)
        setMessage(result)
        haptic(result.kind === "ok" ? "success" : "warning")
      }
      // Every screen picks the synced data up, and this block its new "Last sync".
      await logSaved()
    } catch (error) {
      unreachable(error)
    } finally {
      setBusy(null)
    }
  }

  const disconnect = async () => {
    const sure = await confirmAction({
      title: `Disconnect ${provider.name}?`,
      message: `THEGRID stops syncing from ${provider.name}.`,
      confirmLabel: "Disconnect",
    })
    if (!sure) return
    setBusy("disconnect")
    setMessage(null)
    try {
      const reply = await request("DELETE", `${provider.base}/disconnect`)
      if (!reply.ok) {
        fail(serverError(reply, "Could not disconnect."))
        return
      }
      setMessage({ kind: "ok", text: provider.disconnected })
      haptic("success")
      // Another connection's wording can depend on this one (Google Health is steps-only beside Whoop).
      await logSaved()
    } catch (error) {
      unreachable(error)
    } finally {
      setBusy(null)
    }
  }

  const lastSyncLabel = status?.lastSyncAt ? format(new Date(status.lastSyncAt), "MMM d, yyyy · h:mm a") : null
  const shownMessage = useHeld(message)
  // Checking, connected, not connected: each state gives way to the next in place.
  const phase = isLoading ? "loading" : !status ? "error" : !status.configured ? "unconfigured" : status.connected ? "connected" : "idle"

  return (
    <View style={styles.block}>
      <BlockHeading icon={provider.icon} title={provider.title} badge={provider.badge?.(status)}>
        {provider.description(status)}
      </BlockHeading>

      <Swap swapKey={phase}>
      {isLoading ? (
        <Small c={mutedFg(0.7)}>Checking connection…</Small>
      ) : !status ? (
        <Note kind="err">Could not load {provider.name} connection.</Note>
      ) : !status.configured ? (
        <Note kind="warn">{provider.notConfigured}</Note>
      ) : status.connected ? (
        <View style={styles.connected}>
          <View style={styles.statusCard}>
            <T v="xs" w="medium">
              {provider.connectedLine(status)}
            </T>
            <Small c={mutedFg(0.75)} style={styles.lastSync}>
              {lastSyncLabel ? `Last sync ${lastSyncLabel}` : "Not synced yet"}
            </Small>
            {status.lastSyncError ? (
              <Small c={alpha(colors.destructive, 0.9)} style={styles.syncError}>
                {status.lastSyncError}
              </Small>
            ) : null}
          </View>
          <View style={styles.actions}>
            <Button icon={RefreshCw} onPress={() => void syncNow()} disabled={busy != null} loading={busy === "sync"}>
              Sync now
            </Button>
            <Button
              variant="ghost"
              icon={Link2Off}
              onPress={() => void disconnect()}
              disabled={busy != null}
              loading={busy === "disconnect"}
            >
              {provider.disconnectLabel}
            </Button>
          </View>
        </View>
      ) : (
        <View style={styles.actions}>
          <Button icon={Link2} onPress={() => void connect()} disabled={busy != null} loading={busy === "connect"}>
            {provider.connectLabel(status)}
          </Button>
        </View>
      )}
      </Swap>

      <Reveal open={message != null} gap={BLOCK_GAP}>
        {shownMessage ? <Note kind={shownMessage.kind}>{shownMessage.text}</Note> : null}
      </Reveal>
    </View>
  )
}

/* ── Google Health / Fitbit ─────────────────────────────────────────────── */

type GoogleStatus = BaseStatus & {
  /** Whoop is connected on this profile, so Google Health syncs steps and nothing else. */
  stepsOnly?: boolean
  googleAccount: string | null
}

type GoogleSync = {
  stepsUpserted: number
  sleepUpserted: number
  weightUpserted: number
  vitalsUpserted: number
  cardioUpserted: number
  cardioSkippedTypes: Record<string, number>
  stepsOnly: boolean
  warnings: string[]
}

const GOOGLE: Provider<GoogleStatus, GoogleSync> = {
  base: "/api/google-health",
  name: "Google Health",
  icon: Watch,
  title: "Google Health / Fitbit",
  badge: (status) => (status?.stepsOnly === true ? "Steps only" : null),
  description: (status) =>
    status?.stepsOnly === true
      ? "Whoop is connected on this profile and has no step count, so Google Health adds your steps and only your steps. Sleep, cardio, heart-rate vitals and weight come from Whoop, not Google Health. Anything Google Health imported before Whoop was connected stays in your history."
      : "Import steps, sleep, weight, and heart-rate vitals from your Fitbit account via Google Health. After connecting, pull down on Home to refresh the latest values, or wait for the automatic sync when the app opens, resumes, or every 15 minutes.",
  notConfigured:
    "Server is missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET. Add them in Railway (or .env), then redeploy.",
  connectedLine: (status) =>
    `Connected${status.stepsOnly === true ? " · steps only" : ""}${status.googleAccount ? ` · ${status.googleAccount}` : ""}`,
  connectLabel: (status) => (status.stepsOnly === true ? "Connect Google Health (steps only)" : "Connect Google Health"),
  disconnectLabel: "Disconnect",
  disconnected: "Google Health disconnected.",
  synced: (data) => {
    const skipped = countList(data.cardioSkippedTypes)
    const skippedNote = skipped ? ` Not counted as cardio: ${skipped}.` : ""
    const summary = data.stepsOnly
      ? `Synced ${data.stepsUpserted ?? 0} step days (steps only while Whoop is connected).`
      : `Synced ${data.stepsUpserted ?? 0} step days, ${data.sleepUpserted ?? 0} sleep sessions, ${data.weightUpserted ?? 0} weigh-ins, ${data.vitalsUpserted ?? 0} vitals days, ${data.cardioUpserted ?? 0} cardio sessions.${skippedNote}`
    return data.warnings && data.warnings.length > 0
      ? { kind: "err", text: `${summary} Some metrics could not refresh: ${data.warnings.join(" · ")}` }
      : { kind: "ok", text: summary }
  },
}

export function GoogleHealthSettings() {
  return <Connection provider={GOOGLE} />
}

/* ── Strava ─────────────────────────────────────────────────────────────── */

type StravaStatus = BaseStatus & { athleteName: string | null }

type StravaSync = { cardioUpserted: number; workoutsUpserted: number; skippedTypes: Record<string, number> }

const STRAVA: Provider<StravaStatus, StravaSync> = {
  base: "/api/strava",
  name: "Strava",
  icon: Bike,
  title: "Strava",
  description: () =>
    "Import rides, runs, swims and other activities as cardio, and strength or yoga sessions as workouts. Syncs automatically every 15 minutes.",
  notConfigured:
    "Strava is not configured on this server (STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, STRAVA_REDIRECT_URI).",
  connectedLine: (status) => `Connected${status.athleteName ? ` · ${status.athleteName}` : ""}`,
  connectLabel: () => "Connect Strava",
  disconnectLabel: "Disconnect Strava",
  disconnected: "Strava disconnected. Synced history was kept.",
  synced: (data) => {
    const skipped = Object.entries(data.skippedTypes ?? {})
    const note = skipped.length ? ` Not counted: ${skipped.map(([t, n]) => `${t} ×${n}`).join(", ")}.` : ""
    return {
      kind: "ok",
      text: `Synced ${data.cardioUpserted ?? 0} cardio sessions and ${data.workoutsUpserted ?? 0} workouts.${note}`,
    }
  },
}

export function StravaSettings() {
  return <Connection provider={STRAVA} />
}

/* ── Whoop ──────────────────────────────────────────────────────────────── */

type WhoopStatus = BaseStatus & { memberName: string | null }

type WhoopSync = {
  vitalsUpserted: number
  sleepUpserted: number
  cardioUpserted: number
  workoutsUpserted: number
  weightUpserted: number
  genericSports: Record<string, number>
}

const WHOOP: Provider<WhoopStatus, WhoopSync> = {
  base: "/api/whoop",
  name: "Whoop",
  icon: Watch,
  title: "Whoop",
  description: () =>
    "Import recovery (HRV and resting heart rate), sleep, and workouts. Cardio sports land as cardio, strength and yoga as workouts. Syncs automatically every 15 minutes. Whoop has no step count, so you can also connect Google Health above for steps only.",
  notConfigured: "Whoop is not configured on this server (WHOOP_CLIENT_ID, WHOOP_CLIENT_SECRET, WHOOP_REDIRECT_URI).",
  connectedLine: (status) => `Connected${status.memberName ? ` · ${status.memberName}` : ""}`,
  connectLabel: () => "Connect Whoop",
  disconnectLabel: "Disconnect Whoop",
  disconnected: "Whoop disconnected. Synced history was kept.",
  synced: (data) => {
    const generic = Object.entries(data.genericSports ?? {})
    const note = generic.length
      ? ` Logged as general workouts: ${generic.map(([t, n]) => `${t} ×${n}`).join(", ")}.`
      : ""
    const weight = data.weightUpserted ? " Weight updated." : ""
    return {
      kind: "ok",
      text: `Synced ${data.vitalsUpserted ?? 0} recovery days, ${data.sleepUpserted ?? 0} sleeps, ${data.cardioUpserted ?? 0} cardio sessions and ${data.workoutsUpserted ?? 0} workouts.${weight}${note}`,
    }
  },
}

export function WhoopSettings() {
  return <Connection provider={WHOOP} />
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
  actions: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
})
