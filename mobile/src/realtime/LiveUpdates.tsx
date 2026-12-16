/**
 * Live updates for the signed-in profile (see ./live.ts), and the banner that drops in from the top
 * when someone else does something for you: a friend request, an accepted one, an invite, someone
 * asking to join. Tapping it goes where you answer (the bell, or their profile); it goes away by
 * itself after a few seconds. Mounted once, at the root, over every screen.
 */
import { useQueryClient } from "@tanstack/react-query"
import { router } from "expo-router"
import { Users } from "lucide-react-native"
import { useEffect } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { FadeInDown } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import type { LiveNote } from "@/lib/realtime/types"

import { openPerson } from "~/features/hub/hubView"
import { inboxTray } from "~/features/inbox/tray"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { startLiveUpdates } from "~/realtime/live"
import { dismissLiveNote, useLiveNote } from "~/realtime/notes"
import { useSession } from "~/session/SessionContext"
import { alpha, colors, radius, sp, wash, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { easeOut, exit } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { SCREEN_GUTTER } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** How long a banner stays. */
const SHOW_MS = 5_000

/** Drops in from above the top edge. */
const drop = FadeInDown.duration(340).easing(easeOut).withInitialValues({ transform: [{ translateY: -24 }] })

function wording(note: LiveNote): { title: string; detail: string } {
  switch (note.kind) {
    case "friend-request":
      return { title: `${note.from.name} wants to be friends`, detail: "Tap to answer" }
    case "friend-accepted":
      return { title: `${note.from.name} accepted your friend request`, detail: "You’re friends now" }
    case "community-invite":
      return { title: `${note.from.name} invited you to ${note.community.name}`, detail: "Tap to answer" }
    case "join-request":
      return { title: `${note.from.name} asked to join ${note.community.name}`, detail: "Tap to answer" }
    case "join-approved":
      return { title: `You’re in ${note.community.name}`, detail: "Your request to join was approved" }
  }
}

export function LiveUpdates() {
  const { state } = useSession()
  const userId = state.status === "signedIn" ? state.user.id : null
  const client = useQueryClient()

  useEffect(() => {
    if (!userId) return
    return startLiveUpdates(userId, client)
  }, [userId, client])

  return userId ? <LiveBanner selfId={userId} /> : null
}

function LiveBanner({ selfId }: { selfId: string }) {
  const shown = useLiveNote()
  const insets = useSafeAreaInsets()

  useEffect(() => {
    if (!shown) return
    haptic(shown.note.kind === "friend-accepted" || shown.note.kind === "join-approved" ? "success" : "medium")
    const timer = setTimeout(() => dismissLiveNote(shown.id), SHOW_MS)
    return () => clearTimeout(timer)
  }, [shown])

  if (!shown) return null
  const { note } = shown
  const { title, detail } = wording(note)
  const from = "from" in note ? note.from : null

  const onPress = () => {
    dismissLiveNote(shown.id)
    if (note.kind === "friend-accepted") {
      if (router.canDismiss()) router.dismissTo("/")
      openPerson(note.from.id, selfId)
    } else if (note.kind !== "join-approved") {
      inboxTray.openFromAnywhere()
    }
  }

  return (
    <Animated.View
      key={shown.id}
      entering={drop}
      exiting={exit.fade}
      pointerEvents="box-none"
      style={[
        styles.wrap,
        { top: insets.top + sp(2), left: insets.left + SCREEN_GUTTER, right: insets.right + SCREEN_GUTTER },
      ]}
    >
      <Press
        onPress={onPress}
        feedback="light"
        pressedScale={0.985}
        accessibilityRole="button"
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${title}. ${detail}`}
        style={styles.card}
      >
        {from ? (
          <ProfileAvatar user={from} size="sm" noPhotoStyle="color" />
        ) : (
          <View style={styles.icon}>
            <Users size={sp(4)} color={colors.primary} strokeWidth={2} />
          </View>
        )}
        <View style={styles.text}>
          <T v="sm" w="semibold" numberOfLines={2}>
            {title}
          </T>
          <T v="xs" c={colors.mutedForeground}>
            {detail}
          </T>
        </View>
      </Press>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", zIndex: 50 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    paddingVertical: sp(3),
    paddingHorizontal: sp(3.5),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: "#12161b",
    boxShadow: `0 10px 30px ${alpha("#000000", 0.55)}`,
  },
  icon: {
    width: sp(8),
    height: sp(8),
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: wash(colors.primary, 25),
    backgroundColor: white(0.04),
  },
  text: { flex: 1, minWidth: 0, gap: sp(0.5) },
})
