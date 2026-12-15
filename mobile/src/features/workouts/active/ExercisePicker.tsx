/**
 * The exercise picker of the live workout (src/components/workouts/ExercisePickerDialog.tsx), for adding a
 * movement or swapping one. It opens on the lifter's usual exercises with search on top; "Other exercise"
 * browses muscle group, then sub-muscle, then exercises. A swap opens straight on the replaced movement's group.
 *
 * Motion follows the web: the loading rows breathe (`animate-pulse`) and the sub-muscle tabs shade between
 * states (`transition-colors`). Phone-only, where the web snaps: each view (and each sub-muscle's list) fades
 * in, the clear button and the back row fade in and out, and the dialog stays on screen while it closes.
 */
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
import { normalizeExerciseKey } from "@/lib/workouts/progressive-overload"
import { ChevronLeft, ChevronRight, LayoutGrid, Plus, Search, X } from "lucide-react-native"
import { Fragment, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react"
import { ScrollView, StyleSheet, View } from "react-native"
import Animated, { LayoutAnimationConfig } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import type { PickedExercise, WorkoutSession } from "~/features/workouts/types"
import { alpha, colors, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { enter, exit } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

import { Pulse, TintLayer, type Tint } from "../motion"
import { loadExerciseLibrary, muscleSwatch } from "./exerciseLibrary"
import { AwDialog, AwInput, cardSurface, ctaSurface, primary } from "./ui"

export type ExercisePickerProps = {
  /** False once the caller has dismissed it: it stays mounted a moment so the dialog can close. */
  open?: boolean
  title: string
  /** Swap flow: primary muscle of the exercise being replaced, so the picker opens on its group. */
  focusMuscle: string | null
  /** Muscle groups the workout targets (a single group opens on it). */
  focusGroups: PickerGroupId[]
  /** Exercises already in the workout (kept out of the usual list, marked "Added"). */
  currentNames: string[]
  /** Recent substitutes to pin at the top (swap flow). */
  recentNames: string[]
  /** Completed sessions used to find the lifter's usual exercises. */
  frequencySessions: WorkoutSession[]
  onClose: () => void
  onSelect: (exercise: PickedExercise) => void
}

type PickerView =
  | { kind: "home" }
  | { kind: "groups" }
  | { kind: "group"; groupId: PickerGroupId; sub: string | null; preferredSub: string | null }

const AMBER_200 = "#fde68a"

export function ExercisePicker({
  open = true,
  onClose,
  onSelect,
  frequencySessions,
  ...liveContext
}: ExercisePickerProps) {
  const insets = useSafeAreaInsets()
  const [mounted, setMounted] = useState(false)
  // Context as of opening: the caller clears the swap target on close, while this dialog is still closing.
  const [{ title, focusMuscle, focusGroups, recentNames, currentNames }] = useState(() => liveContext)
  const [exercises, setExercises] = useState<ApiExercise[]>([])
  const [loading, setLoading] = useState(true)
  const [usingFallback, setUsingFallback] = useState(false)
  const [search, setSearch] = useState("")
  /** null = still on the context-derived starting view. */
  const [navView, setNavView] = useState<PickerView | null>(null)
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null)

  useEffect(() => {
    setMounted(true)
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

  const freq = useMemo(() => aggregateExerciseFrequency(frequencySessions), [frequencySessions])
  const groups = useMemo(() => summarizePickerGroups(exercises), [exercises])
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups])

  const initialView = useMemo<PickerView>(() => {
    const v = resolvePickerInitialView({ focusMuscle, focusGroups, availableGroups: groups.map((g) => g.id) })
    if (v.kind !== "group") return { kind: "home" }
    // Only pre-sort by the swapped muscle when it is an actual sub-muscle here.
    const subs = groupById.get(v.groupId)?.subMuscles ?? []
    const preferred = subs.find((s) => s.name.toLowerCase() === v.preferredSub?.toLowerCase())?.name
    return { kind: "group", groupId: v.groupId, sub: null, preferredSub: preferred ?? null }
  }, [focusMuscle, focusGroups, groups, groupById])

  const view: PickerView = loading ? { kind: "home" } : (navView ?? initialView)
  const query = search.trim()
  const searching = query.length > 0

  const currentKeys = new Set(currentNames.map((name) => normalizeExerciseKey(name)))
  const recentPicks: ApiExercise[] = []
  if (recentNames.length > 0) {
    const byKey = new Map(exercises.map((item) => [normalizeExerciseKey(item.name), item]))
    for (const name of recentNames) {
      const hit = byKey.get(normalizeExerciseKey(name))
      if (hit && !recentPicks.includes(hit) && recentPicks.length < 4) recentPicks.push(hit)
    }
  }
  const recentKeys = new Set(recentPicks.map((item) => normalizeExerciseKey(item.name)))

  function navigate(next: PickerView) {
    setNavView(next)
    scrollRef.current?.scrollTo({ y: 0, animated: false })
  }

  function pick(item: ApiExercise) {
    onSelect({
      name: item.name,
      primaryMuscles: item.primaryMuscles.map((m) => ({ name: m.name, color: m.color, code: m.code })),
      secondaryMuscles: item.secondaryMuscles.map((m) => ({ name: m.name, color: m.color, code: m.code })),
      category: item.categories[0]?.name ?? "",
    })
  }

  function pickCustom(name: string) {
    onSelect({ name, primaryMuscles: [], secondaryMuscles: [], category: "" })
  }

  function row(item: ApiExercise, badge?: "recent") {
    const key = normalizeExerciseKey(item.name)
    const sessions = freq.get(key)?.sessionCount ?? 0
    return (
      <ExerciseRow
        key={item.id}
        exercise={item}
        meta={[exerciseSubMuscle(item), sessions > 0 ? `${sessions}× logged` : item.categories[0]?.name]
          .filter(Boolean)
          .join(" · ")}
        badge={badge === "recent" ? "Recent" : currentKeys.has(key) ? "Added" : null}
        onPick={() => pick(item)}
      />
    )
  }

  function renderHome() {
    const exclude = new Set([...currentKeys, ...recentKeys])
    const usual = usualExercises(exercises, freq, { limit: 8, excludeKeys: exclude })
    const starters = usual.length === 0 ? starterExercises(exercises, { limit: 6, excludeKeys: exclude }) : []
    return (
      <>
        {recentPicks.length > 0 ? (
          <PickerSection title="Recently swapped in">{recentPicks.map((item) => row(item, "recent"))}</PickerSection>
        ) : null}
        {usual.length > 0 ? (
          <PickerSection title="Your usual" hint="From your workout history">
            {usual.map((item) => row(item))}
          </PickerSection>
        ) : starters.length > 0 ? (
          <PickerSection title="Good places to start" hint="Your usual picks show up here as you log">
            {starters.map((item) => row(item))}
          </PickerSection>
        ) : null}
        <PickerSection title="Browse">
          <NavRow
            icon={<LayoutGrid size={sp(4)} color={colors.primary} strokeWidth={2} />}
            label="Other exercise"
            detail={`Browse all ${exercises.length} by muscle group`}
            onPress={() => navigate({ kind: "groups" })}
          />
        </PickerSection>
      </>
    )
  }

  function groupRow(group: PickerGroupSummary) {
    const swatch = muscleSwatch(group.color)
    return (
      <NavRow
        key={group.id}
        icon={<View style={[styles.groupDot, { backgroundColor: swatch.dot }]} />}
        iconBackground={swatch.soft}
        label={group.label}
        detail={
          group.subMuscles.length > 1
            ? group.subMuscles.map((s) => s.name).join(" · ")
            : `${group.count} exercise${group.count === 1 ? "" : "s"}`
        }
        trailing={group.subMuscles.length > 1 ? String(group.count) : undefined}
        onPress={() => navigate({ kind: "group", groupId: group.id, sub: null, preferredSub: null })}
      />
    )
  }

  function renderGroups() {
    const focus = new Set(focusGroups)
    const forWorkout = groups.filter((g) => focus.has(g.id))
    const others = groups.filter((g) => !focus.has(g.id))
    return (
      <>
        {forWorkout.length > 0 ? <PickerSection title="For this workout">{forWorkout.map(groupRow)}</PickerSection> : null}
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
    const usual = usualExercises(exercises, freq, { limit: 5, groupId: v.groupId, subMuscle: v.sub, excludeKeys: exclude })
    const shown = new Set([...recentKeys, ...usual.map((item) => normalizeExerciseKey(item.name))])
    const sections = groupLibrarySections(exercises, v.groupId, {
      subMuscle: v.sub,
      preferredSub: v.preferredSub,
      excludeKeys: shown,
    })
    const recentHere = v.sub ? recentPicks.filter((item) => exerciseSubMuscle(item) === v.sub) : recentPicks
    return (
      <>
        {summary.subMuscles.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.tabs}
            contentContainerStyle={styles.tabsContent}
            accessibilityRole="tablist"
            accessibilityLabel={`${summary.label} sub-muscles`}
          >
            <SubMuscleTab label="All" count={summary.count} active={v.sub == null} onPress={() => navigate({ ...v, sub: null })} />
            {summary.subMuscles.map((s) => (
              <SubMuscleTab
                key={s.name}
                label={s.name}
                count={s.count}
                active={v.sub === s.name}
                onPress={() => navigate({ ...v, sub: s.name })}
              />
            ))}
          </ScrollView>
        ) : null}
        {/* A new sub-muscle's list fades in; the group's first list arrives with the view. */}
        <LayoutAnimationConfig skipEntering>
          <Animated.View key={v.sub ?? ""} entering={enter.fade}>
            {recentHere.length > 0 ? (
              <PickerSection title="Recently swapped in">{recentHere.map((item) => row(item, "recent"))}</PickerSection>
            ) : null}
            {usual.length > 0 ? (
              <PickerSection title="Your usual" hint={v.sub ?? summary.label}>
                {usual.map((item) => row(item))}
              </PickerSection>
            ) : null}
            {sections.map((s) => (
              <PickerSection
                key={s.key}
                title={s.title}
                hint={`${s.exercises.length}`}
                muted={usual.length > 0 || recentHere.length > 0}
              >
                {s.exercises.map((item) => row(item))}
              </PickerSection>
            ))}
          </Animated.View>
        </LayoutAnimationConfig>
      </>
    )
  }

  function renderSearch() {
    const sections = searchPickerLibrary(exercises, query, freq)
    const exact = sections.some((s) => s.exercises.some((item) => item.name.toLowerCase() === query.toLowerCase()))
    if (sections.length === 0) {
      return (
        <View style={styles.noMatches}>
          <T v="sm" c={colors.mutedForeground} style={styles.centerText}>
            No matches for “{query}”
          </T>
          <Press onPress={() => pickCustom(query)} style={[styles.customButton, ctaSurface]}>
            <Plus size={sp(3.5)} color={colors.primary} strokeWidth={2} />
            <T v="sm" w="medium" c={colors.primary} numberOfLines={1} style={styles.shrink}>
              Add “{query}” as custom
            </T>
          </Press>
        </View>
      )
    }
    return (
      <>
        {sections.map((s) => (
          <PickerSection key={s.key} title={s.title} hint={`${s.exercises.length}`}>
            {s.exercises.map((item) => row(item))}
          </PickerSection>
        ))}
        {!exact ? (
          <Press onPress={() => pickCustom(query)} style={styles.customQuiet}>
            <Plus size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2} />
            <T v="xs" w="medium" c={colors.mutedForeground} numberOfLines={1} style={styles.shrink}>
              Add “{query}” as a custom exercise
            </T>
          </Press>
        ) : null}
      </>
    )
  }

  const showNav = !searching && !loading && view.kind !== "home"
  const back: { label: string; to: PickerView } =
    view.kind === "groups" ? { label: "Your usual", to: { kind: "home" } } : { label: "All groups", to: { kind: "groups" } }
  const here =
    view.kind === "group"
      ? `${pickerGroupDefinition(view.groupId).label} · ${groupById.get(view.groupId)?.count ?? 0}`
      : `${exercises.length} exercises`
  const viewKey = loading ? "loading" : searching ? "search" : view.kind === "group" ? `group:${view.groupId}` : view.kind

  return (
    <AwDialog open={mounted && open} onClose={onClose} label={title} fill closeButton>
      <View style={styles.header}>
        <T v="base" w="semibold" accessibilityRole="header">
          {title}
        </T>
      </View>
      <View style={styles.searchBar}>
        <AwInput
          leading={<Search size={sp(4)} color={mutedFg(0.5)} strokeWidth={2} />}
          placeholder="Search all exercises…"
          value={search}
          onChangeText={(text) => {
            setSearch(text)
            scrollRef.current?.scrollTo({ y: 0, animated: false })
          }}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search exercises"
        />
        {searching ? (
          <Animated.View entering={enter.fade} exiting={exit.fade} style={styles.clearSlot}>
            <Press onPress={() => setSearch("")} style={styles.clear} accessibilityLabel="Clear search">
              <X size={sp(4)} color={colors.mutedForeground} strokeWidth={2} />
            </Press>
          </Animated.View>
        ) : null}
        {showNav ? (
          <Animated.View entering={enter.fade} exiting={exit.fade} style={styles.nav}>
            <Press onPress={() => navigate(back.to)} style={styles.navBack}>
              <ChevronLeft size={sp(4)} color={colors.primary} strokeWidth={2} />
              <T v="xs" w="medium" c={colors.primary}>
                {back.label}
              </T>
            </Press>
            <T v="xs" w="medium" c={colors.mutedForeground} numberOfLines={1} style={styles.shrink}>
              {here}
            </T>
          </Animated.View>
        ) : null}
      </View>
      <ScrollView
        ref={scrollRef}
        style={styles.list}
        contentContainerStyle={{ paddingBottom: Math.max(rem(1.25), insets.bottom) }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        {/* Each view fades in as it replaces the last (the first one arrives with the dialog). */}
        <LayoutAnimationConfig skipEntering>
          <Animated.View key={viewKey} entering={enter.fade}>
            {loading ? (
              <PickerSkeleton />
            ) : (
              <>
                {usingFallback ? (
                  <T size={px(11)} c={alpha(AMBER_200, 0.8)} style={styles.offline}>
                    Offline — using built-in list
                  </T>
                ) : null}
                {searching
                  ? renderSearch()
                  : view.kind === "home"
                    ? renderHome()
                    : view.kind === "groups"
                      ? renderGroups()
                      : renderGroup(view)}
              </>
            )}
          </Animated.View>
        </LayoutAnimationConfig>
      </ScrollView>
    </AwDialog>
  )
}

function PickerSection({
  title,
  hint,
  muted = false,
  children,
}: {
  title: string
  hint?: string
  /** Quieter header for library sections under personal ones. */
  muted?: boolean
  children: ReactNode
}) {
  const rows = Array.isArray(children) ? children : [children]
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <T v="xs" w={muted ? "medium" : "semibold"} c={muted ? colors.mutedForeground : colors.foreground} accessibilityRole="header">
          {title}
        </T>
        {hint ? (
          <T size={px(11)} c={mutedFg(0.7)} numberOfLines={1} style={styles.shrink}>
            {hint}
          </T>
        ) : null}
      </View>
      <View style={[cardSurface, styles.card]}>
        {rows.map((child, index) => (
          <Fragment key={index}>
            {index > 0 ? <View style={styles.divider} /> : null}
            {child}
          </Fragment>
        ))}
      </View>
    </View>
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
  const swatch = muscleSwatch(exercise.primaryMuscles[0]?.color)
  return (
    <Press onPress={onPick} pressedScale={1} pressedOpacity={0.7} style={styles.row}>
      <View style={[styles.swatch, { backgroundColor: swatch.soft }]}>
        <T size={px(10)} w="bold" c={swatch.dot}>
          {(exercise.primaryMuscles[0]?.code ?? "?").slice(0, 2)}
        </T>
      </View>
      <View style={styles.rowText}>
        <T v="sm" w="medium" numberOfLines={1} style={styles.rowName}>
          {exercise.name}
        </T>
        {meta ? (
          <T size={px(11)} c={colors.mutedForeground} numberOfLines={1} style={styles.rowMeta}>
            {meta}
          </T>
        ) : null}
      </View>
      {badge ? (
        <View style={[styles.badge, { backgroundColor: badge === "Recent" ? primary(0.1) : white(0.08) }]}>
          <T size={px(10)} w="semibold" c={badge === "Recent" ? colors.primary : colors.mutedForeground}>
            {badge}
          </T>
        </View>
      ) : null}
    </Press>
  )
}

function NavRow({
  icon,
  iconBackground,
  label,
  detail,
  trailing,
  onPress,
}: {
  icon: ReactNode
  iconBackground?: string
  label: string
  detail?: string
  trailing?: string
  onPress: () => void
}) {
  return (
    <Press onPress={onPress} pressedScale={1} pressedOpacity={0.7} style={[styles.row, styles.navRow]}>
      <View style={[styles.swatch, { backgroundColor: iconBackground ?? primary(0.12) }]}>{icon}</View>
      <View style={styles.rowText}>
        <T v="sm" w="medium" numberOfLines={1}>
          {label}
        </T>
        {detail ? (
          <T size={px(11)} c={colors.mutedForeground} numberOfLines={1} style={styles.rowMeta}>
            {detail}
          </T>
        ) : null}
      </View>
      {trailing ? (
        <T v="xs" tabular c={mutedFg(0.55)}>
          {trailing}
        </T>
      ) : null}
      <ChevronRight size={sp(4)} color={mutedFg(0.45)} strokeWidth={2} />
    </Press>
  )
}

function SubMuscleTab({ label, count, active, onPress }: { label: string; count: number; active: boolean; onPress: () => void }) {
  return (
    <Press
      onPress={onPress}
      style={styles.tab}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
    >
      <TintLayer on={active} off={TAB_IDLE} onTint={TAB_ACTIVE} radius={radius.lg} />
      <T v="xs" w="medium" c={active ? colors.primary : colors.mutedForeground}>
        {label}
      </T>
      <T v="xs" w="medium" tabular c={active ? primary(0.7) : mutedFg(0.5)}>
        {count}
      </T>
    </Press>
  )
}

function PickerSkeleton() {
  return (
    <View style={styles.section}>
      <Pulse style={styles.skeletonTitle} />
      <View style={[cardSurface, styles.card]}>
        {Array.from({ length: 6 }, (_, index) => (
          <Fragment key={index}>
            {index > 0 ? <View style={styles.divider} /> : null}
            <Pulse style={styles.row}>
              <View style={[styles.swatch, styles.skeletonBlock]} />
              <View style={styles.rowText}>
                <View style={[styles.skeletonLine, styles.skeletonLineWide]} />
                <View style={[styles.skeletonLine, styles.skeletonLineShort]} />
              </View>
            </Pulse>
          </Fragment>
        ))}
      </View>
    </View>
  )
}

const TAB_IDLE: Tint = { background: primary(0), border: primary(0) }
const TAB_ACTIVE: Tint = { background: primary(0.1), border: primary(0) }

const styles = StyleSheet.create({
  header: { paddingLeft: sp(4), paddingRight: sp(12), paddingTop: sp(4), paddingBottom: sp(1) },
  searchBar: {
    gap: sp(2),
    borderBottomWidth: 1,
    borderBottomColor: white(0.06),
    paddingHorizontal: sp(4),
    paddingTop: sp(2),
    paddingBottom: sp(3),
  },
  clearSlot: { position: "absolute", right: sp(4) + sp(1.5), top: sp(2) + sp(1.5) },
  clear: {
    width: sp(8),
    height: sp(8),
    borderRadius: radius.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(3) },
  navBack: {
    marginLeft: -sp(1.5),
    minHeight: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(0.5),
    paddingHorizontal: sp(1.5),
    borderRadius: radius.lg,
  },
  shrink: { flexShrink: 1 },
  list: { flex: 1 },
  offline: { paddingHorizontal: sp(4), paddingTop: sp(3), textAlign: "center" },
  section: { paddingHorizontal: sp(4), paddingTop: sp(5) },
  sectionHead: {
    marginBottom: sp(2),
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: sp(3),
    paddingHorizontal: sp(1),
  },
  card: { overflow: "hidden" },
  divider: { height: 1, backgroundColor: white(0.07) },
  row: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingHorizontal: sp(3.5), paddingVertical: sp(3) },
  navRow: { paddingVertical: sp(3.5) },
  swatch: { width: sp(9), height: sp(9), borderRadius: radius.xl, alignItems: "center", justifyContent: "center" },
  groupDot: { width: sp(2.5), height: sp(2.5), borderRadius: radius.full },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { lineHeight: rem(0.875) * 1.375 },
  rowMeta: { marginTop: sp(0.5) },
  badge: { borderRadius: radius.full, paddingHorizontal: sp(2), paddingVertical: sp(0.5) },
  tabs: { flexGrow: 0, marginBottom: -sp(1) },
  tabsContent: { gap: sp(1.5), paddingHorizontal: sp(4), paddingTop: sp(3) },
  tab: {
    minHeight: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    paddingHorizontal: sp(3),
    borderRadius: radius.lg,
  },
  noMatches: { alignItems: "center", paddingHorizontal: sp(6), paddingVertical: sp(10) },
  centerText: { textAlign: "center" },
  customButton: {
    marginTop: sp(4),
    maxWidth: "100%",
    height: sp(10),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    paddingHorizontal: sp(4),
    borderRadius: radius.lg,
  },
  customQuiet: {
    marginTop: sp(4),
    marginHorizontal: sp(4),
    height: sp(10),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
  },
  skeletonTitle: { marginBottom: sp(3), height: sp(2.5), width: sp(24), borderRadius: radius.sm, backgroundColor: mutedFg(0.2) },
  skeletonBlock: { backgroundColor: mutedFg(0.2) },
  skeletonLine: { borderRadius: radius.sm, backgroundColor: mutedFg(0.2) },
  skeletonLineWide: { height: sp(3), width: "75%" },
  skeletonLineShort: { marginTop: sp(1.5), height: sp(2), width: "50%", backgroundColor: mutedFg(0.15) },
})
