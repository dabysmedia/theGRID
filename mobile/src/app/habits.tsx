import { useEffect } from "react"
import { View } from "react-native"

import { showInHub } from "~/features/hub/hubView"
import { colors } from "~/theme"

/**
 * Habits lives in the hub (it replaces the feed there, as the profile does), so this route only hands a
 * link to `/habits` over: it shows Habits in the hub and goes back to it (or replaces itself with the hub
 * when the hub is not under it, as when the app is opened from a link).
 */
export default function HabitsRoute() {
  useEffect(() => {
    showInHub("habits")
  }, [])
  return <View style={{ flex: 1, backgroundColor: colors.background }} />
}
