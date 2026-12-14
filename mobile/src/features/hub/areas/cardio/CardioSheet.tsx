/**
 * The cardio tracker sheet, opened by the "+" in the Cardio header: the bolt
 * and today's minutes, anything planned, the daily goal, logging a session
 * (activity, quick durations, custom minutes), and the day's sessions with
 * each one's heart rate. Port of the dialog in CardioTracker.tsx.
 *
 * Motion: the bolt charges and the bar sweeps in as the sheet arrives, a new
 * total settles in (see LightningBolt / TodayReadout), and the activity
 * choices fade between states (`transition-colors`). On the phone a session
 * logged or deleted rises in or fades out while the rows around it glide, and
 * the list and a session's heart rate, or the logging controls and "Log
 * another session", give way to each other in place instead of snapping.
 *
 * A session's bin asks before it deletes (the bin, then "Remove"; see
 * ~/features/hub/RemoveEntryButton), as everywhere the hub lists a log.
 */
import { ArrowLeft, CalendarDays, Check, ChevronRight, HeartPulse, Plus, Zap } from "lucide-react-native"
import { useEffect, useId, useState } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { interpolateColor, LayoutAnimationConfig, useAnimatedStyle } from "react-native-reanimated"
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg"

import {
  CARDIO_ACTIVITIES,
  CARDIO_ACTIVITY_LABELS,
  cardioActivityLabel,
  cardioSessionAverageBpm,
  type CardioActivity,
} from "@/lib/cardio"
import { formatDisplayDate, parseLocalDate } from "@/lib/utils"
import { isFuturePlanDay } from "@/lib/workouts/plan-day"

import { CardioHeartRateChart } from "~/features/hub/areas/cardio/CardioHeartRateChart"
import { formatMinutes, formatSessionTime, type CardioState } from "~/features/hub/areas/cardio/data"
import { LightningBolt } from "~/features/hub/areas/cardio/LightningBolt"
import { AnimatedT, colorFade, Crossfade, OnLayer, riseIn, rowIn, useToggle } from "~/features/hub/areas/water/motion"
import { CARDIO_TONE, ROSE, TEAL } from "~/features/hub/areas/water/palette"
import { AmountInput, GoalRow, SheetError, SquareSubmit, TodayReadout } from "~/features/hub/areas/water/sheetParts"
import { RemoveEntryButton } from "~/features/hub/RemoveEntryButton"
import { useActiveDate } from "~/state/ActiveDate"
import { alpha, colors, mutedFg, px, rem, sp, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { enter, exit, layout } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Sheet } from "~/ui/Sheet"
import { T } from "~/ui/Text"

const TONE = CARDIO_TONE
const QUICK_MINUTES = [15, 30, 45] as const
const DEFAULT_ACTIVITY: CardioActivity = "cycling"

export function CardioSheet({ open, onClose, cardio }: { open: boolean; onClose: () => void; cardio: CardioState }) {
  const { activeDate } = useActiveDate()
  const glowId = "cardioSheet" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const [activity, setActivity] = useState<CardioActivity>(DEFAULT_ACTIVITY)
  const [customMinutes, setCustomMinutes] = useState("")
  const [loggingMore, setLoggingMore] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const { sessions, totalMinutes, goalMinutes, planned, busy, loading, clearError } = cardio

  // Closing puts the sheet back to how it opens.
  useEffect(() => {
    if (open) return
    setSelectedId(null)
    setLoggingMore(false)
    setCustomMinutes("")
    clearError()
  }, [open, clearError])

  const percent = Math.min(100, Math.round((totalMinutes / Math.max(goalMinutes, 1)) * 100))
  const remainingMinutes = Math.max(0, Math.round((goalMinutes - totalMinutes) * 10) / 10)
  const syncedCount = sessions.filter((session) => session.source).length
  const hasLoggedCardio = !loading && sessions.length > 0
  const selected = sessions.find((session) => session.id === selectedId)
  const custom = Number(customMinutes.replace(",", "."))
  const validCustom = customMinutes.trim() !== "" && Number.isFinite(custom) && custom > 0 && custom <= 600
  const dateText = formatDisplayDate(parseLocalDate(activeDate))

  const add = async (minutes: number) => {
    if (busy) return
    if (!(await cardio.add(minutes, activity))) return
    haptic("success")
    setCustomMinutes("")
  }

  const completePlanned = async () => {
    if (busy) return
    if (await cardio.completePlanned()) haptic("success")
  }

  const showControls = !hasLoggedCardio || loggingMore

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={selected ? selected.displayName || cardioActivityLabel(selected.activityType) : "Cardio tracker"}
      subtitle={
        selected
          ? `${formatDisplayDate(selected.source ? new Date(selected.startTime) : parseLocalDate(activeDate))} · ${formatSessionTime(selected.startTime)} · ${formatMinutes(selected.minutes)} min`
          : `${dateText} · ${
              syncedCount > 0
                ? `${syncedCount} session${syncedCount === 1 ? "" : "s"} auto-synced`
                : "Auto-syncs from Google Health"
            }`
      }
      accent={TONE.color}
    >
      {/* All sessions and one session's heart rate give way to each other in place. */}
      <Crossfade swapKey={selected?.id ?? "all"}>
        {selected ? (
          <View style={styles.page}>
            <Press onPress={() => setSelectedId(null)} pressedOpacity={0.7} hitSlop={10} style={styles.back}>
              <ArrowLeft size={sp(4)} color={alpha(TONE.s100, 0.8)} strokeWidth={2} />
              <T v="sm" c={alpha(TONE.s100, 0.8)}>
                All sessions
              </T>
            </Press>
            {selected.heartRate ? (
              <CardioHeartRateChart
                key={selected.id}
                heartRate={selected.heartRate}
                startTime={selected.startTime}
                endTime={selected.endTime}
              />
            ) : (
              <T v="sm" c={mutedFg(0.7)}>
                No heart rate was recorded for this session.
              </T>
            )}
          </View>
        ) : (
          <View style={styles.page}>
            <View style={styles.hero} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
                <Defs>
                  <RadialGradient id={glowId} cx="0.5" cy="0.35" rx="0.6" ry="0.6" gradientUnits="objectBoundingBox">
                    <Stop offset="0" stopColor={TONE.color} stopOpacity={0.14} />
                    <Stop offset="0.54" stopColor={TONE.color} stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                <Rect width="100%" height="100%" fill={`url(#${glowId})`} />
              </Svg>
              {open ? <LightningBolt minutes={totalMinutes} goal={goalMinutes} scale={2} animateFill /> : null}
            </View>

            <View style={styles.block}>
              <TodayReadout
                tone={TONE}
                size="4xl"
                value={formatMinutes(totalMinutes)}
                unit="min"
                note={totalMinutes >= goalMinutes ? "Fully charged" : `${formatMinutes(remainingMinutes)} min left`}
                percent={percent}
              />

              {/* The plan card fades away once it is logged; it never re-enters with the page. */}
              <LayoutAnimationConfig skipEntering>
                {planned ? (
                  <Animated.View entering={riseIn} exiting={exit.fade} style={styles.planned}>
                    <CalendarDays size={sp(3.5)} color={alpha(TEAL.s300, 0.8)} strokeWidth={2} />
                    <View style={styles.plannedText}>
                      <T v="hudMicro" c={alpha(TEAL.s200, 0.7)}>
                        Planned
                      </T>
                      <T v="xs" w="semibold" tabular>
                        {planned.minutes} min cardio
                      </T>
                    </View>
                    {isFuturePlanDay(activeDate) ? null : (
                      <Press
                        onPress={() => void completePlanned()}
                        disabled={busy}
                        feedback="medium"
                        hitSlop={6}
                        style={styles.plannedButton}
                      >
                        <Check size={sp(3.5)} color={TEAL.s950} strokeWidth={2.2} />
                        <T size={px(11)} w="semibold" c={TEAL.s950}>
                          Log it
                        </T>
                      </Press>
                    )}
                  </Animated.View>
                ) : null}
              </LayoutAnimationConfig>

              <Animated.View layout={layout.smooth}>
                <GoalRow
                  tone={TONE}
                  goalText={`${formatMinutes(goalMinutes)} min`}
                  unit="MIN"
                  initial={formatMinutes(goalMinutes)}
                  keyboardType="number-pad"
                  isValid={(value) => value >= 1 && value <= 600}
                  onSave={async (value) => {
                    const ok = await cardio.saveGoal(value)
                    if (ok) haptic("success")
                    return ok
                  }}
                  inputLabel="Daily cardio goal in minutes"
                  saveLabel="Save daily cardio goal"
                />
              </Animated.View>
            </View>

            {/* Logging and "Log another session" give way to each other in place. */}
            <Crossfade swapKey={showControls}>
              {showControls ? (
                <View style={styles.page}>
                  <View style={styles.controls}>
                    <View style={styles.activities} accessibilityRole="radiogroup" accessibilityLabel="Cardio activity">
                      {CARDIO_ACTIVITIES.map((option) => (
                        <ActivityChoice
                          key={option}
                          label={CARDIO_ACTIVITY_LABELS[option]}
                          on={activity === option}
                          onPress={() => setActivity(option)}
                        />
                      ))}
                    </View>

                    <View style={styles.quick}>
                      {QUICK_MINUTES.map((amount) => (
                        <Press
                          key={amount}
                          onPress={() => void add(amount)}
                          disabled={busy}
                          feedback="medium"
                          pressedScale={0.96}
                          accessibilityLabel={`Log ${amount} minutes of ${CARDIO_ACTIVITY_LABELS[activity]}`}
                          style={styles.quickButton}
                        >
                          <T v="sm" w="semibold" c={TONE.s50} tabular>
                            +{amount} min
                          </T>
                        </Press>
                      ))}
                    </View>
                  </View>

                  <View style={styles.customRow}>
                    <AmountInput
                      tone={TONE}
                      unit="MIN"
                      value={customMinutes}
                      onChangeText={setCustomMinutes}
                      placeholder="Custom min"
                      keyboardType="number-pad"
                      onSubmitEditing={() => {
                        if (validCustom) void add(custom)
                      }}
                      accessibilityLabel="Custom cardio duration in minutes"
                    />
                    <SquareSubmit
                      icon={Plus}
                      tone={TONE}
                      onPress={() => void add(custom)}
                      disabled={!validCustom || busy}
                      label="Log custom cardio duration"
                    />
                  </View>
                  {hasLoggedCardio ? (
                    <Press onPress={() => setLoggingMore(false)} pressedOpacity={0.7} hitSlop={12} style={styles.center}>
                      <T size={px(11)} c={alpha(TONE.s100, 0.55)}>
                        Done logging
                      </T>
                    </Press>
                  ) : null}
                </View>
              ) : (
                <Press onPress={() => setLoggingMore(true)} hitSlop={{ top: 4, bottom: 4 }} style={styles.another}>
                  <T size={px(11)} w="medium" c={alpha(TONE.s100, 0.65)}>
                    Log another session
                  </T>
                </Press>
              )}
            </Crossfade>

            {cardio.error ? <SheetError>{cardio.error}</SheetError> : null}

            {/* A session logged or deleted rises in or fades out; the rows around it glide. */}
            <Animated.View layout={layout.smooth} style={styles.list}>
              <LayoutAnimationConfig skipEntering>
                {sessions.length === 0 ? (
                  <Animated.View key="empty" entering={enter.fade} exiting={exit.fade}>
                    <T v="xs" c={mutedFg(0.55)} style={styles.empty}>
                      No cardio yet — rides and runs land here automatically once Google Health syncs.
                    </T>
                  </Animated.View>
                ) : (
                  sessions.map((session) => {
                    const bpm = cardioSessionAverageBpm(session)
                    const name = session.displayName || cardioActivityLabel(session.activityType)
                    return (
                      <Animated.View
                        key={session.id}
                        entering={rowIn}
                        exiting={exit.row}
                        layout={layout.smooth}
                        style={styles.session}
                      >
                        <Press
                          onPress={() => setSelectedId(session.id)}
                          accessibilityLabel={`${name}, ${formatSessionTime(session.startTime)}, ${formatMinutes(session.minutes)} minutes${bpm != null ? `, average heart rate ${bpm} bpm` : ""}${session.source ? ", synced" : ""}. Open heart rate`}
                          pressedOpacity={0.75}
                          hitSlop={{ top: 6, bottom: 6 }}
                          style={styles.sessionMain}
                        >
                          <Zap size={sp(3.5)} color={alpha(TONE.s300, 0.6)} strokeWidth={2} />
                          <T v="xs" numberOfLines={1} style={styles.sessionName}>
                            {name}
                          </T>
                          <T size={px(10)} c={mutedFg(0.7)} tabular>
                            {formatSessionTime(session.startTime)}
                          </T>
                          <T v="xs" w="semibold" c={alpha(TONE.s100, 0.85)} tabular>
                            {formatMinutes(session.minutes)}m
                          </T>
                          {bpm != null ? (
                            <View style={styles.bpm}>
                              <HeartPulse size={sp(3)} color={alpha(ROSE.s300, 0.8)} strokeWidth={2} />
                              <T size={px(10)} w="semibold" c={alpha(ROSE.s200, 0.8)} tabular>
                                {bpm}
                              </T>
                            </View>
                          ) : null}
                          {session.source ? (
                            <T v="hudMicro" c={alpha(TONE.s200, 0.5)}>
                              Synced
                            </T>
                          ) : null}
                          <ChevronRight size={sp(3.5)} color={alpha(TONE.s200, 0.6)} strokeWidth={2} />
                        </Press>
                        <RemoveEntryButton
                          what={`${name}, ${formatMinutes(session.minutes)} minutes at ${formatSessionTime(session.startTime)}`}
                          onRemove={() => cardio.removeSession(session.id)}
                          style={styles.remove}
                        />
                      </Animated.View>
                    )
                  })
                )}
              </LayoutAnimationConfig>
            </Animated.View>
          </View>
        )}
      </Crossfade>
    </Sheet>
  )
}

/** One activity in the radio row: its highlight and its label fade between states (`transition-colors`). */
function ActivityChoice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const shown = useToggle(on, colorFade)
  const textStyle = useAnimatedStyle(() => ({
    color: interpolateColor(shown.value, [0, 1], [colors.mutedForeground, TONE.s50]),
  }))
  return (
    <Press
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      hitSlop={{ top: 3, bottom: 3 }}
      style={styles.activity}
    >
      <OnLayer on={on} style={styles.activityOn} />
      <AnimatedT size={px(10)} w="medium" style={[styles.activityText, textStyle]}>
        {label}
      </AnimatedT>
    </Press>
  )
}

const styles = StyleSheet.create({
  page: { gap: sp(4) },
  back: { flexDirection: "row", alignItems: "center", gap: sp(1.5), alignSelf: "flex-start", paddingVertical: sp(1) },
  hero: {
    minHeight: rem(17),
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: rem(1.75),
    borderWidth: 1,
    borderColor: alpha(TONE.s200, 0.1),
    backgroundColor: alpha(TONE.s950, 0.2),
  },
  block: { gap: sp(3) },
  planned: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: alpha(TEAL.s300, 0.16),
    backgroundColor: alpha(TEAL.s300, 0.05),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
  },
  plannedText: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "baseline", gap: sp(1.5) },
  plannedButton: {
    height: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    borderRadius: rem(0.5),
    backgroundColor: alpha(TEAL.s300, 0.9),
    paddingHorizontal: sp(2.5),
  },
  controls: { gap: sp(2) },
  activities: { flexDirection: "row", flexWrap: "wrap", gap: sp(1.5) },
  activity: {
    flexBasis: "22%",
    flexGrow: 1,
    minHeight: sp(9),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: rem(0.5),
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: white(0.02),
    paddingHorizontal: sp(1),
    paddingVertical: sp(1.5),
  },
  activityOn: {
    borderRadius: rem(0.5),
    borderWidth: 1,
    borderColor: alpha(TONE.s300, 0.3),
    backgroundColor: alpha(TONE.s400, 0.12),
  },
  activityText: { textAlign: "center", lineHeight: px(10) * 1.25 },
  quick: { flexDirection: "row", gap: sp(2) },
  quickButton: {
    flex: 1,
    height: sp(12),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: alpha(TONE.s200, 0.12),
    backgroundColor: alpha(TONE.s400, 0.04),
  },
  customRow: { flexDirection: "row", gap: sp(2) },
  center: { alignItems: "center" },
  another: {
    alignItems: "center",
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: alpha(TONE.s200, 0.15),
    paddingVertical: sp(2),
  },
  list: { borderTopWidth: 1, borderTopColor: white(0.06), paddingTop: sp(3), gap: sp(1.5) },
  empty: { textAlign: "center" },
  session: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    borderRadius: rem(0.5),
    borderWidth: 1,
    borderColor: white(0.05),
    backgroundColor: white(0.02),
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(1.5),
  },
  sessionMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(2), paddingVertical: sp(1) },
  sessionName: { flex: 1, minWidth: 0 },
  bpm: { flexDirection: "row", alignItems: "center", gap: sp(0.5) },
  // The control is taller than the row's text (`size-8`); the row's padding already frames it.
  remove: { marginVertical: -sp(1), marginRight: -sp(1.5) },
})
