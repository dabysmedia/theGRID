/**
 * Friend requests in the bell's tray: one slim row each, the raised glass Accept the only thing
 * lit on it. An answer shows at the tap, not when the server replies: Accept pops a lime "Friends"
 * badge with a ring and a glow across the row, Decline dims it, and the row folds away once that
 * moment has played and the server has agreed. If the server says no, the row comes back as it
 * was, with what went wrong under it.
 */
import { Check, X } from "lucide-react-native"
import { useEffect, useState } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { ZoomIn, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated"

import type { FriendRequestEntry } from "@/lib/friends-directory"

import { LIME, LIME_150, LIME_300 } from "~/features/hub/areas/training/palette"
import { useFriendActions } from "~/features/profile/friends"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { Note } from "~/features/profile/ui"
import { alpha, mutedFg, px, radius, sp, white } from "~/theme"
import { GlassButton } from "~/ui/GlassButton"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { easeOut, useMotionReduced } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

type Phase = "accepted" | "declined"

/** How long the answer shows before the row may fold away. */
const HOLD_MS: Record<Phase, number> = { accepted: 1400, declined: 450 }

type Answer = { request: FriendRequestEntry; index: number; phase: Phase; held: boolean; sent: boolean }

function without<V>(record: Record<string, V>, key: string): Record<string, V> {
  if (!(key in record)) return record
  const next = { ...record }
  delete next[key]
  return next
}

/**
 * The tray's rows: the waiting requests, with each one just answered kept in its place until its
 * moment is over (the server's answer or a live refetch may drop it from `incoming` sooner).
 */
export function useFriendRequestAnswers(incoming: FriendRequestEntry[]) {
  const friends = useFriendActions()
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})

  const settle = (id: string, patch: Partial<Answer>) =>
    setAnswers((current) => {
      const answer = current[id]
      if (!answer) return current
      const next = { ...answer, ...patch }
      return next.held && next.sent ? without(current, id) : { ...current, [id]: next }
    })

  const answer = (request: FriendRequestEntry, action: "accept" | "decline") => {
    if (answers[request.id]) return
    const phase: Phase = action === "accept" ? "accepted" : "declined"
    haptic(action === "accept" ? "success" : "light")
    setErrors((current) => without(current, request.id))
    setAnswers((current) => ({
      ...current,
      [request.id]: { request, index: Math.max(0, incoming.findIndex((r) => r.id === request.id)), phase, held: false, sent: false },
    }))
    setTimeout(() => settle(request.id, { held: true }), HOLD_MS[phase])
    void friends.answer(request.id, action, { feel: false }).then((ok) => {
      if (ok) return settle(request.id, { sent: true })
      haptic("error")
      setAnswers((current) => without(current, request.id))
      setErrors((current) => ({ ...current, [request.id]: "Couldn’t answer that. Check your connection and try again." }))
    })
  }

  const rows: { request: FriendRequestEntry; phase: Phase | null }[] = incoming
    .filter((request) => !answers[request.id])
    .map((request) => ({ request, phase: null }))
  for (const held of Object.values(answers).sort((a, b) => a.index - b.index)) {
    rows.splice(Math.min(held.index, rows.length), 0, { request: held.request, phase: held.phase })
  }
  const incomingIds = new Set(incoming.map((request) => request.id))

  return {
    rows,
    /** Answered here but still counted by the bell until the server agrees. */
    answering: rows.filter((row) => row.phase != null && incomingIds.has(row.request.id)).length,
    answer,
    errorFor: (id: string) => errors[id] ?? "",
  }
}

export function FriendRequestRow({
  request,
  phase,
  error,
  onAnswer,
  onOpen,
}: {
  request: FriendRequestEntry
  phase: Phase | null
  error: string
  onAnswer: (action: "accept" | "decline") => void
  onOpen: () => void
}) {
  const name = request.person.name
  const accepted = phase === "accepted"
  const declined = phase === "declined"
  return (
    <View style={styles.wrap}>
      <View style={[styles.row, declined && styles.declined]}>
        {accepted ? <AcceptGlow /> : null}
        <Press onPress={onOpen} disabled={phase != null} style={styles.who} accessibilityLabel={"Open " + name + "’s profile"}>
          <ProfileAvatar user={request.person} size="sm" noPhotoStyle="color" />
          <View style={styles.text}>
            <T size={px(13)} w="semibold" numberOfLines={1}>
              {name}
            </T>
            <T size={px(11)} c={accepted ? LIME_150 : mutedFg(0.75)} numberOfLines={1}>
              {accepted ? "You’re friends now" : declined ? "Declined" : "Wants to be friends"}
            </T>
          </View>
        </Press>
        {accepted ? (
          <FriendsBadge />
        ) : (
          <View style={styles.buttons}>
            <GlassButton
              label="Accept"
              icon={Check}
              disabled={declined}
              onPress={() => onAnswer("accept")}
              accessibilityLabel={"Accept " + name + "’s friend request"}
            />
            <Press
              onPress={() => onAnswer("decline")}
              disabled={declined}
              feedback={false}
              pressedScale={0.9}
              hitSlop={6}
              style={styles.decline}
              accessibilityLabel={"Decline " + name + "’s friend request"}
            >
              <X size={sp(3.75)} color={mutedFg(0.8)} strokeWidth={2.2} />
            </Press>
          </View>
        )}
      </View>
      {error ? <Note kind="error">{error}</Note> : null}
    </View>
  )
}

/** Lime washes across the row and settles to a faint tint. */
function AcceptGlow() {
  const reduced = useMotionReduced()
  const glow = useSharedValue(reduced ? 0.45 : 0)
  useEffect(() => {
    if (reduced) return
    glow.value = withSequence(withTiming(1, { duration: 160, easing: easeOut }), withTiming(0.45, { duration: 750, easing: easeOut }))
  }, [glow, reduced])
  const style = useAnimatedStyle(() => ({ opacity: glow.value }))
  return <Animated.View pointerEvents="none" style={[absoluteFill, styles.glow, style]} />
}

/** The answer itself: a lime badge that springs in, with a ring breaking out of it. */
function FriendsBadge() {
  const reduced = useMotionReduced()
  const ring = useSharedValue(0)
  useEffect(() => {
    if (reduced) return
    ring.value = withDelay(60, withTiming(1, { duration: 620, easing: easeOut }))
  }, [ring, reduced])
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ring.value === 0 ? 0 : 0.75 * (1 - ring.value),
    transform: [{ scaleX: 1 + 0.5 * ring.value }, { scaleY: 1 + 1.1 * ring.value }],
  }))
  return (
    <Animated.View entering={reduced ? undefined : ZoomIn.springify().damping(11).stiffness(260).mass(0.7)} style={styles.badgeSpot}>
      <Animated.View pointerEvents="none" style={[styles.ring, ringStyle]} />
      <View style={styles.badge} accessibilityLiveRegion="polite" accessibilityLabel="You’re friends now">
        <Check size={sp(3.5)} color="#0b0e10" strokeWidth={3} />
        <T size={px(12.5)} w="bold" c="#0b0e10">
          Friends
        </T>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: sp(1.5) },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingVertical: sp(2),
    paddingLeft: sp(2),
    paddingRight: sp(2),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.03),
  },
  declined: { opacity: 0.4 },
  glow: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(LIME_300, 0.55),
    backgroundColor: alpha(LIME, 0.1),
    boxShadow: `inset 0 0 18px ${alpha(LIME, 0.16)}`,
  },
  who: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(2.25) },
  text: { flex: 1, minWidth: 0, gap: sp(0.25) },
  buttons: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  decline: {
    width: sp(8),
    height: sp(8),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.04),
  },
  badgeSpot: { alignItems: "center", justifyContent: "center" },
  ring: { ...absoluteFill, borderRadius: 9999, borderWidth: 1.5, borderColor: LIME_150 },
  badge: {
    height: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.25),
    paddingHorizontal: sp(3.25),
    borderRadius: 9999,
    backgroundColor: LIME,
    boxShadow: `inset 0 1px 0 ${white(0.5)}, 0 0 16px ${alpha(LIME, 0.35)}, 0 4px 10px rgba(0, 0, 0, 0.35)`,
  },
})
