/**
 * Above the hub's Community activity: invites waiting for you, and which
 * community the crew shows when you're in more than one (a row of chips with
 * one highlight that glides to the chip you pick). Folded away, but kept
 * mounted, for anyone in a single community with no invites, so the crew looks
 * exactly as it always has. Port of src/components/communities/CommunityBar.tsx.
 */
import { Check } from "lucide-react-native"
import { useEffect, useState } from "react"
import { ScrollView, StyleSheet, View, type LayoutChangeEvent } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"

import type { CommunityInviteForMe, CommunitySummary } from "@/lib/communities/types"

import { communitiesApi, useCommunities, useCommunityAction } from "~/features/communities/api"
import { CommunityTile } from "~/features/communities/CommunityTile"
import { usePrefetchCommunities, useSwitchCommunity } from "~/features/communities/swap"
import { Btn, NoteReveal, text } from "~/features/profile/ui"
import { useActiveDate } from "~/state/ActiveDate"
import { alpha, colors, fg, radius, rem, sp, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { useMotionReduced } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

const GLIDE_MS = 340
const TONE_MS = 260
const glideEase = Easing.bezier(0.22, 1, 0.36, 1)

export function CommunityBar() {
  const { data } = useCommunities()
  const { busy, message, run } = useCommunityAction()
  const month = useActiveDate().activeDate.slice(0, 7)
  const switcher = useSwitchCommunity(month)
  // The other communities' crews load ahead, so a switch shows them at once.
  usePrefetchCommunities(month)

  const communities = data?.communities ?? []
  const invites = data?.invites ?? []
  const switching = communities.length > 1
  const open = switching || invites.length > 0

  return (
    <Collapse open={open}>
      <View style={styles.bar} accessibilityElementsHidden={!open} importantForAccessibility={open ? "auto" : "no-hide-descendants"}>
        {invites.map((invite) => (
          <InviteRow
            key={invite.id}
            invite={invite}
            busy={busy}
            onAnswer={(action) => void run(() => communitiesApi.respond(invite.id, action), { success: action === "accept" })}
          />
        ))}
        {switching && (
          <CommunityChips
            communities={communities}
            activeId={data?.activeCommunityId ?? null}
            onPick={(id) => void switcher.switchTo(id)}
          />
        )}
        <NoteReveal kind="error" text={message || switcher.message} size={text.xs} />
      </View>
    </Collapse>
  )
}

/**
 * The communities as chips, with one highlight behind them that glides (and
 * takes on the next community's colour) to the chip you tap, the moment you
 * tap it.
 */
function CommunityChips({
  communities,
  activeId,
  onPick,
}: {
  communities: CommunitySummary[]
  activeId: string | null
  onPick: (id: string) => void
}) {
  const reduced = useMotionReduced()
  const [boxes, setBoxes] = useState<Record<string, { x: number; width: number }>>({})
  const target = activeId ? boxes[activeId] : undefined
  const active = communities.find((community) => community.id === activeId)
  const x = useSharedValue(0)
  const width = useSharedValue(0)
  const placed = useSharedValue(0)
  const targetX = target?.x
  const targetWidth = target?.width
  useEffect(() => {
    if (targetX == null || targetWidth == null) return
    if (placed.value === 0 || reduced) {
      x.value = targetX
      width.value = targetWidth
      placed.value = 1
      return
    }
    x.value = withTiming(targetX, { duration: GLIDE_MS, easing: glideEase })
    width.value = withTiming(targetWidth, { duration: GLIDE_MS, easing: glideEase })
  }, [placed, reduced, targetWidth, targetX, width, x])
  // Worked out here: the UI thread cannot call alpha().
  const fill = active ? alpha(active.color, 0.14) : "transparent"
  const edge = active ? alpha(active.color, 0.55) : "transparent"
  const highlight = useAnimatedStyle(() => ({
    opacity: placed.value,
    width: width.value,
    transform: [{ translateX: x.value }],
    backgroundColor: withTiming(fill, { duration: TONE_MS }),
    borderColor: withTiming(edge, { duration: TONE_MS }),
  }))

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
      accessibilityRole="tablist"
      accessibilityLabel="Community shown"
    >
      <Animated.View pointerEvents="none" style={[styles.highlight, highlight]} />
      {communities.map((community) => {
        const selected = community.id === activeId
        return (
          <Press
            key={community.id}
            onPress={() => {
              if (!selected) onPick(community.id)
            }}
            onLayout={(event: LayoutChangeEvent) => {
              const { x: left, width: size } = event.nativeEvent.layout
              setBoxes((current) =>
                current[community.id]?.x === left && current[community.id]?.width === size
                  ? current
                  : { ...current, [community.id]: { x: left, width: size } },
              )
            }}
            pressedScale={0.96}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={`${community.name}, ${community.memberCount} ${community.memberCount === 1 ? "member" : "members"}`}
            style={styles.chip}
          >
            <CommunityTile community={community} size="xs" />
            <T size={rem(0.8)} w="semibold" c={selected ? colors.foreground : fg(0.6)} numberOfLines={1}>
              {community.name}
            </T>
          </Press>
        )
      })}
    </ScrollView>
  )
}

/** "Maya invited you to Iron Temple" with Join and Decline. Also used in the profile. */
export function InviteRow({
  invite,
  busy,
  onAnswer,
}: {
  invite: CommunityInviteForMe
  busy: boolean
  onAnswer: (action: "accept" | "decline") => void
}) {
  return (
    <View style={styles.invite}>
      <CommunityTile community={invite.community} size="sm" />
      <T size={text.sm} c={colors.mutedForeground} style={styles.inviteText} numberOfLines={2}>
        {invite.invitedBy ? `${invite.invitedBy} invited you to ` : "You’re invited to "}
        <T size={text.sm} w="medium" c={colors.foreground}>
          {invite.community.name}
        </T>
        {invite.needsApproval ? ". An organizer lets you in after you accept." : ""}
      </T>
      <View style={styles.inviteButtons}>
        <Btn size="sm" icon={Check} onPress={() => onAnswer("accept")} disabled={busy}>
          Join
        </Btn>
        <Btn size="sm" variant="ghost" color={colors.mutedForeground} onPress={() => onAnswer("decline")} disabled={busy}>
          Decline
        </Btn>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { gap: sp(2), paddingBottom: sp(3) },
  chips: { gap: sp(1.5), paddingRight: sp(2) },
  highlight: {
    position: "absolute",
    left: 0,
    top: 0,
    height: rem(2),
    borderRadius: radius.full,
    borderWidth: 1,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    height: rem(2),
    paddingLeft: sp(1.5),
    paddingRight: sp(3),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
    maxWidth: rem(12),
  },
  invite: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: sp(3),
    rowGap: sp(2),
    padding: sp(2.5),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.25),
    backgroundColor: alpha(colors.primary, 0.06),
  },
  inviteText: { flex: 1, minWidth: rem(8), lineHeight: rem(1.25) },
  inviteButtons: { flexDirection: "row", gap: sp(1.5), marginLeft: "auto" },
})
