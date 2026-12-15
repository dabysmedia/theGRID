/**
 * Logging or correcting the viewed day's weight, and setting the goal weight.
 * `LogWeightSheet` ports src/components/quick-log/LogWeightDialog.tsx;
 * `GoalWeightSheet` is the goal field the web's HubWeightExpand edits in place.
 * A save error fades in and out (phone-only).
 */
import { format } from "date-fns"
import { LinearGradient } from "expo-linear-gradient"
import { useState } from "react"
import { StyleSheet, TextInput, View } from "react-native"
import Animated from "react-native-reanimated"

import { ApiError } from "~/api/client"
import { apiSend, useLogSaved } from "~/data/query"
import { WEIGHT_COLOR } from "~/features/hub/areas/weight/data"
import { parseWeightInput } from "~/features/hub/areas/weight/format"
import { parseDayKey, useActiveDate } from "~/state/ActiveDate"
import { alpha, colors, mutedFg, rem, sp, white } from "~/theme"
import { Button } from "~/ui/Button"
import { Field } from "~/ui/Field"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { enter, exit } from "~/ui/motion"
import { Sheet } from "~/ui/Sheet"
import { T, fontFamily } from "~/ui/Text"

/** The weight log's own accent on the web (its dialog is green, not the area's teal). */
const LOG_COLOR = "#22c55e"

export function LogWeightSheet({
  open,
  onClose,
  initialValue = "",
  initialNotes = "",
  unit = "lbs",
  editing = false,
}: {
  open: boolean
  onClose: () => void
  /** Prefill: the viewed day's weight, or the latest one as a starting point. */
  initialValue?: string
  initialNotes?: string
  unit?: string
  /** The viewed day already has a weigh-in. */
  editing?: boolean
}) {
  const { activeDate } = useActiveDate()
  const logSaved = useLogSaved()
  const [weight, setWeight] = useState(initialValue)
  const [notes, setNotes] = useState(initialNotes)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Start from the current values each time the sheet opens.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setWeight(initialValue)
      setNotes(initialNotes)
      setSubmitting(false)
      setError(null)
    }
  }

  const value = parseWeightInput(weight)
  const valid = Number.isFinite(value) && value > 0

  async function save() {
    if (!valid || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await apiSend("POST", "/api/weight", { date: activeDate, value: String(value), notes: notes.trim() || null })
      haptic("success")
      onClose()
      void logSaved()
    } catch (caught) {
      haptic("error")
      setError(caught instanceof ApiError ? caught.message : "Could not save weight.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? "Edit weight" : "Log weight"}
      subtitle={format(parseDayKey(activeDate), "EEEE, MMMM d")}
      accent={LOG_COLOR}
      footer={
        <Button variant="solid" color={LOG_COLOR} size="lg" onPress={save} loading={submitting} disabled={!valid}>
          {submitting ? "Saving…" : editing ? "Save changes" : valid ? `Log ${value} ${unit}` : "Log weight"}
        </Button>
      }
    >
      <View style={styles.card}>
        <LinearGradient
          colors={[white(0.04), white(0), alpha(LOG_COLOR, 0.08)]}
          locations={[0, 0.5, 1]}
          style={styles.cardFill}
          pointerEvents="none"
        />
        <T v="xs" w="medium" c={colors.mutedForeground} style={styles.cardLabel}>
          Weight
        </T>
        <TextInput
          value={weight}
          onChangeText={setWeight}
          keyboardType="decimal-pad"
          keyboardAppearance="dark"
          autoFocus
          selectTextOnFocus
          maxLength={7}
          placeholder="0.0"
          placeholderTextColor={mutedFg(0.25)}
          selectionColor={LOG_COLOR}
          accessibilityLabel={`Weight in ${unit}`}
          style={styles.input}
        />
        <T v="hudUnit" style={styles.cardUnit}>
          {unit}
        </T>
      </View>

      <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Optional" returnKeyType="done" />

      {error ? (
        <Animated.View entering={enter.fade} exiting={exit.fade}>
          <T v="sm" c={colors.destructive} accessibilityRole="alert">
            {error}
          </T>
        </Animated.View>
      ) : null}
    </Sheet>
  )
}

export function GoalWeightSheet({
  open,
  onClose,
  goalId,
  target,
  unit = "lbs",
}: {
  open: boolean
  onClose: () => void
  /** The bodyweight goal to change. */
  goalId: string | null
  /** The current goal weight; null when none is set. */
  target: number | null
  unit?: string
}) {
  const logSaved = useLogSaved()
  const [draft, setDraft] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setDraft(target != null ? String(target) : "")
      setSaving(false)
      setError(null)
    }
  }

  const parsed = parseWeightInput(draft)
  const valid = Number.isFinite(parsed) && parsed > 0

  async function save() {
    if (!goalId || !valid || saving) return
    setSaving(true)
    setError(null)
    try {
      await apiSend("PUT", "/api/long-goals", { id: goalId, target: parsed })
      haptic("success")
      onClose()
      void logSaved()
    } catch (caught) {
      haptic("error")
      setError(caught instanceof ApiError ? caught.message : "Could not save the goal.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={target != null ? "Goal weight" : "Set goal weight"}
      accent={WEIGHT_COLOR}
      footer={
        <>
          <Button variant="solid" color={WEIGHT_COLOR} size="lg" onPress={save} loading={saving} disabled={!valid}>
            Save
          </Button>
          <Button variant="ghost" onPress={onClose} disabled={saving}>
            Cancel
          </Button>
        </>
      }
    >
      <Field
        label="Goal weight"
        accessibilityLabel={`Goal weight in ${unit}`}
        unit={unit}
        value={draft}
        onChangeText={setDraft}
        keyboardType="decimal-pad"
        autoFocus
        selectTextOnFocus
        maxLength={7}
        error={error ?? undefined}
      />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  card: {
    overflow: "hidden",
    alignItems: "center",
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.1),
    paddingHorizontal: sp(4),
    paddingVertical: sp(6),
  },
  cardFill: { ...absoluteFill },
  cardLabel: { marginBottom: sp(2) },
  input: {
    alignSelf: "stretch",
    padding: 0,
    textAlign: "center",
    color: colors.foreground,
    fontFamily: fontFamily.semibold,
    fontSize: rem(3),
    letterSpacing: rem(3) * -0.025,
    fontVariant: ["tabular-nums"],
  },
  cardUnit: { marginTop: sp(1) },
})
