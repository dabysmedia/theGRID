"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Watch, Link2, Link2Off, RefreshCw } from "lucide-react"
import { format } from "date-fns"
import { useUser } from "@/context/UserContext"
import { apiFetch } from "@/lib/api-fetch"
import { WEARABLES_CHANGED_EVENT } from "@/lib/wearable-sources"
import { Button } from "@/components/ui/button"

type Status = {
  configured: boolean
  connected: boolean
  memberName: string | null
  lastSyncAt: string | null
  lastSyncError: string | null
}

export function WhoopSettings() {
  const { user } = useUser()
  return user ? <WhoopPanel key={user.id} /> : null
}

function WhoopPanel() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const [status, setStatus] = useState<Status | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<"connect" | "sync" | "disconnect" | null>(null)
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/whoop/status", { cache: "no-store" })
      if (res.ok) setStatus((await res.json()) as Status)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Result of the OAuth round trip (callback → /more → hub settings).
  useEffect(() => {
    const flag = searchParams.get("whoop")
    if (!flag) return
    const msg = searchParams.get("message")
    if (flag === "connected") {
      const ok = searchParams.get("sync") === "ok"
      setMessage({
        kind: ok ? "ok" : "err",
        text: ok
          ? "Whoop connected. The last year of recovery, sleep and workouts synced."
          : msg
            ? `Connected, but sync had an issue: ${msg}`
            : "Connected. Try Sync now.",
      })
      window.dispatchEvent(new CustomEvent("grid:log-saved"))
    } else {
      setMessage({ kind: "err", text: msg || "Whoop connection failed." })
    }
    router.replace("/", { scroll: false })
    void load()
  }, [searchParams, router, load])

  async function connect() {
    setBusy("connect")
    setMessage(null)
    try {
      const res = await apiFetch("/api/whoop/connect")
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
      if (!res.ok || !data.url) {
        setMessage({ kind: "err", text: data.error || "Could not start Whoop sign-in." })
        return
      }
      window.location.href = data.url
    } finally {
      setBusy(null)
    }
  }

  async function syncNow() {
    setBusy("sync")
    setMessage(null)
    try {
      const res = await apiFetch("/api/whoop/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: 30 }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        error?: string
        vitalsUpserted?: number
        sleepUpserted?: number
        cardioUpserted?: number
        workoutsUpserted?: number
        weightUpserted?: number
        genericSports?: Record<string, number>
      }
      if (!res.ok) {
        setMessage({ kind: "err", text: data.error || "Sync failed." })
      } else {
        const generic = Object.entries(data.genericSports ?? {})
        const note = generic.length
          ? ` Logged as general workouts: ${generic.map(([t, n]) => `${t} ×${n}`).join(", ")}.`
          : ""
        const weight = data.weightUpserted ? " Weight updated." : ""
        setMessage({
          kind: "ok",
          text: `Synced ${data.vitalsUpserted ?? 0} recovery days, ${data.sleepUpserted ?? 0} sleeps, ${data.cardioUpserted ?? 0} cardio sessions and ${data.workoutsUpserted ?? 0} workouts.${weight}${note}`,
        })
        window.dispatchEvent(new CustomEvent("grid:log-saved"))
      }
      await load()
    } finally {
      setBusy(null)
    }
  }

  async function disconnect() {
    setBusy("disconnect")
    setMessage(null)
    try {
      const res = await apiFetch("/api/whoop/disconnect", { method: "DELETE" })
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string }
        setMessage({ kind: "err", text: data.error || "Could not disconnect." })
        return
      }
      setMessage({ kind: "ok", text: "Whoop disconnected. Synced history was kept." })
      // Google Health's steps-only label depends on Whoop being connected.
      window.dispatchEvent(new CustomEvent(WEARABLES_CHANGED_EVENT))
      await load()
    } finally {
      setBusy(null)
    }
  }

  const lastSyncLabel = status?.lastSyncAt
    ? format(new Date(status.lastSyncAt), "MMM d, yyyy · h:mm a")
    : null

  return (
    <section className="space-y-4 border-t border-white/10 pt-4">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/30 bg-muted/15">
          <Watch className="h-4 w-4 text-muted-foreground/70" />
        </div>
        <div className="min-w-0 space-y-1">
          <h3 className="text-sm font-semibold tracking-wide text-foreground">Whoop</h3>
          <p className="text-[11px] leading-relaxed text-muted-foreground/80">
            Import recovery (HRV and resting heart rate), sleep, and workouts. Cardio sports
            land as cardio, strength and yoga as workouts. Syncs automatically every 15 minutes.
            Whoop has no step count, so you can also connect Google Health above for steps
            only.
          </p>
        </div>
      </div>

      {loading ? (
        <p className="text-[11px] text-muted-foreground/70">Checking connection…</p>
      ) : !status ? (
        <p className="text-[11px] text-destructive/90">Could not load Whoop connection.</p>
      ) : !status.configured ? (
        <p className="text-[11px] leading-relaxed text-amber-500/90">
          Whoop is not configured on this server (WHOOP_CLIENT_ID, WHOOP_CLIENT_SECRET,
          WHOOP_REDIRECT_URI).
        </p>
      ) : status.connected ? (
        <div className="space-y-3">
          <div className="rounded-lg border border-border/25 bg-muted/10 px-3 py-2.5">
            <p className="text-xs font-medium text-foreground">
              Connected{status.memberName ? ` · ${status.memberName}` : ""}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground/75">
              {lastSyncLabel ? `Last sync ${lastSyncLabel}` : "Not synced yet"}
            </p>
            {status.lastSyncError ? (
              <p className="mt-1 text-[11px] text-destructive/90">{status.lastSyncError}</p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="glass"
              size="sm"
              className="gap-1.5"
              disabled={busy != null}
              onClick={() => void syncNow()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy === "sync" ? "animate-spin" : ""}`} />
              Sync now
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5 text-muted-foreground"
              disabled={busy != null}
              onClick={() => void disconnect()}
            >
              <Link2Off className="h-3.5 w-3.5" />
              Disconnect Whoop
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="glass"
          size="sm"
          className="gap-1.5"
          disabled={busy != null}
          onClick={() => void connect()}
        >
          <Link2 className="h-3.5 w-3.5" />
          Connect Whoop
        </Button>
      )}

      {message ? (
        <p
          role={message.kind === "err" ? "alert" : "status"}
          className={
            message.kind === "ok" ? "text-[11px] text-emerald-500/90" : "text-[11px] text-destructive/90"
          }
        >
          {message.text}
        </p>
      ) : null}
    </section>
  )
}
