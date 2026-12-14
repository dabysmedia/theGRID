"use client"

import { useState, type FormEvent } from "react"
import {
  Activity,
  ChevronRight,
  Dumbbell,
  Flame,
  HeartPulse,
  LoaderCircle,
  Watch,
  type LucideIcon,
} from "lucide-react"
import { apiFetch } from "@/lib/api-fetch"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AREA_COLOR } from "@/components/onboarding/areas"
import {
  CardHeading,
  Chip,
  InstrumentRing,
  StepHeading,
  rise,
  useWizard,
} from "@/components/onboarding/parts"
import { hapticSelect } from "@/components/onboarding/haptics"

/* ─── welcome ────────────────────────────────────────────── */

/** 2342 → "2.3k", the way the hub's calorie ring writes its goal. */
function compactCalories(value: number): string {
  return value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(Math.round(value))
}

export function WelcomeStep() {
  const { prefill, mode } = useWizard()
  const firstName = prefill.name.trim().split(/\s+/)[0] || "there"
  const { googleHealth, garmin, others } = prefill.wearables
  const synced = googleHealth.connected || garmin.connected || others.length > 0
  const savedCalories = prefill.targets.calories
  const period = prefill.workCycleEnabled ? "rotation" : "week"

  const title =
    mode === "first" ? `Welcome, ${firstName}.` : mode === "returning" ? `Welcome back, ${firstName}.` : "Update your plan."
  const body =
    mode === "first"
      ? "Your grid is dark. Two minutes to light it up: connect your data, set what you eat and set how you train."
      : mode === "returning"
        ? "theGRID now builds your plan with you. It starts from what you have already logged, so most of this is confirming."
        : "Run through your goal, calories and training again. Everything opens with what you have saved now."

  return (
    <div className="flex min-h-full flex-col justify-center px-1 py-8">
      <p className="ob-rise type-hud-micro" style={rise(0)}>
        Takes about two minutes
      </p>
      <h2
        tabIndex={-1}
        data-step-title
        className="ob-rise mt-2 text-balance font-kelly-slab text-[1.75rem] leading-[1.1] text-foreground outline-none"
        style={rise(1)}
      >
        {title}
      </h2>
      <p
        className="ob-rise mt-3 max-w-[24rem] text-pretty text-[13px] leading-relaxed text-muted-foreground"
        style={rise(2)}
      >
        {body}
      </p>

      {/* The three instruments this sets, as they will sit on the hub. */}
      <section className="ob-hero-card ob-rise mt-6 px-2 pb-4 pt-3.5" style={rise(3)} aria-label="What this sets up">
        <div className="px-1.5">
          <CardHeading title={mode === "first" ? "What gets set" : "What you have now"}>
            3 instruments
          </CardHeading>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-1">
          <InstrumentRing
            index={0}
            icon={Watch}
            color={AREA_COLOR.move}
            fraction={synced ? 1 : 0}
            value={synced ? "Live" : "—"}
            label="Sync"
            caption={synced ? "/ connected" : "/ your watch"}
          />
          <InstrumentRing
            index={1}
            icon={Flame}
            color={AREA_COLOR.food}
            fraction={0}
            value={mode !== "first" && savedCalories != null ? compactCalories(savedCalories) : "—"}
            label="Fuel"
            caption="/ cal + macros"
          />
          <InstrumentRing
            index={2}
            icon={Dumbbell}
            color={AREA_COLOR.accent}
            fraction={0}
            value={mode !== "first" && prefill.returning ? `${prefill.trainingDays}×` : "—"}
            label="Train"
            caption={`/ a ${period}`}
          />
        </div>
      </section>

      <p className="ob-rise type-hud-caption mt-4" style={rise(4)}>
        Nothing is saved until the last step. You can redo this any time from your profile.
      </p>
    </div>
  )
}

/* ─── devices ────────────────────────────────────────────── */

const GARMIN_KEY_URL = "https://connect.garmin.com/app/settings/personalApiToken"

type SourceRowProps = {
  icon: LucideIcon
  tint: string
  name: string
  devices: string
  index: number
  state: "connected" | "available" | "blocked" | "soon" | "unavailable"
  /** Shown under the name when connected. */
  connectedNote?: string
  busy?: boolean
  onConnect?: () => void
  /** Set while the row's own form is open: the pill then closes it. */
  open?: boolean
  children?: React.ReactNode
}

function SourceRow({
  icon: Icon,
  tint,
  name,
  devices,
  index,
  state,
  connectedNote,
  busy,
  onConnect,
  open,
  children,
}: SourceRowProps) {
  const connected = state === "connected"
  const dim = state === "soon" || state === "blocked" || state === "unavailable"
  return (
    <li
      className="ob-choice ob-rise block overflow-hidden"
      data-static=""
      data-selected={connected ? "" : undefined}
      data-dashed={state === "soon" ? "" : undefined}
      style={rise(index)}
    >
      <div className="flex items-center gap-3 p-3.5">
        <span
          aria-hidden
          className={cn("grid size-10 shrink-0 place-items-center rounded-xl border", dim && "opacity-45")}
          style={{
            color: tint,
            borderColor: `color-mix(in srgb, ${tint} 28%, transparent)`,
            background: `color-mix(in srgb, ${tint} 10%, transparent)`,
          }}
        >
          <Icon className="size-[18px]" strokeWidth={1.75} />
        </span>
        <div className={cn("min-w-0 flex-1", dim && "opacity-60")}>
          <p className="text-sm font-semibold leading-tight text-foreground">{name}</p>
          <p className="mt-1 text-xs leading-snug text-muted-foreground">
            {connected && connectedNote ? connectedNote : devices}
          </p>
        </div>
        {state === "connected" ? (
          <Chip dot className="ob-pop">
            Live
          </Chip>
        ) : state === "available" ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              hapticSelect()
              onConnect?.()
            }}
            className="ob-pill"
            aria-expanded={open}
          >
            {busy ? (
              <LoaderCircle className="ob-spin size-4" aria-hidden />
            ) : (
              <>
                {open ? "Cancel" : "Connect"}
                {open ? <span className="w-1" aria-hidden /> : <ChevronRight className="size-3.5" aria-hidden />}
              </>
            )}
          </button>
        ) : state === "soon" ? (
          <Chip tone="quiet">Coming soon</Chip>
        ) : state === "unavailable" ? (
          <Chip tone="quiet">Unavailable</Chip>
        ) : null}
      </div>
      {children}
    </li>
  )
}

export function DevicesStep() {
  const { prefill, reloadPrefill, persistNow, wearableNotice } = useWizard()
  const { googleHealth, garmin, others } = prefill.wearables

  const [busy, setBusy] = useState<"google" | "garmin" | null>(null)
  const [garminOpen, setGarminOpen] = useState(false)
  const [error, setError] = useState<{ source: "google" | "garmin"; text: string } | null>(null)
  const [justConnected, setJustConnected] = useState<string | null>(null)

  // One wearable feeds a profile, so the same night or step never counts twice.
  const linked = googleHealth.connected ? "Google Health" : garmin.connected ? "Garmin" : others[0] ?? null
  const anyConnected = linked != null

  async function connectGoogle() {
    if (busy) return
    setBusy("google")
    setError(null)
    try {
      const response = await apiFetch("/api/google-health/connect")
      const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string }
      if (!response.ok || !data.url) {
        setError({ source: "google", text: data.error || "Could not start Google sign-in." })
        setBusy(null)
        return
      }
      // The sign-in leaves the app; the wizard picks up here when it comes back.
      persistNow()
      window.location.href = data.url
    } catch {
      setError({ source: "google", text: "Could not reach the server. Try again." })
      setBusy(null)
    }
  }

  async function connectGarmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const key = String(new FormData(event.currentTarget).get("key") ?? "").trim()
    if (!key) return
    setBusy("garmin")
    setError(null)
    try {
      const connect = await apiFetch("/api/garmin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key }),
      })
      if (!connect.ok) {
        const data = (await connect.json().catch(() => ({}))) as { error?: string }
        throw new Error(data.error || "Garmin did not accept that key.")
      }
      // First sync is best effort: the connection stands even if Garmin is slow.
      await apiFetch("/api/garmin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      }).catch(() => null)
      setGarminOpen(false)
      setJustConnected("Garmin connected. Your last week is syncing in.")
      window.dispatchEvent(new CustomEvent("grid:log-saved"))
      await reloadPrefill()
    } catch (caught) {
      setError({
        source: "garmin",
        text: caught instanceof Error ? caught.message : "Garmin connection failed.",
      })
    } finally {
      setBusy(null)
    }
  }

  const notice =
    justConnected != null
      ? { kind: "ok" as const, text: justConnected }
      : wearableNotice

  return (
    <div className="px-1 pb-6 pt-3">
      <StepHeading step="devices" title="Connect your health data">
        Steps, sleep, heart rate and weigh-ins come in on their own. The more theGRID can see, the
        closer your calorie numbers get to the truth.
      </StepHeading>

      {notice ? (
        <p
          role="status"
          className={cn(
            "ob-rise mb-3 rounded-xl border px-3 py-2 text-xs leading-snug",
            notice.kind === "ok"
              ? "ob-ink border-[color-mix(in_srgb,var(--ob-area)_26%,transparent)] bg-[color-mix(in_srgb,var(--ob-area)_9%,transparent)]"
              : "border-destructive/25 bg-destructive/10 text-destructive",
          )}
          style={rise(2)}
        >
          {notice.text}
        </p>
      ) : null}

      <p className="ob-rise type-hud-micro mb-2 px-0.5" style={rise(2)}>
        Supported sources
      </p>
      <ul className="space-y-2">
        <SourceRow
          icon={Activity}
          tint="#2dd4bf"
          name="Google Health / Fitbit"
          devices="Fitbit, Pixel Watch"
          index={3}
          state={
            googleHealth.connected
              ? "connected"
              : !googleHealth.configured
                ? "unavailable"
                : anyConnected
                  ? "blocked"
                  : "available"
          }
          connectedNote={googleHealth.account ?? "Syncing every 15 minutes"}
          busy={busy === "google"}
          onConnect={() => void connectGoogle()}
        >
          {error?.source === "google" ? (
            <p role="alert" className="px-3.5 pb-3 text-xs text-destructive">
              {error.text}
            </p>
          ) : null}
        </SourceRow>

        <SourceRow
          icon={Watch}
          tint="#60a5fa"
          name="Garmin Connect"
          devices="Forerunner, Fenix, Venu and more"
          index={4}
          state={garmin.connected ? "connected" : anyConnected ? "blocked" : "available"}
          connectedNote="Syncing activity, sleep and weigh-ins"
          busy={busy === "garmin"}
          open={garminOpen || undefined}
          onConnect={() => setGarminOpen((value) => !value)}
        >
          <div className="ob-reveal" data-open={garminOpen && !garmin.connected ? "" : undefined}>
            <div>
              <form onSubmit={connectGarmin} className="space-y-3 border-t border-white/[0.07] px-3.5 pb-3.5 pt-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Personal API key</span>
                  <Input
                    name="key"
                    type="password"
                    autoComplete="off"
                    required
                    disabled={busy === "garmin" || !garminOpen}
                    placeholder="Paste your key"
                  />
                </label>
                <div className="flex items-center justify-between gap-3">
                  <a
                    href={GARMIN_KEY_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="ob-ink text-xs font-medium underline-offset-4 hover:underline"
                  >
                    Get a key from Garmin
                  </a>
                  <Button type="submit" variant="outline" size="sm" disabled={busy === "garmin" || !garminOpen}>
                    {busy === "garmin" ? <LoaderCircle className="ob-spin" aria-hidden /> : null}
                    {busy === "garmin" ? "Connecting" : "Connect Garmin"}
                  </Button>
                </div>
                {error?.source === "garmin" ? (
                  <p role="alert" className="text-xs text-destructive">
                    {error.text}
                  </p>
                ) : null}
              </form>
            </div>
          </div>
        </SourceRow>

        <SourceRow
          icon={HeartPulse}
          tint="#fb7185"
          name="Apple Health"
          devices="Apple Watch, iPhone"
          index={5}
          state="soon"
        />

        {others.map((name, index) => (
          <SourceRow
            key={name}
            icon={Activity}
            tint="#94a3b8"
            name={name}
            devices=""
            index={6 + index}
            state="connected"
            connectedNote="Already syncing to this profile"
          />
        ))}
      </ul>

      <p className="ob-rise mt-4 px-0.5 text-xs leading-relaxed text-muted-foreground/80" style={rise(7)}>
        {anyConnected
          ? `${linked} is feeding this profile. One source at a time keeps a night of sleep or a walk from counting twice.`
          : "No watch? Skip this. You can log by hand, and connect a device later in Settings."}
      </p>
    </div>
  )
}
