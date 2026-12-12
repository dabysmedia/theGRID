import { Pressable, StyleSheet, Text, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

// Shared with the web app, read where it lives: both agree on which day it is.
import { stepsDayKey } from "@/lib/steps-day"

import { API_URL } from "~/api/client"
import { Avatar } from "~/components/Avatar"
import { useSession } from "~/session/SessionContext"
import { colors, radius } from "~/theme"

function formatDayKey(dayKey: string): string {
  const [year, month, day] = dayKey.split("-").map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  })
}

export default function HomeScreen() {
  const { state, signOut } = useSession()
  if (state.status !== "signedIn") return null
  const { user } = state

  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const trackingDay = stepsDayKey(new Date(), timeZone)

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.content}>
        <View style={styles.header}>
          <Avatar profile={user} size={52} />
          <View style={styles.headerText}>
            <Text style={styles.name}>{user.name}</Text>
            <Text style={styles.muted}>{formatDayKey(trackingDay)}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.heading}>Nothing to track here yet</Text>
          <Text style={styles.body}>
            This is the start of the iOS app. Trackers arrive one at a time; until then, keep logging in the web app.
          </Text>
          {API_URL && <Text style={styles.muted}>Connected to {API_URL}</Text>}
        </View>

        <Pressable
          style={({ pressed }) => [styles.signOut, pressed && styles.signOutPressed]}
          onPress={signOut}
          accessibilityRole="button"
        >
          <Text style={styles.signOutText}>Lock profile</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flex: 1, padding: 24, gap: 20 },
  header: { flexDirection: "row", alignItems: "center", gap: 14 },
  headerText: { gap: 2 },
  name: { color: colors.foreground, fontSize: 24, fontWeight: "800" },
  muted: { color: colors.mutedForeground, fontSize: 14 },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius,
    padding: 20,
    gap: 10,
  },
  heading: { color: colors.foreground, fontSize: 18, fontWeight: "700" },
  body: { color: colors.foreground, fontSize: 15, lineHeight: 21 },
  signOut: {
    marginTop: "auto",
    minHeight: 50,
    borderRadius: radius,
    borderColor: colors.border,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  signOutPressed: { backgroundColor: colors.muted },
  signOutText: { color: colors.foreground, fontSize: 16, fontWeight: "600" },
})
