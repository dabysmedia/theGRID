"use client"

import { useEffect, useState } from "react"
import { Settings } from "lucide-react"
import { UserProfileAvatar, ProfileSwitcher } from "@/components/ProfileSwitcher"
import { ProfilePhotoSettings } from "@/components/ProfilePhotoSettings"
import { TrackingTargetSettings } from "@/components/TrackingTargetSettings"
import { ProgressScreen } from "@/components/progress/ProgressScreen"
import { Button } from "@/components/ui/button"
import { useUser, type UserProfile } from "@/context/UserContext"
import { apiFetch } from "@/lib/api-fetch"
import type { ProgressSnapshot } from "@/lib/grid-progress"

type Overview = {
  joinedAt: string
  stats: {
    steps: number
    workouts: number
    cardioMinutes: number
    runMiles: number
    sleepAverage: number | null
    nights: number
    nutritionDays: number
    waterOz: number
    habits: number
    journal: number
    weighIns: number
  }
  ranks: { day: number | null; week: number | null; month: number | null; season: number | null }
}

type ProfilePanelProps = {
  snapshot: ProgressSnapshot | null
  loading: boolean
  openSettings: () => void
}

export function ProfilePanel(props: ProfilePanelProps) {
  const { user } = useUser()
  return user ? (
    <ProfileContent key={user.id} user={user} {...props} />
  ) : (
    <h2 className="font-kelly-slab text-2xl">Profile</h2>
  )
}

const formatNumber = (value: number, digits = 0) =>
  value.toLocaleString(undefined, { maximumFractionDigits: digits })

function ProfileContent({
  user,
  snapshot,
  loading,
  openSettings,
}: ProfilePanelProps & { user: UserProfile }) {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [error, setError] = useState(false)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let request: AbortController
    async function load() {
      request?.abort()
      const controller = new AbortController()
      request = controller
      try {
        const res = await apiFetch("/api/profile/overview", {
          signal: controller.signal,
          cache: "no-store",
          headers: { "x-user-id": user.id },
        })
        if (!res.ok) throw new Error("Profile unavailable")
        const data: Overview = await res.json()
        if (!controller.signal.aborted) {
          setOverview(data)
          setError(false)
        }
      } catch {
        if (!controller.signal.aborted) setError(true)
      }
    }
    void load()
    window.addEventListener("focus", load)
    window.addEventListener("grid:log-saved", load)
    window.addEventListener("grid:goals-updated", load)
    return () => {
      request?.abort()
      window.removeEventListener("focus", load)
      window.removeEventListener("grid:log-saved", load)
      window.removeEventListener("grid:goals-updated", load)
    }
  }, [user.id, reload])

  const stats = overview?.stats
  const ranks = overview?.ranks
  return (
    <div className="space-y-4 pb-5">
      <section aria-label="Profile" className="glass-panel flex items-start gap-3 p-4 sm:p-6">
        <UserProfileAvatar user={user} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="break-words font-kelly-slab text-2xl">{user.name}</h2>
          {snapshot && (
            <p className="mt-1 text-sm text-primary">
              Level {snapshot.level.level} · {formatNumber(snapshot.level.xp)} XP
            </p>
          )}
          {overview?.joinedAt && (
            <p className="mt-1 text-xs text-muted-foreground">
              Member since{" "}
              {new Date(overview.joinedAt).toLocaleDateString(undefined, {
                month: "long",
                year: "numeric",
              })}
            </p>
          )}
        </div>
        <Button
          size="icon"
          variant="outline"
          onClick={openSettings}
          aria-label="Open settings"
          title="Settings"
        >
          <Settings aria-hidden />
        </Button>
      </section>
      {error && (
        <p role="alert" className="text-sm text-muted-foreground">
          Could not load profile stats.{" "}
          <button className="text-primary underline" onClick={() => setReload((n) => n + 1)}>
            Retry
          </button>
        </p>
      )}
      {!overview && !error && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading profile stats…
        </p>
      )}
      {ranks && (
        <Stats
          title="Community rank"
          values={[
            ["Today", ranks.day == null ? "—" : "#" + ranks.day],
            ["This week", ranks.week == null ? "—" : "#" + ranks.week],
            ["This month", ranks.month == null ? "—" : "#" + ranks.month],
            ["Season XP", ranks.season == null ? "—" : "#" + ranks.season],
          ]}
        />
      )}
      {stats && (
        <Stats
          title="All-time stats"
          values={[
            ["Steps", formatNumber(stats.steps)],
            ["Workouts", formatNumber(stats.workouts)],
            ["Cardio minutes", formatNumber(stats.cardioMinutes)],
            ["Miles run", formatNumber(stats.runMiles, 1)],
            [
              "Average sleep",
              stats.sleepAverage == null ? "—" : formatNumber(stats.sleepAverage, 1) + " hr",
            ],
            ["Nights tracked", formatNumber(stats.nights)],
            ["Nutrition days", formatNumber(stats.nutritionDays)],
            ["Water logged", formatNumber(stats.waterOz, 1) + " oz"],
            ["Habit completions", formatNumber(stats.habits)],
            ["Journal entries", formatNumber(stats.journal)],
            ["Weigh-ins", formatNumber(stats.weighIns)],
          ]}
        />
      )}
      <details className="glass-panel p-4 sm:p-6">
        <summary className="cursor-pointer text-lg font-semibold">Progression</summary>
        <div className="mt-4">
          <ProgressScreen snapshot={snapshot} loading={loading} />
        </div>
      </details>
      <details className="glass-panel p-4 sm:p-6">
        <summary className="cursor-pointer text-lg font-semibold">Goals & targets</summary>
        <div className="mt-4">
          <TrackingTargetSettings />
        </div>
      </details>
      <details className="glass-panel p-4 sm:p-6">
        <summary className="cursor-pointer text-lg font-semibold">
          Photo & profile switching
        </summary>
        <div className="mt-4 space-y-4">
          <ProfilePhotoSettings />
          <ProfileSwitcher />
        </div>
      </details>
    </div>
  )
}

function Stats({ title, values }: { title: string; values: [string, string][] }) {
  return (
    <section className="glass-panel space-y-3 p-4 sm:p-6">
      <h3 className="text-lg font-semibold">{title}</h3>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {values.map(([label, value]) => (
          <div
            key={label}
            className="min-w-0 rounded-xl border border-white/10 bg-white/5 p-2.5 sm:p-3"
          >
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 break-words font-kelly-slab text-lg tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
