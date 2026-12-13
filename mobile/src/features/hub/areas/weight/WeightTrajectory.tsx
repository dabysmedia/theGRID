/**
 * Where the weight is heading: the rate of change over four windows, the
 * projected arrival at the goal, and the energy balance the scale and the food
 * log agree on. Port of src/components/weight/WeightTrajectoryPanel.tsx.
 */
import { LinearGradient } from "expo-linear-gradient"
import { Activity } from "lucide-react-native"
import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"

import { RATE_WINDOWS, type WeightAnalytics, type WeightRate } from "@/lib/weight-projection"

import { WEIGHT_CHART_COLOR } from "~/features/hub/areas/weight/data"
import { formatSignedLb, formatYmd } from "~/features/hub/areas/weight/format"
import { accents, alpha, colors, fg, mutedFg, px, rem, sp, ui, white } from "~/theme"
import { T } from "~/ui/Text"

const TEAL_100 = "#ccfbf1"
const TEAL_300 = "#5eead4"

const CONFIDENCE_LABEL = {
  high: "High confidence",
  medium: "Fair confidence",
  low: "Rough estimate",
} as const

type Tone = "positive" | "negative" | "neutral"

function formatKcal(kcal: number): string {
  return Math.round(kcal).toLocaleString("en-US")
}

function formatDuration(days: number): string {
  if (days <= 0) return "already there"
  if (days < 14) return `${days} day${days === 1 ? "" : "s"}`
  const weeks = days / 7
  if (weeks < 12) return `${weeks.toFixed(weeks < 10 ? 1 : 0)} weeks`
  const months = days / 30.44
  return `${months.toFixed(months < 10 ? 1 : 0)} months`
}

function toneForRate(lbPerWeek: number): Tone {
  if (lbPerWeek <= -0.15) return "positive"
  if (lbPerWeek >= 0.15) return "negative"
  return "neutral"
}

function toneColor(tone: Tone): string {
  if (tone === "positive") return colors.positive
  if (tone === "negative") return colors.negative
  return colors.mutedForeground
}

function goalProgress(start: number | null | undefined, current: number | null, target: number | null): number | null {
  if (start == null || current == null || target == null) return null
  const total = start - target
  if (Math.abs(total) < 0.05) return 100
  return Math.min(100, Math.max(0, ((start - current) / total) * 100))
}

function Hairline() {
  return (
    <LinearGradient
      colors={[white(0), white(0.1), white(0)]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={styles.hairline}
      pointerEvents="none"
    />
  )
}

function Section({ eyebrow, children, trailing }: { eyebrow: string; children: ReactNode; trailing?: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <T v="hudSubsection" accessibilityRole="header">
          {eyebrow}
        </T>
        {trailing}
      </View>
      {children}
    </View>
  )
}

function Body({ children, size = 13, opacity = 0.75 }: { children: ReactNode; size?: number; opacity?: number }) {
  return (
    <T size={px(size)} c={mutedFg(opacity)} style={{ lineHeight: px(size) * 1.625 }}>
      {children}
    </T>
  )
}

function RateCard({
  rates,
  primary,
  unit,
}: {
  rates: Record<string, WeightRate | null>
  primary: WeightRate | null
  unit: string
}) {
  return (
    <Section eyebrow="Rate of change" trailing={<T v="hudMicro">{unit}/week</T>}>
      {primary ? (
        <>
          <View style={styles.rates}>
            {RATE_WINDOWS.map((window) => {
              const rate = rates[String(window)] ?? null
              const active = primary.windowDays === window
              return (
                <View
                  key={window}
                  style={styles.rate}
                  accessible
                  accessibilityLabel={`${window} days: ${rate == null ? "no rate" : `${formatSignedLb(rate.lbPerWeek)} ${unit} per week`}${active ? ", the window the projection follows" : ""}`}
                >
                  <T size={px(10)} w="medium" c={active ? alpha(TEAL_100, 0.8) : mutedFg(0.45)} style={styles.caps}>
                    {window}D
                  </T>
                  <T
                    v="lg"
                    w="bold"
                    c={rate == null ? mutedFg(0.35) : toneColor(toneForRate(rate.lbPerWeek))}
                    tabular
                    numberOfLines={1}
                    style={styles.rateValue}
                  >
                    {rate == null ? "—" : formatSignedLb(rate.lbPerWeek)}
                  </T>
                  <View style={[styles.rateMark, active && { backgroundColor: alpha(TEAL_300, 0.8) }]} />
                </View>
              )
            })}
          </View>
          <Body size={ui(12)} opacity={0.65}>
            Fit through {primary.samples} weigh-ins
            {primary.spanDays > 0 ? ` over ${primary.spanDays} days` : ""}. The highlighted window is what the projection
            follows.
          </Body>
        </>
      ) : (
        <Body opacity={0.7}>Three weigh-ins spread across a few days will unlock a rate.</Body>
      )}
    </Section>
  )
}

const BLOCKED_COPY: Record<string, string> = {
  "no-target": "Set a goal weight and this turns into an arrival date.",
  flat: "The trend is flat, so there isn’t an arrival date yet.",
  "wrong-direction": "The trend is moving away from the goal, so there isn’t an arrival date.",
  "too-far": "At this pace the goal is more than two years out.",
}

function ProjectionCard({
  analytics,
  unit,
  startValue,
}: {
  analytics: WeightAnalytics
  unit: string
  startValue?: number | null
}) {
  const projection = analytics.projection
  const reachable = projection?.reachable && projection.etaDate != null && projection.daysToTarget != null
  const progress = goalProgress(startValue, analytics.trendWeight, projection?.targetLb ?? null)

  return (
    <Section eyebrow="Projection">
      {reachable && projection && projection.etaDate != null && projection.daysToTarget != null ? (
        <>
          <View style={styles.arrival}>
            <View style={styles.arrivalText}>
              <T v="hudMicro">Arrival</T>
              <T size={rem(1.65)} c={WEIGHT_CHART_COLOR} numberOfLines={1} style={styles.arrivalDate}>
                {formatYmd(projection.etaDate, "MMM d, yyyy")}
              </T>
              <T size={px(13)} c={mutedFg(0.75)} style={styles.arrivalNote}>
                {formatDuration(projection.daysToTarget)} · holding{" "}
                <T size={px(13)} c={fg(0.85)} tabular>
                  {formatSignedLb(projection.lbPerWeek)} {unit}/week
                </T>
              </T>
            </View>
            <View style={styles.toGo}>
              <T v="hudMicro">To go</T>
              <T v="3xl" tabular style={styles.toGoValue}>
                {Math.abs(projection.remainingLb ?? 0).toFixed(1)}
              </T>
              <T size={px(11)} c={mutedFg(0.6)} style={styles.toGoUnit}>
                {unit}
              </T>
            </View>
          </View>

          {progress != null && startValue != null && projection.targetLb != null && (
            <View
              style={styles.progress}
              accessible
              accessibilityLabel={`${Math.round(progress)}% of the way from ${startValue} ${unit} to ${projection.targetLb} ${unit}`}
            >
              <View style={styles.progressEnds}>
                <ProgressLabel>
                  {startValue} {unit}
                </ProgressLabel>
                <ProgressLabel>{Math.round(progress)}%</ProgressLabel>
                <ProgressLabel>
                  {projection.targetLb} {unit}
                </ProgressLabel>
              </View>
              <View style={styles.progressTrack}>
                <LinearGradient
                  colors={[alpha(WEIGHT_CHART_COLOR, 0.6), WEIGHT_CHART_COLOR]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[styles.progressFill, { width: `${progress}%` }]}
                />
              </View>
            </View>
          )}
        </>
      ) : (
        <View style={styles.blocked}>
          <Body>{BLOCKED_COPY[projection?.blockedReason ?? "no-target"] ?? "Not enough trend to project from yet."}</Body>
          {projection && projection.targetLb != null && projection.remainingLb != null && (
            <T size={px(13)} c={fg(0.8)} tabular>
              {Math.abs(projection.remainingLb).toFixed(1)} {unit} {projection.remainingLb >= 0 ? "above" : "below"} the{" "}
              {projection.targetLb} {unit} goal.
            </T>
          )}
        </View>
      )}
    </Section>
  )
}

function ProgressLabel({ children }: { children: ReactNode }) {
  return (
    <T size={px(10)} c={mutedFg(0.55)} tabular>
      {children}
    </T>
  )
}

function EnergyStat({ label, value, unit, color }: { label: string; value: string; unit: string; color: string }) {
  return (
    <View style={styles.energyStat} accessible accessibilityLabel={`${label}: ${value} ${unit}`}>
      <T size={px(10)} w="medium" c={mutedFg(0.6)} numberOfLines={1} style={styles.caps}>
        {label}
      </T>
      <T size={rem(1.35)} w="bold" c={color} tabular numberOfLines={1} style={styles.energyValue}>
        {value}
      </T>
      <T size={px(11)} c={mutedFg(0.55)} style={styles.energyUnit}>
        {unit}
      </T>
    </View>
  )
}

function EnergyCard({ analytics, unit }: { analytics: WeightAnalytics; unit: string }) {
  const energy = analytics.energy
  const coverage = analytics.coverage

  if (!energy) {
    return (
      <Section eyebrow="Energy balance">
        <Body>
          Expenditure comes from what you ate against what the scale did. It needs about two weeks of fully logged days in
          the last month, plus a weight trend.
        </Body>
        <T size={px(12)} c={mutedFg(0.55)} tabular>
          {coverage.completeDays} full day{coverage.completeDays === 1 ? "" : "s"} · {coverage.partialDays} partial ·{" "}
          {coverage.untrackedDays} untracked
        </T>
      </Section>
    )
  }

  const deficit = energy.currentDeficitKcal
  const inDeficit = deficit != null && deficit > 0
  const activity = energy.activity
  const ignored = energy.partialDaysIgnored + energy.untrackedDaysIgnored

  return (
    <Section eyebrow="Energy balance" trailing={<T v="hudMicro">{CONFIDENCE_LABEL[energy.confidence]}</T>}>
      <View style={styles.energyStats}>
        <EnergyStat label="Burn" value={formatKcal(energy.expenditureNowKcal)} unit="cal/day" color={accents.calories} />
        <EnergyStat
          label="Eating"
          value={energy.recentIntakeKcal != null ? formatKcal(energy.recentIntakeKcal) : "—"}
          unit="cal/day"
          color={colors.foreground}
        />
        <EnergyStat
          label={inDeficit ? "Deficit" : "Surplus"}
          value={deficit != null ? formatKcal(Math.abs(deficit)) : "—"}
          unit="cal/day"
          color={toneColor(deficit == null ? "neutral" : inDeficit ? "positive" : "negative")}
        />
      </View>

      <View style={styles.energyNotes}>
        <Body size={ui(12)} opacity={0.7}>
          {energy.completeDays} logged days averaged {formatKcal(energy.avgIntakeKcal)} cal against{" "}
          <T size={px(12)} c={fg(0.8)} tabular>
            {formatSignedLb(energy.weightChangeLb)} {unit}
          </T>{" "}
          on the scale.
          {ignored > 0
            ? ` ${energy.partialDaysIgnored} partial and ${energy.untrackedDaysIgnored} untracked days were left out.`
            : " Every day in the window was logged."}
        </Body>
        {energy.projectedLbPerWeek != null && (
          <Body size={ui(12)} opacity={0.7}>
            This week’s balance tracks to{" "}
            <T size={px(12)} w="semibold" c={fg(0.85)} tabular>
              {formatSignedLb(-energy.projectedLbPerWeek)} {unit}/week
            </T>
            .
          </Body>
        )}
        {activity && activity.avgSteps != null && (
          <View style={styles.activity}>
            <Activity size={sp(3)} color={accents.steps} strokeWidth={2} style={styles.activityIcon} />
            <View style={styles.activityText}>
              <Body size={ui(12)} opacity={0.7}>
                {activity.recentAvgSteps?.toLocaleString("en-US") ?? "—"} steps/day this week,{" "}
                {activity.avgSteps.toLocaleString("en-US")} across the window
                {activity.deltaKcal !== 0
                  ? ` · ${activity.deltaKcal > 0 ? "+" : "−"}${Math.abs(activity.deltaKcal)} cal/day`
                  : ""}
                .
              </Body>
            </View>
          </View>
        )}
      </View>
    </Section>
  )
}

export function WeightTrajectory({
  analytics,
  unit = "lbs",
  startValue = null,
}: {
  analytics: WeightAnalytics
  unit?: string
  /** Weight the goal was started from, for the progress track. */
  startValue?: number | null
}) {
  return (
    <View style={styles.panel}>
      <Hairline />
      <RateCard rates={analytics.rates} primary={analytics.primaryRate} unit={unit} />
      <Hairline />
      <ProjectionCard analytics={analytics} unit={unit} startValue={startValue} />
      <Hairline />
      <EnergyCard analytics={analytics} unit={unit} />
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { gap: sp(4) },
  hairline: { height: 1 },
  section: { gap: sp(3) },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(3) },
  caps: { textTransform: "uppercase", letterSpacing: px(10) * 0.14 },
  rates: { flexDirection: "row", gap: sp(1.5) },
  rate: { flex: 1, minWidth: 0, alignItems: "center" },
  rateValue: { marginTop: sp(1.5), lineHeight: rem(1.125) },
  rateMark: { marginTop: sp(2), width: sp(6), height: 1 },
  arrival: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: sp(4) },
  arrivalText: { flex: 1, minWidth: 0 },
  arrivalDate: { marginTop: sp(1), lineHeight: rem(1.65), letterSpacing: rem(1.65) * -0.025 },
  arrivalNote: { marginTop: sp(2), lineHeight: px(13) * 1.375 },
  toGo: { flexShrink: 0, alignItems: "flex-end" },
  toGoValue: { marginTop: sp(1), lineHeight: rem(1.875) },
  toGoUnit: { marginTop: sp(1) },
  progress: { gap: sp(1.5) },
  progressEnds: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  progressTrack: { height: sp(1.5), overflow: "hidden", borderRadius: 9999, backgroundColor: white(0.06) },
  progressFill: { height: "100%", borderRadius: 9999 },
  blocked: { gap: sp(2) },
  energyStats: { flexDirection: "row", gap: sp(2) },
  energyStat: { flex: 1, minWidth: 0 },
  energyValue: { marginTop: sp(1.5), lineHeight: rem(1.35) },
  energyUnit: { marginTop: sp(1) },
  energyNotes: { gap: sp(1.5) },
  activity: { flexDirection: "row", alignItems: "flex-start", gap: sp(1.5) },
  activityIcon: { marginTop: sp(1) },
  activityText: { flex: 1, minWidth: 0 },
})
