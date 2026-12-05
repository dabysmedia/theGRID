"use client"

import { useEffect, useState } from "react"
import {
  Activity,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ChevronDown,
  Dumbbell,
  Settings,
  Target,
  Trophy,
  UserRound,
} from "lucide-react"
import { UserProfileAvatar, ProfileSwitcher } from "@/components/ProfileSwitcher"
import { ProfilePhotoSettings } from "@/components/ProfilePhotoSettings"
import { TrackingTargetSettings } from "@/components/TrackingTargetSettings"
import { TrainingSplitSettings } from "@/components/TrainingSplitSettings"
import { TrainingStyleSettings } from "@/components/TrainingStyleSettings"
import { WorkCycleSettings } from "@/components/WorkCycleSettings"
import { VacationModeSettings } from "@/components/VacationModeSettings"
import { ProtocolSettings } from "@/components/ProtocolSettings"
import { normalizeTrainingSplit, TRAINING_SPLIT_DEFINITIONS } from "@/lib/workouts/training-split"
import { normalizeTrainingStyle, TRAINING_STYLE_DEFINITIONS } from "@/lib/workouts/training-style"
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

  const { stats, ranks } = overview ?? {}
  const [view, setView] = useState<"progress" | "program" | "stats">("progress")
  const level = snapshot?.level
  const streak = snapshot?.goalStreak?.current ?? 0
  const split = TRAINING_SPLIT_DEFINITIONS[normalizeTrainingSplit(user.trainingSplit)]
  const style = TRAINING_STYLE_DEFINITIONS[normalizeTrainingStyle(user.trainingStyle)]
  const accent = /^#[0-9a-f]{6}$/i.test(user.avatarColor) ? user.avatarColor : "#c4d632"
  const views = [
    { id: "progress", label: "Progress", icon: ChartNoAxesColumnIncreasing },
    { id: "program", label: "Program", icon: Dumbbell },
    { id: "stats", label: "Stats", icon: Activity },
  ] as const

  return (
    <div className="space-y-4 pb-5">
      <section
        aria-label="Athlete profile"
        className="relative isolate overflow-hidden rounded-3xl border border-white/10 bg-card p-4 sm:p-6"
        style={{
          backgroundImage: `radial-gradient(ellipse at 0% 0%, ${accent}38 0%, transparent 65%)`,
        }}
      >
        <div className="flex items-start gap-3.5">
          <UserProfileAvatar user={user} size="lg" noPhotoStyle="color" />
          <div className="min-w-0 flex-1">
            <h2 className="break-words font-kelly-slab text-2xl leading-tight sm:text-3xl">
              {user.name}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {split.label} <span aria-hidden>·</span> {style.label}
            </p>
          </div>
          <Button
            size="icon-sm"
            variant="outline"
            onClick={openSettings}
            aria-label="Open settings"
            title="Settings"
          >
            <Settings aria-hidden />
          </Button>
        </div>
        {level && (
          <div className="mt-5 border-t border-white/10 pt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="font-kelly-slab text-lg text-primary">
                Level {level.level}{" "}
                <span className="text-sm text-muted-foreground">· {level.name}</span>
              </p>
              <span className="text-xs tabular-nums text-muted-foreground">
                {formatNumber(level.xp)} total XP
              </span>
            </div>
            <progress
              aria-label={`XP toward level ${level.level + 1}`}
              value={level.xpIntoLevel}
              max={level.xpForNext}
              className="mt-2 h-1.5 w-full appearance-none overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-white/10 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              {formatNumber(level.xpForNext - level.xpIntoLevel)} XP to level {level.level + 1}
            </p>
          </div>
        )}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-orange-400/15 bg-orange-400/10 p-2.5 sm:p-3">
            <p className="text-xs text-orange-200">🔥 Goal streak</p>
            <p className="mt-1 font-kelly-slab text-lg tabular-nums">
              {streak} {streak === 1 ? "day" : "days"}
            </p>
          </div>
          <div className="rounded-xl border border-primary/15 bg-primary/10 p-2.5 sm:p-3">
            <p className="flex items-center gap-1.5 text-xs text-primary">
              <Trophy className="size-3.5" aria-hidden /> Community rank
            </p>
            <p className="mt-1 font-kelly-slab text-lg tabular-nums">
              {ranks?.season == null ? "—" : `#${ranks.season}`}
            </p>
          </div>
        </div>
      </section>

      <div
        role="group"
        aria-label="Profile view"
        className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-background/70 p-1"
      >
        {views.map(({ id, label, icon: Icon }) => (
          <Button
            key={id}
            size="sm"
            variant={view === id ? "glass" : "ghost"}
            aria-pressed={view === id}
            onClick={() => setView(id)}
            className="min-w-0 px-1"
          >
            <Icon className="size-3.5" aria-hidden /> {label}
          </Button>
        ))}
      </div>

      {view === "progress" && (
        <div className="space-y-4 motion-safe:animate-fade-up">
          <div className="glass-panel p-4 text-sm text-muted-foreground">
            <h3 className="font-semibold text-foreground">Keep your goal streak</h3>
            <p className="mt-1">
              Hit your steps and sleep targets, land on your calorie goal for your mode (at or
              under on a cut, at or over on a bulk, within 5% on maintenance), and
              complete any workouts scheduled for the day.
            </p>
            <p className="mt-1 text-xs">
              Best goal streak · {snapshot?.goalStreak?.best ?? 0} days
            </p>
          </div>
          <ProgressScreen snapshot={snapshot} loading={loading} />
        </div>
      )}

      {view === "program" && (
        <div className="space-y-3 motion-safe:animate-fade-up">
          <Customize
            label="Training plan"
            description={`${split.label} · ${style.label}`}
            icon={Dumbbell}
          >
            <TrainingSplitSettings />
            <div className="hud-divider" />
            <TrainingStyleSettings />
          </Customize>
          <Customize
            label="Goals & targets"
            description="Steps, nutrition, sleep, cardio and more"
            icon={Target}
          >
            <TrackingTargetSettings />
          </Customize>
          <Customize
            label="Schedule & tracking"
            description="Work rotation, vacation and peptide tracking"
            icon={CalendarDays}
          >
            <WorkCycleSettings />
            <div className="hud-divider" />
            <VacationModeSettings />
            <div className="hud-divider" />
            <ProtocolSettings />
          </Customize>
          <Customize
            label="Photo & account"
            description="Change your photo or switch profiles"
            icon={UserRound}
          >
            <ProfilePhotoSettings />
            <ProfileSwitcher />
          </Customize>
        </div>
      )}

      {view === "stats" && (
        <div className="space-y-4 motion-safe:animate-fade-up">
          {snapshot && (
            <Stats
              title={snapshot.isCurrent ? "Today’s stats" : "Selected day"}
              icon={Activity}
              values={[
                [
                  "Steps",
                  formatNumber(
                    snapshot.today.tracks.find((track) => track.key === "steps")?.value ?? 0,
                  ),
                ],
                [
                  "Workouts",
                  formatNumber(
                    snapshot.today.tracks.find((track) => track.key === "training")?.value ?? 0,
                  ),
                ],
                [
                  "Cardio minutes",
                  formatNumber(
                    snapshot.today.tracks.find((track) => track.key === "cardio")?.value ?? 0,
                  ),
                ],
                [
                  "Sleep hours",
                  formatNumber(
                    snapshot.today.tracks.find((track) => track.key === "sleep")?.value ?? 0,
                    1,
                  ),
                ],
              ]}
            />
          )}
          {error && (
            <p role="alert" className="text-sm text-muted-foreground">
              Could not load profile stats.{" "}
              <button
                type="button"
                className="text-primary underline"
                onClick={() => setReload((n) => n + 1)}
              >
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
              title="Community standings"
              icon={Trophy}
              values={[
                ["Today", ranks.day == null ? "—" : "#" + ranks.day],
                ["This week", ranks.week == null ? "—" : "#" + ranks.week],
                ["This month", ranks.month == null ? "—" : "#" + ranks.month],
                ["All-time XP", ranks.season == null ? "—" : "#" + ranks.season],
              ]}
            />
          )}
          {stats && (
            <>
              <Stats
                title="All-time training"
                icon={Dumbbell}
                values={[
                  ["Steps", formatNumber(stats.steps)],
                  ["Workouts", formatNumber(stats.workouts)],
                  ["Cardio minutes", formatNumber(stats.cardioMinutes)],
                  ["Miles run", formatNumber(stats.runMiles, 1)],
                ]}
              />
              <Stats
                title="Recovery & check-ins"
                icon={Activity}
                values={[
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
            </>
          )}
        </div>
      )}
    </div>
  )
}

function Customize({
  label,
  description,
  icon: Icon,
  children,
}: {
  label: string
  description: string
  icon: typeof Settings
  children: React.ReactNode
}) {
  return (
    <details className="group glass-panel">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl p-3 focus-visible:outline-2 focus-visible:outline-primary sm:p-4 [&::-webkit-details-marker]:hidden">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-primary/15 bg-primary/10 text-primary">
          <Icon className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{label}</span>
          <span className="block text-xs text-muted-foreground">{description}</span>
        </span>
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="space-y-4 border-t border-white/10 p-3 sm:p-4">{children}</div>
    </details>
  )
}

function Stats({
  title,
  icon: Icon,
  values,
}: {
  title: string
  icon: typeof Settings
  values: [string, string][]
}) {
  return (
    <section className="glass-panel space-y-3 p-4 sm:p-6">
      <h3 className="flex items-center gap-2 text-lg font-semibold">
        <Icon className="size-4 text-primary" aria-hidden />
        {title}
      </h3>
      <dl className="grid grid-cols-2 gap-x-4 sm:grid-cols-4">
        {values.map(([label, value]) => (
          <div key={label} className="min-w-0 border-t border-white/10 py-2.5">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 break-words font-kelly-slab text-lg tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
