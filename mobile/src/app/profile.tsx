import { StyleSheet, View } from "react-native"

import { API_URL } from "~/api/client"
import { Avatar } from "~/components/Avatar"
import { useSession, useUser } from "~/session/SessionContext"
import { colors, mutedFg, px, rem, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { Screen } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** Placeholder until the web app's ProfilePanel is ported: who is signed in, and locking the profile. */
export default function ProfileScreen() {
  const user = useUser()
  const { signOut } = useSession()
  return (
    <Screen title="Profile">
      <View style={styles.card}>
        <Avatar profile={user} size={sp(14)} />
        <View style={styles.text}>
          <T v="xl" w="bold">
            {user.name}
          </T>
          {API_URL && (
            <T size={px(11)} c={mutedFg(0.75)} numberOfLines={1}>
              {API_URL}
            </T>
          )}
        </View>
      </View>
      <Press onPress={signOut} feedback="medium" style={styles.lock}>
        <T v="sm" w="semibold">
          Lock profile
        </T>
      </Press>
    </Screen>
  )
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(4),
    padding: sp(4),
    borderRadius: rem(1),
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.03),
  },
  text: { flex: 1, minWidth: 0, gap: sp(0.5) },
  lock: {
    minHeight: sp(11),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: colors.border,
  },
})
