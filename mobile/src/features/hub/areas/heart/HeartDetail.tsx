/**
 * The heart area's detail card: the day's heart rate drawn from the start of
 * the tracking day with its peak and low named where they happened, then
 * resting heart rate and HRV side by side, each against the person's own
 * usual. Tapping a tile grows its full-size chart under the pair. Port of
 * `HeartDetail` in HubFeedDetails.tsx.
 *
 * Native addition: drag across the day's heart rate (or rest a finger on it,
 * then drag) to read the bpm at a moment, over the finger, with a tick each
 * hour. It runs on the UI thread (ui/scrub).
 */
import { format } from "date-fns"
import { Activity, Heart } from "lucide-react-native"
import { useId, useState } from "react"
import { StyleSheet, View } from "react-native"
import { GestureDetector } from "react-native-gesture-handler"
import { useDerivedValue } from "react-native-reanimated"
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg"

import { compareToUsual } from "@/lib/hub-body-feed"

import { FeedDetailCard } from "~/features/hub/feed/Feed"
import { DetailHeading, Fade, hourLabel, Strong } from "~/features/hub/feed/marks"
import { parseDayKey } from "~/state/ActiveDate"
import { alpha, colors, mutedFg, px, rem, sp, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import {
  HideWhileScrubbing,
  ScrubDot,
  ScrubLine,
  ScrubReadout,
  useScrub,
  useScrubIndex,
  useScrubTicks,
} from "~/ui/scrub"
import { T } from "~/ui/Text"

import type { VitalsDay } from "./data"
import { FeedTrendChart } from "./FeedTrendChart"
import { DashedLine, HEART_COLOR, HRV_COLOR, lh, WipeX } from "./parts"
import { VitalTile } from "./VitalTile"

const HEART_BUCKETS = 96
const DAY_MS = 24 * 60 * 60 * 1000
const BUCKET_MS = DAY_MS / HEART_BUCKETS
const BUCKETS_PER_HOUR = HEART_BUCKETS / 24
const PLOT_HEIGHT = sp(24)
/** The plot's top margin, where the reading rides over the finger. */
const READOUT_ROOM = sp(5)
/** Room for "11:45a · 109 avg · 78–143". */
const READOUT_WIDTH = sp(50)
/** A 15-minute stretch whose readings spread this far reads out its range with its mean. */
const SPIKE_BPM = 8
const SCRUB_DOT = sp(2.5)
const DOT = sp(2)
const MARK_LINE = lh(px(10))
/** The peak and the low arrive after the line has been drawn. */
const MARK_STAGGER = { index: 1, step: 0.5, span: 0.5 }

type Metric = "resting" | "hrv"

export function HeartDetail({
  vitals,
  ready,
  hrvMs,
  restingHeartRate,
  date,
  startHour,
  isToday,
}: {
  vitals: VitalsDay | null
  /** False while the day's vitals are still loading. */
  ready: boolean
  /** Dashboard values, used until (or instead of) the vitals payload. */
  hrvMs: number | null
  restingHeartRate: number | null
  /** Viewed day, yyyy-MM-dd. */
  date: string
  /** Hour the tracking day starts (5 = 5am). */
  startHour: number
  isToday: boolean
}) {
  const gradientId = "heartday" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const [width, setWidth] = useState(0)
  const samples = vitals?.samples ?? []
  const dayStart = parseDayKey(date).getTime() + startHour * 60 * 60 * 1000

  // 15-minute buckets across the tracking day: mean for the line, max for the peak.
  const buckets = Array.from({ length: HEART_BUCKETS }, () => ({ sum: 0, count: 0, max: 0, min: Infinity }))
  for (const sample of samples) {
    const index = Math.floor(((new Date(sample.time).getTime() - dayStart) / DAY_MS) * HEART_BUCKETS)
    if (index < 0 || index >= HEART_BUCKETS || !Number.isFinite(sample.bpm) || sample.bpm <= 0) continue
    buckets[index].sum += sample.bpm
    buckets[index].count += 1
    buckets[index].max = Math.max(buckets[index].max, sample.bpm)
    buckets[index].min = Math.min(buckets[index].min, sample.bpm)
  }
  const filled = buckets
    .map((bucket, index) => ({ index, bpm: bucket.count ? bucket.sum / bucket.count : 0, max: bucket.max, min: bucket.min }))
    .filter((bucket) => bucket.bpm > 0)
  const sampled = filled.map((bucket) => bucket.bpm)
  const round = (value: number | null | undefined) =>
    value != null && Number.isFinite(value) ? Math.round(value) : null

  const resting = round(vitals?.restingHeartRate ?? restingHeartRate)
  const hrv = round(vitals?.hrvMs ?? hrvMs)
  const average = round(
    vitals?.hrAvg ?? (sampled.length ? sampled.reduce((sum, bpm) => sum + bpm, 0) / sampled.length : null),
  )
  // The day summary and the samples can disagree by a few beats: the spoken summary takes the true
  // extremes of both, while the marks on the chart name the readings they sit on, the ones a scrub reads.
  const extreme = (pick: (...values: number[]) => number, values: (number | null | undefined)[]) => {
    const known = values.filter((value): value is number => value != null && Number.isFinite(value) && value > 0)
    return known.length ? Math.round(pick(...known)) : null
  }
  const peak = extreme(Math.max, [vitals?.hrMax, ...filled.map((bucket) => bucket.max)])
  const lowest = extreme(Math.min, [vitals?.hrMin, ...filled.map((bucket) => bucket.min)])

  // What's normal for this person: the other days in the last two weeks.
  const usualDays = (vitals?.trend14 ?? [])
    .filter((day) => day.date !== date)
    .sort((a, b) => a.date.localeCompare(b.date))
  const hrvUsual = compareToUsual(hrv, usualDays.map((day) => day.hrvMs), { higherIsBetter: true, tolerance: 5 })
  const restingUsual = compareToUsual(resting, usualDays.map((day) => day.restingHeartRate), {
    higherIsBetter: false,
    tolerance: 2,
  })
  const trendDates = [...usualDays.map((day) => day.date), date]
  const restingSeries = [...usualDays.map((day) => day.restingHeartRate), resting]
  const hrvSeries = [...usualDays.map((day) => day.hrvMs), hrv]

  // A tapped tile grows its full-size chart under the pair; the last one shown
  // stays mounted while it closes, so it does not blank mid-collapse. Each
  // opening is a fresh chart, so it draws itself in again even when it is the
  // same one that was just closed.
  const [zoom, setZoom] = useState<Metric | null>(null)
  const [zoomShown, setZoomShown] = useState<Metric | null>(null)
  const [zoomSession, setZoomSession] = useState(0)
  const toggleZoom = (metric: Metric) => {
    if (zoom === metric) {
      setZoom(null)
      return
    }
    setZoom(metric)
    setZoomShown(metric)
    setZoomSession((session) => session + 1)
  }

  // Chart geometry. The day's low sits a fifth of the way up, which leaves room under it for its label.
  const ceiling = Math.max(...filled.map((bucket) => bucket.max), 0) + 10
  const base = Math.min(...filled.map((bucket) => bucket.min), resting ?? Infinity)
  const floor = (base - 0.2 * ceiling) / 0.8
  /** Share of the plot's width from its left, 0–1. */
  const xShare = (index: number) => (index + 0.5) / HEART_BUCKETS
  const x = (index: number) => xShare(index) * width
  const y = (bpm: number) => (1 - (bpm - floor) / Math.max(ceiling - floor, 1)) * PLOT_HEIGHT
  const peakBucket = filled.reduce<(typeof filled)[number] | null>(
    (best, bucket) => (best == null || bucket.max > best.max ? bucket : best),
    null,
  )
  const hasChart = filled.length > 1
  const lowBucket = filled.reduce<(typeof filled)[number] | null>(
    (best, bucket) => (best == null || bucket.min < best.min ? bucket : best),
    null,
  )
  // The line is each stretch's mean, except where the day's peak and low happened: there it reaches
  // the reading itself, so the marks sit on the line instead of floating off a short spike's mean.
  const plotted = (bucket: (typeof filled)[number]) =>
    bucket.index === peakBucket?.index ? bucket.max : bucket.index === lowBucket?.index ? bucket.min : bucket.bpm
  let line = ""
  let area = ""
  let runStart = -1
  filled.forEach((bucket, position) => {
    const previous = filled[position - 1]
    // A gap of more than 45 minutes (watch off) breaks the line instead of bridging it.
    const joined = previous != null && bucket.index - previous.index <= 3
    const point = `${x(bucket.index).toFixed(2)},${y(plotted(bucket)).toFixed(2)}`
    if (!joined) {
      if (previous) area += ` L${x(previous.index).toFixed(2)},${PLOT_HEIGHT} L${x(runStart).toFixed(2)},${PLOT_HEIGHT} Z`
      runStart = bucket.index
      line += ` M${point}`
      area += ` M${point}`
    } else {
      line += ` L${point}`
      area += ` L${point}`
    }
  })
  if (filled.length) {
    area += ` L${x(filled[filled.length - 1].index).toFixed(2)},${PLOT_HEIGHT} L${x(runStart).toFixed(2)},${PLOT_HEIGHT} Z`
  }
  /** A label beside a mark: to its right, or to its left when the mark is in the last quarter. */
  const beside = (index: number) =>
    xShare(index) > 0.75 ? { right: width - x(index) + sp(1.5) } : { left: x(index) + sp(1.5) }

  // Scrubbing the day: the 15-minute reading nearest the finger, read out over it. The line is each
  // stretch's mean, so a stretch with a short spike or dip (the day's peak and low, often) reads out
  // its range too: scrubbing to a mark shows the same number the mark does.
  const scrub = useScrub(0, width, { enabled: hasChart && width > 0 })
  const scrubXs = filled.map((bucket) => x(bucket.index))
  const scrubYs = filled.map((bucket) => y(plotted(bucket)))
  const scrubTexts = filled.map(
    (bucket) => {
      const time = format(new Date(dayStart + bucket.index * BUCKET_MS), "h:mmaaaaa")
      const mean = Math.round(bucket.bpm)
      const top = Math.round(bucket.max)
      const bottom = Math.round(bucket.min)
      return top - bottom >= SPIKE_BPM
        ? `${time}  ·  ${mean} avg  ·  ${bottom}–${top}`
        : `${time}  ·  ${Math.round(plotted(bucket))} bpm`
    },
  )
  const scrubHours = filled.map((bucket) => Math.floor(bucket.index / BUCKETS_PER_HOUR))
  const picked = useScrubIndex(scrub, scrubXs)
  const pickedHour = useDerivedValue(() => (picked.value < 0 ? -1 : (scrubHours[picked.value] ?? -1)))
  useScrubTicks(scrub, pickedHour)
  const scrubText = useDerivedValue(() => (picked.value < 0 ? "" : (scrubTexts[picked.value] ?? "")))

  return (
    <FeedDetailCard accent={HEART_COLOR}>
      <DetailHeading title={isToday ? "Heart rate today" : "Heart rate that day"}>
        {average != null ? (
          <>
            avg <Strong>{average}</Strong> bpm
          </>
        ) : null}
      </DetailHeading>

      {hasChart ? (
        <>
          <GestureDetector gesture={scrub.gesture} touchAction="pan-y" userSelect="none">
            <View
              style={styles.plot}
              onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Heart rate across the day from ${hourLabel(startHour)}: lowest ${lowest ?? "unknown"}, average ${average ?? "unknown"}, peak ${peak ?? "unknown"} beats per minute. Drag across to read a moment.`}
            >
              {width > 0 && (
                <>
                  <WipeX width={width}>
                    <Svg width={width} height={PLOT_HEIGHT}>
                      <Defs>
                        <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                          <Stop offset="0" stopColor={HEART_COLOR} stopOpacity={0.34} />
                          <Stop offset="1" stopColor={HEART_COLOR} stopOpacity={0} />
                        </LinearGradient>
                      </Defs>
                      <Path d={area} fill={`url(#${gradientId})`} />
                      <Path
                        d={line}
                        fill="none"
                        stroke={HEART_COLOR}
                        strokeWidth={1.75}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                  </WipeX>
                  {resting != null && resting > floor && (
                    <Fade style={[styles.restingLine, { top: y(resting) }]}>
                      <DashedLine color={white(0.35)} />
                      <View style={styles.restingTag}>
                        <T size={px(8)} w="semibold" c={colors.mutedForeground} style={styles.restingText}>
                          Resting {resting}
                        </T>
                      </View>
                    </Fade>
                  )}
                  {/* The day's two extremes, named where they happened; they make way for a finger's reading. */}
                  <HideWhileScrubbing scrub={scrub} style={styles.marks}>
                    {peakBucket && (
                      <Fade {...MARK_STAGGER} style={styles.marks}>
                        <View
                          style={[
                            styles.dot,
                            styles.peakDot,
                            { left: x(peakBucket.index) - DOT / 2, top: y(peakBucket.max) - DOT / 2 },
                          ]}
                        />
                        <T
                          size={px(10)}
                          w="semibold"
                          tabular
                          numberOfLines={1}
                          style={[styles.markLabel, { top: y(peakBucket.max) - sp(4) }, beside(peakBucket.index)]}
                        >
                          {Math.round(peakBucket.max)}{" "}
                          <T size={px(10)} w="medium" c={colors.mutedForeground}>
                            peak
                          </T>
                        </T>
                      </Fade>
                    )}
                    {lowBucket && lowBucket.index !== peakBucket?.index && (
                      <Fade {...MARK_STAGGER} style={styles.marks}>
                        <View
                          style={[
                            styles.dot,
                            styles.lowDot,
                            { left: x(lowBucket.index) - DOT / 2, top: y(lowBucket.min) - DOT / 2 },
                          ]}
                        />
                        <T
                          size={px(10)}
                          w="semibold"
                          tabular
                          numberOfLines={1}
                          style={[styles.markLabel, { top: y(lowBucket.min) + sp(1) }, beside(lowBucket.index)]}
                        >
                          {Math.round(lowBucket.min)}{" "}
                          <T size={px(10)} w="medium" c={colors.mutedForeground}>
                            low
                          </T>
                        </T>
                      </Fade>
                    )}
                  </HideWhileScrubbing>
                </>
              )}
              <ScrubLine scrub={scrub} color={alpha(HEART_COLOR, 0.6)} />
              <ScrubDot scrub={scrub} index={picked} xs={scrubXs} ys={scrubYs} size={SCRUB_DOT} style={styles.scrubDot} />
              <View pointerEvents="none" style={styles.readoutRoom}>
                <ScrubReadout
                  scrub={scrub}
                  text={scrubText}
                  width={READOUT_WIDTH}
                  right={width}
                  style={styles.readoutText}
                />
              </View>
            </View>
          </GestureDetector>
          <View style={styles.hours} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {[0, 6, 12, 18, 24].map((offset) => (
              <T key={offset} size={px(9)} c={mutedFg(0.6)} tabular style={styles.hour}>
                {hourLabel(startHour + offset)}
              </T>
            ))}
          </View>
        </>
      ) : (
        <View style={styles.empty}>
          <T size={px(11)} c={colors.mutedForeground} style={styles.emptyText}>
            {!ready
              ? "Loading heart rate…"
              : vitals?.hasConnection
                ? "No heart-rate samples synced for this day yet."
                : "Connect a wearable in Settings to see your heart rate through the day."}
          </T>
        </View>
      )}

      {/* The two overnight signals of recovery, side by side, each drawn against the person's own usual. */}
      <View style={styles.tiles}>
        <VitalTile
          index={0}
          label="Resting HR"
          icon={Heart}
          color={HEART_COLOR}
          value={resting}
          unit="bpm"
          comparison={restingUsual}
          series={restingSeries}
          dates={trendDates}
          chart="line"
          zoom={{ open: zoom === "resting", onToggle: () => toggleZoom("resting") }}
        />
        <VitalTile
          index={1}
          label="HRV"
          icon={Activity}
          color={HRV_COLOR}
          value={hrv}
          unit="ms"
          comparison={hrvUsual}
          series={hrvSeries}
          dates={trendDates}
          chart="bars"
          zoom={{ open: zoom === "hrv", onToggle: () => toggleZoom("hrv") }}
        />
      </View>
      <Collapse open={zoom != null}>
        <View style={styles.zoom}>
          {zoomShown === "resting" && (
            <FeedTrendChart
              key={`resting-${date}-${zoomSession}`}
              title="Resting heart rate"
              span={`Last ${trendDates.length} nights`}
              unit="bpm"
              color={HEART_COLOR}
              kind="line"
              points={trendDates.map((day, at) => ({ date: day, value: restingSeries[at] ?? null }))}
              usual={restingUsual}
              todayDate={isToday ? date : undefined}
              onClose={() => setZoom(null)}
            />
          )}
          {zoomShown === "hrv" && (
            <FeedTrendChart
              key={`hrv-${date}-${zoomSession}`}
              title="Heart rate variability"
              span={`Last ${trendDates.length} nights`}
              unit="ms"
              color={HRV_COLOR}
              kind="bars"
              points={trendDates.map((day, at) => ({ date: day, value: hrvSeries[at] ?? null }))}
              usual={hrvUsual}
              todayDate={isToday ? date : undefined}
              onClose={() => setZoom(null)}
            />
          )}
        </View>
      </Collapse>
    </FeedDetailCard>
  )
}

const styles = StyleSheet.create({
  plot: { height: PLOT_HEIGHT, marginTop: READOUT_ROOM },
  scrubDot: { backgroundColor: HEART_COLOR, borderWidth: 1.5, borderColor: "#14080c" },
  readoutRoom: { position: "absolute", left: 0, right: 0, top: -READOUT_ROOM, height: READOUT_ROOM },
  readoutText: { fontSize: px(12), color: HEART_COLOR },
  restingLine: { position: "absolute", left: 0, right: 0, height: 1 },
  restingTag: {
    position: "absolute",
    top: -sp(3.5),
    right: 0,
    borderRadius: rem(0.25),
    backgroundColor: alpha(colors.background, 0.8),
    paddingHorizontal: sp(1),
  },
  restingText: { lineHeight: lh(px(8)), letterSpacing: px(8) * 0.14, textTransform: "uppercase" },
  marks: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  dot: { position: "absolute", width: DOT, height: DOT, borderRadius: 9999 },
  peakDot: { backgroundColor: HEART_COLOR, boxShadow: `0 0 10px ${HEART_COLOR}` },
  lowDot: { backgroundColor: colors.background, borderWidth: 1.5, borderColor: HEART_COLOR },
  markLabel: { position: "absolute", lineHeight: MARK_LINE },
  hours: { flexDirection: "row", justifyContent: "space-between", marginTop: sp(1.5) },
  hour: { lineHeight: lh(px(9)) },
  empty: {
    marginTop: sp(3),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.1),
    paddingHorizontal: sp(3),
    paddingVertical: sp(4),
  },
  emptyText: { textAlign: "center", lineHeight: lh(px(11)) },
  tiles: { flexDirection: "row", gap: sp(2), marginTop: sp(4) },
  zoom: { paddingTop: sp(2) },
})
