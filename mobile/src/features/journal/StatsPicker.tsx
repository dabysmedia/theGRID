/**
 * "Attach day signals": opens in place, reads what was logged for the post's
 * day (run, calories, steps, weight, sleep, water, training, recovery,
 * readiness) and lets each be pinned to the post. Port of `StatsPicker` in
 * src/app/journal/page.tsx.
 */
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Gauge,
  MapPin,
  Moon,
  Scale,
  type LucideIcon,
} from "lucide-react-native"
import { useRef, useState } from "react"
import { StyleSheet, View } from "react-native"

import type { AttachedStats } from "@/lib/journal"
import { pickPrimarySleepEntry } from "@/lib/sleepDuration"
import { DEFAULT_WEIGHT_UNIT } from "@/lib/units"

import { apiJson } from "~/api/client"
import { formatDurationMins, formatRunDistanceMi, formatRunDuration } from "~/features/journal/model"
import { text } from "~/features/profile/ui"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

type StatKey = keyof AttachedStats

type RunRow = { distance: number; duration: number; environment: string }
type CalorieRow = { calories: number; protein: number | null }
type StepRow = { count: number }
type WeighIn = { todayEntry?: { value: number } | null; unit?: "lb" | "lbs" | "kg" | null }
type SleepRow = { bedtime: string; wakeTime: string; quality: number }
type Water = { totalOz?: number; goalOz?: number }
type Dashboard = {
  workouts?: { todayValue?: number }
  recovery?: { todayValue?: number }
  readiness?: { todayValue?: number; hrvMs?: number; restingHeartRate?: number }
}

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value)

/** A settled request's payload, or null when it failed. */
function valueOf<T>(result: PromiseSettledResult<T>): T | null {
  return result.status === "fulfilled" ? result.value : null
}

async function loadAvailable(date: string): Promise<AttachedStats> {
  const [runRes, calRes, stepsRes, weightRes, sleepRes, waterRes, dashboardRes] = await Promise.allSettled([
    apiJson<RunRow[]>(`/api/running?date=${date}`),
    apiJson<CalorieRow[]>(`/api/calories?date=${date}`),
    apiJson<StepRow[]>(`/api/steps?date=${date}`),
    apiJson<WeighIn>(`/api/weigh-in?d=${date}`),
    apiJson<SleepRow[]>(`/api/sleep?date=${date}`),
    apiJson<Water>(`/api/water?date=${date}`),
    apiJson<Dashboard>(`/api/dashboard?d=${date}`),
  ] as const)

  const s: AttachedStats = {}

  const runs = valueOf(runRes)
  if (Array.isArray(runs) && runs.length > 0) {
    const run = runs[0]
    s.run = { distance: run.distance, duration: run.duration, environment: run.environment }
  }

  const foods = valueOf(calRes)
  if (Array.isArray(foods) && foods.length > 0) {
    const total = foods.reduce((sum, e) => sum + e.calories, 0)
    const protein = foods.reduce((sum, e) => sum + (e.protein ?? 0), 0)
    s.calories = { total, protein: Math.round(protein) }
  }

  const steps = valueOf(stepsRes)
  if (Array.isArray(steps) && steps.length > 0) {
    s.steps = { count: steps.reduce((sum, e) => sum + e.count, 0) }
  }

  const weight = valueOf(weightRes)
  if (weight?.todayEntry) {
    s.weight = { value: weight.todayEntry.value, unit: weight.unit ?? DEFAULT_WEIGHT_UNIT }
  }

  const sleeps = valueOf(sleepRes)
  if (Array.isArray(sleeps) && sleeps.length > 0) {
    // Longest sleep is the day's record, so a later-synced nap can't replace the night.
    const sl = pickPrimarySleepEntry(sleeps)
    if (sl) {
      const durationMins = Math.round((new Date(sl.wakeTime).getTime() - new Date(sl.bedtime).getTime()) / 60000)
      s.sleep = { durationMins, quality: sl.quality }
    }
  }

  const water = valueOf(waterRes)
  if (water && isNumber(water.totalOz)) {
    s.water = { amountOz: water.totalOz, ...(isNumber(water.goalOz) ? { goalOz: water.goalOz } : {}) }
  }

  const dashboard = valueOf(dashboardRes)
  if (dashboard) {
    const workouts = dashboard.workouts?.todayValue
    if (isNumber(workouts)) s.workouts = { count: workouts }
    const recovery = dashboard.recovery?.todayValue
    if (isNumber(recovery) && recovery > 0) s.recovery = { score: recovery }
    const readiness = dashboard.readiness
    if (readiness && isNumber(readiness.todayValue)) {
      s.readiness = {
        score: readiness.todayValue,
        ...(isNumber(readiness.hrvMs) ? { hrvMs: readiness.hrvMs } : {}),
        ...(isNumber(readiness.restingHeartRate) ? { restingHeartRate: readiness.restingHeartRate } : {}),
      }
    }
  }

  return s
}

const STAT_DEFS: { key: StatKey; icon: LucideIcon; label: string; summary: (v: AttachedStats) => string }[] = [
  {
    key: "run",
    icon: MapPin,
    label: "Run",
    summary: (v) => (v.run ? `${formatRunDistanceMi(v.run.distance)} · ${formatRunDuration(v.run.duration)}` : ""),
  },
  {
    key: "calories",
    icon: Flame,
    label: "Calories",
    summary: (v) => (v.calories ? `${v.calories.total.toLocaleString()} kcal · ${v.calories.protein}g protein` : ""),
  },
  { key: "steps", icon: Footprints, label: "Steps", summary: (v) => (v.steps ? `${v.steps.count.toLocaleString()} steps` : "") },
  { key: "weight", icon: Scale, label: "Weight", summary: (v) => (v.weight ? `${v.weight.value} ${v.weight.unit}` : "") },
  {
    key: "sleep",
    icon: Moon,
    label: "Sleep",
    summary: (v) => (v.sleep ? `${formatDurationMins(v.sleep.durationMins)} · quality ${v.sleep.quality}/5` : ""),
  },
  {
    key: "water",
    icon: Droplets,
    label: "Water",
    summary: (v) => (v.water ? `${v.water.amountOz} oz${v.water.goalOz ? ` / ${v.water.goalOz} oz` : ""}` : ""),
  },
  {
    key: "workouts",
    icon: Dumbbell,
    label: "Training",
    summary: (v) => (v.workouts ? `${v.workouts.count} session${v.workouts.count === 1 ? "" : "s"}` : ""),
  },
  { key: "recovery", icon: Activity, label: "Recovery", summary: (v) => (v.recovery ? `${v.recovery.score}/10` : "") },
  { key: "readiness", icon: Gauge, label: "Readiness", summary: (v) => (v.readiness ? `${v.readiness.score}/100` : "") },
]

export function StatsPicker({
  date,
  selected,
  onChange,
}: {
  /** The post's day, YYYY-MM-DD. */
  date: string
  selected: AttachedStats
  onChange: (stats: AttachedStats) => void
}) {
  const [available, setAvailable] = useState<AttachedStats>({})
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const fetched = useRef(false)

  const fetchStats = async () => {
    if (fetched.current) return
    fetched.current = true
    setLoading(true)
    try {
      setAvailable(await loadAvailable(date))
    } catch {
      // Nothing to attach: the empty line says so.
    } finally {
      setLoading(false)
    }
  }

  const toggle = (key: StatKey) => {
    if (selected[key]) {
      const next = { ...selected }
      delete next[key]
      onChange(next)
    } else if (available[key]) {
      onChange({ ...selected, [key]: available[key] })
    }
  }

  const count = Object.keys(selected).length
  const hasAny = Object.keys(available).length > 0
  const Chevron = open ? ChevronUp : ChevronDown

  return (
    <View style={styles.picker}>
      <Press
        onPress={() => {
          if (!open) void fetchStats()
          setOpen(!open)
        }}
        accessibilityLabel={`Attach day signals${count > 0 ? `, ${count} attached` : ""}`}
        accessibilityState={{ expanded: open }}
        pressedScale={1}
        pressedOpacity={0.6}
        style={styles.header}
      >
        <View style={styles.headerLabel}>
          <Activity size={sp(3.5)} color={alpha(colors.primary, 0.75)} strokeWidth={2} />
          <T v="hudLabelSoft" c={fg(0.75)}>
            Attach day signals
          </T>
          {count > 0 ? (
            <T size={px(10)} w="semibold" tabular c={colors.primary}>
              {count}
            </T>
          ) : null}
        </View>
        <Chevron size={sp(4)} color={colors.mutedForeground} strokeWidth={2} />
      </Press>

      <Collapse open={open} duration={280}>
        <View style={styles.body}>
          {loading ? (
            <T size={text.xs} c={colors.mutedForeground} style={styles.note}>
              Loading stats…
            </T>
          ) : !hasAny ? (
            <T size={text.xs} c={colors.mutedForeground} style={styles.note}>
              No stats logged for {date} yet.
            </T>
          ) : (
            STAT_DEFS.filter((def) => available[def.key]).map((def, index) => {
              const isOn = Boolean(selected[def.key])
              const ink = isOn ? colors.primary : colors.mutedForeground
              const summary = def.summary(available)
              return (
                <Press
                  key={def.key}
                  onPress={() => toggle(def.key)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isOn }}
                  accessibilityLabel={`${def.label}: ${summary}`}
                  pressedScale={1}
                  pressedOpacity={0.6}
                  style={[styles.row, index > 0 ? styles.rowDivider : null]}
                >
                  <def.icon size={sp(3.5)} color={ink} strokeWidth={2} />
                  <T size={text.xs} w="medium" c={ink} style={styles.rowLabel}>
                    {def.label}
                  </T>
                  <T size={text.xs} c={isOn ? alpha(colors.primary, 0.8) : colors.mutedForeground} numberOfLines={1} style={styles.rowSummary}>
                    {summary}
                  </T>
                  <View style={[styles.dot, isOn ? styles.dotOn : null]} />
                </Press>
              )
            })
          )}
        </View>
      </Collapse>
    </View>
  )
}

const styles = StyleSheet.create({
  picker: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: white(0.06) },
  header: {
    minHeight: sp(11),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: sp(2.5),
  },
  headerLabel: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  body: { paddingVertical: sp(2), borderTopWidth: 1, borderTopColor: white(0.05) },
  note: { paddingVertical: sp(2), textAlign: "center", lineHeight: rem(1) },
  row: { minHeight: sp(11), flexDirection: "row", alignItems: "center", gap: sp(2.5), paddingVertical: sp(2) },
  rowDivider: { borderTopWidth: 1, borderTopColor: white(0.045) },
  rowLabel: { minWidth: sp(14), lineHeight: rem(1) },
  rowSummary: { flex: 1, minWidth: 0, lineHeight: rem(1) },
  dot: { width: sp(1.5), height: sp(1.5), borderRadius: radius.full, backgroundColor: white(0.1) },
  dotOn: { backgroundColor: colors.primary, boxShadow: `0 0 7px ${colors.primary}` },
})
