/**
 * Live updates for the signed-in profile (see ./live.ts), and the banner that drops in from the top
 * when someone else does something for you: a friend request, an accepted one, an invite, someone
 * asking to join. Tapping it goes where you answer (the bell, or their profile); it goes away by
 * itself after a few seconds. Mounted once, at the root, over every screen.
 */
import { useQueryClient } from "@tanstack/react-query"
import { router } from "expo-router"
import { ChevronRight, Users } from "lucide-react-native"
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
import { alpha, colors, fg, mutedFg, px, sp, wash, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { easeOut, exit } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { SCREEN_GUTTER } from "~/ui/Screen"
import { T } from "~/ui/Text"

/** How long a banner stays. */
const SHOW_MS = 5_000

/** Drops in from above the top edge. */
const drop = FadeInDown.duration(340).easing(easeOut).withInitialValues({ transform: [{ translateY: -24 }] })

/** One line: who, in bold, then what happened. `answer` when a tap takes you where you answer it. */
function wording(note: LiveNote): { who: string | null; what: string; answer: boolean } {
  switch (note.kind) {
    case "friend-request":
      return { who: note.from.name, what: " wants to be friends", answer: true }
    case "friend-accepted":
      return { who: note.from.name, what: " accepted your request", answer: false }
    case "community-invite":
      return { who: note.from.name, what: ` invited you to ${note.community.name}`, answer: true }
    case "join-request":
      return { who: note.from.name, what: ` asked to join ${note.community.name}`, answer: true }
    case "join-approved":
      return { who: null, what: `You’re in ${note.community.name}`, answer: false }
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
  const { who, what, answer } = wording(note)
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
        { top: insets.top + sp(1.5), left: insets.left + SCREEN_GUTTER, right: insets.right + SCREEN_GUTTER },
      ]}
    >
      <Press
        onPress={onPress}
        feedback="light"
        pressedScale={0.97}
        accessibilityRole="button"
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${who ?? ""}${what}.${answer ? " Tap to answer." : ""}`}
        style={styles.card}
      >
        {from ? (
          <ProfileAvatar user={from} size="sm" noPhotoStyle="color" />
        ) : (
          <View style={styles.icon}>
            <Users size={sp(3.5)} color={colors.primary} strokeWidth={2} />
          </View>
        )}
        <T size={px(13)} c={fg(0.78)} numberOfLines={1} style={styles.text}>
          {who ? (
            <T size={px(13)} w="semibold" c={colors.foreground}>
              {who}
            </T>
          ) : null}
          {what}
        </T>
        {answer ? <ChevronRight size={sp(3.75)} color={mutedFg(0.7)} strokeWidth={2.2} /> : null}
      </Press>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  // Centred, and narrower than the screen: a slip that drops in, not a card across it.
  wrap: { position: "absolute", zIndex: 50, alignItems: "center" },
  card: {
    width: "100%",
    maxWidth: sp(86),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2.5),
    paddingVertical: sp(1.5),
    paddingLeft: sp(1.5),
    paddingRight: sp(3),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.1),
    borderTopColor: white(0.16),
    backgroundColor: "#12161b",
    boxShadow: `inset 0 1px 0 ${white(0.06)}, 0 10px 28px ${alpha("#000000", 0.55)}`,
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
  text: { flex: 1, minWidth: 0 },
})
