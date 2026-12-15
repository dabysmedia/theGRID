/**
 * The hub's "Secure your account" prompt, for a profile signed in with its PIN that has no
 * account yet (`canClaim`), while accounts are on. It floats over the bottom of the feed rather
 * than sitting in it, so the feed's own layout and motion are untouched; it shows only on the
 * feed itself, and "Later" puts it away until the app is next opened. Settings → Account offers
 * the same thing for good.
 */
import { ShieldCheck } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"
import Animated from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { bannerPutOff, putOffBanner, useAccountStatus } from "~/features/auth/account"
import { SecureAccountSheet } from "~/features/auth/SecureAccountSheet"
import { useUser } from "~/session/SessionContext"
import { alpha, colors, radius, sp, wash, white } from "~/theme"
import { Button } from "~/ui/Button"
import { SCREEN_GUTTER } from "~/ui/Screen"
import { T } from "~/ui/Text"
import { enter, exit } from "~/ui/motion"

/** Mount once in the hub, keyed by the profile. `onFeed`: the feed is what shows (not the profile, Settings or Habits). */
export function SecureAccountBanner({ onFeed }: { onFeed: boolean }) {
  const user = useUser()
  const insets = useSafeAreaInsets()
  const { status } = useAccountStatus()
  const [later, setLater] = useState(() => bannerPutOff(user.id))
  const [sheetOpen, setSheetOpen] = useState(false)
  const shown = onFeed && status?.canClaim === true && !later && !sheetOpen

  return (
    <>
      {shown ? (
        <Animated.View
          entering={enter.fadeUp}
          exiting={exit.fade}
          pointerEvents="box-none"
          style={[
            styles.wrap,
            // As wide as the feed's cards.
            { bottom: Math.max(insets.bottom, sp(3)) + sp(2), left: insets.left + SCREEN_GUTTER, right: insets.right + SCREEN_GUTTER },
          ]}
        >
          <View style={styles.card} accessibilityRole="summary">
            <View style={styles.top}>
              <View style={styles.icon}>
                <ShieldCheck size={sp(4.5)} color={colors.primary} strokeWidth={2} />
              </View>
              <View style={styles.text}>
                <T v="sm" w="semibold">
                  Secure your account
                </T>
                <T v="xs" c={colors.mutedForeground} style={styles.body}>
                  Add an email and password to {user.name} before PIN sign-in goes away.
                </T>
              </View>
            </View>
            <View style={styles.actions}>
              <Button
                variant="ghost"
                size="sm"
                onPress={() => {
                  putOffBanner(user.id)
                  setLater(true)
                }}
              >
                Later
              </Button>
              <Button size="sm" onPress={() => setSheetOpen(true)}>
                Secure it
              </Button>
            </View>
          </View>
        </Animated.View>
      ) : null}
      {/* Kept mounted while it is open: confirming the code ends `canClaim`, and the sheet still shows "done". */}
      <SecureAccountSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />
    </>
  )
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", zIndex: 30 },
  card: {
    gap: sp(2),
    paddingTop: sp(3.5),
    paddingBottom: sp(2),
    paddingHorizontal: sp(3.5),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: wash(colors.primary, 28),
    backgroundColor: "#12161b",
    boxShadow: `0 10px 30px ${alpha("#000000", 0.55)}, 0 0 24px -8px ${wash(colors.primary, 35)}`,
  },
  top: { flexDirection: "row", gap: sp(3), alignItems: "flex-start" },
  icon: {
    width: sp(9),
    height: sp(9),
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: wash(colors.primary, 25),
    backgroundColor: white(0.04),
  },
  text: { flex: 1, minWidth: 0, gap: sp(0.5) },
  body: { lineHeight: sp(4.5) },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: sp(2) },
})
