import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { FeedScroll } from "~/features/hub/feed/Feed"
import { colors, sp } from "~/theme"
import { AppBackground } from "~/ui/AppBackground"

/**
 * A bare feed for working on one hub area in isolation: the page background,
 * the hub's gutters and a FeedScroll, with no header. Used by the throwaway
 * routes under `src/app/dev/` while an area is being ported.
 */
export function HubPreview({ children }: { children: ReactNode }) {
  return (
    <View style={styles.screen}>
      <AppBackground />
      <SafeAreaView style={styles.fill} edges={["top", "left", "right"]}>
        <FeedScroll contentStyle={styles.content}>{children}</FeedScroll>
      </SafeAreaView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  content: { paddingHorizontal: sp(5.5), paddingTop: sp(4), paddingBottom: sp(16) },
})
