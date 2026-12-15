/**
 * The Program tab's "Goals & targets": the calorie goal mode, weight privacy,
 * and the six daily targets. Ports of src/components/TrackingTargetSettings.tsx,
 * CalorieGoalModeSettings.tsx and WeightPrivacySettings.tsx.
 */
import { useQueryClient } from "@tanstack/react-query"
import {
  Activity,
  Droplets,
  Equal,
  EyeOff,
  Flame,
  Footprints,
  MoonStar,
  RotateCcw,
  Save,
  TrendingDown,
  TrendingUp,
  Zap,
  type LucideIcon,
} from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import {
  CALORIE_GOAL_MODES,
  CALORIE_GOAL_MODE_LABELS,
  parseCalorieGoalMode,
  type CalorieGoalMode,
} from "@/lib/calorie-goal-mode"
import { TRACKING_TARGET_DEFAULTS, type CoreTrackingTarget } from "@/lib/tracking-targets"

import { apiSend, useApi, useLogSaved } from "~/data/query"
import { messageOf } from "~/features/profile/data"
import { Reveal } from "~/features/profile/motion"
import { BlockHeading, Btn, HudDivider, IconChip, Input, NoteReveal, OptionCard, Switch, leading, text } from "~/features/profile/ui"
import { useUser } from "~/session/SessionContext"
import { alpha, colors, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { T } from "~/ui/Text"

interface GoalRow {
  id: string
  category: string
  goalType: string
  direction: string
  target: number
  unit: string
  active: boolean
}

interface TargetDefinition {
  category: CoreTrackingTarget
  label: string
  description: string
  unit: string
  min: number
  max: number
  direction: "up" | "down"
  icon: LucideIcon
  color: string
}

const TARGETS: TargetDefinition[] = [
  {
    category: "calories",
    label: "Daily calories",
    description: "Drives the calorie ring, remaining intake, and food panel.",
    unit: "cal",
    min: 500,
    max: 50000,
    direction: "down",
    icon: Flame,
    color: "#ef4444",
  },
  {
    category: "steps",
    label: "Daily steps",
    description: "Used by the overview ring, activity bars, and reminders.",
    unit: "steps",
    min: 500,
    max: 200000,
    direction: "up",
    icon: Footprints,
    color: "#22c55e",
  },
  {
    category: "sleep",
    label: "Nightly sleep",
    description: "Sets the sleep ring target and goal-night calculations.",
    unit: "hrs",
    min: 1,
    max: 16,
    direction: "up",
    icon: MoonStar,
    color: "#8b5cf6",
  },
  {
    category: "water",
    label: "Daily water",
    description: "Controls bottle progress and remaining hydration.",
    unit: "oz",
    min: 8,
    max: 512,
    direction: "up",
    icon: Droplets,
    color: "#22d3ee",
  },
  {
    category: "cardio",
    label: "Daily cardio",
    description: "Charges the lightning bolt from synced cycling, runs, and stair work.",
    unit: "min",
    min: 5,
    max: 600,
    direction: "up",
    icon: Zap,
    color: "#facc15",
  },
  {
    category: "recovery",
    label: "Recovery score",
    description: "Sets the daily recovery target on the 10-point scale.",
    unit: "/10",
    min: 1,
    max: 10,
    direction: "up",
    icon: Activity,
    color: "#c4d632",
  },
]

const MODE_ICONS: Record<CalorieGoalMode, LucideIcon> = {
  cut: TrendingDown,
  bulk: TrendingUp,
  maintain: Equal,
}

type TargetInputs = Record<CoreTrackingTarget, string>
type ActiveGoals = Partial<Record<CoreTrackingTarget, GoalRow>>

function displayTarget(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100)
}

/** The first active goal row of each core category. */
function activeGoals(rows: GoalRow[] | undefined): ActiveGoals {
  const active: ActiveGoals = {}
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row.active || !(row.category in TRACKING_TARGET_DEFAULTS)) continue
    const category = row.category as CoreTrackingTarget
    if (!active[category]) active[category] = row
  }
  return active
}

/**
 * Cutting / Bulking / Maintenance: which side of the calorie target counts as
 * a hit for grades, consistency and the daily calorie readout. Saves on tap.
 */
function CalorieGoalModeSettings() {
  const logSaved = useLogSaved()
  const query = useApi<{ calorieGoalMode?: string; stored?: boolean }>("/api/user/calorie-goal-mode")
  /** The mode just tapped, shown at once and kept until the server's answer is re-read. */
  const [chosen, setChosen] = useState<CalorieGoalMode | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [saveError, setSaveError] = useState("")
  const mode = chosen ?? parseCalorieGoalMode(query.data?.calorieGoalMode)
  const stored = chosen != null || query.data == null || Boolean(query.data.stored)
  const error = saveError || (query.error && !query.data ? messageOf(query.error, "Could not load goal mode.") : "")

  async function choose(next: CalorieGoalMode) {
    if (busy || (next === mode && stored)) return
    const previous = chosen
    setChosen(next)
    setBusy(true)
    setMessage("")
    setSaveError("")
    try {
      await apiSend("PATCH", "/api/user/calorie-goal-mode", { calorieGoalMode: next })
      haptic("success")
      setMessage(`${CALORIE_GOAL_MODE_LABELS[next].label} saved. ${CALORIE_GOAL_MODE_LABELS[next].description}`)
      void logSaved()
    } catch (caught) {
      setChosen(previous)
      haptic("error")
      setSaveError(messageOf(caught, "Could not save goal mode."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.modeBlock}>
      <BlockHeading
        title="Goal mode"
        description="Sets which side of your calorie target counts as a hit for grades, consistency and the daily readout."
      />
      <View style={styles.modes} accessibilityRole="radiogroup" accessibilityLabel="Calorie goal mode">
        {CALORIE_GOAL_MODES.map((option) => (
          <OptionCard
            key={option}
            selected={mode === option}
            icon={MODE_ICONS[option]}
            title={CALORIE_GOAL_MODE_LABELS[option].label}
            description={CALORIE_GOAL_MODE_LABELS[option].description}
            disabled={busy || mode == null}
            onPress={() => void choose(option)}
          />
        ))}
      </View>
      <Reveal open={!stored && mode != null} gap={MODE_GAP}>
        <T size={px(10)} c={mutedFg(0.6)} style={{ lineHeight: leading.relaxed(px(10)) }}>
          Defaulted from your current goals. Tap a mode to save it to this profile.
        </T>
      </Reveal>
      <NoteReveal kind="error" text={error} gap={MODE_GAP} />
      <NoteReveal kind="message" text={message} gap={MODE_GAP} />
    </View>
  )
}

/**
 * Weight privacy toggle. When on, other community members see this profile's
 * 30-day weight change instead of its weigh-ins. Saves on tap.
 */
function WeightPrivacySettings() {
  const logSaved = useLogSaved()
  const query = useApi<{ weightPrivate?: boolean }>("/api/user/weight-privacy")
  const [chosen, setChosen] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [saveError, setSaveError] = useState("")
  const enabled = chosen ?? (query.data ? Boolean(query.data.weightPrivate) : null)
  const error = saveError || (query.error && !query.data ? messageOf(query.error, "Could not load weight privacy.") : "")

  async function update(next: boolean) {
    if (busy || enabled == null) return
    const previous = chosen
    setChosen(next)
    setBusy(true)
    setMessage("")
    setSaveError("")
    try {
      const data = await apiSend<{ weightPrivate?: boolean }>("PATCH", "/api/user/weight-privacy", { weightPrivate: next })
      setChosen(Boolean(data.weightPrivate))
      haptic("success")
      setMessage(
        data.weightPrivate
          ? "Weight privacy on. The community sees your 30-day change, not your weight."
          : "Weight privacy off. The community sees your latest weigh-in.",
      )
      void logSaved()
    } catch (caught) {
      setChosen(previous)
      haptic("error")
      setSaveError(messageOf(caught, "Could not save weight privacy."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.privacyBlock}>
      <View style={styles.privacyRow}>
        <View style={styles.privacyText}>
          <IconChip icon={EyeOff} tone="neutral" />
          <View style={styles.grow}>
            <BlockHeading
              title="Weight privacy"
              description="Show my weight trend to the community, not my number. Crew members see your change over the last 30 days instead of your weigh-ins. You still see your own weight everywhere."
            />
          </View>
        </View>
        <View style={styles.privacySwitch}>
          <Switch
            checked={Boolean(enabled)}
            onChange={(next) => void update(next)}
            disabled={busy || enabled == null}
            accessibilityLabel="Weight privacy"
          />
        </View>
      </View>
      <NoteReveal kind="error" text={error} gap={PRIVACY_GAP} />
      <NoteReveal kind="message" text={message} gap={PRIVACY_GAP} />
    </View>
  )
}

export function TrackingTargetSettings() {
  const user = useUser()
  const client = useQueryClient()
  const logSaved = useLogSaved()
  const query = useApi<GoalRow[]>("/api/goals")
  /** What has been typed; a category not in here shows its saved target (or the default). */
  const [edits, setEdits] = useState<Partial<TargetInputs>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [saveError, setSaveError] = useState("")

  const loading = query.data == null && query.isLoading
  const goals = activeGoals(query.data)
  const savedTarget = (category: CoreTrackingTarget) => {
    const saved = goals[category]
    return saved && Number.isFinite(saved.target) && saved.target > 0 ? saved.target : null
  }
  const inputOf = (category: CoreTrackingTarget) =>
    edits[category] ?? displayTarget(savedTarget(category) ?? TRACKING_TARGET_DEFAULTS[category])
  const changed = TARGETS.filter((definition) => {
    const saved = goals[definition.category]?.target ?? TRACKING_TARGET_DEFAULTS[definition.category]
    return Number(inputOf(definition.category)) !== saved
  })
  const dirty = changed.length > 0

  let validationError = ""
  for (const definition of TARGETS) {
    const value = Number(inputOf(definition.category))
    if (!Number.isFinite(value) || value < definition.min || value > definition.max) {
      validationError = `${definition.label} must be between ${definition.min.toLocaleString()} and ${definition.max.toLocaleString()}.`
      break
    }
  }
  const error = saveError || (query.error && !query.data ? "Could not load targets." : "")

  async function save() {
    if (busy || validationError) {
      setSaveError(validationError)
      return
    }
    setBusy(true)
    setMessage("")
    setSaveError("")
    try {
      const savedRows = await Promise.all(
        changed.map(async (definition) => {
          const existing = goals[definition.category]
          try {
            return await apiSend<GoalRow>(existing ? "PUT" : "POST", "/api/goals", {
              ...(existing ? { id: existing.id } : { category: definition.category }),
              goalType: "daily",
              direction: definition.direction,
              target: Number(inputOf(definition.category)),
              unit: definition.unit,
              active: true,
            })
          } catch (caught) {
            throw new Error(messageOf(caught, `Could not save ${definition.label}.`))
          }
        }),
      )
      // The saved rows go straight into the cached list, so the fields keep their values once the edits clear.
      client.setQueryData<GoalRow[]>(["api", user.id, "/api/goals"], (previous) => {
        const next = [...(previous ?? [])]
        for (const row of savedRows) {
          const at = next.findIndex((existing) => existing.id === row.id)
          if (at >= 0) next[at] = row
          else next.unshift(row)
        }
        return next
      })
      setEdits({})
      haptic("success")
      setMessage(
        changed.length ? "Targets saved. Dashboard progress now uses these values." : "Targets are already up to date.",
      )
      void logSaved()
    } catch (caught) {
      haptic("error")
      setSaveError(caught instanceof Error && caught.message ? caught.message : "Could not save targets.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.block}>
      <CalorieGoalModeSettings />
      <HudDivider />
      <WeightPrivacySettings />
      <HudDivider />
      <View style={styles.targets}>
        {TARGETS.map((definition) => {
          const Icon = definition.icon
          return (
            <View key={definition.category} style={styles.target}>
              <View style={[styles.targetIcon, { borderColor: alpha(definition.color, 0.188), backgroundColor: alpha(definition.color, 0.07) }]}>
                <Icon size={sp(4)} color={definition.color} strokeWidth={2} />
              </View>
              <View style={styles.targetBody}>
                <View>
                  <T size={text.sm} w="semibold" style={{ lineHeight: rem(1.25) }}>
                    {definition.label}
                  </T>
                  <T size={px(10)} c={mutedFg(0.7)} style={[styles.targetDescription, { lineHeight: leading.relaxed(px(10)) }]}>
                    {definition.description}
                  </T>
                </View>
                <View style={styles.targetField}>
                  <Input
                    value={inputOf(definition.category)}
                    onChangeText={(value) => {
                      setEdits((current) => ({ ...current, [definition.category]: value.replace(",", ".") }))
                      setMessage("")
                      setSaveError("")
                    }}
                    keyboardType="decimal-pad"
                    editable={!loading && !busy}
                    accessibilityLabel={`${definition.label} (${definition.unit})`}
                    style={styles.targetInput}
                  />
                  <T size={px(10)} w="semibold" c={mutedFg(0.6)} style={styles.targetUnit}>
                    {definition.unit}
                  </T>
                </View>
              </View>
            </View>
          )
        })}
      </View>

      <View style={styles.actions}>
        <Btn size="sm" icon={Save} onPress={() => void save()} disabled={loading || !dirty || Boolean(validationError)} busy={busy}>
          {busy ? "Saving…" : "Save targets"}
        </Btn>
        <Btn
          size="sm"
          variant="outline"
          icon={RotateCcw}
          disabled={loading || busy}
          onPress={() => {
            setEdits(
              Object.fromEntries(
                TARGETS.map((definition) => [definition.category, String(TRACKING_TARGET_DEFAULTS[definition.category])]),
              ),
            )
            setMessage("")
            setSaveError("")
          }}
        >
          Restore defaults
        </Btn>
      </View>

      <NoteReveal kind="error" text={error || validationError} gap={BLOCK_GAP} />
      <NoteReveal kind="message" text={message} gap={BLOCK_GAP} />
    </View>
  )
}

/** Each block's `gap`, folded into its result lines' reveals so a shut one takes no room. */
const BLOCK_GAP = sp(4)
const MODE_GAP = sp(3)
const PRIVACY_GAP = sp(2)

const styles = StyleSheet.create({
  block: { gap: BLOCK_GAP },
  grow: { flex: 1, minWidth: 0 },
  modeBlock: { gap: MODE_GAP },
  modes: { gap: sp(2.5) },
  privacyBlock: { gap: PRIVACY_GAP },
  privacyRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: sp(4) },
  privacyText: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "flex-start", gap: sp(3) },
  privacySwitch: { marginTop: sp(1) },
  targets: { gap: sp(3) },
  target: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: sp(3),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.024),
    backgroundColor: alpha(colors.muted, 0.08),
    padding: sp(3.5),
  },
  targetIcon: {
    marginTop: sp(0.5),
    width: sp(9),
    height: sp(9),
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  targetBody: { flex: 1, minWidth: 0, gap: sp(2.5) },
  targetDescription: { marginTop: sp(0.5) },
  targetField: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  targetInput: { flex: 1, fontVariant: ["tabular-nums"] },
  targetUnit: { width: sp(12), textTransform: "uppercase", letterSpacing: px(10) * 0.05 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(2) },
})
