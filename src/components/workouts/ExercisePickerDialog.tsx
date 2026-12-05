"use client"

/**
 * Shared Add / Swap exercise picker (routine editor + active workout).
 *
 * Flow: opens on the user's usual exercises (from workout history) with search
 * on top; "Other exercise" browses muscle group → sub-muscle → exercises. When
 * the caller knows the context (the exercise being swapped, or a workout /
 * routine with a single focus group) it opens straight on that group, with a
 * way back out to all groups. Browsing model lives in
 * `src/lib/workouts/exercise-picker.ts`.
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { ChevronLeft, ChevronRight, LayoutGrid, Plus, Search, X } from "lucide-react"
import { apiFetch } from "@/lib/api-fetch"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { FALLBACK_EXERCISES, type ApiExercise } from "@/lib/workouts/exercise-library"
import { aggregateExerciseFrequency } from "@/lib/workouts/free-form-recommender"
import type { WorkoutSessionLike } from "@/lib/workouts/muscle-volume"
import { normalizeExerciseKey } from "@/lib/workouts/progressive-overload"
import {
  exerciseSubMuscle,
  groupLibrarySections,
  pickerGroupDefinition,
  resolvePickerInitialView,
  searchPickerLibrary,
  starterExercises,
  summarizePickerGroups,
  usualExercises,
  type PickerGroupId,
  type PickerGroupSummary,
} from "@/lib/workouts/exercise-picker"

export interface PickedExercise {
  name: string
  primaryMuscles: Array<{ name: string; color: string; code: string }>
  secondaryMuscles: Array<{ name: string; color: string; code: string }>
  category: string
}

/* ── Library loading (module cache shared with the free-form builder) ── */

let exerciseListCache: ApiExercise[] | null = null

/** Cached exercise library; falls back to the built-in list when the API is unavailable. */
export async function loadExerciseLibrary(): Promise<{
  exercises: ApiExercise[]
  fallback: boolean
}> {
  if (exerciseListCache) return { exercises: exerciseListCache, fallback: false }
  try {
    const res = await apiFetch("/api/exercise-library", { cache: "no-store" })
    const data: unknown = await res.json()
    if (Array.isArray(data) && data.length > 0) {
      exerciseListCache = data as ApiExercise[]
      return { exercises: exerciseListCache, fallback: false }
    }
  } catch {
    /* fall through to the built-in list */
  }
  return { exercises: FALLBACK_EXERCISES, fallback: true }
}

/** Muscle/API hex swatch, or theme ladder yellow (`--primary`) when missing. */
export function muscleSwatchStyles(hex: string | null | undefined): { soft: string; dot: string } {
  const c = hex?.trim()
  if (c && /^#[0-9A-Fa-f]{6}$/.test(c)) {
    return { soft: `${c}20`, dot: c }
  }
  return {
    soft: "color-mix(in oklch, var(--primary) 14%, transparent)",
    dot: "var(--primary)",
  }
}

/* ── Dialog ── */

export interface ExercisePickerDialogProps {
  open: boolean
  onClose: () => void
  onSelect: (exercise: PickedExercise) => void
  /** Dialog title (e.g. "Swap exercise"). */
  title?: string
  /** `DialogDescription` text (screen-reader). */
  description?: string
  /** Swap flow: primary muscle of the exercise being replaced — opens on its group. */
  focusMuscle?: string | null
  /** Muscle groups the current workout / routine targets (one group opens on it). */
  focusGroups?: readonly PickerGroupId[]
  /** Recent substitutes to pin at the top (swap flow). */
  recentNames?: string[]
  /** Completed sessions used to find the user's usual exercises. */
  frequencySessions?: WorkoutSessionLike[]
  /** Exercises already in the workout / routine (kept out of the usual list, marked "Added"). */
  currentNames?: string[]
}

export function ExercisePickerDialog({
  open,
  onClose,
  title = "Add Exercise",
  description = "Pick from your usual exercises, search, or browse by muscle group",
  ...rest
}: ExercisePickerDialogProps) {
  /* Fresh picker state on every open (search, navigation) without reset effects. */
  const [openCount, setOpenCount] = useState(0)
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) setOpenCount((n) => n + 1)
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton
        priority="high"
        className={cn(
          "glass-frost flex min-h-0 w-[min(100%,calc(100vw-1rem))] max-w-lg flex-col gap-0 overflow-hidden p-0",
          "h-[min(88dvh,calc(100dvh-1rem))] sm:h-[min(85vh,44rem)]",
          "[&_[data-slot=dialog-close]]:top-3 [&_[data-slot=dialog-close]]:right-3",
        )}
      >
        <div className="shrink-0 px-4 pb-1 pt-4 pr-12">
          <DialogHeader className="space-y-0">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className="sr-only">{description}</DialogDescription>
          </DialogHeader>
        </div>
        <PickerBody key={openCount} onClose={onClose} {...rest} />
      </DialogContent>
    </Dialog>
  )
}

type PickerView =
  | { kind: "home" }
  | { kind: "groups" }
  | { kind: "group"; groupId: PickerGroupId; sub: string | null; preferredSub: string | null }

function PickerBody({
  onClose,
  onSelect,
  frequencySessions,
  ...liveContext
}: Omit<ExercisePickerDialogProps, "open" | "title" | "description">) {
  /* Context as of opening: callers clear e.g. the swap target on close, and the
     picker must not jump views while it fades out. */
  const [{ focusMuscle, focusGroups, recentNames, currentNames }] = useState(() => liveContext)
  const [exercises, setExercises] = useState<ApiExercise[]>(exerciseListCache ?? [])
  const [loading, setLoading] = useState(exerciseListCache == null)
  const [usingFallback, setUsingFallback] = useState(false)
  const [search, setSearch] = useState("")
  /** null = still on the context-derived starting view. */
  const [navView, setNavView] = useState<PickerView | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    /* Only pop the keyboard on desktop — on phones the usual list is the point. */
    const t = window.matchMedia?.("(pointer: fine)").matches
      ? setTimeout(() => inputRef.current?.focus(), 100)
      : null
    let cancelled = false
    if (exerciseListCache == null) {
      void loadExerciseLibrary().then(({ exercises: list, fallback }) => {
        if (cancelled) return
        setExercises(list)
        setUsingFallback(fallback)
        setLoading(false)
      })
    }
    return () => {
      cancelled = true
      if (t) clearTimeout(t)
    }
  }, [])

  const freq = useMemo(
    () => aggregateExerciseFrequency(frequencySessions ?? []),
    [frequencySessions],
  )
  const groups = useMemo(() => summarizePickerGroups(exercises), [exercises])
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups])

  const initialView = useMemo<PickerView>(() => {
    const v = resolvePickerInitialView({
      focusMuscle,
      focusGroups,
      availableGroups: groups.map((g) => g.id),
    })
    if (v.kind !== "group") return { kind: "home" }
    /* Only pre-sort by the swapped muscle when it's an actual sub-muscle here. */
    const subs = groupById.get(v.groupId)?.subMuscles ?? []
    const preferred = subs.find(
      (s) => s.name.toLowerCase() === v.preferredSub?.toLowerCase(),
    )?.name
    return { kind: "group", groupId: v.groupId, sub: null, preferredSub: preferred ?? null }
  }, [focusMuscle, focusGroups, groups, groupById])

  const view: PickerView = loading ? { kind: "home" } : (navView ?? initialView)
  const query = search.trim()
  const searching = query.length > 0

  const currentKeys = useMemo(
    () => new Set((currentNames ?? []).map((n) => normalizeExerciseKey(n))),
    [currentNames],
  )

  const recentPicks = useMemo(() => {
    if (!recentNames?.length) return [] as ApiExercise[]
    const byKey = new Map(exercises.map((ex) => [normalizeExerciseKey(ex.name), ex]))
    const out: ApiExercise[] = []
    for (const name of recentNames) {
      const hit = byKey.get(normalizeExerciseKey(name))
      if (hit && !out.includes(hit)) out.push(hit)
    }
    return out.slice(0, 4)
  }, [exercises, recentNames])
  const recentKeys = useMemo(
    () => new Set(recentPicks.map((e) => normalizeExerciseKey(e.name))),
    [recentPicks],
  )

  function navigate(next: PickerView) {
    setNavView(next)
    scrollRef.current?.scrollTo({ top: 0 })
  }

  function pick(ex: ApiExercise) {
    onSelect({
      name: ex.name,
      primaryMuscles: ex.primaryMuscles.map((m) => ({ name: m.name, color: m.color, code: m.code })),
      secondaryMuscles: ex.secondaryMuscles.map((m) => ({
        name: m.name,
        color: m.color,
        code: m.code,
      })),
      category: ex.categories[0]?.name ?? "",
    })
    onClose()
  }

  function pickCustom(name: string) {
    onSelect({ name, primaryMuscles: [], secondaryMuscles: [], category: "" })
    onClose()
  }

  function row(ex: ApiExercise, badge?: "recent") {
    const key = normalizeExerciseKey(ex.name)
    const sessions = freq.get(key)?.sessionCount ?? 0
    const added = currentKeys.has(key)
    return (
      <ExerciseRow
        key={ex.id}
        exercise={ex}
        meta={[
          exerciseSubMuscle(ex),
          sessions > 0 ? `${sessions}× logged` : ex.categories[0]?.name,
        ]
          .filter(Boolean)
          .join(" · ")}
        badge={badge === "recent" ? "Recent" : added ? "Added" : null}
        onPick={() => pick(ex)}
      />
    )
  }

  /* ── Screens ── */

  function renderHome() {
    const exclude = new Set([...currentKeys, ...recentKeys])
    const usual = usualExercises(exercises, freq, { limit: 8, excludeKeys: exclude })
    const starters =
      usual.length === 0
        ? starterExercises(exercises, { limit: 6, excludeKeys: exclude })
        : []
    return (
      <>
        {recentPicks.length > 0 && (
          <PickerSection title="Recently swapped in">
            {recentPicks.map((ex) => row(ex, "recent"))}
          </PickerSection>
        )}
        {usual.length > 0 ? (
          <PickerSection title="Your usual" hint="From your workout history">
            {usual.map((ex) => row(ex))}
          </PickerSection>
        ) : starters.length > 0 ? (
          <PickerSection
            title="Good places to start"
            hint="Your usual picks show up here as you log"
          >
            {starters.map((ex) => row(ex))}
          </PickerSection>
        ) : null}
        <PickerSection title="Browse">
          <NavRow
            icon={<LayoutGrid className="size-4" />}
            label="Other exercise"
            detail={`Browse all ${exercises.length} by muscle group`}
            onClick={() => navigate({ kind: "groups" })}
          />
        </PickerSection>
      </>
    )
  }

  function groupRow(g: PickerGroupSummary) {
    const swatch = muscleSwatchStyles(g.color)
    return (
      <NavRow
        key={g.id}
        icon={
          <span className="size-2.5 rounded-full" style={{ backgroundColor: swatch.dot }} />
        }
        iconStyle={{ backgroundColor: swatch.soft }}
        label={g.label}
        detail={
          g.subMuscles.length > 1
            ? g.subMuscles.map((s) => s.name).join(" · ")
            : `${g.count} exercise${g.count === 1 ? "" : "s"}`
        }
        trailing={g.subMuscles.length > 1 ? String(g.count) : undefined}
        onClick={() => navigate({ kind: "group", groupId: g.id, sub: null, preferredSub: null })}
      />
    )
  }

  function renderGroups() {
    const focus = new Set(focusGroups ?? [])
    const forWorkout = groups.filter((g) => focus.has(g.id))
    const others = groups.filter((g) => !focus.has(g.id))
    return (
      <>
        {forWorkout.length > 0 && (
          <PickerSection title="For this workout">{forWorkout.map(groupRow)}</PickerSection>
        )}
        <PickerSection title={forWorkout.length > 0 ? "Other muscle groups" : "Muscle groups"}>
          {others.map(groupRow)}
        </PickerSection>
      </>
    )
  }

  function renderGroup(v: Extract<PickerView, { kind: "group" }>) {
    const summary = groupById.get(v.groupId)
    if (!summary) return renderGroups()
    const exclude = new Set([...currentKeys, ...recentKeys])
    const usual = usualExercises(exercises, freq, {
      limit: 5,
      groupId: v.groupId,
      subMuscle: v.sub,
      excludeKeys: exclude,
    })
    const shown = new Set([
      ...recentKeys,
      ...usual.map((e) => normalizeExerciseKey(e.name)),
    ])
    const sections = groupLibrarySections(exercises, v.groupId, {
      subMuscle: v.sub,
      preferredSub: v.preferredSub,
      excludeKeys: shown,
    })
    const recentHere = v.sub
      ? recentPicks.filter((ex) => exerciseSubMuscle(ex) === v.sub)
      : recentPicks
    return (
      <>
        {summary.subMuscles.length > 1 && (
          <div
            className="-mb-1 flex gap-1.5 overflow-x-auto px-4 pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:size-0"
            role="tablist"
            aria-label={`${summary.label} sub-muscles`}
          >
            <SubMuscleTab
              label="All"
              count={summary.count}
              active={v.sub == null}
              onClick={() => navigate({ ...v, sub: null })}
            />
            {summary.subMuscles.map((s) => (
              <SubMuscleTab
                key={s.name}
                label={s.name}
                count={s.count}
                active={v.sub === s.name}
                onClick={() => navigate({ ...v, sub: s.name })}
              />
            ))}
          </div>
        )}
        {recentHere.length > 0 && (
          <PickerSection title="Recently swapped in">
            {recentHere.map((ex) => row(ex, "recent"))}
          </PickerSection>
        )}
        {usual.length > 0 && (
          <PickerSection title="Your usual" hint={v.sub ?? summary.label}>
            {usual.map((ex) => row(ex))}
          </PickerSection>
        )}
        {sections.map((s) => (
          <PickerSection
            key={s.key}
            title={s.title}
            hint={`${s.exercises.length}`}
            muted={usual.length > 0 || recentHere.length > 0}
          >
            {s.exercises.map((ex) => row(ex))}
          </PickerSection>
        ))}
      </>
    )
  }

  function renderSearch() {
    const sections = searchPickerLibrary(exercises, query, freq)
    const exact = sections.some((s) =>
      s.exercises.some((ex) => ex.name.toLowerCase() === query.toLowerCase()),
    )
    if (sections.length === 0) {
      return (
        <div className="px-6 py-10 text-center">
          <p className="text-sm text-muted-foreground/75">No matches for &ldquo;{query}&rdquo;</p>
          <button
            type="button"
            onClick={() => pickCustom(query)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-primary/25 bg-primary/[0.08] px-3.5 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/[0.14] touch-manipulation"
          >
            <Plus className="size-3.5" />
            Add &ldquo;{query}&rdquo; as custom
          </button>
        </div>
      )
    }
    return (
      <>
        {sections.map((s) => (
          <PickerSection key={s.key} title={s.title} hint={`${s.exercises.length}`}>
            {s.exercises.map((ex) => row(ex))}
          </PickerSection>
        ))}
        {!exact && (
          <div className="px-4 pt-4">
            <button
              type="button"
              onClick={() => pickCustom(query)}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-3 text-xs font-medium text-muted-foreground/70 transition-colors hover:bg-muted/20 hover:text-foreground touch-manipulation"
            >
              <Plus className="size-3.5" />
              Add &ldquo;{query}&rdquo; as a custom exercise
            </button>
          </div>
        )}
      </>
    )
  }

  /* ── Navigation bar (below search) ── */

  let nav: ReactNode = null
  if (!searching && !loading && view.kind !== "home") {
    const back =
      view.kind === "groups"
        ? { label: "Your usual", to: { kind: "home" } as PickerView }
        : { label: "All groups", to: { kind: "groups" } as PickerView }
    const here =
      view.kind === "group"
        ? `${pickerGroupDefinition(view.groupId).label} · ${groupById.get(view.groupId)?.count ?? 0}`
        : `${exercises.length} exercises`
    nav = (
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(back.to)}
          className="-ml-1.5 inline-flex items-center gap-0.5 rounded-lg px-1.5 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/[0.08] touch-manipulation"
        >
          <ChevronLeft className="size-4" />
          {back.label}
        </button>
        <span className="truncate text-xs font-medium text-muted-foreground/70">{here}</span>
      </div>
    )
  }

  return (
    <>
      <div className="shrink-0 space-y-2 border-b border-border/15 px-4 pb-3 pt-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/50" />
          <Input
            ref={inputRef}
            placeholder="Search all exercises…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              scrollRef.current?.scrollTo({ top: 0 })
            }}
            aria-label="Search exercises"
            className="h-11 border-primary/15 bg-background/40 pl-9 pr-10 text-base sm:text-sm"
          />
          {searching && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setSearch("")
                inputRef.current?.focus()
              }}
              className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground/60 transition-colors hover:bg-muted/30 hover:text-foreground touch-manipulation"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
        {nav}
      </div>

      <div
        ref={scrollRef}
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(1.25rem,env(safe-area-inset-bottom))]",
          "scrollbar-none [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:size-0",
        )}
      >
        {loading ? (
          <PickerSkeleton />
        ) : (
          <>
            {usingFallback && (
              <p className="px-4 pt-3 text-center text-[10px] text-amber-400/70">
                Offline — using built-in list
              </p>
            )}
            {searching
              ? renderSearch()
              : view.kind === "home"
                ? renderHome()
                : view.kind === "groups"
                  ? renderGroups()
                  : renderGroup(view)}
          </>
        )}
      </div>
    </>
  )
}

/* ── Presentational pieces ── */

function PickerSection({
  title,
  hint,
  muted = false,
  children,
}: {
  title: string
  hint?: string
  /** Secondary header color for library sections under personal ones. */
  muted?: boolean
  children: ReactNode
}) {
  return (
    <section className="px-4 pt-5">
      <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
        <h3
          className={cn(
            "text-[10px] font-semibold uppercase tracking-[0.15em]",
            muted ? "text-muted-foreground/60" : "text-primary/75",
          )}
        >
          {title}
        </h3>
        {hint ? (
          <span className="truncate text-[10px] text-muted-foreground/50">{hint}</span>
        ) : null}
      </div>
      <div className="divide-y divide-border/10 overflow-hidden rounded-2xl border border-border/20 bg-glass-highlight/[0.05]">
        {children}
      </div>
    </section>
  )
}

function ExerciseRow({
  exercise,
  meta,
  badge,
  onPick,
}: {
  exercise: ApiExercise
  meta: string
  badge: string | null
  onPick: () => void
}) {
  const swatch = muscleSwatchStyles(exercise.primaryMuscles[0]?.color)
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onPick()
      }}
      className="flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-primary/[0.07] active:bg-primary/10 touch-manipulation"
    >
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-xl text-[10px] font-bold"
        style={{ backgroundColor: swatch.soft, color: swatch.dot }}
        aria-hidden
      >
        {(exercise.primaryMuscles[0]?.code ?? "?").slice(0, 2)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium leading-snug text-foreground">
          {exercise.name}
        </span>
        {meta ? (
          <span className="mt-0.5 block truncate text-[11px] text-muted-foreground/60">{meta}</span>
        ) : null}
      </span>
      {badge ? (
        <span
          className={cn(
            "shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide",
            badge === "Recent" ? "bg-primary/15 text-primary" : "bg-muted/40 text-muted-foreground",
          )}
        >
          {badge}
        </span>
      ) : null}
    </button>
  )
}

function NavRow({
  icon,
  iconStyle,
  label,
  detail,
  trailing,
  onClick,
}: {
  icon: ReactNode
  iconStyle?: CSSProperties
  label: string
  detail?: string
  trailing?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left transition-colors hover:bg-primary/[0.07] active:bg-primary/10 touch-manipulation"
    >
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/[0.12] text-primary"
        style={iconStyle}
        aria-hidden
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{label}</span>
        {detail ? (
          <span className="mt-0.5 block truncate text-[11px] text-muted-foreground/60">
            {detail}
          </span>
        ) : null}
      </span>
      {trailing ? (
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground/55">{trailing}</span>
      ) : null}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground/45" aria-hidden />
    </button>
  )
}

function SubMuscleTab({
  label,
  count,
  active,
  onClick,
}: {
  label: string
  count: number
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors touch-manipulation",
        active
          ? "bg-primary/20 text-primary ring-1 ring-primary/35"
          : "bg-muted/25 text-muted-foreground/80 hover:bg-muted/40 active:bg-muted/50",
      )}
    >
      {label}
      <span className={cn("tabular-nums", active ? "text-primary/70" : "text-muted-foreground/50")}>
        {count}
      </span>
    </button>
  )
}

function PickerSkeleton() {
  return (
    <div className="px-4 pt-5">
      <div className="mb-3 h-2.5 w-24 animate-pulse rounded bg-muted/20" />
      <div className="divide-y divide-border/10 overflow-hidden rounded-2xl border border-border/20">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex animate-pulse items-center gap-3 px-3.5 py-3">
            <div className="size-9 shrink-0 rounded-xl bg-muted/20" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3 w-3/4 rounded bg-muted/20" />
              <div className="h-2 w-1/2 rounded bg-muted/15" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
