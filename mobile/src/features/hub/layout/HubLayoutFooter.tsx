/**
 * The end of the hub: a way to arrange it, and a quiet count of what is hidden.
 */
import { useRouter } from "expo-router"
import { SlidersHorizontal } from "lucide-react-native"
import { StyleSheet, View } from "react-native"

import { useHubLayout } from "~/features/hub/layout/hubLayout"
import { useUser } from "~/session/SessionContext"
import { mutedFg, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

export function HubLayoutFooter() {
  const router = useRouter()
  const user = useUser()
  const { layout } = useHubLayout()
  const hidden = layout.hidden.filter((area) => area !== "protocol" || user.protocolEnabled === true).length
  return (
    <View style={styles.footer}>
      <Press
        onPress={() => router.push("/hub-layout")}
        style={styles.button}
        accessibilityLabel="Arrange your hub"
        hitSlop={6}
      >
        <SlidersHorizontal size={sp(3.5)} color={mutedFg(0.9)} strokeWidth={2} />
        <T v="xs" w="semibold" c={mutedFg(0.9)}>
          Arrange your hub
        </T>
      </Press>
      {hidden > 0 && (
        <T v="xs" c={mutedFg(0.6)}>
          {hidden === 1 ? "1 area hidden" : `${hidden} areas hidden`}
        </T>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  footer: { alignItems: "center", gap: sp(2), paddingTop: sp(2) },
  button: {
    minHeight: sp(10),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: sp(4),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
  },
})
