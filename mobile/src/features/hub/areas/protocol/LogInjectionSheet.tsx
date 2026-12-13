/**
 * Log one injection: compound, dose (preset or custom), site (rotated on from
 * the last one), time and a note. Port of LogPeptideInjectionDialog.tsx.
 */
import { format } from "date-fns"
import { useEffect, useState } from "react"
import { StyleSheet, View } from "react-native"

import {
  COMPOUNDS,
  DOSE_PRESETS_MG,
  INJECTION_SITES,
  PEPTIDE_COLOR,
  coerceInjectionSite,
  injectionSiteLabel,
  type InjectionSiteId,
} from "@/lib/peptides"
import { formatDisplayDate, parseLocalDate } from "@/lib/utils"

import { apiSend, useLogSaved } from "~/data/query"
import { FormBlock, ReadoutCard, TextBox } from "~/features/hub/areas/protocol/formParts"
import { PeptideVial } from "~/features/hub/areas/protocol/PeptideVial"
import { SheetError } from "~/features/hub/areas/water/sheetParts"
import { useActiveDate } from "~/state/ActiveDate"
import { rem, sp } from "~/theme"
import { Button } from "~/ui/Button"
import { Segmented } from "~/ui/Field"
import { haptic } from "~/ui/haptics"
import { Sheet } from "~/ui/Sheet"

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/
const SITE_ORDER: InjectionSiteId[] = INJECTION_SITES.map((site) => site.id)

export function LogInjectionSheet({
  open,
  onClose,
  lastSiteUsed,
}: {
  open: boolean
  onClose: () => void
  lastSiteUsed: string | null
}) {
  const { activeDate } = useActiveDate()
  const logSaved = useLogSaved()
  const [compound, setCompound] = useState<string>("retatrutide")
  const [doseMg, setDoseMg] = useState(4)
  const [customDose, setCustomDose] = useState("")
  const [injectionSite, setInjectionSite] = useState<InjectionSiteId>("abd")
  const [injectionTime, setInjectionTime] = useState(() => format(new Date(), "HH:mm"))
  const [notes, setNotes] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Each opening starts fresh, with the site moved on from the last one used.
  useEffect(() => {
    if (!open) return
    setCompound("retatrutide")
    setDoseMg(4)
    setCustomDose("")
    setInjectionTime(format(new Date(), "HH:mm"))
    setNotes("")
    setSubmitting(false)
    setError(null)
    const last = lastSiteUsed ? SITE_ORDER.indexOf(coerceInjectionSite(lastSiteUsed)) : -1
    setInjectionSite(SITE_ORDER[(last + 1) % SITE_ORDER.length] ?? "abd")
  }, [open, lastSiteUsed])

  const effectiveDose = customDose.trim() ? Number(customDose.replace(",", ".")) : doseMg
  const doseValid = Number.isFinite(effectiveDose) && effectiveDose > 0
  const time = TIME.exec(injectionTime.trim())
  const valid = doseValid && time != null

  const submit = async () => {
    if (!valid || !time || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const injectedAt = parseLocalDate(activeDate)
      injectedAt.setHours(Number(time[1]), Number(time[2]), 0, 0)
      await apiSend("POST", "/api/peptides", {
        date: activeDate,
        injectedAt: injectedAt.toISOString(),
        compound,
        doseMg: effectiveDose,
        injectionSite,
        sideEffects: [],
        notes: notes.trim() || null,
      })
      await logSaved()
      haptic("success")
      onClose()
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "Could not log that injection.")
      haptic("error")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Log injection"
      subtitle={`Retatrutide · ${formatDisplayDate(parseLocalDate(activeDate))}`}
      accent={PEPTIDE_COLOR}
      footer={
        <Button size="lg" onPress={() => void submit()} disabled={!valid} loading={submitting}>
          {submitting ? "Saving…" : doseValid ? `Log ${effectiveDose} mg · ${injectionSiteLabel(injectionSite)}` : "Log injection"}
        </Button>
      }
    >
      <View style={styles.form}>
        <ReadoutCard
          label="Dose"
          value={doseValid ? String(effectiveDose) : "—"}
          unit="mg"
          note={lastSiteUsed ? `Last site · ${injectionSiteLabel(lastSiteUsed)} — rotate suggested` : null}
        >
          <View style={styles.vial}>{open ? <PeptideVial size={rem(4)} doseMg={doseValid ? effectiveDose : null} /> : null}</View>
        </ReadoutCard>

        <FormBlock label="Compound">
          <Segmented
            value={compound}
            onChange={setCompound}
            options={COMPOUNDS.map((item) => ({ value: item.id as string, label: item.label }))}
          />
        </FormBlock>

        <FormBlock label="Dose presets">
          <Segmented
            value={customDose ? "" : String(doseMg)}
            onChange={(value) => {
              setDoseMg(Number(value))
              setCustomDose("")
            }}
            options={DOSE_PRESETS_MG.map((mg) => ({ value: String(mg), label: `${mg} mg` }))}
          />
          <TextBox
            value={customDose}
            onChangeText={setCustomDose}
            keyboardType="decimal-pad"
            placeholder="Custom dose (mg)"
            accessibilityLabel="Custom dose (mg)"
          />
        </FormBlock>

        <FormBlock label="Injection site">
          <Segmented
            value={injectionSite}
            onChange={setInjectionSite}
            options={INJECTION_SITES.map((site) => ({ value: site.id, label: site.shortLabel }))}
          />
        </FormBlock>

        <FormBlock label="Injection time">
          <TextBox
            value={injectionTime}
            onChangeText={setInjectionTime}
            keyboardType="numbers-and-punctuation"
            placeholder="HH:MM (24-hour)"
            maxLength={5}
            accessibilityLabel="Injection time, 24-hour HH:MM"
          />
          {injectionTime.trim() !== "" && !time ? <SheetError>Enter the time as HH:MM, for example 08:30 or 20:15.</SheetError> : null}
        </FormBlock>

        <FormBlock label="Notes">
          <TextBox
            value={notes}
            onChangeText={setNotes}
            placeholder="Optional — titration, vial, etc."
            accessibilityLabel="Notes"
          />
        </FormBlock>

        {error ? <SheetError>{error}</SheetError> : null}
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  form: { gap: sp(5) },
  // Room for the dose badge that hangs off the ring's corner.
  vial: { marginBottom: sp(5), marginTop: sp(1) },
})
