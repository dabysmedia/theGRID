/**
 * Vacation mode: pauses calorie and weight logging until a return date.
 * Port of src/components/VacationModeSettings.tsx.
 */
import { format } from "date-fns"
import { Palmtree } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import { formatDate, parseLocalDate } from "@/lib/utils"

import { Reveal, useHeld } from "~/features/profile/motion"
import { request, serverError, useSessionRefresh } from "~/features/settings/api"
import { FieldLabel, Note, SectionHeading, Small, tones } from "~/features/settings/parts"
import { PickerField } from "~/features/settings/PickerField"
import { useUser } from "~/session/SessionContext"
import { alpha, px, radius, rem, sp } from "~/theme"
import { Button } from "~/ui/Button"
import { haptic } from "~/ui/haptics"
import { T } from "~/ui/Text"

export function VacationModeSettings() {
  const user = useUser()
  const refresh = useSessionRefresh()
  // The date being picked; null follows the profile's saved return date.
  const [draft, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")

  const active = Boolean(user.vacationResumeDate)
  const returnDate = draft ?? user.vacationResumeDate ?? ""
  const minDate = formatDate(new Date())

  const save = async () => {
    const s = returnDate.trim().slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      setMessage("Pick a return date.")
      return
    }
    if (s < minDate) {
      setMessage("Return date cannot be in the past.")
      return
    }
    setBusy(true)
    setMessage("")
    try {
      const reply = await request("PATCH", "/api/user/vacation", { vacationResumeDate: s })
      if (!reply.ok) {
        setMessage(serverError(reply, "Could not save."))
        haptic("error")
        return
      }
      await refresh()
      setDraft(null)
      setMessage("Vacation mode is on. Calories and weight stay paused until that date.")
      haptic("success")
    } catch {
      setMessage("Could not save.")
      haptic("error")
    } finally {
      setBusy(false)
    }
  }

  const clearVacation = async () => {
    setBusy(true)
    setMessage("")
    try {
      const reply = await request("PATCH", "/api/user/vacation", { vacationResumeDate: null })
      if (!reply.ok) {
        setMessage(serverError(reply, "Could not clear."))
        haptic("error")
        return
      }
      await refresh()
      setDraft(null)
      setMessage("Vacation mode is off.")
      haptic("success")
    } catch {
      setMessage("Could not clear.")
      haptic("error")
    } finally {
      setBusy(false)
    }
  }

  const resumeLabel = user.vacationResumeDate ? format(parseLocalDate(user.vacationResumeDate), "MMM d, yyyy") : null
  // Held so the banner and the result line fold away with their words still on them.
  const shownResume = useHeld(active ? resumeLabel : null)
  const shownMessage = useHeld(message)

  return (
    <View style={styles.block}>
      <SectionHeading
        icon={Palmtree}
        tone="amber"
        title="Vacation mode"
        description="Pauses calorie and weight logging until the return date. Steps, sleep, workouts, and everything else stay on."
      />

      {/* Grows in when vacation mode is turned on and folds away when it is turned off. */}
      <Reveal open={Boolean(active && resumeLabel)} gap={BLOCK_GAP}>
        <View style={styles.banner}>
          <Small c={alpha(tones.amberText, 0.9)}>
            Logging resumes on{" "}
            <T size={px(11)} w="semibold" tabular c={alpha(tones.amberText, 0.9)}>
              {shownResume}
            </T>
            .
          </Small>
        </View>
      </Reveal>

      <View style={styles.field}>
        <FieldLabel>Return date (first day you log again)</FieldLabel>
        <View style={styles.date}>
          <PickerField
            mode="date"
            label="Return date"
            value={returnDate}
            minimumDate={minDate}
            placeholder="Pick a date"
            onChange={setDraft}
            disabled={busy}
          />
        </View>
      </View>

      <View style={styles.actions}>
        <Button onPress={() => void save()} disabled={busy} loading={busy}>
          {busy ? "Saving…" : active ? "Update" : "Turn on"}
        </Button>
        <Button variant="outline" onPress={() => void clearVacation()} disabled={busy || !active}>
          Turn off
        </Button>
      </View>

      <Reveal open={Boolean(message)} gap={BLOCK_GAP}>
        <Note kind={/Pick a return|cannot be in the past|Could not/i.test(shownMessage ?? "") ? "err" : "muted"}>{shownMessage}</Note>
      </Reveal>
    </View>
  )
}

const BLOCK_GAP = sp(4)

const styles = StyleSheet.create({
  block: { gap: BLOCK_GAP },
  banner: {
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: alpha(tones.amberStrong, 0.2),
    backgroundColor: alpha(tones.amberStrong, 0.05),
  },
  field: { gap: sp(1.5) },
  date: { maxWidth: rem(12) },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
})
