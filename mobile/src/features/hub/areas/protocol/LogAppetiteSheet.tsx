/**
 * The daily appetite check-in: hunger from 1 to 10 and a note. Port of
 * LogPeptideDailyDialog.tsx.
 */
import { useEffect, useState } from "react"
import { StyleSheet, View } from "react-native"

import { PEPTIDE_COLOR } from "@/lib/peptides"
import { formatDisplayDate, parseLocalDate } from "@/lib/utils"

import { apiSend, useLogSaved } from "~/data/query"
import { FormBlock, ReadoutCard, TextBox } from "~/features/hub/areas/protocol/formParts"
import { SheetError } from "~/features/hub/areas/water/sheetParts"
import { useActiveDate } from "~/state/ActiveDate"
import { sp } from "~/theme"
import { Button } from "~/ui/Button"
import { Segmented } from "~/ui/Field"
import { haptic } from "~/ui/haptics"
import { Sheet } from "~/ui/Sheet"

const LEVELS = Array.from({ length: 10 }, (_, index) => String(index + 1))

export function LogAppetiteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { activeDate } = useActiveDate()
  const logSaved = useLogSaved()
  const [hungerLevel, setHungerLevel] = useState(5)
  const [notes, setNotes] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setHungerLevel(5)
    setNotes("")
    setSubmitting(false)
    setError(null)
  }, [open])

  const submit = async () => {
    if (submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await apiSend("POST", "/api/peptides/daily", {
        date: activeDate,
        hungerLevel,
        sideEffects: [],
        notes: notes.trim() || null,
      })
      await logSaved()
      haptic("success")
      onClose()
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "Could not save that check-in.")
      haptic("error")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Log appetite"
      subtitle={formatDisplayDate(parseLocalDate(activeDate))}
      accent={PEPTIDE_COLOR}
      footer={
        <Button size="lg" onPress={() => void submit()} loading={submitting}>
          {submitting ? "Saving…" : `Save · hunger ${hungerLevel}/10`}
        </Button>
      }
    >
      <View style={styles.form}>
        <ReadoutCard label="Hunger" value={String(hungerLevel)} unit="/10 · 10 = very hungry" />

        <FormBlock label="Hunger level">
          <Segmented
            value={String(hungerLevel)}
            onChange={(value) => setHungerLevel(Number(value))}
            options={LEVELS.map((level) => ({ value: level, label: level }))}
          />
        </FormBlock>

        <FormBlock label="Notes">
          <TextBox value={notes} onChangeText={setNotes} placeholder="How's appetite today?" accessibilityLabel="Notes" />
        </FormBlock>

        {error ? <SheetError>{error}</SheetError> : null}
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  form: { gap: sp(5) },
})
