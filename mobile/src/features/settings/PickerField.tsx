/**
 * A date or time field: the web's `<input type="date">` / `<input type="time">`.
 * It reads the way those inputs do on an iPhone ("Oct 12, 2026", "9:00 AM") and opens the
 * system picker: in a sheet on iOS, as the system dialog on Android. The browser build has
 * no native picker, so there the value is typed (yyyy-MM-dd / HH:mm).
 *
 * Values stay in the web's own formats: "yyyy-MM-dd" for a date, "HH:mm" for a time.
 */
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker"
import { format } from "date-fns"
import { CalendarDays, Clock } from "lucide-react-native"
import { useState } from "react"
import { Platform, StyleSheet, TextInput, View } from "react-native"

import { formatDate, parseLocalDate } from "@/lib/utils"

import { ValueChange } from "~/features/profile/motion"
import { colors, mutedFg, radius, rem, sp, white } from "~/theme"
import { Button } from "~/ui/Button"
import { Press } from "~/ui/Press"
import { Sheet } from "~/ui/Sheet"
import { T, fontFamily } from "~/ui/Text"

type Mode = "date" | "time"

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

function isValid(mode: Mode, value: string): boolean {
  if (mode === "time") return TIME_RE.test(value)
  return DATE_RE.test(value) && !Number.isNaN(parseLocalDate(value).getTime())
}

function toDate(mode: Mode, value: string, fallback: Date): Date {
  if (!isValid(mode, value)) return fallback
  if (mode === "date") return parseLocalDate(value)
  const [hours, minutes] = value.split(":").map(Number)
  const date = new Date()
  date.setHours(hours, minutes, 0, 0)
  return date
}

const fromDate = (mode: Mode, date: Date) => (mode === "date" ? formatDate(date) : format(date, "HH:mm"))
const display = (mode: Mode, date: Date) => format(date, mode === "date" ? "MMM d, yyyy" : "h:mm a")

export function PickerField({
  mode,
  label,
  value,
  onChange,
  minimumDate,
  placeholder,
  disabled = false,
  compact = false,
}: {
  mode: Mode
  /** Names the field for VoiceOver and titles the picker sheet. */
  label: string
  /** "yyyy-MM-dd" or "HH:mm"; empty when nothing is chosen yet. */
  value: string
  onChange: (value: string) => void
  /** Earliest date that can be picked, "yyyy-MM-dd". */
  minimumDate?: string
  /** Shown while empty. */
  placeholder?: string
  disabled?: boolean
  /** The small field a reminder's time sits in (`h-8 w-[7rem] text-xs`). */
  compact?: boolean
}) {
  // The date the picker is turned to while its sheet is open (iOS).
  const [draft, setDraft] = useState<Date | null>(null)
  // What is being typed, until it reads as a full value (browser build).
  const [typed, setTyped] = useState<string | null>(null)

  const min = minimumDate && isValid("date", minimumDate) ? parseLocalDate(minimumDate) : undefined
  const current = toDate(mode, value, min ?? new Date())
  const Icon = mode === "date" ? CalendarDays : Clock
  const textStyle = compact ? styles.textCompact : styles.text
  const shown = isValid(mode, value) ? display(mode, current) : null

  if (Platform.OS === "web") {
    return (
      <View style={[styles.field, compact ? styles.fieldCompact : null, disabled ? styles.disabled : null]}>
        <TextInput
          accessibilityLabel={label}
          value={typed ?? value}
          editable={!disabled}
          placeholder={mode === "date" ? "yyyy-mm-dd" : "hh:mm"}
          placeholderTextColor={mutedFg(0.6)}
          selectionColor={colors.primary}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={mode === "date" ? 10 : 5}
          onChangeText={(next) => {
            setTyped(next)
            if (isValid(mode, next) && (mode === "time" || !minimumDate || next >= minimumDate)) onChange(next)
          }}
          onBlur={() => setTyped(null)}
          style={[styles.input, textStyle]}
        />
        <Icon size={compact ? sp(3.5) : sp(4)} color={mutedFg(0.5)} strokeWidth={2} />
      </View>
    )
  }

  const open = () => {
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: current,
        mode,
        minimumDate: min,
        is24Hour: false,
        onValueChange: (_event, date) => onChange(fromDate(mode, date)),
      })
      return
    }
    setDraft(current)
  }

  return (
    <>
      <Press
        onPress={open}
        disabled={disabled}
        accessibilityLabel={`${label}, ${shown ?? placeholder ?? "not set"}`}
        accessibilityHint={mode === "date" ? "Opens the date picker" : "Opens the time picker"}
        style={[styles.field, compact ? styles.fieldCompact : null]}
        hitSlop={compact ? 6 : 0}
      >
        {/* A newly picked date or time settles into the field. */}
        <ValueChange value={shown ?? ""} style={styles.value}>
          <T tabular numberOfLines={1} c={shown ? colors.foreground : mutedFg(0.6)} style={textStyle}>
            {shown ?? placeholder ?? ""}
          </T>
        </ValueChange>
        <Icon size={compact ? sp(3.5) : sp(4)} color={mutedFg(0.5)} strokeWidth={2} />
      </Press>
      <Sheet
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={label}
        scroll={false}
        footer={
          <Button
            variant="solid"
            onPress={() => {
              if (draft) onChange(fromDate(mode, draft))
              setDraft(null)
            }}
          >
            Done
          </Button>
        }
      >
        <View style={styles.picker}>
          {draft ? (
            <DateTimePicker
              value={draft}
              mode={mode}
              display={mode === "date" ? "inline" : "spinner"}
              themeVariant="dark"
              accentColor={colors.primary}
              minimumDate={min}
              onValueChange={(_event, date) => setDraft(date)}
            />
          ) : null}
        </View>
      </Sheet>
    </>
  )
}

const styles = StyleSheet.create({
  field: {
    minHeight: sp(10),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: sp(3),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
  },
  fieldCompact: { minHeight: sp(8), width: rem(7), paddingHorizontal: sp(2.5) },
  disabled: { opacity: 0.5 },
  value: { flex: 1, minWidth: 0 },
  input: { flex: 1, minWidth: 0, paddingVertical: 0, color: colors.foreground },
  text: { fontFamily: fontFamily.regular, fontSize: rem(1), lineHeight: rem(1.5) },
  textCompact: { fontFamily: fontFamily.regular, fontSize: rem(0.75), lineHeight: rem(1) },
  picker: { flex: 1, paddingHorizontal: sp(3), paddingTop: sp(2), alignItems: "center" },
})
