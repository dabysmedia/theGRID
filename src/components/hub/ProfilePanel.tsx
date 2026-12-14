"use client"

import { useEffect, useState } from "react"
import {
  Activity,
  Camera,
  ChartNoAxesColumnIncreasing,
  ChevronRight,
  Dumbbell,
  KeyRound,
  ListChecks,
  Settings,
  Target,
  Trophy,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react"
import { UserProfileAvatar, ProfileSwitcher } from "@/components/ProfileSwitcher"
import { AccountSettings } from "@/components/auth/AccountSettings"
import { ClaimAccountBanner } from "@/components/auth/ClaimAccount"
import { ProfilePhotoSettings } from "@/components/ProfilePhotoSettings"
import { TrackingTargetSettings } from "@/components/TrackingTargetSettings"
import { TrainingSplitSettings } from "@/components/TrainingSplitSettings"
import { TrainingStyleSettings } from "@/components/TrainingStyleSettings"
import { normalizeTrainingSplit, TRAINING_SPLIT_DEFINITIONS } from "@/lib/workouts/training-split"
import { normalizeTrainingStyle, TRAINING_STYLE_DEFINITIONS } from "@/lib/workouts/training-style"
import { ONBOARDING_OPEN_EVENT } from "@/components/onboarding/OnboardingGate"
import { ProgressScreen } from "@/components/progress/ProgressScreen"
import { CommunitiesSettings } from "@/components/communities/CommunitiesSettings"
import { useCommunityVersion } from "@/components/communities/useCommunities"
import { Button } from "@/components/ui/button"
import { SectionHeading } from "@/components/hub/SectionHeading"
import { Disclosure } from "@/components/ui/disclosure"
import { IconChip } from "@/components/ui/icon-chip"
import { Segmented } from "@/components/ui/segmented"
import { StatTile } from "@/components/ui/stat-tile"
import { sectionDescriptionClass, sectionPadClass, sectionTitleClass } from "@/components/ui/styles"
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

type ProfileView = "progress" | "program" | "stats"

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
  const { authConfig, loginMode } = useUser()
  const [overview, setOverview] = useState<Overview | null>(null)
  const [error, setError] = useState(false)
  const [reload, setReload] = useState(0)
  // Ranks are within the community the hub shows; switching refetches them.
  const communityVersion = useCommunityVersion()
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
  }, [user.id, reload, communityVersion])

  const { stats, ranks } = overview ?? {}
  const [view, setViewState] = useState<ProfileView>("progress")
  // Views mount on first visit and then stay mounted (hidden), so flipping
  // between tabs never tears down and rebuilds a whole settings tree — that
  // remount (and the refetch + skeleton flash it caused) was the tab-switch stutter.
  const [visited, setVisited] = useState<ReadonlySet<ProfileView>>(() => new Set(["progress"]))
  const setView = (next: ProfileView) => {
    setViewState(next)
    setVisited((current) => (current.has(next) ? current : new Set(current).add(next)))
  }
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
    { value: "progress", label: "Progress", icon: ChartNoAxesColumnIncreasing },
    { value: "program", label: "Program", icon: Dumbbell },
    { value: "stats", label: "Stats", icon: Activity },
  ] as const

  return (
    <div className="space-y-4 pb-5">
      <ClaimAccountBanner />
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

      <Segmented
        label="Profile view"
        value={view}
        onChange={setView}
        options={views}
        size="lg"
        stretch
        hideIconsWhenNarrow
      />

      {visited.has("progress") && (
        <div hidden={view !== "progress"} className="ui-view-enter space-y-4">
          <ProgressScreen snapshot={snapshot} loading={loading} />
        </div>
      )}

      {visited.has("program") && (
        <div hidden={view !== "program"} className="ui-view-enter space-y-4">
          <ProfilePhotoSettings className="animate-fade-up stagger-1" />
          <section className={cn(glassPanelClass, "animate-fade-up", stagger(2))}>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent(ONBOARDING_OPEN_EVENT))}
              className={cn(
                "ui-press flex w-full items-center gap-3 rounded-[inherit] text-left hover:bg-white/[0.02] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
                sectionPadClass,
              )}
            >
              <IconChip icon={ListChecks} tone="primary" />
              <span className="min-w-0 flex-1">
                <span className={cn("block", sectionTitleClass)}>Plan setup</span>
                <span className={cn("mt-0.5 block", sectionDescriptionClass)}>
                  Redo your phase, calories, macros and training in one pass
                </span>
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/70" />
            </button>
          </section>
          <Customize
            index={3}
            label="Training plan"
            description={`${split.label} · ${style.label}`}
            icon={Dumbbell}
          >
            <TrainingSplitSettings />
            <div className="hud-divider" />
            <TrainingStyleSettings />
          </Customize>
          <Customize
            index={4}
            label="Goals & targets"
            description="Steps, nutrition, sleep, cardio and more"
            icon={Target}
          >
            <TrackingTargetSettings />
          </Customize>
          <Customize
            index={5}
            label="Communities"
            description="Who sees your activity: your crews, invites and organizers"
            icon={Users}
          >
            <CommunitiesSettings />
          </Customize>
          {authConfig.accountLogin && (
            <Customize
              index={6}
              label="Account sign-in"
              description="Email, password, signing out everywhere, deleting the account"
              icon={KeyRound}
            >
              <AccountSettings />
            </Customize>
          )}
          <Customize
            index={authConfig.accountLogin ? 7 : 6}
            label="Account"
            description={loginMode === "signin" ? "Who is signed in on this device" : "Switch profiles or add someone new"}
            icon={UserRound}
          >
            <ProfileSwitcher />
          </Customize>
        </div>
      )}

      {visited.has("stats") && (
        <div hidden={view !== "stats"} className="ui-view-enter space-y-4">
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
                <div key={i} className="skeleton h-36 rounded-2xl" />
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

/** Collapsible settings section — the shared Disclosure with the hub entrance stagger. */
function Customize({
  index,
  label,
  description,
  icon,
  children,
}: {
  index: number
  label: string
  description: string
  icon: LucideIcon
  children: React.ReactNode
}) {
  return (
    <Disclosure
      title={label}
      description={description}
      icon={icon}
      className={cn("animate-fade-up", stagger(index))}
    >
      {children}
    </Disclosure>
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
      className={cn(glassPanelClass, "animate-fade-up space-y-5", sectionPadClass, stagger(index))}
    >
      <SectionHeading icon={icon} title={title} />
      <div className="hud-divider" />
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {values.map(([label, value]) => (
          <StatTile key={label} label={label} value={value} />
        ))}
      </dl>
    </section>
  )
}
