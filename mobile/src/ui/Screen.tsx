import { useRouter } from "expo-router"
import { ChevronLeft } from "lucide-react-native"
import type { ReactNode } from "react"
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { colors, mutedFg, radius, sp, white } from "~/theme"
import { AppBackground } from "~/ui/AppBackground"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/** Side gutter every screen shares with the hub. */
export const SCREEN_GUTTER = sp(5.5)

/**
 * A pushed screen: the page background, a header with a back button and the
 * screen's title in the hub's area-title type, then the content. The back
 * button is a real button (a framed chevron, a full 44pt target) with where it
 * goes written small over the title. The native back swipe works too.
 */
export function Screen({
  title,
  backLabel = "Overview",
  trailing,
  children,
  scroll = true,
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
            accessibilityRole="button"
            feedback="light"
            pressedScale={0.92}
            hitSlop={4}
            style={styles.back}
          >
            <ChevronLeft size={sp(5.5)} color={colors.foreground} strokeWidth={2.3} />
          </Press>
          <View style={styles.titles}>
            <T v="hudMicro" c={mutedFg(0.6)} numberOfLines={1}>
              {backLabel}
            </T>
            <T v="areaTitle" accessibilityRole="header" numberOfLines={1}>
              {title}
            </T>
          </View>
          {trailing}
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
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    paddingHorizontal: SCREEN_GUTTER,
    paddingTop: sp(1.5),
    paddingBottom: sp(3),
    borderBottomWidth: 1,
    borderBottomColor: white(0.07),
  },
  // 44pt, framed like the hub's buttons, so it reads as something to press.
  back: {
    width: 44,
    height: 44,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.12),
    backgroundColor: white(0.05),
    alignItems: "center",
    justifyContent: "center",
  },
  titles: { flex: 1, minWidth: 0, gap: sp(0.5) },
  content: { paddingHorizontal: SCREEN_GUTTER, paddingTop: sp(4), paddingBottom: sp(16), gap: sp(4) },
})
