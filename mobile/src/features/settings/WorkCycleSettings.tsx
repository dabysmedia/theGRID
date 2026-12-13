/**
 * Work schedule: a regular 7-day Monday–Friday week (default) or the 8-day
 * 2 days · 2 nights · 4 off rotation. The choice sets the tracking period that
 * workout goals and training load run on across the app (`getTrackingPeriod`).
 * Port of src/components/WorkCycleSettings.tsx (+ ui/option-card.tsx).
 */
import type { LucideIcon } from "lucide-react-native"
import { CalendarDays, CalendarRange, MoonStar } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { Easing, ReduceMotion, interpolateColor, useAnimatedStyle, useDerivedValue, withTiming } from "react-native-reanimated"

import { stepsDayKey } from "@/lib/steps-day"
import { DEFAULT_WORK_CYCLE_ANCHOR, DEFAULT_WORK_CYCLE_PATTERN, getTrackingPeriod } from "@/lib/work-cycle"

import { Reveal, TW_EASE, ToneLayer, useHeld } from "~/features/profile/motion"
import { request, serverError, useSessionRefresh } from "~/features/settings/api"
import { FieldLabel, IconChip, SectionHeading, Stepper, relaxed } from "~/features/settings/parts"
import { PickerField } from "~/features/settings/PickerField"
import { useUser } from "~/session/SessionContext"
import { colors, mutedFg, px, radius, rem, sp, wash, white } from "~/theme"
import { Button } from "~/ui/Button"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"
import { enter, exit } from "~/ui/motion"

type Draft = { enabled?: boolean; anchorDate?: string; goal?: number }

export function WorkCycleSettings() {
  const user = useUser()
  const refresh = useSessionRefresh()
  // Only what was changed and not saved yet; everything else follows the profile.
  const [draft, setDraft] = useState<Draft>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  const saved = {
    enabled: user.workCycleEnabled ?? false,
    anchorDate: user.workCycleAnchorDate ?? DEFAULT_WORK_CYCLE_ANCHOR,
    goal: user.workoutGoalPerCycle ?? 3,
  }
  const enabled = draft.enabled ?? saved.enabled
  const anchorDate = draft.anchorDate ?? saved.anchorDate
  const goal = draft.goal ?? saved.goal

  const preview = getTrackingPeriod(stepsDayKey(), {
    enabled,
    anchorDate,
    length: 8,
    patternJson: JSON.stringify(DEFAULT_WORK_CYCLE_PATTERN),
    goal,
  })

  const dirty = enabled !== saved.enabled || (enabled && anchorDate !== saved.anchorDate) || goal !== saved.goal

  const save = async () => {
    setBusy(true)
    setMessage("")
    setError("")
    try {
      const reply = await request("PATCH", "/api/user/work-cycle", { enabled, anchorDate, goal })
      if (!reply.ok) {
        setError(serverError(reply, "Could not save your work schedule."))
        haptic("error")
        return
      }
      await refresh()
      setDraft({})
      setMessage(
        enabled
          ? `Saved: 8-day rotation, ${goal} training sessions per rotation.`
          : `Saved: standard week, ${goal} training sessions per week.`,
      )
      haptic("success")
    } catch {
      setError("Could not reach the server. Try again.")
      haptic("error")
    } finally {
      setBusy(false)
    }
  }

  const sessionsLabel = `Training sessions per ${enabled ? "rotation" : "week"}`
  const shownError = useHeld(error)

  return (
    <View style={styles.block}>
      <SectionHeading
        icon={CalendarRange}
        title="Work schedule"
        description="Sets the week your training goals and load reset on. Other schedule-aware features follow it too."
      />

      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="Work schedule">
        <OptionCard
          selected={!enabled}
          icon={CalendarDays}
          title="Standard week"
          description="Monday–Friday work week. Goals run on a 7-day week starting Monday."
          onPress={() => setDraft((d) => ({ ...d, enabled: false }))}
          disabled={busy}
        />
        <OptionCard
          selected={enabled}
          icon={MoonStar}
          title="8-day rotation"
          description="2 day shifts, 2 night shifts, 4 days off. Goals run on each 8-day rotation."
          onPress={() => setDraft((d) => ({ ...d, enabled: true }))}
          disabled={busy}
        />
      </View>

      <Swap swapKey={enabled}>
      <View
        style={styles.days}
        accessible
        accessibilityLabel={
          enabled
            ? `Your 8-day rotation: ${preview.labels.join(", ")}. Today is day ${preview.dayNumber}.`
            : `Your week, Monday to Sunday. Today is day ${preview.dayNumber}.`
        }
      >
        {preview.labels.map((label, index) => {
          const today = index === preview.dayIndex
          return (
            <View key={`${label}-${index}`} style={[styles.day, today ? styles.dayToday : null]}>
              <T size={px(10)} w="semibold" tabular c={today ? colors.primary : colors.mutedForeground}>
                {label}
              </T>
            </View>
          )
        })}
      </View>
      </Swap>

      <Swap swapKey={enabled}>
      <T v="xs" c={colors.mutedForeground}>
        {enabled ? (
          <>
            Today is{" "}
            <T v="xs" w="semibold">
              rotation day {preview.dayNumber}
            </T>
            {preview.phase !== "calendar" ? ` · ${preview.phaseLabel}` : ""}.
          </>
        ) : (
          "Your week resets every Monday."
        )}
      </T>
      </Swap>

      <View style={styles.fields}>
        <Reveal open={enabled} gap={FIELDS_GAP}>
          <View style={styles.field}>
            <FieldLabel>Rotation day 1</FieldLabel>
            <PickerField
              mode="date"
              label="Rotation day 1"
              value={anchorDate}
              onChange={(next) => setDraft((d) => ({ ...d, anchorDate: next }))}
              disabled={busy}
            />
          </View>
        </Reveal>
        <View style={styles.field}>
          <FieldLabel>{sessionsLabel}</FieldLabel>
          <Stepper
            label={sessionsLabel}
            value={goal}
            min={1}
            max={14}
            onChange={(next) => setDraft((d) => ({ ...d, goal: next }))}
            disabled={busy}
          />
        </View>
      </View>

      <View style={styles.actions}>
        <Button onPress={() => void save()} disabled={busy || !dirty} loading={busy}>
          {busy ? "Saving…" : "Save schedule"}
        </Button>
        {message && !dirty ? (
          <Animated.View entering={enter.fade} exiting={exit.fade} style={styles.message}>
            <T v="xs" c={colors.mutedForeground} accessibilityLiveRegion="polite">
              {message}
            </T>
          </Animated.View>
        ) : null}
      </View>
      <Reveal open={Boolean(error)} gap={BLOCK_GAP}>
        <T v="xs" c={colors.destructive} accessibilityRole="alert">
          {shownError}
        </T>
      </Reveal>
    </View>
  )
}

/** One choice in a radio group, drawn as a tappable card: icon chip, radio dot, title and description. */
function OptionCard({
  selected,
  icon,
  title,
  description,
  onPress,
  disabled,
}: {
  selected: boolean
  icon: LucideIcon
  title: string
  description: string
  onPress: () => void
  disabled: boolean
}) {
  // As the web's OptionCard: the card's tone fades (180ms), the ring recolours (200ms) and the dot scales in (--motion-base).
  const p = useDerivedValue(
    () => withTiming(selected ? 1 : 0, { duration: 280, easing: EASE, reduceMotion: ReduceMotion.System }),
    [selected],
  )
  const ringOn = useDerivedValue(
    () => withTiming(selected ? 1 : 0, { duration: 200, easing: TW_EASE, reduceMotion: ReduceMotion.System }),
    [selected],
  )
  const dot = useAnimatedStyle(() => ({ transform: [{ scale: p.value }] }))
  const ring = useAnimatedStyle(() => ({
    borderColor: interpolateColor(ringOn.value, [0, 1], [RING_OFF, colors.primary]),
  }))
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={`${title}. ${description}`}
      pressedScale={0.985}
      style={styles.option}
    >
      <ToneLayer on={selected} off={OPTION_IDLE} onTone={OPTION_SELECTED} radius={radius.xl} />
      <View style={styles.optionTop}>
        <IconChip icon={icon} size="sm" tone={selected ? "primary" : "neutral"} />
        <Animated.View style={[styles.radio, ring]}>
          <Animated.View style={[styles.radioDot, dot]} />
        </Animated.View>
      </View>
      <T v="sm" w="semibold" style={styles.optionTitle}>
        {title}
      </T>
      <T v="xs" c={colors.mutedForeground} style={styles.optionDescription}>
        {description}
      </T>
    </Press>
  )
}

const EASE = Easing.bezier(0.22, 0.7, 0.18, 1)
const BLOCK_GAP = sp(4)
/** An unchosen ring, worked out here: a worklet cannot call mutedFg(). */
const RING_OFF = mutedFg(0.35)
const FIELDS_GAP = sp(3)
const OPTION_IDLE = { borderColor: white(0.1), backgroundColor: white(0.025) }
const OPTION_SELECTED = { borderColor: wash(colors.primary, 35), backgroundColor: wash(colors.primary, 7) }

const styles = StyleSheet.create({
  block: { gap: BLOCK_GAP },
  options: { gap: sp(2) },
  option: {
    padding: sp(3.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: "transparent",
  },
  optionTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: sp(3) },
  radio: {
    marginTop: sp(1),
    width: sp(4),
    height: sp(4),
    padding: 3,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  radioDot: { flex: 1, borderRadius: radius.full, backgroundColor: colors.primary },
  optionTitle: { marginTop: sp(2.5) },
  optionDescription: { marginTop: sp(1), lineHeight: relaxed(rem(0.75)) },
  days: { flexDirection: "row", gap: sp(1) },
  day: {
    flex: 1,
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.025),
  },
  dayToday: { borderColor: wash(colors.primary, 45), backgroundColor: wash(colors.primary, 10) },
  fields: { gap: FIELDS_GAP },
  field: { gap: sp(1.5) },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(2) },
  message: { flexShrink: 1 },
})
