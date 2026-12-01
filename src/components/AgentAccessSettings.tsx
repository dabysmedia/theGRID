"use client"

import { useEffect, useState } from "react"
import { Copy, KeyRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { apiFetch } from "@/lib/api-fetch"

type KeyStatus = { prefix: string; createdAt: string }
type KeyResponse = { status: KeyStatus | null; key?: string; error?: string }

const endpoint = "/api/agent/key"

export function AgentAccessSettings() {
  const [status, setStatus] = useState<KeyStatus | null>(null)
  const [key, setKey] = useState("")
  const [origin, setOrigin] = useState("")
  const [busy, setBusy] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    apiFetch(endpoint, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const data: KeyResponse = await res.json()
        if (!res.ok) throw new Error(data.error || "Could not load your agent key.")
        setStatus(data.status)
        setOrigin(window.location.origin)
        setLoaded(true)
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false)
      })
    return () => controller.abort()
  }, [])

  async function update(method: "POST" | "DELETE") {
    if (status && !window.confirm(method === "POST"
      ? "Replace your key? Existing connectors will need the new key."
      : "Revoke your key? This removes access for any connector using it.")) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      const res = await apiFetch(endpoint, { method })
      const data: KeyResponse = await res.json()
      if (!res.ok) throw new Error(data.error || "Could not update your agent key.")
      setStatus(data.status)
      setKey(data.key ?? "")
      if (method === "DELETE") setNotice("Agent key revoked.")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update your agent key.")
    } finally {
      setBusy(false)
    }
  }

  async function copy(value: string, label: string) {
    setError("")
    try {
      await navigator.clipboard.writeText(value)
      setNotice(`${label} copied.`)
    } catch {
      setError("Clipboard unavailable. Select the text to copy it.")
    }
  }

  const connectorUrl = `${origin}/api/agent/mcp`

  return (
    <div className="space-y-4">
      {!loaded && busy && <p className="text-sm text-muted-foreground">Loading agent access…</p>}
      {loaded && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-sm font-medium">{status ? "Active key" : "No active key"}</p>
              {status && (
                <p className="text-xs text-muted-foreground">
                  <span className="font-mono">{status.prefix}…</span> · Issued {new Date(status.createdAt).toLocaleDateString()}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant={status ? "outline" : "glass"} disabled={busy} onClick={() => void update("POST")}>
                <KeyRound aria-hidden="true" />
                {status ? "Replace key" : "Generate key"}
              </Button>
              {status && (
                <Button size="sm" variant="destructive" disabled={busy} onClick={() => void update("DELETE")}>
                  Revoke key
                </Button>
              )}
            </div>
          </div>

          {key && (
            <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/[0.06] p-3">
              <p className="text-sm font-medium">Copy your new key now</p>
              <p className="text-xs text-muted-foreground">The full key is shown once. Share it only with an agent you trust with your tracking data.</p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 break-all text-xs">{key}</code>
                <Button size="sm" variant="outline" onClick={() => void copy(key, "Key")}><Copy aria-hidden="true" /> Copy key</Button>
                <Button size="sm" variant="ghost" onClick={() => { setKey(""); setNotice("") }}>Hide key</Button>
              </div>
            </div>
          )}

          <div className="space-y-2 border-t border-white/10 pt-3 text-xs text-muted-foreground">
            <h3 className="text-sm font-medium text-foreground">Connect your agent</h3>
            <p>Add a custom MCP connector using Streamable HTTP. Use this URL and paste your key into the agent’s bearer token field. If it asks for a custom header, use <code>Authorization</code> with the value <code>Bearer YOUR_KEY</code>.</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 break-all text-foreground">{connectorUrl}</code>
              <Button size="sm" variant="ghost" onClick={() => void copy(connectorUrl, "Connector URL")}><Copy aria-hidden="true" /> Copy URL</Button>
            </div>
            <p>For an HTTP integration, see the <a href="/api/agent/act" className="text-primary underline underline-offset-2" target="_blank" rel="noreferrer">command reference</a>.</p>
          </div>
        </>
      )}
      {notice && <p role="status" className="text-xs text-primary">{notice}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
