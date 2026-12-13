/**
 * Your hub: which areas the hub shows and in what order (Settings → Your hub,
 * or the button at the end of the hub). The overview (grade, crew, rings)
 * always leads; everything below it is the reader's to arrange.
 */
import { useLocalSearchParams } from "expo-router"
import { Award, Info, RotateCcw } from "lucide-react-native"
import { ScrollView, StyleSheet, View } from "react-native"
import Animated from "react-native-reanimated"

import { AreaPicker } from "~/features/hub/layout/AreaPicker"
import { HUB_AREAS, useHubLayout, type HubArea } from "~/features/hub/layout/hubLayout"
import { useUser } from "~/session/SessionContext"
import { colors, mutedFg, radius, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { SCREEN_GUTTER, Screen } from "~/ui/Screen"
import { T } from "~/ui/Text"
import { enter, exit } from "~/ui/motion"

export function HubLayoutScreen() {
  const { from } = useLocalSearchParams<{ from?: string }>()
  const user = useUser()
  const { layout, update, ready } = useHubLayout()
  // Protocol is offered only while it is switched on (Settings → Protocol).
  const protocolOn = user.protocolEnabled === true
  const listed = layout.order.filter((area) => area !== "protocol" || protocolOn)
  const isDefault =
    layout.hidden.length === 0 && layout.order.every((area, index) => area === HUB_AREAS[index])

  const reorder = (next: HubArea[]) => {
    // Anything not listed keeps its place at the end.
    update({ order: [...next, ...layout.order.filter((area) => !next.includes(area))] })
  }
  const toggle = (area: HubArea, shown: boolean) => {
    update({ hidden: shown ? layout.hidden.filter((other) => other !== area) : [...layout.hidden, area] })
  }

  return (
    <Screen title="Your hub" backLabel={from === "settings" ? "Settings" : "Overview"} scroll={false}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <T v="sm" c={mutedFg(0.9)} style={styles.intro}>
          Keep the areas you use and drag them into your order. Hold a row, or grab its handle, to move it.
        </T>

        {/* What always comes first, for the reader's bearings. */}
        <View style={styles.fixed}>
          <Award size={sp(4)} color={colors.primary} strokeWidth={2} />
          <T v="xs" c={mutedFg(0.85)} style={styles.flex}>
            Your grade, the crew and the rings always lead the hub.
          </T>
        </View>

        {ready && <AreaPicker order={listed} hidden={layout.hidden} onReorder={reorder} onToggle={toggle} />}

        <View style={styles.note}>
          <Info size={sp(3.5)} color={mutedFg(0.7)} strokeWidth={2} />
          <T v="xs" c={mutedFg(0.75)} style={styles.flex}>
            Hiding an area only takes it off your hub. Everything it tracks still counts toward your grade, and
            nothing logged or synced is lost. A ring goes with its area.
          </T>
        </View>

        {!isDefault && (
          <Animated.View entering={enter.fade} exiting={exit.fade} style={styles.resetRow}>
            <Press
              onPress={() => update({ order: [...HUB_AREAS], hidden: [] })}
              style={styles.reset}
              accessibilityLabel="Show every area in the default order"
              hitSlop={6}
            >
              <RotateCcw size={sp(3.5)} color={mutedFg(0.85)} strokeWidth={2} />
              <T v="xs" w="semibold" c={mutedFg(0.85)}>
                Reset to default
              </T>
            </Press>
          </Animated.View>
        )}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: SCREEN_GUTTER, paddingTop: sp(3), paddingBottom: sp(16), gap: sp(4) },
  intro: { maxWidth: sp(90) },
  flex: { flex: 1 },
  fixed: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2.5),
    paddingHorizontal: sp(3.5),
    paddingVertical: sp(3),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.12),
  },
  note: { flexDirection: "row", alignItems: "flex-start", gap: sp(2), paddingHorizontal: sp(1) },
  resetRow: { alignItems: "center" },
  reset: {
    minHeight: sp(9),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    paddingHorizontal: sp(3.5),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
  },
})
