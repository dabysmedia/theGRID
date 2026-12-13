/**
 * Log steps: a count typed as steps or as miles, with quick amounts to add,
 * saved to the viewed day. Port of src/components/quick-log/LogStepsDialog.tsx
 * (POST /api/steps).
 *
 * Motion (phone-only; the web dialog swaps in place): switching between steps
 * and miles crossfades the quick amounts, the miles-to-steps estimate fades in
 * and out as a distance is typed, and a save error fades in.
 */
import { format } from "date-fns"
import { LinearGradient } from "expo-linear-gradient"
import { useEffect, useState } from "react"
import { StyleSheet, TextInput, View } from "react-native"
import Animated, { LayoutAnimationConfig } from "react-native-reanimated"

import { stepsDayKey } from "@/lib/steps-day"

import { ApiError } from "~/api/client"
import { apiSend } from "~/data/query"
import type { QuickLogSheetProps } from "~/features/quicklog/QuickLog"
import { parseDayKey, useActiveDate } from "~/state/ActiveDate"
import { accents, alpha, colors, mutedFg, rem, sp, white } from "~/theme"
import { Button } from "~/ui/Button"
import { Segmented } from "~/ui/Field"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { enter, exit } from "~/ui/motion"
import { Sheet } from "~/ui/Sheet"
import { Swap } from "~/ui/Swap"
import { T, fontFamily } from "~/ui/Text"

const STEPS_PER_MILE = 2000
const STEPS_COLOR = accents.steps
const QUICK_STEPS = [1000, 2000, 5000] as const
const QUICK_MILES = [0.5, 1, 2] as const
const COUNT_SIZE = rem(3)

type InputMode = "steps" | "miles"

function milesToSteps(miles: number): number {
  return Math.round(miles * STEPS_PER_MILE)
}

/** Keep what the number pad can mean: whole steps, or miles to two places. */
function cleanCount(text: string, mode: InputMode): string {
  if (mode === "steps") return text.replace(/[^0-9]/g, "").slice(0, 7)
  const [whole, ...rest] = text.replace(/,/g, ".").replace(/[^0-9.]/g, "").split(".")
  return rest.length ? `${whole.slice(0, 4)}.${rest.join("").slice(0, 2)}` : whole.slice(0, 4)
}

export function LogStepsSheet({ open, onClose, onSaved }: QuickLogSheetProps) {
  const { activeDate, isToday } = useActiveDate()
  const logDate = isToday ? stepsDayKey(new Date()) : activeDate
  const [count, setCount] = useState("")
  const [inputMode, setInputMode] = useState<InputMode>("steps")
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      setCount("")
      setInputMode("steps")
      setSubmitting(false)
      setSubmitError(null)
    }
  }, [open])

  function switchInputMode(next: InputMode) {
    if (next === inputMode) return
    const trimmed = count.trim()
    if (trimmed !== "") {
      const n = parseFloat(trimmed)
      if (!Number.isNaN(n) && n > 0) {
        if (next === "miles" && inputMode === "steps") {
          setCount(String(Math.round((n / STEPS_PER_MILE) * 100) / 100))
        } else if (next === "steps" && inputMode === "miles") {
          setCount(String(milesToSteps(n)))
        }
      }
    }
    setInputMode(next)
  }

  function addQuick(amount: number) {
    if (inputMode === "steps") {
      const n = parseInt(count, 10)
      setCount(String((Number.isNaN(n) ? 0 : n) + amount))
    } else {
      const n = parseFloat(count)
      setCount(String(Math.round(((Number.isNaN(n) ? 0 : n) + amount) * 100) / 100))
    }
  }

  const numeric = parseFloat(count)
  const valid = !Number.isNaN(numeric) && numeric > 0
  const stepsToLog = valid ? (inputMode === "miles" ? milesToSteps(numeric) : Math.round(numeric)) : 0
  const stepsPreview = inputMode === "miles" && valid ? stepsToLog : null

  async function submit() {
    if (!valid || submitting) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      await apiSend("POST", "/api/steps", { date: logDate, count: stepsToLog })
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
      title="Log steps"
      subtitle={format(parseDayKey(logDate), "EEEE, MMMM d")}
      accent={STEPS_COLOR}
      footer={
        <Button size="lg" onPress={submit} loading={submitting} disabled={!valid}>
          {submitting ? "Saving…" : valid ? `Log ${stepsToLog.toLocaleString("en-US")} steps` : "Log steps"}
        </Button>
      }
    >
      <Segmented
        value={inputMode}
        onChange={switchInputMode}
        options={[
          { value: "steps", label: "Steps" },
          { value: "miles", label: "Miles" },
        ]}
      />

      <View style={styles.hero}>
        <LinearGradient colors={[white(0.04), white(0), alpha(STEPS_COLOR, 0.06)]} style={absoluteFill} />
        <T v="xs" w="medium" c={colors.mutedForeground} style={styles.heroLabel}>
          {inputMode === "steps" ? "Step count" : "Distance"}
        </T>
        <TextInput
          value={count}
          onChangeText={(text) => setCount(cleanCount(text, inputMode))}
          keyboardType={inputMode === "miles" ? "decimal-pad" : "number-pad"}
          keyboardAppearance="dark"
          placeholder={inputMode === "steps" ? "0" : "0.0"}
          placeholderTextColor={mutedFg(0.25)}
          selectionColor={STEPS_COLOR}
          autoFocus
          maxFontSizeMultiplier={1.25}
          accessibilityLabel={inputMode === "steps" ? "Step count" : "Miles"}
          style={styles.count}
        />
        <T v="hudUnit" style={styles.unit}>
          {inputMode === "steps" ? "steps" : "miles"}
        </T>
        <LayoutAnimationConfig skipEntering>
          {stepsPreview != null && stepsPreview > 0 && (
            <Animated.View entering={enter.fade} exiting={exit.fade}>
              <T v="xs" c={colors.mutedForeground} tabular style={styles.preview}>
                ≈ {stepsPreview.toLocaleString("en-US")} steps
              </T>
            </Animated.View>
          )}
        </LayoutAnimationConfig>
      </View>

      <Swap swapKey={inputMode}>
        <View style={styles.quick}>
          {(inputMode === "steps" ? QUICK_STEPS : QUICK_MILES).map((amount) => (
            <Button
              key={amount}
              variant="outline"
              onPress={() => addQuick(amount)}
              accessibilityLabel={
                inputMode === "steps" ? `Add ${amount.toLocaleString("en-US")} steps` : `Add ${amount} miles`
              }
              style={styles.quickButton}
            >
              {inputMode === "steps" ? `+${amount / 1000}k` : `+${amount} mi`}
            </Button>
          ))}
        </View>
      </Swap>

      {submitError && (
        <Animated.View entering={enter.fade} exiting={exit.fade}>
          <T v="sm" c={colors.destructive} accessibilityRole="alert">
            {submitError}
          </T>
        </Animated.View>
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  hero: {
    overflow: "hidden",
    alignItems: "center",
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.1),
    paddingHorizontal: sp(4),
    paddingVertical: sp(6),
  },
  heroLabel: { marginBottom: sp(2) },
  count: {
    alignSelf: "stretch",
    padding: 0,
    textAlign: "center",
    color: colors.foreground,
    fontFamily: fontFamily.semibold,
    fontSize: COUNT_SIZE,
    letterSpacing: COUNT_SIZE * -0.025,
    fontVariant: ["tabular-nums"],
  },
  unit: { marginTop: sp(1) },
  preview: { marginTop: sp(2) },
  quick: { flexDirection: "row", gap: sp(2) },
  quickButton: { flex: 1 },
})
