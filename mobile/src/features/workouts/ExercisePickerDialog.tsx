/**
 * The shared Add / Swap exercise picker (routine builder and live workout).
 * Port of the web app's src/components/workouts/ExercisePickerDialog.tsx.
 *
 * It opens on the user's usual exercises (from workout history) with search on
 * top; "Other exercise" browses muscle group, then sub-muscle, then exercises.
 * When the caller knows the context (the exercise being swapped, or a routine
 * with one focus group) it opens straight on that group. The browsing model is
 * the web's own (@/lib/workouts/exercise-picker).
 *
 * Motion follows the web: the loading rows breathe (`animate-pulse`) and the sub-muscle tabs shade between
 * states (`transition-colors`). Phone-only, where the web snaps: each view fades in, the clear button and the
 * back row fade in and out, and the list stays in the sheet while it slides away.
 */
import { ChevronLeft, ChevronRight, LayoutGrid, Plus, Search, X } from "lucide-react-native"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { FlatList, ScrollView, StyleSheet, TextInput, View } from "react-native"
import Animated, { LayoutAnimationConfig } from "react-native-reanimated"
import type { ElementRef } from "react"

import type { ApiExercise } from "@/lib/workouts/exercise-library"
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
import { aggregateExerciseFrequency } from "@/lib/workouts/free-form-recommender"
import type { WorkoutSessionLike } from "@/lib/workouts/muscle-volume"
import { normalizeExerciseKey } from "@/lib/workouts/progressive-overload"

import { apiJson } from "~/api/client"
import { FALLBACK_CATEGORIES, FALLBACK_MUSCLES, FALLBACK_ROWS } from "~/features/workouts/active/fallbackLibraryData"
import type { PickedExercise } from "~/features/workouts/types"
import { alpha, colors, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { enter, exit } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Sheet } from "~/ui/Sheet"
import { T, fontFamily } from "~/ui/Text"

import { Pulse, SHEET_LINGER_MS, TintLayer, useLinger, type Tint } from "./motion"

export type { PickedExercise }

/* ── Library loading (one cache for every picker) ── */

let exerciseListCache: ApiExercise[] | null = null
let fallbackCache: ApiExercise[] | null = null

/**
 * The web's built-in list (`FALLBACK_EXERCISES`), rebuilt from the compact snapshot the app bundles:
 * "name|primary muscle|category|secondary muscles|source", shaped as exercise-library.ts shapes it.
 */
function fallbackExercises(): ApiExercise[] {
  if (fallbackCache) return fallbackCache
  const muscle = (index: number) => {
    const [name, color] = FALLBACK_MUSCLES[index] ?? ["", "#888888"]
    return { id: name.toLowerCase().replace(/\s+/g, "-"), code: name.toUpperCase().replace(/\s+/g, "_"), color, name }
  }
  const list: ApiExercise[] = []
  for (const row of FALLBACK_ROWS) {
    const [name, primary, category, secondary, source] = row.split("|")
    if (!name) continue
    const suffix = source === "2" ? "-curated" : "-legacy"
    const slug = name
      .toLowerCase()
      .replace(/[''`]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .replace(/\s+/g, "-")
    const categoryName = FALLBACK_CATEGORIES[Number(category)] ?? "Free weight"
    list.push({
      id: `local-${slug}${suffix}`,
      code: `${name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "")}${suffix}`,
      name,
      primaryMuscles: [muscle(Number(primary))],
      secondaryMuscles: secondary ? secondary.split(".").map((index) => muscle(Number(index))) : [],
      types: [],
      categories: [
        {
          id: categoryName.toLowerCase().replace(/\s+/g, "-"),
          code: categoryName.toUpperCase().replace(/\s+/g, "_"),
          name: categoryName,
        },
      ],
    })
  }
  fallbackCache = list
  return list
}

/** Cached exercise library; falls back to the built-in list when the API is unavailable. */
export async function loadExerciseLibrary(): Promise<{ exercises: ApiExercise[]; fallback: boolean }> {
  if (exerciseListCache) return { exercises: exerciseListCache, fallback: false }
  try {
    const data = await apiJson<unknown>("/api/exercise-library")
    if (Array.isArray(data) && data.length > 0) {
      exerciseListCache = data as ApiExercise[]
      return { exercises: exerciseListCache, fallback: false }
    }
  } catch {
    /* fall through to the built-in list */
  }
  return { exercises: fallbackExercises(), fallback: true }
}

/** Muscle/API hex swatch, or the ladder yellow when missing. */
export function muscleSwatchStyles(hex: string | null | undefined): { soft: string; dot: string } {
  const c = hex?.trim()
  if (c && /^#[0-9A-Fa-f]{6}$/.test(c)) {
    return { soft: alpha(c, 0.125), dot: c }
  }
  return { soft: alpha(colors.primary, 0.14), dot: colors.primary }
}

/* ── Dialog ── */

export interface ExercisePickerDialogProps {
  open: boolean
  onClose: () => void
  onSelect: (exercise: PickedExercise) => void
  /** Sheet title (e.g. "Swap exercise"). */
  title?: string
  /** Swap flow: primary muscle of the exercise being replaced; opens on its group. */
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

export function ExercisePickerDialog({ open, onClose, title = "Add Exercise", ...rest }: ExercisePickerDialogProps) {
  // The sheet keeps drawing while it slides down, so the list stays until it is gone.
  const body = useLinger(open ? true : null, SHEET_LINGER_MS)
  return (
    <Sheet open={open} onClose={onClose} title={title} accent={colors.primary} scroll={false}>
      {/* Mounted per opening: search and navigation start fresh each time. */}
      {body.value ? <PickerBody onClose={onClose} {...rest} /> : null}
    </Sheet>
  )
}

type PickerView =
  | { kind: "home" }
  | { kind: "groups" }
  | { kind: "group"; groupId: PickerGroupId; sub: string | null; preferredSub: string | null }

/** One row of the list: the web's sections, flattened so a long group stays a virtualised list. */
type Item =
  | { type: "notice"; key: string }
  | { type: "tabs"; key: string; summary: PickerGroupSummary; sub: string | null; view: Extract<PickerView, { kind: "group" }> }
  | { type: "header"; key: string; title: string; hint?: string; muted?: boolean }
  | { type: "exercise"; key: string; exercise: ApiExercise; badge: "Recent" | "Added" | null; first: boolean; last: boolean }
  | {
      type: "nav"
      key: string
      label: string
      detail?: string
      trailing?: string
      /** A muscle group's colour; absent for the "Other exercise" row. */
      color?: string | null
      to: PickerView
      first: boolean
      last: boolean
    }
  | { type: "empty"; key: string }
  | { type: "custom"; key: string }

function PickerBody({
  onClose,
  onSelect,
  frequencySessions,
  ...liveContext
}: Omit<ExercisePickerDialogProps, "open" | "title">) {
  /* Context as of opening: callers clear e.g. the swap target on close, and the
     picker must not jump views while it slides away. */
  const [{ focusMuscle, focusGroups, recentNames, currentNames }] = useState(() => liveContext)
  const [exercises, setExercises] = useState<ApiExercise[]>(exerciseListCache ?? [])
  const [loading, setLoading] = useState(exerciseListCache == null)
  const [usingFallback, setUsingFallback] = useState(false)
  const [search, setSearch] = useState("")
  /** null = still on the context-derived starting view. */
  const [navView, setNavView] = useState<PickerView | null>(null)
  const [focused, setFocused] = useState(false)
  const inputRef = useRef<ElementRef<typeof TextInput>>(null)
  const listRef = useRef<FlatList<Item>>(null)

  useEffect(() => {
    if (exerciseListCache != null) return
    let cancelled = false
    void loadExerciseLibrary().then(({ exercises: list, fallback }) => {
      if (cancelled) return
      setExercises(list)
      setUsingFallback(fallback)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const freq = aggregateExerciseFrequency(frequencySessions ?? [])
  const groups = summarizePickerGroups(exercises)
  const groupById = new Map(groups.map((g) => [g.id, g]))

  const resolved = resolvePickerInitialView({ focusMuscle, focusGroups, availableGroups: groups.map((g) => g.id) })
  let initialView: PickerView = { kind: "home" }
  if (resolved.kind === "group") {
    /* Only pre-sort by the swapped muscle when it's an actual sub-muscle here. */
    const subs = groupById.get(resolved.groupId)?.subMuscles ?? []
    const preferred = subs.find((s) => s.name.toLowerCase() === resolved.preferredSub?.toLowerCase())?.name
    initialView = { kind: "group", groupId: resolved.groupId, sub: null, preferredSub: preferred ?? null }
  }

  const view: PickerView = loading ? { kind: "home" } : (navView ?? initialView)
  const query = search.trim()
  const searching = query.length > 0

  const currentKeys = new Set((currentNames ?? []).map((n) => normalizeExerciseKey(n)))
  const recentPicks: ApiExercise[] = []
  if (recentNames?.length) {
    const byKey = new Map(exercises.map((ex) => [normalizeExerciseKey(ex.name), ex]))
    for (const name of recentNames) {
      const hit = byKey.get(normalizeExerciseKey(name))
      if (hit && !recentPicks.includes(hit)) recentPicks.push(hit)
    }
    recentPicks.splice(4)
  }
  const recentKeys = new Set(recentPicks.map((e) => normalizeExerciseKey(e.name)))

  function navigate(next: PickerView) {
    setNavView(next)
    listRef.current?.scrollToOffset({ offset: 0, animated: false })
  }

  function pick(ex: ApiExercise) {
    onSelect({
      name: ex.name,
      primaryMuscles: ex.primaryMuscles.map((m) => ({ name: m.name, color: m.color, code: m.code })),
      secondaryMuscles: ex.secondaryMuscles.map((m) => ({ name: m.name, color: m.color, code: m.code })),
      category: ex.categories[0]?.name ?? "",
    })
    onClose()
  }

  function pickCustom(name: string) {
    onSelect({ name, primaryMuscles: [], secondaryMuscles: [], category: "" })
    onClose()
  }

  /* ── The list ── */

  const items: Item[] = []
  const section = (
    key: string,
    title: string,
    list: ApiExercise[],
    options?: { hint?: string; muted?: boolean; badge?: "Recent" },
  ) => {
    if (list.length === 0) return
    items.push({ type: "header", key: `h:${key}`, title, hint: options?.hint, muted: options?.muted })
    list.forEach((exercise, index) => {
      items.push({
        type: "exercise",
        key: `e:${key}:${exercise.id}`,
        exercise,
        badge: options?.badge ?? (currentKeys.has(normalizeExerciseKey(exercise.name)) ? "Added" : null),
        first: index === 0,
        last: index === list.length - 1,
      })
    })
  }
  const groupRows = (key: string, title: string, list: PickerGroupSummary[]) => {
    if (list.length === 0) return
    items.push({ type: "header", key: `h:${key}`, title })
    list.forEach((g, index) => {
      items.push({
        type: "nav",
        key: `g:${g.id}`,
        label: g.label,
        detail:
          g.subMuscles.length > 1
            ? g.subMuscles.map((s) => s.name).join(" · ")
            : `${g.count} exercise${g.count === 1 ? "" : "s"}`,
        trailing: g.subMuscles.length > 1 ? String(g.count) : undefined,
        color: g.color,
        to: { kind: "group", groupId: g.id, sub: null, preferredSub: null },
        first: index === 0,
        last: index === list.length - 1,
      })
    })
  }
  const allGroups = () => {
    const focus = new Set(focusGroups ?? [])
    const forWorkout = groups.filter((g) => focus.has(g.id))
    groupRows("for", "For this workout", forWorkout)
    groupRows(
      "groups",
      forWorkout.length > 0 ? "Other muscle groups" : "Muscle groups",
      groups.filter((g) => !focus.has(g.id)),
    )
  }

  if (!loading) {
    if (usingFallback) items.push({ type: "notice", key: "notice" })
    if (searching) {
      const sections = searchPickerLibrary(exercises, query, freq)
      if (sections.length === 0) {
        items.push({ type: "empty", key: "empty" })
      } else {
        for (const s of sections) section(`s:${s.key}`, s.title, s.exercises, { hint: `${s.exercises.length}` })
        const exact = sections.some((s) => s.exercises.some((ex) => ex.name.toLowerCase() === query.toLowerCase()))
        if (!exact) items.push({ type: "custom", key: "custom" })
      }
    } else if (view.kind === "home") {
      const exclude = new Set([...currentKeys, ...recentKeys])
      const usual = usualExercises(exercises, freq, { limit: 8, excludeKeys: exclude })
      section("recent", "Recently swapped in", recentPicks, { badge: "Recent" })
      if (usual.length > 0) {
        section("usual", "Your usual", usual, { hint: "From your workout history" })
      } else {
        section("starters", "Good places to start", starterExercises(exercises, { limit: 6, excludeKeys: exclude }), {
          hint: "Your usual picks show up here as you log",
        })
      }
      items.push({ type: "header", key: "h:browse", title: "Browse" })
      items.push({
        type: "nav",
        key: "other",
        label: "Other exercise",
        detail: `Browse all ${exercises.length} by muscle group`,
        to: { kind: "groups" },
        first: true,
        last: true,
      })
    } else if (view.kind === "groups" || !groupById.get(view.groupId)) {
      allGroups()
    } else {
      const summary = groupById.get(view.groupId) as PickerGroupSummary
      const exclude = new Set([...currentKeys, ...recentKeys])
      const usual = usualExercises(exercises, freq, {
        limit: 5,
        groupId: view.groupId,
        subMuscle: view.sub,
        excludeKeys: exclude,
      })
      const shown = new Set([...recentKeys, ...usual.map((e) => normalizeExerciseKey(e.name))])
      const sections = groupLibrarySections(exercises, view.groupId, {
        subMuscle: view.sub,
        preferredSub: view.preferredSub,
        excludeKeys: shown,
      })
      const recentHere = view.sub ? recentPicks.filter((ex) => exerciseSubMuscle(ex) === view.sub) : recentPicks
      if (summary.subMuscles.length > 1) items.push({ type: "tabs", key: "tabs", summary, sub: view.sub, view })
      section("recent", "Recently swapped in", recentHere, { badge: "Recent" })
      section("usual", "Your usual", usual, { hint: view.sub ?? summary.label })
      for (const s of sections) {
        section(`l:${s.key}`, s.title, s.exercises, {
          hint: `${s.exercises.length}`,
          muted: usual.length > 0 || recentHere.length > 0,
        })
      }
    }
  }

  function renderItem({ item }: { item: Item }) {
    switch (item.type) {
      case "notice":
        return (
          <T size={px(11)} c={alpha("#fde68a", 0.8)} style={styles.notice}>
            Offline — using built-in list
          </T>
        )
      case "tabs":
        return (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            accessibilityRole="tablist"
            accessibilityLabel={`${item.summary.label} sub-muscles`}
            style={styles.tabsScroll}
            contentContainerStyle={styles.tabs}
            keyboardShouldPersistTaps="handled"
          >
            <SubMuscleTab
              label="All"
              count={item.summary.count}
              active={item.sub == null}
              onPress={() => navigate({ ...item.view, sub: null })}
            />
            {item.summary.subMuscles.map((s) => (
              <SubMuscleTab
                key={s.name}
                label={s.name}
                count={s.count}
                active={item.sub === s.name}
                onPress={() => navigate({ ...item.view, sub: s.name })}
              />
            ))}
          </ScrollView>
        )
      case "header":
        return (
          <View style={styles.sectionHead}>
            <T
              v="xs"
              w={item.muted ? "medium" : "semibold"}
              c={item.muted ? colors.mutedForeground : colors.foreground}
              accessibilityRole="header"
            >
              {item.title}
            </T>
            {item.hint ? (
              <T size={px(11)} c={mutedFg(0.7)} numberOfLines={1} style={styles.sectionHint}>
                {item.hint}
              </T>
            ) : null}
          </View>
        )
      case "exercise": {
        const ex = item.exercise
        const sessions = freq.get(normalizeExerciseKey(ex.name))?.sessionCount ?? 0
        const meta = [exerciseSubMuscle(ex), sessions > 0 ? `${sessions}× logged` : ex.categories[0]?.name]
          .filter(Boolean)
          .join(" · ")
        const swatch = muscleSwatchStyles(ex.primaryMuscles[0]?.color)
        return (
          <CardRow first={item.first} last={item.last} onPress={() => pick(ex)}>
            <View style={[styles.swatch, { backgroundColor: swatch.soft }]}>
              <T size={px(10)} w="bold" c={swatch.dot}>
                {(ex.primaryMuscles[0]?.code ?? "?").slice(0, 2)}
              </T>
            </View>
            <View style={styles.rowText}>
              <T v="sm" w="medium" numberOfLines={1} style={styles.rowName}>
                {ex.name}
              </T>
              {meta ? (
                <T size={px(11)} c={colors.mutedForeground} numberOfLines={1} style={styles.rowMeta}>
                  {meta}
                </T>
              ) : null}
            </View>
            {item.badge ? (
              <View style={[styles.badge, item.badge === "Recent" ? styles.badgeRecent : null]}>
                <T size={px(10)} w="semibold" c={item.badge === "Recent" ? colors.primary : colors.mutedForeground}>
                  {item.badge}
                </T>
              </View>
            ) : null}
          </CardRow>
        )
      }
      case "nav": {
        const swatch = item.color !== undefined ? muscleSwatchStyles(item.color) : null
        return (
          <CardRow first={item.first} last={item.last} roomy onPress={() => navigate(item.to)}>
            <View style={[styles.swatch, { backgroundColor: swatch ? swatch.soft : alpha(colors.primary, 0.12) }]}>
              {swatch ? (
                <View style={[styles.groupDot, { backgroundColor: swatch.dot }]} />
              ) : (
                <LayoutGrid size={sp(4)} color={colors.primary} strokeWidth={2} />
              )}
            </View>
            <View style={styles.rowText}>
              <T v="sm" w="medium" numberOfLines={1}>
                {item.label}
              </T>
              {item.detail ? (
                <T size={px(11)} c={colors.mutedForeground} numberOfLines={1} style={styles.rowMeta}>
                  {item.detail}
                </T>
              ) : null}
            </View>
            {item.trailing ? (
              <T v="xs" c={mutedFg(0.55)} tabular>
                {item.trailing}
              </T>
            ) : null}
            <ChevronRight size={sp(4)} color={mutedFg(0.45)} strokeWidth={2} />
          </CardRow>
        )
      }
      case "empty":
        return (
          <View style={styles.empty}>
            <T v="sm" c={colors.mutedForeground} style={styles.centerText}>
              No matches for “{query}”
            </T>
            <Press onPress={() => pickCustom(query)} feedback="light" style={styles.customCta}>
              <Plus size={sp(3.5)} color={colors.primary} strokeWidth={2} />
              <T v="sm" w="medium" c={colors.primary} numberOfLines={1} style={styles.customText}>
                Add “{query}” as custom
              </T>
            </Press>
          </View>
        )
      case "custom":
        return (
          <Press onPress={() => pickCustom(query)} pressedOpacity={0.6} style={styles.customQuiet}>
            <Plus size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2} />
            <T v="xs" w="medium" c={colors.mutedForeground} numberOfLines={1} style={styles.customText}>
              Add “{query}” as a custom exercise
            </T>
          </Press>
        )
    }
  }

  /* ── Navigation bar (below search) ── */

  let nav: ReactNode = null
  if (!searching && !loading && view.kind !== "home") {
    const back: { label: string; to: PickerView } =
      view.kind === "groups" ? { label: "Your usual", to: { kind: "home" } } : { label: "All groups", to: { kind: "groups" } }
    const here =
      view.kind === "group"
        ? `${pickerGroupDefinition(view.groupId).label} · ${groupById.get(view.groupId)?.count ?? 0}`
        : `${exercises.length} exercises`
    nav = (
      <Animated.View entering={enter.fade} exiting={exit.fade} style={styles.nav}>
        <Press onPress={() => navigate(back.to)} pressedOpacity={0.6} hitSlop={8} style={styles.navBack}>
          <ChevronLeft size={sp(4)} color={colors.primary} strokeWidth={2} />
          <T v="xs" w="medium" c={colors.primary}>
            {back.label}
          </T>
        </Press>
        <T v="xs" w="medium" c={colors.mutedForeground} numberOfLines={1} style={styles.navHere}>
          {here}
        </T>
      </Animated.View>
    )
  }
  const viewKey = loading ? "loading" : searching ? "search" : view.kind === "group" ? `group:${view.groupId}` : view.kind

  return (
    <View style={styles.body}>
      <View style={styles.top}>
        <View style={[styles.search, focused ? styles.searchFocused : null]}>
          <Search size={sp(4)} color={mutedFg(0.5)} strokeWidth={2} />
          <TextInput
            ref={inputRef}
            value={search}
            onChangeText={(text) => {
              setSearch(text)
              listRef.current?.scrollToOffset({ offset: 0, animated: false })
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder="Search all exercises…"
            placeholderTextColor={mutedFg(0.6)}
            accessibilityLabel="Search exercises"
            selectionColor={colors.primary}
            keyboardAppearance="dark"
            returnKeyType="search"
            autoCorrect={false}
            style={styles.searchInput}
          />
          {searching ? (
            <Animated.View entering={enter.fade} exiting={exit.fade}>
              <Press
                onPress={() => {
                  setSearch("")
                  inputRef.current?.focus()
                }}
                accessibilityLabel="Clear search"
                hitSlop={8}
                style={styles.searchClear}
              >
                <X size={sp(4)} color={colors.mutedForeground} strokeWidth={2} />
              </Press>
            </Animated.View>
          ) : null}
        </View>
        {nav}
      </View>

      {/* Each view fades in as it replaces the last (the first one arrives with the sheet). */}
      <LayoutAnimationConfig skipEntering>
        <Animated.View key={viewKey} entering={enter.fade} style={styles.pane}>
          {loading ? (
            <PickerSkeleton />
          ) : (
            <FlatList
              ref={listRef}
              data={items}
              keyExtractor={(item) => item.key}
              renderItem={renderItem}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              showsVerticalScrollIndicator={false}
              initialNumToRender={14}
              contentContainerStyle={styles.list}
            />
          )}
        </Animated.View>
      </LayoutAnimationConfig>
    </View>
  )
}

/* ── Presentational pieces ── */

/** One row of a section's card: the card's border and corners are drawn by its first and last rows. */
function CardRow({
  first,
  last,
  roomy = false,
  onPress,
  children,
}: {
  first: boolean
  last: boolean
  /** The taller navigation rows (`py-3.5`). */
  roomy?: boolean
  onPress: () => void
  children: ReactNode
}) {
  return (
    <Press
      onPress={onPress}
      pressedScale={0.99}
      pressedOpacity={0.75}
      style={[
        styles.cardRow,
        roomy ? styles.cardRowRoomy : null,
        first ? styles.cardRowFirst : styles.cardRowDivider,
        last ? styles.cardRowLast : null,
      ]}
    >
      {children}
    </Press>
  )
}

function SubMuscleTab({
  label,
  count,
  active,
  onPress,
}: {
  label: string
  count: number
  active: boolean
  onPress: () => void
}) {
  return (
    <Press
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`${label}, ${count}`}
      hitSlop={{ top: 6, bottom: 6 }}
      style={styles.tab}
    >
      <TintLayer on={active} off={TAB_IDLE} onTint={TAB_ACTIVE} radius={radius.lg} />
      <T v="xs" w="medium" c={active ? colors.primary : colors.mutedForeground}>
        {label}
      </T>
      <T v="xs" w="medium" c={active ? alpha(colors.primary, 0.7) : mutedFg(0.5)} tabular>
        {count}
      </T>
    </Press>
  )
}

function PickerSkeleton() {
  return (
    <View style={styles.skeleton} accessibilityLabel="Loading exercises">
      <Pulse style={styles.skeletonTitle} />
      <View style={styles.skeletonCard}>
        {Array.from({ length: 6 }).map((_, i) => (
          <Pulse key={i} style={[styles.skeletonRow, i > 0 ? styles.cardRowDivider : null]}>
            <View style={styles.skeletonSwatch} />
            <View style={styles.skeletonLines}>
              <View style={styles.skeletonLine} />
              <View style={styles.skeletonLineShort} />
            </View>
          </Pulse>
        ))}
      </View>
    </View>
  )
}

const TAB_IDLE: Tint = { background: alpha(colors.primary, 0), border: alpha(colors.primary, 0) }
const TAB_ACTIVE: Tint = { background: alpha(colors.primary, 0.1), border: alpha(colors.primary, 0) }
const CARD_BORDER = white(0.1)
const CARD_FILL = white(0.025)

const styles = StyleSheet.create({
  body: { flex: 1 },
  pane: { flex: 1 },
  centerText: { textAlign: "center" },
  top: {
    gap: sp(2),
    paddingHorizontal: sp(4),
    paddingTop: sp(3),
    paddingBottom: sp(3),
    borderBottomWidth: 1,
    borderBottomColor: white(0.04),
  },
  search: {
    height: sp(11),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingLeft: sp(3),
    paddingRight: sp(1.5),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
  },
  searchFocused: { borderColor: alpha(colors.primary, 0.5), backgroundColor: white(0.05) },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: "100%",
    paddingVertical: 0,
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: rem(1),
    outlineWidth: 0,
  },
  searchClear: { width: sp(8), height: sp(8), borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(3) },
  navBack: { flexDirection: "row", alignItems: "center", gap: sp(0.5), minHeight: sp(8), marginLeft: -sp(1.5), paddingHorizontal: sp(1.5) },
  navHere: { flexShrink: 1 },

  list: { paddingBottom: sp(8) },
  notice: { paddingHorizontal: sp(4), paddingTop: sp(3), textAlign: "center" },
  tabsScroll: { flexGrow: 0, marginBottom: -sp(1) },
  tabs: { gap: sp(1.5), paddingHorizontal: sp(4), paddingTop: sp(3) },
  tab: {
    minHeight: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: radius.lg,
    paddingHorizontal: sp(3),
  },

  sectionHead: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: sp(3),
    paddingHorizontal: sp(5),
    paddingTop: sp(5),
    paddingBottom: sp(2),
  },
  sectionHint: { flexShrink: 1 },

  cardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    marginHorizontal: sp(4),
    paddingHorizontal: sp(3.5),
    paddingVertical: sp(3),
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: CARD_BORDER,
    backgroundColor: CARD_FILL,
  },
  cardRowRoomy: { paddingVertical: sp(3.5) },
  cardRowFirst: { borderTopWidth: 1, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  cardRowDivider: { borderTopWidth: 1, borderTopColor: white(0.07) },
  cardRowLast: { borderBottomWidth: 1, borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl },
  swatch: { width: sp(9), height: sp(9), borderRadius: radius.xl, alignItems: "center", justifyContent: "center" },
  groupDot: { width: sp(2.5), height: sp(2.5), borderRadius: 9999 },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { lineHeight: rem(0.875) * 1.375 },
  rowMeta: { marginTop: sp(0.5) },
  badge: { borderRadius: 9999, backgroundColor: white(0.08), paddingHorizontal: sp(2), paddingVertical: sp(0.5) },
  badgeRecent: { backgroundColor: alpha(colors.primary, 0.1) },

  empty: { alignItems: "center", paddingHorizontal: sp(6), paddingVertical: sp(10) },
  customCta: {
    maxWidth: "100%",
    minHeight: sp(11),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    marginTop: sp(4),
    paddingHorizontal: sp(4),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.25),
    backgroundColor: alpha(colors.primary, 0.1),
  },
  customQuiet: {
    minHeight: sp(11),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    marginHorizontal: sp(4),
    marginTop: sp(4),
  },
  customText: { flexShrink: 1 },

  skeleton: { paddingHorizontal: sp(4), paddingTop: sp(5) },
  skeletonTitle: { width: sp(24), height: 10, borderRadius: 4, backgroundColor: alpha(colors.muted, 0.6), marginBottom: sp(3) },
  skeletonCard: { borderRadius: radius.xl, borderWidth: 1, borderColor: CARD_BORDER, backgroundColor: CARD_FILL, overflow: "hidden" },
  skeletonRow: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingHorizontal: sp(3.5), paddingVertical: sp(3) },
  skeletonSwatch: { width: sp(9), height: sp(9), borderRadius: radius.xl, backgroundColor: alpha(colors.muted, 0.6) },
  skeletonLines: { flex: 1, gap: sp(1.5) },
  skeletonLine: { width: "75%", height: 12, borderRadius: 4, backgroundColor: alpha(colors.muted, 0.6) },
  skeletonLineShort: { width: "50%", height: 8, borderRadius: 4, backgroundColor: alpha(colors.muted, 0.45) },
})
