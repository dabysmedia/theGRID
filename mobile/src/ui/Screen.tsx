import { useRouter } from "expo-router"
import { ChevronLeft } from "lucide-react-native"
import type { ReactNode } from "react"
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { AppDock } from "~/features/dock/AppDock"
import { colors, mutedFg, px, sp, white } from "~/theme"
import { AppBackground } from "~/ui/AppBackground"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/** Side gutter every screen shares with the hub. */
export const SCREEN_GUTTER = sp(5.5)

/**
 * A pushed screen: the page background, a back row ("‹ Overview", like the web
 * app's HubBackToOverview) with the screen's title, then the content. The
 * native back swipe works as well as the back row.
 */
export function Screen({
  title,
  backLabel = "Overview",
  trailing,
  children,
  scroll = true,
  dock = true,
  contentStyle,
}: {
  title: string
  /** Where the back row returns to. */
  backLabel?: string
  /** Control at the right of the title row. */
  trailing?: ReactNode
  children: ReactNode
  /** False when the screen manages its own scrolling (a list, a chat). */
  scroll?: boolean
  /** The app dock (Home, Stats, Journal, …) floats over the foot of the screen; false for a focused task. */
  dock?: boolean
  contentStyle?: StyleProp<ViewStyle>
}) {
  const router = useRouter()
  return (
    <View style={styles.screen}>
      <AppBackground />
      <SafeAreaView style={styles.fill} edges={["top", "left", "right"]}>
        <View style={styles.header}>
          <Press
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
            accessibilityLabel={`Back to ${backLabel}`}
            style={styles.back}
            hitSlop={10}
            pressedOpacity={0.6}
          >
            <ChevronLeft size={sp(4)} color={mutedFg(0.9)} strokeWidth={2.2} />
            <T size={px(12)} w="medium" c={mutedFg(0.9)}>
              {backLabel}
            </T>
          </Press>
          <View style={styles.titleRow}>
            <T v="hudTitle" accessibilityRole="header" numberOfLines={1} style={styles.title}>
              {title}
            </T>
            {trailing}
          </View>
        </View>
        {scroll ? (
          <ScrollView
            contentContainerStyle={[styles.content, contentStyle]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.fill, contentStyle]}>{children}</View>
        )}
      </SafeAreaView>
      {dock && <AppDock />}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  header: {
    paddingHorizontal: SCREEN_GUTTER,
    paddingTop: sp(2),
    paddingBottom: sp(2.5),
    borderBottomWidth: 1,
    borderBottomColor: white(0.07),
    gap: sp(2),
  },
  back: { flexDirection: "row", alignItems: "center", gap: sp(0.5), alignSelf: "flex-start", minHeight: sp(7) },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(3), minHeight: sp(7) },
  title: { flexShrink: 1 },
  content: { paddingHorizontal: SCREEN_GUTTER, paddingTop: sp(4), paddingBottom: sp(16), gap: sp(4) },
})
