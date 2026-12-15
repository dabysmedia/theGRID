/**
 * Settings → Alerts: which reminders THEGRID sends and at what local time.
 * Port of src/components/PushNotificationManager.tsx.
 *
 * The reminder choices are stored on the server and drive the web app's push, so they are
 * ported in full. The web's "Enable notifications on this device" control is web push
 * (a service worker subscription); the server has no way to notify this app yet, so one
 * quiet line stands in its place.
 */
import type { LucideIcon } from "lucide-react-native"
import {
  Activity,
  BarChart3,
  Bed,
  Bell,
  CheckSquare,
  Dumbbell,
  Flame,
  Footprints,
  Moon,
  NotebookPen,
  Scale,
  Timer,
  Utensils,
} from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import {
  NOTIFICATION_BY_KEY,
  NOTIFICATION_CATALOG,
  NOTIFICATION_CATEGORIES,
  type NotificationDef,
  type NotificationIconName,
  type NotificationKey,
} from "@/lib/notifications/catalog"

import { ApiError } from "~/api/client"
import { useApi } from "~/data/query"
import { Reveal, useHeld } from "~/features/profile/motion"
import { request, serverError } from "~/features/settings/api"
import { BlockHeading, HudDivider, Note, Small, SourceIcon, Toggle, snug } from "~/features/settings/parts"
import { PickerField } from "~/features/settings/PickerField"
import { alpha, colors, mutedFg, px, radius, sp, white } from "~/theme"
import { Defer } from "~/ui/Defer"
import { haptic } from "~/ui/haptics"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"

type PreferenceState = { enabled: boolean; timeOfDay: string | null }
type PreferenceRow = PreferenceState & { key: NotificationKey }

const ICON_MAP: Record<NotificationIconName, LucideIcon> = {
  utensils: Utensils,
  scale: Scale,
  bed: Bed,
  moon: Moon,
  pen: NotebookPen,
  footprints: Footprints,
  activity: Activity,
  checkSquare: CheckSquare,
  barChart: BarChart3,
  timer: Timer,
  flame: Flame,
  dumbbell: Dumbbell,
}

const BY_CATEGORY = NOTIFICATION_CATEGORIES.map((category) => ({
  ...category,
  defs: NOTIFICATION_CATALOG.filter((def) => def.category === category.key),
})).filter((category) => category.defs.length > 0)

export function AlertsSettings() {
  const { data, isLoading, error: loadError, refetch } = useApi<{ preferences: PreferenceRow[] }>(
    "/api/notifications/preferences",
  )
  // Changes made here that the server has not confirmed (or re-sent) yet.
  const [local, setLocal] = useState<Partial<Record<NotificationKey, PreferenceState>>>({})
  const [savingKey, setSavingKey] = useState<NotificationKey | null>(null)
  const [message, setMessage] = useState("")
  const shownMessage = useHeld(message)

  const stateOf = (def: NotificationDef): PreferenceState => {
    const row = data?.preferences.find((r) => r.key === def.key && r.key in NOTIFICATION_BY_KEY)
    return (
      local[def.key] ??
      (row ? { enabled: row.enabled, timeOfDay: row.timeOfDay } : { enabled: def.defaultEnabled, timeOfDay: def.defaultTime ?? null })
    )
  }

  const savePref = async (def: NotificationDef, partial: Partial<PreferenceState>) => {
    const key = def.key
    setSavingKey(key)
    setMessage("")
    setLocal((all) => ({ ...all, [key]: { ...stateOf(def), ...partial } }))
    let saved = false
    try {
      const reply = await request("PATCH", "/api/notifications/preferences", { updates: [{ key, ...partial }] })
      saved = reply.ok
      if (!reply.ok) setMessage(serverError(reply, "Failed to save."))
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : "Failed to save.")
    }
    if (saved) {
      haptic("success")
      await refetch()
    } else {
      haptic("error")
    }
    // The server's copy is the truth again: the saved value, or the old one after a failure.
    setLocal((all) => {
      const { [key]: _done, ...rest } = all
      return rest
    })
    setSavingKey(null)
  }

  return (
    <View style={styles.block}>
      <BlockHeading icon={Bell} title="Push notifications">
        Get reminders at the right time — log lunch when it&apos;s noon, hear when your fast ends, never forget
        weigh-in.
      </BlockHeading>

      <Small c={mutedFg(0.7)} leading="relaxed">
        Notifications to this app are not available yet. Your choices below still apply to THEGRID on the web.
      </Small>

      <Reveal open={Boolean(message)} gap={BLOCK_GAP}>
        <Note kind="err">{shownMessage}</Note>
      </Reveal>

      <View style={styles.reminders}>
        <HudDivider />
        <View style={styles.intro}>
          <T size={px(10)} w="bold" c={mutedFg(0.55)} accessibilityRole="header" style={styles.remindersTitle}>
            Reminders
          </T>
          <Small c={mutedFg(0.7)} leading="relaxed">
            Toggle each reminder, and pick the local time you want to hear from THEGRID.
          </Small>
        </View>

        <Swap swapKey={isLoading ? "loading" : data ? "ready" : "error"}>
        {isLoading ? (
          <Small c={mutedFg(0.7)}>Loading preferences…</Small>
        ) : !data ? (
          <Note kind="err">{loadError?.message ?? "Could not load your reminders."}</Note>
        ) : (
          <View style={styles.categories}>
            {/* A dozen reminders with their pickers: built a category a frame, so the list never stalls the screen. */}
            {BY_CATEGORY.map((category, index) => (
              <Defer key={category.key} immediate={index === 0}>
              <View style={styles.category}>
                <T size={px(10)} w="semibold" c={mutedFg(0.55)} accessibilityRole="header" style={styles.categoryTitle}>
                  {category.label}
                </T>
                <View style={styles.rows}>
                  {category.defs.map((def) => {
                    const state = stateOf(def)
                    const saving = savingKey === def.key
                    return (
                      <View key={def.key} style={styles.row}>
                        <View style={styles.rowIcon}>
                          <SourceIcon icon={ICON_MAP[def.icon]} small />
                        </View>
                        <View style={styles.rowText}>
                          <T size={px(12)} w="medium" style={{ lineHeight: snug(px(12)) }}>
                            {def.title}
                          </T>
                          <Small c={mutedFg(0.75)} leading="snug">
                            {def.description}
                          </Small>
                          {/* The time grows in under a reminder as it is switched on, and folds away when it is off. */}
                          {def.timeEditable ? (
                            <Reveal open={state.enabled} gap={ROW_TEXT_GAP}>
                            <View style={styles.time}>
                              <PickerField
                                mode="time"
                                compact
                                label={`${def.title} time`}
                                value={state.timeOfDay ?? def.defaultTime ?? "09:00"}
                                onChange={(next) => void savePref(def, { timeOfDay: next || null })}
                                disabled={saving}
                              />
                            </View>
                            </Reveal>
                          ) : null}
                          {!def.timeEditable ? (
                            <T size={px(10)} c={mutedFg(0.55)} style={styles.eventBased}>
                              Event-based
                            </T>
                          ) : null}
                        </View>
                        <Toggle
                          value={state.enabled}
                          onValueChange={(enabled) => void savePref(def, { enabled })}
                          disabled={saving}
                          label={`Enable ${def.title}`}
                        />
                      </View>
                    )
                  })}
                </View>
              </View>
              </Defer>
            ))}
          </View>
        )}
        </Swap>
      </View>
    </View>
  )
}

const BLOCK_GAP = sp(5)
const ROW_TEXT_GAP = sp(1)

const styles = StyleSheet.create({
  block: { gap: BLOCK_GAP },
  reminders: { gap: sp(5) },
  intro: { gap: sp(1) },
  remindersTitle: { textTransform: "uppercase", letterSpacing: px(10) * 0.22 },
  categories: { gap: sp(5) },
  category: { gap: sp(2) },
  categoryTitle: { textTransform: "uppercase", letterSpacing: px(10) * 0.18 },
  rows: { gap: sp(1.5) },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: sp(3),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.016),
    backgroundColor: alpha(colors.muted, 0.05),
  },
  rowIcon: { marginTop: sp(0.5) },
  rowText: { flex: 1, minWidth: 0, gap: ROW_TEXT_GAP },
  time: { paddingTop: sp(1), alignSelf: "flex-start" },
  eventBased: { textTransform: "uppercase", letterSpacing: px(10) * 0.14 },
})
