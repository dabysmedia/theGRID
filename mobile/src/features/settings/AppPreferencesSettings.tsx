/**
 * Settings → App experience: haptics, screen wake, pull to refresh, reduce motion.
 * Saved per profile on this device. Port of src/components/AppPreferencesSettings.tsx.
 */
import type { LucideIcon } from "lucide-react-native"
import { Hand, RefreshCw, Smartphone, Wind } from "lucide-react-native"
import { StyleSheet, View } from "react-native"

import { useAppPreferences, type AppPreferences } from "~/features/settings/appPreferences"
import { IconChip, Toggle, relaxed } from "~/features/settings/parts"
import { colors, rem, sp, white } from "~/theme"
import { T } from "~/ui/Text"

type PreferenceRow = {
  key: keyof AppPreferences
  icon: LucideIcon
  title: string
  description: string
}

const ROWS: PreferenceRow[] = [
  {
    key: "haptics",
    icon: Hand,
    title: "Haptic feedback",
    description: "Buzz when you log a set, a rest timer ends, or a barcode scans.",
  },
  {
    key: "keepAwake",
    icon: Smartphone,
    title: "Keep screen on during workouts",
    description: "Stops your phone from locking between sets while a workout is running.",
  },
  {
    key: "pullToRefresh",
    icon: RefreshCw,
    title: "Pull to refresh",
    description: "Pull down at the top of a page to re-sync health data.",
  },
  {
    key: "reduceMotion",
    icon: Wind,
    title: "Reduce motion",
    description: "Turns off page and card animations, even if your phone's motion setting is on.",
  },
]

export function AppPreferencesSettings() {
  const { prefs, update, ready } = useAppPreferences()
  return (
    <View>
      {ROWS.map((row, index) => {
        const checked = prefs[row.key]
        return (
          <View key={row.key} style={[styles.row, index === 0 ? styles.first : null, index === ROWS.length - 1 ? styles.last : null]}>
            <IconChip icon={row.icon} tone={checked ? "primary" : "neutral"} size="sm" />
            <View style={styles.text}>
              <T v="sm" w="semibold">
                {row.title}
              </T>
              <T v="xs" c={colors.mutedForeground} style={styles.description}>
                {row.description}
              </T>
            </View>
            <Toggle
              value={checked}
              onValueChange={(value) => update({ [row.key]: value })}
              disabled={!ready}
              label={`${row.title}. ${row.description}`}
            />
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    paddingVertical: sp(3.5),
    borderTopWidth: 1,
    borderTopColor: white(0.07),
  },
  first: { paddingTop: 0, borderTopWidth: 0 },
  last: { paddingBottom: 0 },
  text: { flex: 1, minWidth: 0 },
  description: { lineHeight: relaxed(rem(0.75)) },
})
