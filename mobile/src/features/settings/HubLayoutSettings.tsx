/**
 * Settings → Your hub: what the hub shows now, and the way into arranging it.
 */
import { useRouter } from "expo-router"
import { ChevronRight } from "lucide-react-native"
import { StyleSheet, View } from "react-native"

import { HUB_AREA_META, useHubLayout } from "~/features/hub/layout/hubLayout"
import { useUser } from "~/session/SessionContext"
import { colors, mutedFg, radius, sp, white, wash } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

export function HubLayoutSettings() {
  const router = useRouter()
  const user = useUser()
  const { layout, visible } = useHubLayout()
  const listed = layout.order.filter((area) => area !== "protocol" || user.protocolEnabled === true)
  const shown = visible.filter((area) => listed.includes(area))
  return (
    <Press
      onPress={() => router.push({ pathname: "/hub-layout", params: { from: "settings" } })}
      style={styles.row}
      accessibilityLabel={`Arrange your hub. ${shown.length} of ${listed.length} areas showing`}
    >
      <View style={styles.text}>
        <T v="sm" w="semibold">
          {shown.length === listed.length ? "Every area showing" : `${shown.length} of ${listed.length} areas showing`}
        </T>
        <View style={styles.dots}>
          {shown.map((area) => (
            <View
              key={area}
              style={[styles.dot, { backgroundColor: wash(HUB_AREA_META[area].color, 70) }]}
              accessibilityElementsHidden
            />
          ))}
        </View>
        <T v="xs" c={colors.mutedForeground} numberOfLines={1}>
          {shown.length ? `${HUB_AREA_META[shown[0]].title} first` : "Only the overview"}
        </T>
      </View>
      <View style={styles.cta}>
        <T v="xs" w="semibold" c={mutedFg(0.9)}>
          Arrange
        </T>
        <ChevronRight size={sp(4)} color={mutedFg(0.9)} strokeWidth={2} />
      </View>
    </Press>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingTop: sp(4) },
  text: { flex: 1, gap: sp(1.5) },
  dots: { flexDirection: "row", gap: sp(1.5) },
  dot: { width: sp(2), height: sp(2), borderRadius: 9999 },
  cta: {
    minHeight: sp(9),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    paddingLeft: sp(3),
    paddingRight: sp(2),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
  },
})
