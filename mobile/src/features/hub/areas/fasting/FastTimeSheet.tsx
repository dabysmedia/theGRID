/**
 * Setting a fast's times: when you stopped eating (a fast started earlier than
 * the tap), the start of the fast under way, or a finished fast's start and
 * end. The fields and the wheel are the Log sleep sheet's (TimeWheel.tsx). A
 * clock time is read as the moment nearest the one it replaces (or, for a new
 * start, the latest one not ahead of now), and the line under the fields says
 * which day that is, so 11 PM never lands on the wrong night.
 */
import { format } from "date-fns"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import {
  fastTimesProblem,
  formatSpan,
  HOUR_MS,
  latestClockTime,
  latestFast,
  localDayKey,
  minutesOfDay,
  nearestClockTime,
  type FastRecord,
} from "@/lib/fasting-cycle"

import type { FastingState } from "~/features/hub/areas/fasting/data"
import type { FastTimeRequest } from "~/features/hub/areas/fasting/FastingDetail"
import { FASTING_COLOR } from "~/features/hub/areas/fasting/palette"
import { TimeFieldButton, TimeWheel } from "~/features/hub/areas/sleep/TimeWheel"
import { colors, fg, mutedFg, px, radius, sp, white } from "~/theme"
import { Button } from "~/ui/Button"
import { Collapse } from "~/ui/Collapse"
import { Press } from "~/ui/Press"
import { Sheet } from "~/ui/Sheet"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"

const pad = (n: number) => String(n).padStart(2, "0")
const toValue = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
const toMinutes = (value: string) => {
  const [h, m] = value.split(":").map(Number)
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0)
}

/** "Yesterday, 8:30 PM" */
function when(ms: number, now: number): string {
  const key = localDayKey(ms)
  const day =
    key === localDayKey(now) ? "Today" : key === localDayKey(now - 24 * HOUR_MS) ? "Yesterday" : format(ms, "EEE MMM d")
  return `${day}, ${format(ms, "h:mm a")}`
}

export function FastTimeSheet({
  request,
  onClose,
  fasting,
}: {
  /** What to set; null while the sheet is put away. */
  request: (FastTimeRequest & { key: number }) | null
  onClose: () => void
  fasting: FastingState
}) {
  const [shown, setShown] = useState(request)
  if (request && request !== shown) setShown(request)
  const title =
    shown?.kind === "startEarlier" ? "When did you stop eating?" : shown?.kind === "moveStart" ? "Move the start" : "Change this fast"
  const subtitle =
    shown?.kind === "startEarlier"
      ? "Your fast starts from your last bite."
      : shown?.kind === "moveStart"
        ? "Your window opens when the new start says."
        : "Set when it started and ended."

  return (
    <Sheet open={request != null} onClose={onClose} title={title} subtitle={subtitle} accent={FASTING_COLOR}>
      {/* A fresh set of fields for each opening. */}
      {shown ? <TimeFields key={shown.key} request={shown} fasting={fasting} onDone={onClose} /> : null}
    </Sheet>
  )
}

type Field = "start" | "end"

function TimeFields({
  request,
  fasting,
  onDone,
}: {
  request: FastTimeRequest
  fasting: FastingState
  onDone: () => void
}) {
  const [now] = useState(() => Date.now())
  const fast: FastRecord | null = request.kind === "startEarlier" ? null : request.fast
  const [start, setStart] = useState(() =>
    toValue(minutesOfDay(fast ? fast.startedAt : Math.floor((now - 30 * 60_000) / 300_000) * 300_000)),
  )
  const [end, setEnd] = useState(() => toValue(minutesOfDay(fast?.endedAt ?? now)))
  const [field, setField] = useState<Field | null>("start")
  const [saving, setSaving] = useState(false)

  // The neighbours a fast has to fit between (the list is newest first).
  const index = fast ? fasting.fasts.findIndex((other) => other.id === fast.id) : -1
  const older = index >= 0 ? fasting.fasts[index + 1] : latestFast(fasting.fasts)
  const newer = index > 0 ? fasting.fasts[index - 1] : null
  const previousEnd = older ? (older.endedAt ?? older.startedAt) : null

  // The clock times as instants.
  let startedAt: number
  if (!fast) startedAt = latestClockTime(now, toMinutes(start))
  else {
    startedAt = nearestClockTime(fast.startedAt, toMinutes(start))
    if (startedAt > now) startedAt = latestClockTime(now, toMinutes(start))
  }
  const endedAt = fast?.endedAt != null ? nearestClockTime(fast.endedAt, toMinutes(end)) : null
  const problem = fastTimesProblem({
    startedAt,
    endedAt,
    previousEnd,
    nextStart: newer ? newer.startedAt : null,
    now,
  })

  const save = async () => {
    if (problem || saving) return
    setSaving(true)
    const ok =
      request.kind === "startEarlier"
        ? await fasting.start(startedAt)
        : request.kind === "moveStart"
          ? await fasting.edit(request.fast.id, { startedAt })
          : await fasting.edit(request.fast.id, { startedAt, endedAt: endedAt ?? undefined })
    setSaving(false)
    if (ok) onDone()
  }

  const twoFields = request.kind === "edit" && endedAt != null
  const span = (endedAt ?? now) - startedAt
  const shownField: Field = field ?? "start"

  return (
    <View style={styles.body}>
      <View style={styles.fields}>
        <TimeFieldButton
          label={request.kind === "startEarlier" ? "Last bite" : "Started"}
          value={start}
          active={field === "start"}
          color={FASTING_COLOR}
          onPress={() => setField(field === "start" ? null : "start")}
        />
        {twoFields ? (
          <TimeFieldButton
            label="Ended"
            value={end}
            active={field === "end"}
            color={FASTING_COLOR}
            onPress={() => setField(field === "end" ? null : "end")}
          />
        ) : null}
      </View>

      <Collapse open={field != null} lazy duration={320}>
        <View style={styles.panelWrap}>
          <View style={styles.panel}>
            <View style={styles.panelHeader}>
              <Swap swapKey={shownField}>
                <T v="hudMicro">{shownField === "start" ? "Set the start" : "Set the end"}</T>
              </Swap>
              <Press onPress={() => setField(null)} hitSlop={12} accessibilityLabel="Done setting the time">
                <T size={px(12)} w="semibold" c={colors.foreground}>
                  Done
                </T>
              </Press>
            </View>
            <Swap swapKey={shownField}>
              <TimeWheel
                key={shownField}
                value={shownField === "start" ? start : end}
                onChange={shownField === "start" ? setStart : setEnd}
                color={FASTING_COLOR}
              />
            </Swap>
          </View>
        </View>
      </Collapse>

      {/* Which day each time lands on, and how long that makes the fast. */}
      <View style={styles.summary} accessibilityLiveRegion="polite">
        <T size={px(12)} c={fg(0.85)}>
          {twoFields ? `${when(startedAt, now)} → ${when(endedAt as number, now)}` : when(startedAt, now)}
        </T>
        <T size={px(11)} c={problem ? colors.destructive : mutedFg(0.75)}>
          {problem ?? (twoFields ? `${formatSpan(span)} fast` : `${formatSpan(span)} ago`)}
        </T>
      </View>

      <Button
        variant="solid"
        color={FASTING_COLOR}
        onPress={() => void save()}
        loading={saving}
        disabled={problem != null}
        size="lg"
      >
        {request.kind === "startEarlier" ? "Start fast from then" : "Save"}
      </Button>
      {fasting.error ? (
        <T size={px(11)} c={colors.destructive} style={styles.error}>
          {fasting.error}
        </T>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  body: { gap: sp(4) },
  fields: { flexDirection: "row", gap: sp(3) },
  panelWrap: { paddingTop: 0 },
  panel: {
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: "rgba(0, 0, 0, 0.2)",
    paddingHorizontal: sp(4),
    paddingTop: sp(3),
    paddingBottom: sp(2),
  },
  panelHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: sp(1) },
  summary: { gap: sp(1), alignItems: "center" },
  error: { textAlign: "center" },
})
