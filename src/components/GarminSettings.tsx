"use client"
import { useEffect, useState, type FormEvent } from "react"
import { useUser } from "@/context/UserContext"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { apiFetch } from "@/lib/api-fetch"

type Status = { connected: boolean; lastSyncAt?: string | null; lastError?: string | null }
export function GarminSettings() {
  const { user } = useUser()
  return user ? <GarminForm key={user.id} userId={user.id} /> : null
}
function GarminForm({ userId }: { userId: string }) {
  const [status, setStatus] = useState<Status | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    const ctrl = new AbortController()
    apiFetch("/api/garmin", { cache: "no-store", signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error()
        const data = await res.json()
        if (!ctrl.signal.aborted) setStatus(data)
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setError("Could not load Garmin connection.")
      })
    return () => ctrl.abort()
  }, [reload])
  async function submit(
    action: "connect" | "sync" | "disconnect",
    event?: FormEvent<HTMLFormElement>,
  ) {
    event?.preventDefault()
    if (busy) return
    const form = event?.currentTarget
    const key = form ? new FormData(form).get("key") : null
    setBusy(true)
    setError("")
    // Bind follow-up requests to the profile that initiated the connection.
    const send = async (method: string, body?: object) => {
      const res = await fetch("/api/garmin", {
        method,
        headers: { "Content-Type": "application/json", "x-user-id": userId },
        body: body ? JSON.stringify(body) : undefined,
      })
      if (!res.ok) throw new Error((await res.json()).error || "Garmin request failed.")
    }
    try {
      if (action === "disconnect") {
        await send("DELETE")
        setStatus({ connected: false })
      } else {
        if (action === "connect") {
          await send("POST", { key })
          form?.reset()
          setStatus({ connected: true })
        }
        await send("POST", { action: "sync" })
        window.dispatchEvent(new CustomEvent("grid:log-saved"))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Garmin request failed.")
    } finally {
      setBusy(false)
      setReload((n) => n + 1)
    }
  }
  return (
    <section className="space-y-3 border-t border-white/10 pt-4">
      <h3 className="text-sm font-semibold">Garmin Connect</h3>
      <p className="text-xs text-muted-foreground">
        Sync the last seven days of activity, steps, sleep, heart rate, HRV and weigh-ins for this
        profile.
      </p>
      {status?.connected ? (
        <>
          <p className="text-sm">
            Connected
            {status.lastSyncAt
              ? " · Last synced " + new Date(status.lastSyncAt).toLocaleString()
              : ""}
          </p>
          <div className="flex gap-2">
            <Button size="sm" disabled={busy} onClick={() => submit("sync")}>
              Sync now
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => submit("disconnect")}>
              Disconnect Garmin
            </Button>
          </div>
        </>
      ) : status ? (
        <form onSubmit={(e) => submit("connect", e)} className="space-y-2">
          <label className="block text-xs">
            Personal API key
            <Input type="password" name="key" autoComplete="off" required disabled={busy} />
          </label>
          <a
            className="block text-xs text-primary underline"
            href="https://connect.garmin.com/app/settings/personalApiToken"
            target="_blank"
            rel="noreferrer"
          >
            Create a key in Garmin Connect
          </a>
          <Button type="submit" variant="glass" size="sm" disabled={busy}>
            Connect Garmin
          </Button>
        </form>
      ) : null}
      {busy && (
        <p role="status" className="text-xs">
          Contacting Garmin…
        </p>
      )}
      {(error || status?.lastError) && (
        <p role="alert" className="text-xs text-red-400">
          {error || status?.lastError}
        </p>
      )}
      {!status && error && (
        <Button
          size="sm"
          onClick={() => {
            setError("")
            setReload((n) => n + 1)
          }}
        >
          Retry
        </Button>
      )}
    </section>
  )
}
