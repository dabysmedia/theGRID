/**
 * Above the hub's Community activity: invites waiting for you, and which
 * community the crew shows when you're in more than one (a row of chips).
 * Folded away, but kept mounted, for anyone in a single community with no
 * invites, so the crew looks exactly as it always has. Port of
 * src/components/communities/CommunityBar.tsx.
 */
import { Check } from "lucide-react-native"
import { ScrollView, StyleSheet, View } from "react-native"

import type { CommunityInviteForMe } from "@/lib/communities/types"

import { communitiesApi, useCommunities, useCommunityAction } from "~/features/communities/api"
import { CommunityTile } from "~/features/communities/CommunityTile"
import { Btn, NoteReveal, text } from "~/features/profile/ui"
import { alpha, colors, fg, radius, rem, sp, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

export function CommunityBar() {
  const { data } = useCommunities()
  const { busy, message, run } = useCommunityAction()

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
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            accessibilityRole="tablist"
            accessibilityLabel="Community shown"
          >
            {communities.map((community) => {
              const active = community.id === data?.activeCommunityId
              return (
                <Press
                  key={community.id}
                  onPress={() => {
                    if (!active && !busy) void run(() => communitiesApi.setActive(community.id), { success: false })
                  }}
                  disabled={busy}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active, disabled: busy }}
                  accessibilityLabel={`${community.name}, ${community.memberCount} ${community.memberCount === 1 ? "member" : "members"}`}
                  style={[
                    styles.chip,
                    active
                      ? { borderColor: alpha(community.color, 0.55), backgroundColor: alpha(community.color, 0.14) }
                      : null,
                  ]}
                >
                  <CommunityTile community={community} size="xs" />
                  <T size={rem(0.8)} w={active ? "semibold" : "medium"} c={active ? colors.foreground : fg(0.65)} numberOfLines={1}>
                    {community.name}
                  </T>
                </Press>
              )
            })}
          </ScrollView>
        )}
        <NoteReveal kind="error" text={message} size={text.xs} />
      </View>
    </Collapse>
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
