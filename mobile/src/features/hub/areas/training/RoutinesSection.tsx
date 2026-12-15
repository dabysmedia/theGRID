/**
 * The routines browser in Training's full view: a "New routine" action, tag
 * and text filters once there is enough to sort through, one tile per routine
 * and a preview sheet. Port of the web app's
 * src/components/hub/HubRoutinesSection.tsx.
 *
 * Phone-only: the list is folded behind its heading's "Edit routines" (the
 * area's Start already asks which routine to do), and while a workout is live
 * the tiles have no Start of their own.
 *
 * Starting, creating and editing happen on the Workouts screen: those controls
 * report an action, which the caller hands over (see handoff.ts).
 *
 * Motion: the tag chips and the search field's focus border fade between
 * states (`transition-colors`). Phone-only, where the web swaps the list: as a
 * filter changes, tiles that leave fade out, tiles that stay glide to their
 * places and tiles that come back rise in; the clear button and the "No
 * routines match" note fade in and out.
 */
import { Image } from "expo-image"
import { LinearGradient } from "expo-linear-gradient"
import { ChevronDown, Dumbbell, Pencil, Play, Plus, Search, X } from "lucide-react-native"
import { useMemo, useState } from "react"
import { ScrollView, StyleSheet, TextInput, View } from "react-native"
import Animated, { interpolateColor, LayoutAnimationConfig, useAnimatedStyle } from "react-native-reanimated"

import { plannedWorkoutMatchesTemplate } from "@/lib/workouts/planned-workout-match"
import {
  filterRoutines,
  parseRoutineExercises,
  parseRoutineTags,
  routineMuscleGroups,
  routinePreview,
  routineSetCount,
  routineTagCounts,
  type RoutineExerciseLike,
} from "@/lib/workouts/routine-browse"

import { colorFade, OnLayer, rowIn, useToggle } from "~/features/hub/areas/water/motion"
import { Turn } from "~/features/workouts/motion"
import { alpha, fg, mutedFg, px, rem, sp, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { absoluteFill } from "~/ui/layout"
import { enter, exit, layout } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { fontFamily } from "~/ui/Text"

import { T } from "./Text"
import { LIME, LIME_150, LIME_200, LIME_300, capsLabel } from "./palette"
import { CapsButton, coverImageUri } from "./parts"
import { RoutinePreviewSheet } from "./RoutinePreviewSheet"
import type { PlannedWorkout, RoutineTemplate } from "./types"
import type { WorkoutAction } from "./handoff"

/** Tag chips appear once there is enough to sort through. */
const TAG_FILTER_MIN_ROUTINES = 4
const SEARCH_MIN_ROUTINES = 7

/** The page-leading `<T>` with a colour that can fade. */
const AnimatedText = Animated.createAnimatedComponent(T)

export function RoutinesSection({
  templates,
  status,
  onRetry,
  plannedToday,
  primaryPlan,
  primaryPlanTemplateId,
  onAction,
  startingId,
  workingSetTarget,
  isToday,
  live = false,
}: {
  templates: RoutineTemplate[]
  status: "loading" | "ready" | "error"
  onRetry: () => void
  plannedToday: PlannedWorkout[]
  /** Scheduled session shown in the hero card, when there is one. */
  primaryPlan: PlannedWorkout | null
  /** Routine that scheduled session was copied from: its tile starts the scheduled session. */
  primaryPlanTemplateId: string | null
  /** A control that leads to the Workouts screen was pressed. */
  onAction: (action: WorkoutAction) => void
  /** A start in flight (`planned:<session id>`): every start control waits, its own reads "Starting…". */
  startingId: string | null
  /** Fixed working sets per movement for the active training style, if any. */
  workingSetTarget: number | null
  isToday: boolean
  /** A workout is live: routines are edited here, not started. */
  live?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)

  const tagCounts = useMemo(() => routineTagCounts(templates), [templates])
  const showTagFilter = templates.length >= TAG_FILTER_MIN_ROUTINES && tagCounts.length >= 2
  const showSearch = templates.length >= SEARCH_MIN_ROUTINES
  // A filter whose control is gone (routines deleted elsewhere) must not keep hiding rows.
  const effectiveTag = showTagFilter && activeTag && tagCounts.some((t) => t.tag === activeTag) ? activeTag : null
  const effectiveQuery = showSearch ? query : ""
  const filtering = Boolean(effectiveTag) || effectiveQuery.trim().length > 0
  const visible = useMemo(
    () => filterRoutines(templates, { query: effectiveQuery, tag: effectiveTag }),
    [templates, effectiveQuery, effectiveTag],
  )

  const setCount = (exercises: RoutineExerciseLike[]): number =>
    workingSetTarget != null
      ? exercises.length * workingSetTarget
      : exercises.reduce((sum, exercise) => sum + routineSetCount(exercise), 0)

  const startAction = (routine: RoutineTemplate): WorkoutAction =>
    primaryPlan && routine.id === primaryPlanTemplateId
      ? { kind: "start-planned", sessionId: primaryPlan.id }
      : { kind: "start-routine", templateId: routine.id }
  const isBusy = (routine: RoutineTemplate): boolean =>
    primaryPlan != null && routine.id === primaryPlanTemplateId && startingId === `planned:${primaryPlan.id}`

  const preview = previewId ? (templates.find((t) => t.id === previewId) ?? null) : null
  const chips = [{ tag: null as string | null, label: "All", count: templates.length }].concat(
    tagCounts.map((t) => ({ tag: t.tag, label: t.tag, count: t.count })),
  )

  return (
    <View style={styles.section}>
      {/* What shows on arrival shows as it is; what a filter brings back rises in. */}
      <LayoutAnimationConfig skipEntering>
        <View style={styles.heading}>
          <View style={styles.headingText}>
            <T v="hudCaption" size={px(10)} accessibilityRole="header">
              Routines
              {status === "ready" && templates.length > 0 ? (
                <T v="hudCaption" size={px(10)} c={mutedFg(0.5)} tabular>
                  {"  "}
                  {templates.length}
                </T>
              ) : null}
            </T>
          </View>
          {status === "ready" && templates.length === 0 ? (
            <CapsButton
              icon={Plus}
              tone="quiet"
              onPress={() => onAction({ kind: "new-routine" })}
              style={styles.headingButton}
            >
              New routine
            </CapsButton>
          ) : status === "ready" ? (
            <Press
              onPress={() => setOpen((value) => !value)}
              feedback="light"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={open ? "Hide routines" : "Edit routines"}
              hitSlop={6}
              style={[styles.toggle, open ? styles.toggleOpen : null]}
            >
              <T size={px(10)} w="semibold" c={open ? LIME_150 : mutedFg(0.85)} style={capsLabel(px(10), 0.12)}>
                {open ? "Done" : "Edit routines"}
              </T>
              <Turn open={open}>
                <ChevronDown size={sp(3.5)} color={open ? LIME_150 : mutedFg(0.7)} strokeWidth={2.2} />
              </Turn>
            </Press>
          ) : null}
        </View>

        {status === "loading" ? (
          <T size={px(10)} c={mutedFg(0.55)}>
            Loading routines…
          </T>
        ) : null}

        {status === "error" ? (
          <View style={styles.inlineNote}>
            <T size={px(10)} c={mutedFg(0.55)}>
              Couldn’t load routines.
            </T>
            <Press onPress={onRetry} hitSlop={14} pressedOpacity={0.6}>
              <T size={px(10)} c={fg(0.75)}>
                Retry
              </T>
            </Press>
          </View>
        ) : null}

        <Collapse open={open} lazy>
          <View style={styles.folded}>
            {showSearch ? (
              <View style={styles.search}>
                <OnLayer on={searching} style={styles.searchFocused} />
                <Search size={sp(3.5)} color={mutedFg(0.45)} strokeWidth={2} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  onFocus={() => setSearching(true)}
                  onBlur={() => setSearching(false)}
                  placeholder="Search routines or exercises"
                  placeholderTextColor={mutedFg(0.4)}
                  accessibilityLabel="Search routines"
                  selectionColor={LIME}
                  keyboardAppearance="dark"
                  returnKeyType="search"
                  autoCorrect={false}
                  autoCapitalize="none"
                  style={styles.searchInput}
                />
                {query ? (
                  <Animated.View entering={enter.fade} exiting={exit.fade}>
                    <Press
                      onPress={() => setQuery("")}
                      accessibilityLabel="Clear search"
                      hitSlop={10}
                      style={styles.searchClear}
                    >
                      <X size={sp(3.5)} color={mutedFg(0.6)} strokeWidth={2} />
                    </Press>
                  </Animated.View>
                ) : null}
              </View>
            ) : null}

            {showTagFilter ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                accessibilityLabel="Filter routines by tag"
                style={styles.tagScroll}
                contentContainerStyle={styles.tagRow}
              >
                {chips.map((chip) => (
                  <TagChip
                    key={chip.tag ?? "__all"}
                    label={chip.label}
                    count={chip.count}
                    on={chip.tag === effectiveTag}
                    onPress={() => setActiveTag(chip.tag)}
                  />
                ))}
              </ScrollView>
            ) : null}

            {templates.length > 0 && visible.length === 0 ? (
              <Animated.View entering={enter.fade} exiting={exit.fade} style={styles.inlineNote}>
                <T size={px(10)} c={mutedFg(0.55)}>
                  No routines match.
                </T>
                <Press
                  onPress={() => {
                    setQuery("")
                    setActiveTag(null)
                  }}
                  hitSlop={14}
                  pressedOpacity={0.6}
                >
                  <T size={px(10)} c={fg(0.75)}>
                    Clear filters
                  </T>
                </Press>
              </Animated.View>
            ) : null}

            {visible.length > 0 ? (
              <View style={styles.tiles}>
                {visible.map((routine) => {
                  const exercises = parseRoutineExercises(routine.exercises)
                  const tags = parseRoutineTags(routine.tags)
                  const cover = coverImageUri(routine.coverImageUrl)
                  const muscles = routineMuscleGroups(exercises, 3)
                  const sets = setCount(exercises)
                  const isPlanned = plannedToday.some((plan) => plannedWorkoutMatchesTemplate(plan, routine, templates))
                  return (
                    <Animated.View
                      key={routine.id}
                      entering={rowIn}
                      exiting={exit.row}
                      layout={layout.smooth}
                      style={[styles.tile, isPlanned ? styles.tilePlanned : null]}
                    >
                      <Press
                        onPress={() => setPreviewId(routine.id)}
                        accessibilityLabel={`Preview ${routine.name}`}
                        pressedScale={0.97}
                        style={styles.thumb}
                      >
                        {cover ? (
                          <Image
                            source={{ uri: cover }}
                            style={styles.thumbFill}
                            contentFit="cover"
                            accessible={false}
                          />
                        ) : (
                          <LinearGradient
                            colors={[white(0.06), "rgba(255, 255, 255, 0)", alpha(LIME, 0.06)]}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={styles.thumbPlaceholder}
                          >
                            <Dumbbell size={sp(7)} color={mutedFg(0.2)} strokeWidth={2} />
                          </LinearGradient>
                        )}
                      </Press>

                      <View style={styles.tileBody}>
                        <View style={styles.tileTop}>
                          <Press
                            onPress={() => setPreviewId(routine.id)}
                            feedback={false}
                            pressedScale={1}
                            pressedOpacity={0.7}
                            accessibilityLabel={`${routine.name}, ${exercises.length} movement${
                              exercises.length === 1 ? "" : "s"
                            }, ${sets} set${sets === 1 ? "" : "s"}`}
                            style={styles.tileTitle}
                          >
                            <T size={px(15)} w="semibold" c={fg(0.95)} numberOfLines={1} style={styles.tileName}>
                              {routine.name}
                            </T>
                            <T size={px(11)} c={mutedFg(0.6)} tabular numberOfLines={1} style={styles.tileMeta}>
                              {exercises.length} movement{exercises.length === 1 ? "" : "s"} · {sets} set
                              {sets === 1 ? "" : "s"}
                            </T>
                          </Press>
                          <Press
                            onPress={() => onAction({ kind: "edit-routine", templateId: routine.id })}
                            accessibilityLabel={`Edit ${routine.name}`}
                            hitSlop={8}
                            style={styles.edit}
                          >
                            <Pencil size={sp(3.5)} color={mutedFg(0.55)} strokeWidth={2} />
                          </Press>
                        </View>

                        <T size={px(10)} c={mutedFg(0.45)} numberOfLines={1} style={styles.tileMuscles}>
                          {muscles.length > 0 ? muscles.join(" · ") : routinePreview(exercises)}
                        </T>

                        {isPlanned || tags.length > 0 ? (
                          <View style={styles.tileTags}>
                            {isPlanned ? (
                              <View style={[styles.tag, styles.tagPlanned]}>
                                <T size={px(9)} w="semibold" c={LIME_200} numberOfLines={1}>
                                  Planned {isToday ? "today" : "this day"}
                                </T>
                              </View>
                            ) : null}
                            {tags.slice(0, 2).map((tag, index) => (
                              <View key={`${tag}-${index}`} style={styles.tag}>
                                <T size={px(9)} w="semibold" c={alpha(LIME_300, 0.85)} numberOfLines={1}>
                                  {tag}
                                </T>
                              </View>
                            ))}
                            {tags.length > 2 ? (
                              <T size={px(9)} w="semibold" c={mutedFg(0.45)} tabular>
                                +{tags.length - 2}
                              </T>
                            ) : null}
                          </View>
                        ) : null}

                        {live ? null : (
                          <View style={styles.tileStart}>
                            <CapsButton
                              icon={Play}
                              iconSize={sp(3)}
                              tone={isPlanned ? "accent" : "quiet"}
                              height={sp(9)}
                              tracking={0.12}
                              radius={rem(0.5)}
                              disabled={startingId != null}
                              onPress={() => onAction(startAction(routine))}
                              accessibilityLabel={`${isPlanned ? "Start planned" : "Start"} ${routine.name}`}
                              style={styles.tileStartButton}
                            >
                              {isBusy(routine) ? "Starting…" : isPlanned ? "Start planned" : "Start"}
                            </CapsButton>
                          </View>
                        )}
                      </View>
                    </Animated.View>
                  )
                })}

                {!filtering ? (
                  <Animated.View entering={enter.fade} exiting={exit.fade} layout={layout.smooth}>
                    <Press onPress={() => onAction({ kind: "new-routine" })} feedback="light" style={styles.newTile}>
                      <Plus size={sp(3.5)} color={mutedFg(0.65)} strokeWidth={2} />
                      <T size={px(10)} w="semibold" c={mutedFg(0.65)} style={capsLabel(px(10))}>
                        New routine
                      </T>
                    </Press>
                  </Animated.View>
                ) : null}
              </View>
            ) : null}
          </View>
        </Collapse>
      </LayoutAnimationConfig>

      <RoutinePreviewSheet
        routine={preview}
        onClose={() => setPreviewId(null)}
        startAction={startAction}
        onAction={onAction}
        busy={startingId != null}
        live={live}
      />
    </View>
  )
}

// The chip colours, worked out here: a worklet on the UI thread cannot call mutedFg() or alpha().
const CHIP_LABEL_OFF = mutedFg(0.7)
const CHIP_COUNT_OFF = mutedFg(0.39)
const CHIP_COUNT_ON = alpha(LIME_150, 0.55)

/** One tag filter: its highlight and its text fade between states (`transition-colors`). */
function TagChip({ label, count, on, onPress }: { label: string; count: number; on: boolean; onPress: () => void }) {
  const shown = useToggle(on, colorFade)
  const labelColor = useAnimatedStyle(() => ({
    color: interpolateColor(shown.value, [0, 1], [CHIP_LABEL_OFF, LIME_150]),
  }))
  const countColor = useAnimatedStyle(() => ({
    color: interpolateColor(shown.value, [0, 1], [CHIP_COUNT_OFF, CHIP_COUNT_ON]),
  }))
  return (
    <Press
      onPress={onPress}
      accessibilityLabel={`${label}, ${count} ${count === 1 ? "routine" : "routines"}`}
      accessibilityState={{ selected: on }}
      hitSlop={{ top: 6, bottom: 6 }}
      style={styles.tagChip}
    >
      <OnLayer on={on} style={styles.tagChipOn} />
      <AnimatedText size={px(10)} w="semibold" numberOfLines={1} style={[styles.tagChipLabel, labelColor]}>
        {label}
      </AnimatedText>
      <AnimatedText size={px(10)} w="semibold" tabular style={countColor}>
        {count}
      </AnimatedText>
    </Press>
  )
}

const styles = StyleSheet.create({
  section: { gap: sp(3) },
  heading: {
    minHeight: sp(12),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
  },
  headingText: { flex: 1, minWidth: 0 },
  headingButton: { height: sp(9), gap: sp(1.5), paddingHorizontal: sp(3) },
  toggle: {
    height: sp(9),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.035),
    paddingLeft: sp(3),
    paddingRight: sp(2.5),
  },
  toggleOpen: { borderColor: alpha(LIME_300, 0.3), backgroundColor: alpha(LIME, 0.12) },
  // The list under the heading, spaced as the section was.
  folded: { gap: sp(3), paddingTop: sp(1), paddingBottom: sp(2) },
  inlineNote: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },

  search: {
    height: sp(10),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingLeft: sp(3),
    paddingRight: sp(1.5),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
  },
  searchFocused: { borderRadius: rem(0.75), borderWidth: 1, borderColor: alpha(LIME, 0.35) },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: "100%",
    paddingVertical: 0,
    color: fg(0.9),
    fontFamily: fontFamily.regular,
    fontSize: rem(1),
    // The browser build draws its own focus ring; the border above is the focus cue.
    outlineWidth: 0,
  },
  searchClear: { width: sp(7), height: sp(7), borderRadius: rem(0.5), alignItems: "center", justifyContent: "center" },

  tagScroll: { marginHorizontal: -sp(1), flexGrow: 0 },
  tagRow: { gap: sp(1.5), paddingHorizontal: sp(1), paddingBottom: sp(0.5) },
  tagChip: {
    height: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: rem(0.5),
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
    paddingHorizontal: sp(2.5),
  },
  tagChipOn: {
    borderRadius: rem(0.5),
    borderWidth: 1,
    borderColor: alpha(LIME_300, 0.35),
    backgroundColor: alpha(LIME, 0.14),
  },
  tagChipLabel: { maxWidth: rem(8) },

  tiles: { gap: sp(2) },
  tile: {
    flexDirection: "row",
    overflow: "hidden",
    borderRadius: rem(1),
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: white(0.02),
  },
  tilePlanned: {
    borderColor: alpha(LIME_300, 0.25),
    backgroundColor: alpha(LIME, 0.04),
    boxShadow: "inset 3px 0 0 rgba(220, 233, 92, 0.55)",
  },
  thumb: {
    width: rem(4.75),
    alignSelf: "stretch",
    margin: sp(2.5),
    marginRight: 0,
    overflow: "hidden",
    borderRadius: rem(0.75),
    backgroundColor: white(0.035),
  },
  thumbFill: { ...absoluteFill },
  thumbPlaceholder: { ...absoluteFill, alignItems: "center", justifyContent: "center" },
  tileBody: { flex: 1, minWidth: 0, padding: sp(3) },
  tileTop: { flexDirection: "row", alignItems: "flex-start", gap: sp(1.5) },
  tileTitle: { flex: 1, minWidth: 0 },
  tileName: { lineHeight: px(15) * 1.375 },
  tileMeta: { marginTop: sp(0.5), lineHeight: px(11) * 1.625 },
  edit: {
    width: sp(8),
    height: sp(8),
    marginRight: -sp(1),
    marginTop: -sp(1),
    borderRadius: rem(0.5),
    alignItems: "center",
    justifyContent: "center",
  },
  tileMuscles: { marginTop: sp(0.5), lineHeight: px(10) * 1.5 },
  tileTags: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(1), marginTop: sp(1.5) },
  tag: {
    maxWidth: rem(6.5),
    borderRadius: rem(0.375),
    borderWidth: 1,
    borderColor: alpha(LIME, 0.2),
    backgroundColor: alpha(LIME, 0.08),
    paddingHorizontal: sp(1.5),
    paddingVertical: sp(0.5),
  },
  tagPlanned: { maxWidth: rem(7), borderColor: alpha(LIME_300, 0.3), backgroundColor: alpha(LIME, 0.13) },
  tileStart: { marginTop: "auto", paddingTop: sp(2.5) },
  tileStartButton: { paddingHorizontal: sp(2), gap: sp(1.5) },

  newTile: {
    minHeight: rem(4.5),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: rem(1),
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.12),
    paddingHorizontal: sp(4),
  },
})
