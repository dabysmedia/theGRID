"use client"

import { useEffect, useState } from "react"
import {
  Activity,
  CalendarDays,
  Camera,
  ChartNoAxesColumnIncreasing,
  ChevronDown,
  Dumbbell,
  Settings,
  Target,
  Trophy,
  UserRound,
  type LucideIcon,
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
import { SectionHeading } from "@/components/hub/SectionHeading"
import { cn, glassPanelClass } from "@/lib/utils"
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
  const openPhotoSettings = () => {
    setView("program")
    requestAnimationFrame(() =>
      document.getElementById("profile-photo")?.scrollIntoView({ behavior: "smooth", block: "start" }),
    )
  }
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
          <button
            type="button"
            onClick={openPhotoSettings}
            aria-label={user.avatarUrl ? "Change profile photo" : "Add a profile photo"}
            title={user.avatarUrl ? "Change profile photo" : "Add a profile photo"}
            className="group/avatar relative shrink-0 rounded-full press-scale focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <UserProfileAvatar user={user} size="lg" noPhotoStyle="color" />
            <span
              aria-hidden
              className="absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full border border-white/15 bg-background text-muted-foreground transition-colors group-hover/avatar:text-primary"
            >
              <Camera className="size-3" />
            </span>
          </button>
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
          <ProgressScreen snapshot={snapshot} loading={loading} />
        </div>
      )}

      {view === "program" && (
        <div className="space-y-4">
          <ProfilePhotoSettings className="animate-fade-up stagger-1" />
          <Customize
            index={2}
            label="Training plan"
            description={`${split.label} · ${style.label}`}
            icon={Dumbbell}
          >
            <TrainingSplitSettings />
            <div className="hud-divider" />
            <TrainingStyleSettings />
          </Customize>
          <Customize
            index={3}
            label="Goals & targets"
            description="Steps, nutrition, sleep, cardio and more"
            icon={Target}
          >
            <TrackingTargetSettings />
          </Customize>
          <Customize
            index={4}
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
            index={5}
            label="Account"
            description="Switch profiles or add someone new"
            icon={UserRound}
          >
            <ProfileSwitcher />
          </Customize>
        </div>
      )}

      {view === "stats" && (
        <div className="space-y-4">
          {snapshot && (
            <Stats
              index={1}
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
            <p
              role="alert"
              className="type-hud-caption animate-fade-up px-1 normal-case tracking-normal text-muted-foreground"
            >
              Could not load profile stats.{" "}
              <button
                type="button"
                className="font-medium text-primary underline-offset-4 hover:underline"
                onClick={() => setReload((n) => n + 1)}
              >
                Retry
              </button>
            </p>
          )}
          {!overview && !error && (
            <div role="status" aria-label="Loading profile stats" className="space-y-4" aria-busy>
              {[0, 1].map((i) => (
                <div key={i} className="h-36 rounded-2xl bg-white/[0.04] motion-safe:animate-pulse" />
              ))}
            </div>
          )}
          {ranks && (
            <Stats
              index={2}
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
                index={3}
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
                index={4}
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

/** Hub `.stagger-1`…`.stagger-7` entrance delay for the nth section (1-based, capped). */
const stagger = (n: number) => `stagger-${Math.min(Math.max(n, 1), 7)}`

/** Collapsible settings section, styled like the Settings panel's section cards. */
function Customize({
  index,
  label,
  description,
  icon: Icon,
  children,
}: {
  index: number
  label: string
  description: string
  icon: LucideIcon
  children: React.ReactNode
}) {
  return (
    <details className={cn("group", glassPanelClass, "animate-fade-up", stagger(index))}>
      <summary className="flex cursor-pointer list-none items-start gap-3 rounded-2xl p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:p-5 lg:p-6 [&::-webkit-details-marker]:hidden">
        <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/[0.07]">
          <Icon className="h-4 w-4 text-primary/80" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold uppercase tracking-[0.14em] text-foreground">
            {label}
          </span>
          <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground/75">
            {description}
          </span>
        </span>
        <ChevronDown
          className="mt-3 size-4 shrink-0 text-muted-foreground/70 motion-safe:transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="space-y-5 px-4 pb-4 sm:px-5 sm:pb-5 lg:px-6 lg:pb-6">
        <div className="hud-divider" />
        {children}
      </div>
    </details>
  )
}

/** Read-only stat group: hub section heading over the Progress screen's stat tiles. */
function Stats({
  index,
  title,
  icon,
  values,
}: {
  index: number
  title: string
  icon: LucideIcon
  values: [string, string][]
}) {
  return (
    <section
      className={cn(glassPanelClass, "animate-fade-up space-y-5 p-4 sm:p-5 lg:p-6", stagger(index))}
    >
      <SectionHeading icon={icon} title={title} />
      <div className="hud-divider" />
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {values.map(([label, value]) => (
          <div
            key={label}
            className="min-w-0 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5"
          >
            <dt className="type-hud-micro">{label}</dt>
            <dd className="mt-1.5 break-words text-xl font-bold leading-none tracking-tight tabular-nums text-foreground">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
