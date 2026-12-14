import { useEffect } from "react"
import { View } from "react-native"

import { showInHub } from "~/features/hub/hubView"
import { colors } from "~/theme"

/**
 * Settings lives in the hub (it replaces the profile there, the way the profile replaces the feed), so
 * this route only hands a link to `/settings` over: it shows Settings in the hub and goes back to it (or
 * replaces itself with the hub when the hub is not under it, as when the app is opened from a link).
 */
export default function SettingsRoute() {
  useEffect(() => {
    showInHub("settings")
  }, [])
  return <View style={{ flex: 1, backgroundColor: colors.background }} />
}
