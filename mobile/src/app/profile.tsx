import { useEffect } from "react"
import { View } from "react-native"

import { showProfileInHub } from "~/features/profile/profileView"
import { colors } from "~/theme"

/**
 * Profile lives in the hub now (the hub shows it in place of its feed), so this route only hands a
 * link to `/profile` over: it shows the profile in the hub and goes back to it (or replaces itself
 * with the hub when the hub is not under it, as when the app is opened from a link).
 */
export default function ProfileRoute() {
  useEffect(() => {
    showProfileInHub()
  }, [])
  return <View style={{ flex: 1, backgroundColor: colors.background }} />
}
