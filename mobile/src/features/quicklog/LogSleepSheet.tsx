/**
 * Log sleep: bedtime, wake time, an optional score and notes for the viewed
 * day. Port of the web app's src/components/quick-log/LogSleepDialog.tsx and
 * src/components/sleep/SleepLogFields.tsx. A save error fades in and out
 * (phone-only); the duration follows the wheels as it does on the web.
 */
import { format } from "date-fns"
import { LinearGradient } from "expo-linear-gradient"
import { useState } from "react"
import { StyleSheet, View } from "react-native"
import Animated from "react-native-reanimated"

import { displaySleepScore } from "@/lib/sleep-score"
import { sleepDurationHours } from "@/lib/sleepDuration"

import { ApiError } from "~/api/client"
import { apiSend } from "~/data/query"
import { ScoreSlider } from "~/features/hub/areas/sleep/ScoreSlider"
import { SleepTimeFields } from "~/features/hub/areas/sleep/TimeWheel"
import type { QuickLogSheetProps } from "~/features/quicklog/QuickLog"
import { parseDayKey, useActiveDate } from "~/state/ActiveDate"
import { accents, alpha, colors, mutedFg, radius, rem, sp, white } from "~/theme"
import { Button } from "~/ui/Button"
import { Field } from "~/ui/Field"
import { haptic } from "~/ui/haptics"
import { enter, exit } from "~/ui/motion"
import { Sheet } from "~/ui/Sheet"
import { T } from "~/ui/Text"

const SLEEP_COLOR = accents.sleepRing
const DEFAULT_BEDTIME = "22:30"
const DEFAULT_WAKE_TIME = "06:30"

/** A clock time ("HH:mm") on the given day, in local time. */
function clockTimeOn(day: string, time: string): Date {
  const [hour, minute] = time.split(":").map(Number)
  const date = parseDayKey(day)
  date.setHours(hour || 0, minute || 0, 0, 0)
  return date
}

export function LogSleepSheet({ open, onClose, onSaved }: QuickLogSheetProps) {
  const { activeDate } = useActiveDate()
  const [bedtime, setBedtime] = useState(DEFAULT_BEDTIME)
  const [wakeTime, setWakeTime] = useState(DEFAULT_WAKE_TIME)
  const [score, setScore] = useState<number | null>(null)
  const [notes, setNotes] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  // Every opening starts from the defaults, like the web dialog.
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setBedtime(DEFAULT_BEDTIME)
      setWakeTime(DEFAULT_WAKE_TIME)
      setScore(null)
      setNotes("")
      setSubmitting(false)
      setSubmitError(null)
      setSession((count) => count + 1)
    }
  }

  const bedDatetime = clockTimeOn(activeDate, bedtime)
  const wakeDatetime = clockTimeOn(activeDate, wakeTime)
  const previewDuration = sleepDurationHours(bedDatetime, wakeDatetime)

  async function submit() {
    if (submitting) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      await apiSend("POST", "/api/sleep", {
        date: activeDate,
        bedtime: bedDatetime.toISOString(),
        wakeTime: wakeDatetime.toISOString(),
        score,
        notes: notes || null,
      })
      // Closes the sheet, gives the success tap and refreshes every screen.
      onSaved()
    } catch (error) {
      haptic("error")
      setSubmitError(error instanceof ApiError && error.message ? error.message : "Could not save.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Log sleep"
      subtitle={`Last night · ${format(parseDayKey(activeDate), "EEEE, MMMM d")}`}
      accent={SLEEP_COLOR}
      footer={
        <Button onPress={submit} size="lg" loading={submitting}>
          {submitting
            ? "Saving…"
            : `Log ${previewDuration}h sleep${score != null ? ` · Score ${displaySleepScore(score)}` : ""}`}
        </Button>
      }
    >
      <View
        style={styles.duration}
        accessible
        accessibilityLabel={`Duration ${previewDuration} hours. Updates as you set bedtime and wake`}
      >
        <LinearGradient colors={[white(0.014), white(0), alpha(SLEEP_COLOR, 0.08)]} style={StyleSheet.absoluteFill} />
        <T v="hudLabelSoft">Duration</T>
        <View style={styles.durationValue}>
          <T size={rem(3)} w="semibold" c={SLEEP_COLOR} tabular style={styles.durationNumber}>
            {previewDuration}
          </T>
          <T v="hudUnit">h</T>
        </View>
        <T v="hudCaption" c={mutedFg(0.65)} style={styles.durationNote}>
          Updates as you set bedtime & wake
        </T>
      </View>

      <SleepTimeFields
        key={session}
        bedtime={bedtime}
        wakeTime={wakeTime}
        onBedtimeChange={setBedtime}
        onWakeTimeChange={setWakeTime}
        color={SLEEP_COLOR}
      />

      <View style={styles.score}>
        <T v="hudLabelSoft">Sleep score</T>
        <ScoreSlider value={score} onChange={setScore} />
      </View>

      <Field label="Notes" placeholder="Optional" value={notes} onChangeText={setNotes} returnKeyType="done" />

      {submitError ? (
        <Animated.View entering={enter.fade} exiting={exit.fade}>
          <T v="sm" c={colors.destructive} accessibilityRole="alert">
            {submitError}
          </T>
        </Animated.View>
      ) : null}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  duration: {
    overflow: "hidden",
    alignItems: "center",
    marginBottom: sp(1),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.02),
    paddingHorizontal: sp(4),
    paddingVertical: sp(6),
  },
  durationValue: { flexDirection: "row", alignItems: "baseline", gap: sp(1), marginTop: sp(1) },
  durationNumber: { lineHeight: rem(3), letterSpacing: rem(3) * -0.025 },
  durationNote: { marginTop: sp(2) },
  score: { gap: sp(2) },
})
