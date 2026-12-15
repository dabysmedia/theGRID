/**
 * The end of the hub: a way to arrange it, and a quiet count of what is hidden.
 */
import { useRouter } from "expo-router"
import { SlidersHorizontal } from "lucide-react-native"
import { StyleSheet, View } from "react-native"

import { glassControl } from "~/features/hub/glass"
import { useHubLayout } from "~/features/hub/layout/hubLayout"
import { mutedFg, sp } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

export function HubLayoutFooter() {
  const router = useRouter()
  const { layout } = useHubLayout()
  const hidden = layout.hidden.length
  return (
    <View style={styles.footer}>
      <Press
        onPress={() => router.push("/hub-layout")}
        style={styles.button}
        accessibilityLabel="Arrange your hub"
        hitSlop={6}
      >
        <SlidersHorizontal size={sp(3.5)} color="#bdc9d2" strokeWidth={2} />
        <T v="xs" w="semibold" c="#bdc9d2">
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
    ...glassControl("#a5b6c2"),
  },
})
