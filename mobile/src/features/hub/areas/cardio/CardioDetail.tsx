/**
 * Cardio, grown out of its feed section: the week against the daily goal and
 * what kind of sessions it was made of, then (More) time in each heart-rate
 * zone, every session typed, and the activity mix. Port of `CardioDetail` and
 * `cardioHasMore` in HubWaterCardioDetails.tsx.
 *
 * A session logged by accident is removed from its row in the full view (the
 * bin, then "Remove"): the row folds away, then the area reloads. Unlike the
 * web, the rows name the day against the real today, so a past day's
 * sessions are never labelled "Today".
 */
import { format } from "date-fns"
import { CalendarCheck, CalendarClock, Flame, HeartPulse, Route } from "lucide-react-native"
import { StyleSheet, View } from "react-native"
import Animated, { LayoutAnimationConfig } from "react-native-reanimated"

import { cardioActivityLabel, cardioSessionAverageBpm } from "@/lib/cardio"
import { CARDIO_INTENSITY, type CardioIntensityKey } from "@/lib/cardio-intensity"
import { shiftDayKey, type CardioSummary } from "@/lib/cardio-summary"
import { parseLocalDate } from "@/lib/utils"

import type { CardioSession } from "~/features/hub/areas/cardio/data"
import { rowIn } from "~/features/hub/areas/water/motion"
import { AMBER_200, AMBER_300, CARDIO_TONE, ROSE, SLATE_400 } from "~/features/hub/areas/water/palette"
import { WeekBars } from "~/features/hub/areas/water/WeekBars"
import { FeedDetailCard, FeedMore, type FeedMoreState } from "~/features/hub/feed/Feed"
import { DetailHeading, GrowX, Rise, StatChip, Strong } from "~/features/hub/feed/marks"
import { RemoveEntryButton, useRemovedIds } from "~/features/hub/RemoveEntryButton"
import { alpha, colors, fg, mutedFg, px, rem, sp, wash, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { enter, exit, layout } from "~/ui/motion"
import { T } from "~/ui/Text"

const CARDIO_COLOR = CARDIO_TONE.color
const METERS_PER_MILE = 1609.344

const ACTIVITY_COLOR: Record<string, string> = {
  cycling: "#facc15",
  running: "#fb923c",
  stair_stepper: "#a78bfa",
  elliptical: "#34d399",
  rowing: "#38bdf8",
  swimming: "#22d3ee",
  hiit: "#f87171",
  cardio: SLATE_400,
}
const activityColor = (activity: string) => ACTIVITY_COLOR[activity] ?? SLATE_400

const minutesText = (value: number) => String(Math.round(value))
const miles = (meters: number) => (meters / METERS_PER_MILE).toFixed(meters >= METERS_PER_MILE * 10 ? 0 : 1)
/** "12:05p", as the web's `clock`. */
const clock = (iso: string) => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? "" : format(date, "h:mmaaaaa")
}

/** Which session type time in each zone points to, shown beside the zone. */
const ZONE_POINTS_TO: Record<string, CardioIntensityKey> = {
  LIGHT: "recovery",
  MODERATE: "liss",
  VIGOROUS: "tempo",
  PEAK: "hiit",
}

const dayName = (dayKey: string, today: string) => {
  if (dayKey === today) return "Today"
  if (dayKey === shiftDayKey(today, -1)) return "Yesterday"
  return format(parseLocalDate(dayKey), "EEE")
}

function sessionFacts(row: { minutes: number; distanceMeters: number | null; bpm: number | null; calories: number | null }) {
  return [
    `${minutesText(row.minutes)} min`,
    row.distanceMeters != null && row.distanceMeters > 0 ? `${miles(row.distanceMeters)} mi` : null,
    row.bpm != null ? `${row.bpm} bpm` : null,
    row.calories != null && row.calories > 0 ? `${Math.round(row.calories)} cal` : null,
  ]
    .filter(Boolean)
    .join(" · ")
}

/**
 * Whether cardio has a full view to show (zones, sessions or an activity mix);
 * the header only offers More when it does.
 */
export function cardioHasMore(sessions: CardioSession[], summary: CardioSummary | null, date: string): boolean {
  const week = summary?.week
  return (
    sessions.length > 0 ||
    (week?.sessionList ?? []).some((session) => session.date !== date) ||
    (week?.byActivity ?? []).length > 0 ||
    (week?.zones ?? []).some((zone) => zone.minutes > 0)
  )
}

/** A session's type as a small coloured tag: LISS, Tempo, HIIT, … */
function IntensityTag({ intensity }: { intensity: CardioIntensityKey }) {
  const { label, color } = CARDIO_INTENSITY[intensity]
  return (
    <View style={[styles.tag, { borderColor: wash(color, 35), backgroundColor: wash(color, 12) }]}>
      <T size={px(10)} w="bold" c={color} style={styles.tagText}>
        {label}
      </T>
    </View>
  )
}

/** The share of time spent in each zone, as a horizontal strip of zone colours. */
function ZoneStrip({ zones, label }: { zones: Array<{ key: string; color: string; minutes: number }>; label: string }) {
  const total = zones.reduce((sum, zone) => sum + zone.minutes, 0)
  if (total <= 0) return null
  return (
    <GrowX style={[styles.strip, styles.zoneStrip]}>
      <View style={styles.stripRow} accessible accessibilityRole="image" accessibilityLabel={label}>
        {zones
          .filter((zone) => zone.minutes > 0)
          .map((zone) => (
            <View key={zone.key} style={{ flex: zone.minutes, backgroundColor: zone.color }} />
          ))}
      </View>
    </GrowX>
  )
}

export function CardioDetail({
  sessions,
  totalMinutes,
  goalMinutes,
  plannedText,
  summary,
  date,
  today,
  isToday,
  more,
  onRemoveSession,
}: {
  /** The viewed day's sessions, newest first. */
  sessions: CardioSession[]
  totalMinutes: number
  goalMinutes: number
  /** e.g. "30 min cardio" when the day has cardio planned but not logged. */
  plannedText: string | null
  /** The week's summary; null until loaded. */
  summary: CardioSummary | null
  date: string
  /** Today's tracking day: the rows say "Today" / "Yesterday" against it. */
  today: string
  isToday: boolean
  /** The full view, opened from the More toggle in the cardio header. */
  more: FeedMoreState
  /** Deletes a session logged by accident; resolves true once it is gone. */
  onRemoveSession?: (id: string) => Promise<boolean>
}) {
  // Removed sessions fold away at once; the reload that follows drops them for good.
  const { removed, markRemoved } = useRemovedIds()
  const week = summary?.week
  // The viewed day's bar follows the live total, so a new log moves it at once.
  const days = (week?.days ?? []).map((day) => ({
    date: day.date,
    value: day.date === date ? Math.max(day.minutes, totalMinutes) : day.minutes,
  }))
  const weekMinutes = days.reduce((sum, day) => sum + day.value, 0)
  const mix = week?.byActivity ?? []
  const types = week?.byIntensity ?? []
  const typedMinutes = types.reduce((sum, type) => sum + type.minutes, 0)
  const zoneRows = week?.zones ?? []
  const zoneMax = Math.max(...zoneRows.map((zone) => zone.minutes), 0)
  const zoneColor = new Map(zoneRows.map((zone) => [zone.key, zone.color]))

  // This week's sessions, newest first: the viewed day from the live list (so a new log shows at
  // once), the other days from the summary.
  const rows = [
    ...sessions.map((session) => ({
      id: session.id,
      day: date,
      startTime: session.startTime,
      name: session.displayName?.trim() || cardioActivityLabel(session.activityType),
      activityType: session.activityType,
      minutes: session.minutes,
      bpm: cardioSessionAverageBpm(session),
      calories: session.calories,
      distanceMeters: session.distanceMeters,
      intensity: session.intensity?.key ?? null,
      zones: (session.heartRate?.zones ?? []).map(({ key, color, minutes }) => ({ key, color, minutes })),
    })),
    ...(week?.sessionList ?? [])
      .filter((session) => session.date !== date)
      .map((session) => ({
        id: session.id,
        day: session.date,
        startTime: session.startTime,
        name: session.label,
        activityType: session.activityType,
        minutes: session.minutes,
        bpm: session.avgHeartRate,
        calories: session.calories,
        distanceMeters: session.distanceMeters,
        intensity: session.intensity,
        zones: Object.entries(session.zoneMinutes ?? {}).map(([key, minutes]) => ({
          key,
          color: zoneColor.get(key) ?? SLATE_400,
          minutes,
        })),
      })),
  ].slice(0, 6)
  const hasWeekChips =
    week != null &&
    (week.avgHeartRate != null || week.calories > 0 || week.distanceMeters > 0 || (summary?.streakDays ?? 0) > 1)
  const hasMore = cardioHasMore(sessions, summary, date)

  return (
    <>
      <FeedDetailCard accent={CARDIO_COLOR}>
        <DetailHeading title="This week">
          {days.length > 0 ? (
            <>
              <Strong>{minutesText(weekMinutes)}</Strong> min
            </>
          ) : null}
        </DetailHeading>

        {days.length > 0 ? (
          <WeekBars
            days={days}
            goal={goalMinutes}
            goalLabel={`${minutesText(goalMinutes)} min`}
            color={CARDIO_COLOR}
            deep={CARDIO_TONE.deep}
            formatValue={(value) => `${minutesText(value)}m`}
            describe={`Cardio minutes on each of the last ${days.length} days against a ${minutesText(goalMinutes)} minute goal`}
          />
        ) : (
          <View style={styles.skeleton} accessible accessibilityLabel="Loading cardio history" />
        )}

        {hasWeekChips && summary && week && (
          <View style={styles.chips}>
            {week.avgHeartRate != null && (
              <StatChip index={0} icon={HeartPulse} color={ROSE.s400} value={`${week.avgHeartRate} bpm`} label="avg" />
            )}
            {week.calories > 0 && (
              <StatChip index={1} icon={Flame} color="#fb923c" value={`${week.calories.toLocaleString()} cal`} label="burned" />
            )}
            {week.distanceMeters > 0 && (
              <StatChip index={2} icon={Route} color="#38bdf8" value={`${miles(week.distanceMeters)} mi`} label="covered" />
            )}
            {summary.streakDays > 1 && (
              <StatChip index={3} icon={CalendarCheck} color={CARDIO_COLOR} value={`${summary.streakDays} days`} label="in a row" />
            )}
          </View>
        )}

        {/* What kind of sessions the week was, each typed from its heart rate. */}
        {types.length > 0 && (
          <View style={styles.block}>
            <DetailHeading title="Session types">
              <Strong>{types.reduce((sum, type) => sum + type.sessions, 0)}</Strong> typed by heart rate
            </DetailHeading>
            <GrowX style={[styles.strip, styles.typeStrip]}>
              <View
                style={styles.stripRow}
                accessible
                accessibilityRole="image"
                accessibilityLabel={`Session types this week: ${types.map((type) => `${type.label} ${type.sessions} sessions, ${minutesText(type.minutes)} minutes`).join("; ")}`}
              >
                {types.map((type) => (
                  <View key={type.key} style={{ flex: typedMinutes > 0 ? type.minutes : 0, backgroundColor: type.color }} />
                ))}
              </View>
            </GrowX>
            <View style={styles.typeChips} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {types.map((type, index) => (
                <Rise key={type.key} index={index} step={0.06} span={0.24} style={styles.typeChip}>
                  <IntensityTag intensity={type.key} />
                  <T size={px(11)} w="semibold" tabular>
                    {type.sessions}×
                  </T>
                  <T size={px(11)} c={colors.mutedForeground} tabular>
                    {minutesText(type.minutes)}m
                  </T>
                </Rise>
              ))}
            </View>
          </View>
        )}
      </FeedDetailCard>

      {/* Third size: time in each zone, every session typed, and the activity mix. */}
      {hasMore && (
        <FeedMore open={more.open} accent={CARDIO_COLOR}>
          <FeedDetailCard accent={CARDIO_COLOR} style={styles.moreCard}>
            {/* Time in each heart-rate zone this week, with the person's bpm range for each. */}
            {zoneRows.length > 0 && zoneMax > 0 && (
              <View>
                <DetailHeading title="Heart-rate zones">
                  <Strong>{minutesText(zoneRows.reduce((sum, zone) => sum + zone.minutes, 0))}</Strong> min measured
                </DetailHeading>
                <View
                  style={styles.zones}
                  accessible
                  accessibilityRole="image"
                  accessibilityLabel={`Minutes in each heart-rate zone this week: ${zoneRows.map((zone) => `${zone.label} ${minutesText(zone.minutes)}`).join(", ")}`}
                >
                  {[...zoneRows].reverse().map((zone, index) => {
                    const pointsTo = CARDIO_INTENSITY[ZONE_POINTS_TO[zone.key] ?? "liss"]
                    return (
                      <View key={zone.key} style={styles.zoneRow}>
                        <View style={styles.zoneName}>
                          <View style={styles.zoneLabel}>
                            <View style={[styles.dot, { backgroundColor: zone.color }]} />
                            <T size={px(12)} w="medium" c={fg(0.9)} numberOfLines={1} style={styles.shrink}>
                              {zone.label}
                            </T>
                          </View>
                          <T size={px(10)} c={mutedFg(0.75)} tabular numberOfLines={1} style={styles.zoneRange}>
                            {zone.maxBpm == null
                              ? `${zone.minBpm}+`
                              : zone.minBpm <= 0
                                ? `<${zone.maxBpm + 1}`
                                : `${zone.minBpm}–${zone.maxBpm}`}{" "}
                            <T size={px(10)} w="semibold" c={pointsTo.color}>
                              {pointsTo.label}
                            </T>
                          </T>
                        </View>
                        <View style={styles.zoneTrack}>
                          {zone.minutes > 0 && (
                            <GrowX
                              index={index}
                              step={0.08}
                              span={0.24}
                              style={[
                                styles.zoneFill,
                                {
                                  width: `${Math.max((zone.minutes / zoneMax) * 100, 3)}%`,
                                  backgroundColor: zone.color,
                                },
                              ]}
                            />
                          )}
                        </View>
                        <T size={px(11)} w="semibold" c={fg(0.9)} tabular style={styles.zoneMinutes}>
                          {minutesText(zone.minutes)}m
                        </T>
                      </View>
                    )
                  })}
                </View>
              </View>
            )}

            {/* Each session this week with its type, and its zones when a wearable recorded them. */}
            {(rows.length > 0 || plannedText) && (
              <View>
                <DetailHeading title="Sessions">
                  {rows.length > 0 ? (
                    <>
                      <Strong>{week?.sessions ?? rows.length}</Strong> this week
                    </>
                  ) : null}
                </DetailHeading>
                {/* Phone-only: a session logged from the sheet rises in (and a planned one gives way to it). */}
                <LayoutAnimationConfig skipEntering>
                  {plannedText && sessions.length === 0 && (
                    <Animated.View entering={enter.fade} exiting={exit.fade} style={styles.planned}>
                      <CalendarClock size={sp(3.5)} color={alpha(AMBER_200, 0.8)} strokeWidth={2} />
                      <T size={px(12)} w="medium" c={fg(0.9)} numberOfLines={1} style={styles.plannedText}>
                        {plannedText}
                      </T>
                      <View style={styles.plannedBadge}>
                        <T size={px(10)} w="semibold" c={AMBER_200}>
                          {isToday ? "Planned today" : "Planned"}
                        </T>
                      </View>
                    </Animated.View>
                  )}
                  {rows.length > 0 && (
                    <View style={styles.sessions}>
                      {rows.map((row, index) => {
                        const when = dayName(row.day, today)
                        return (
                          <Animated.View key={row.id} entering={rowIn} exiting={exit.row} layout={layout.smooth}>
                            {/* The gap below each row folds with it, so a removed row leaves no space behind. */}
                            <Collapse open={!removed.has(row.id)}>
                              <View style={styles.sessionSlot}>
                                <Rise index={index} step={0.08} span={0.4} style={styles.session}>
                                  <View style={styles.sessionBody}>
                                    {/* Name and type keep their full width; the day drops to its own line when it would squeeze them. */}
                                    <View style={styles.sessionTop}>
                                      <View style={styles.sessionName}>
                                        <View style={[styles.activityDot, { backgroundColor: activityColor(row.activityType) }]} />
                                        <T size={px(13)} w="medium" c={fg(0.92)} numberOfLines={1} style={styles.shrink}>
                                          {row.name}
                                        </T>
                                        {row.intensity && <IntensityTag intensity={row.intensity} />}
                                      </View>
                                      <T size={px(10)} c={mutedFg(0.7)} tabular>
                                        {when}
                                        {row.startTime ? ` · ${clock(row.startTime)}` : ""}
                                      </T>
                                    </View>
                                    <T size={px(11)} c={colors.mutedForeground} tabular numberOfLines={1} style={styles.sessionFacts}>
                                      {sessionFacts(row)}
                                    </T>
                                    <ZoneStrip
                                      zones={row.zones}
                                      label={`Heart-rate zones: ${row.zones
                                        .filter((zone) => zone.minutes > 0)
                                        .map((zone) => `${zone.key.toLowerCase()} ${Math.round(zone.minutes)} minutes`)
                                        .join(", ")}`}
                                    />
                                  </View>
                                  {onRemoveSession ? (
                                    <RemoveEntryButton
                                      what={`${row.name}, ${minutesText(row.minutes)} minutes, ${when}`}
                                      onRemove={async () => {
                                        const ok = await onRemoveSession(row.id)
                                        if (ok) markRemoved(row.id)
                                        return ok
                                      }}
                                      style={styles.sessionRemove}
                                    />
                                  ) : null}
                                </Rise>
                              </View>
                            </Collapse>
                          </Animated.View>
                        )
                      })}
                    </View>
                  )}
                </LayoutAnimationConfig>
              </View>
            )}

            {/* What kind of cardio the week was made of. */}
            {mix.length > 0 && (
              <View>
                <DetailHeading title="Activities">
                  <Strong>{mix.length}</Strong> this week
                </DetailHeading>
                <GrowX style={[styles.strip, styles.mixStrip]}>
                  <View
                    style={styles.stripRow}
                    accessible
                    accessibilityRole="image"
                    accessibilityLabel={`Cardio by activity this week: ${mix.map((entry) => `${entry.label} ${Math.round(entry.share * 100)} percent`).join(", ")}`}
                  >
                    {mix.map((entry) => (
                      <View key={entry.activity} style={{ flex: entry.share, backgroundColor: activityColor(entry.activity) }} />
                    ))}
                  </View>
                </GrowX>
                <View style={styles.legend} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  {mix.slice(0, 4).map((entry) => (
                    <View key={entry.activity} style={styles.legendItem}>
                      <View style={[styles.dot, { backgroundColor: activityColor(entry.activity) }]} />
                      <T size={px(11)} c={colors.mutedForeground}>
                        {entry.label}{" "}
                        <T size={px(11)} w="semibold" tabular>
                          {Math.round(entry.share * 100)}%
                        </T>
                      </T>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </FeedDetailCard>
        </FeedMore>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  skeleton: { marginTop: sp(4), height: sp(24), borderRadius: rem(0.875), backgroundColor: white(0.05) },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: sp(1.5), marginTop: sp(3.5) },
  block: { marginTop: sp(4) },
  strip: { borderRadius: 9999, backgroundColor: white(0.06), overflow: "hidden" },
  stripRow: { flex: 1, flexDirection: "row", gap: 1 },
  typeStrip: { height: sp(2.5), marginTop: sp(2.5) },
  mixStrip: { height: sp(2), marginTop: sp(2.5) },
  zoneStrip: { height: sp(1.5), marginTop: sp(2) },
  typeChips: { flexDirection: "row", flexWrap: "wrap", gap: sp(1.5), marginTop: sp(2) },
  typeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: "rgba(0, 0, 0, 0.15)",
    paddingVertical: sp(0.5),
    paddingLeft: sp(1),
    paddingRight: sp(2.5),
  },
  tag: { borderRadius: 9999, borderWidth: 1, paddingHorizontal: sp(1.5), paddingVertical: 1 },
  tagText: { letterSpacing: px(10) * 0.025 },
  moreCard: { gap: sp(4) },
  zones: { marginTop: sp(2.5), gap: sp(2) },
  zoneRow: { flexDirection: "row", alignItems: "center", gap: sp(2.5) },
  zoneName: { width: rem(6.25), minWidth: 0 },
  zoneLabel: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  zoneRange: { marginTop: sp(0.5), paddingLeft: sp(3.5) },
  zoneTrack: { flex: 1, height: sp(2), borderRadius: 9999, backgroundColor: white(0.06), overflow: "hidden" },
  zoneFill: { height: "100%", borderRadius: 9999 },
  zoneMinutes: { width: rem(2.25), textAlign: "right" },
  dot: { width: sp(2), height: sp(2), borderRadius: 9999 },
  shrink: { flexShrink: 1 },
  planned: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    marginTop: sp(2),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.1),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
  },
  plannedText: { flex: 1, minWidth: 0 },
  plannedBadge: {
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: alpha(AMBER_300, 0.25),
    backgroundColor: alpha(AMBER_300, 0.1),
    paddingHorizontal: sp(2),
    paddingVertical: sp(0.5),
  },
  sessions: { marginTop: sp(2), marginBottom: -sp(1.5) },
  sessionSlot: { paddingBottom: sp(1.5) },
  session: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: sp(1),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: "rgba(0, 0, 0, 0.15)",
    paddingLeft: sp(3),
    paddingRight: sp(1.5),
    paddingVertical: sp(2),
  },
  sessionBody: { flex: 1, minWidth: 0 },
  sessionRemove: { marginTop: -sp(1) },
  sessionTop: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: sp(2),
  },
  sessionName: { flexDirection: "row", alignItems: "center", gap: sp(1.5), maxWidth: "100%" },
  activityDot: { width: sp(1.5), height: sp(1.5), borderRadius: 9999 },
  sessionFacts: { marginTop: sp(0.5) },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: sp(3), rowGap: sp(1), marginTop: sp(2) },
  legendItem: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
})
