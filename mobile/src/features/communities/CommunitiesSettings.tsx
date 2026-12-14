/**
 * The profile's Communities section: invites waiting for you, the communities
 * you're in (tap one to see its members, leave it, or, as its organizer,
 * rename it, give it an image or colour, invite people by name and manage
 * roles), which one the hub shows, and starting a new one. Port of
 * src/components/communities/CommunitiesSettings.tsx.
 */
import * as ImagePicker from "expo-image-picker"
import { ChevronDown, Crown, ImageUp, Plus, Search, Trash2, UserPlus, X } from "lucide-react-native"
import { useEffect, useRef, useState } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { ReduceMotion, useAnimatedStyle } from "react-native-reanimated"

import { COMMUNITY_COLORS, COMMUNITY_NAME_MAX, COMMUNITY_SEARCH_MIN } from "@/lib/communities/rules"
import type { CommunityDetail, CommunityInviteCandidate, CommunitySummary } from "@/lib/communities/types"

import {
  communitiesApi,
  communitiesUnavailable,
  communityError,
  useCommunities,
  useCommunityAction,
  useCommunityDetail,
} from "~/features/communities/api"
import { InviteRow } from "~/features/communities/CommunityBar"
import { CommunityTile } from "~/features/communities/CommunityTile"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { Btn, EASE, Input, MOTION_BASE, Note, NoteReveal, Skeleton, Switch, leading, text } from "~/features/profile/ui"
import { useUser } from "~/session/SessionContext"
import { accents, alpha, colors, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"
import { useTimedValue } from "~/ui/motion"

const members = (count: number) => `${count} ${count === 1 ? "member" : "members"}`
const SHOWING = accents.crew
const AMBER = "#fcd34d"
const CONFIRM_MS = 4000
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"]

export function CommunitiesSettings() {
  const user = useUser()
  const { data, error, refetch } = useCommunities()
  const invites = useCommunityAction()
  /** The community whose members and tools are open. */
  const [open, setOpen] = useState<string | null>(null)

  if (!data) {
    if (communitiesUnavailable(error)) {
      return <Hint>Communities aren’t on this server yet. Everyone here sees the whole crew, as on the web.</Hint>
    }
    return error ? (
      <View style={styles.stack}>
        <Note kind="error">{communityError(error)}</Note>
        <Btn size="sm" variant="outline" onPress={() => void refetch()}>
          Try again
        </Btn>
      </View>
    ) : (
      <Skeleton style={styles.loading} />
    )
  }

  return (
    <View style={styles.sections}>
      {data.invites.length > 0 && (
        <View style={styles.stack} accessibilityLabel="Invites">
          <Caption color={colors.primary}>Invites</Caption>
          {data.invites.map((invite) => (
            <InviteRow
              key={invite.id}
              invite={invite}
              busy={invites.busy}
              onAnswer={(action) =>
                void invites.run(() => communitiesApi.respond(invite.id, action), { success: action === "accept" })
              }
            />
          ))}
          <NoteReveal kind="error" text={invites.message} size={text.xs} />
          <Hint>Joining lets that community’s members see your activity, grades and PRs. You can leave any time.</Hint>
        </View>
      )}

      <View style={styles.stack} accessibilityLabel="Your communities">
        <Caption>Your communities</Caption>
        {data.communities.length === 0 ? (
          <Hint>You’re not in any community, so the crew board shows only you.</Hint>
        ) : (
          data.communities.map((community) => (
            <CommunityRow
              key={community.id}
              community={community}
              showing={community.id === data.activeCommunityId}
              canSwitch={data.communities.length > 1}
              open={open === community.id}
              onToggle={() => setOpen((current) => (current === community.id ? null : community.id))}
              onLeft={() => setOpen(null)}
              viewerId={user.id}
            />
          ))
        )}
      </View>

      <CreateCommunity onCreated={(community) => setOpen(community.id)} />
    </View>
  )
}

function CommunityRow({
  community,
  showing,
  canSwitch,
  open,
  onToggle,
  onLeft,
  viewerId,
}: {
  community: CommunitySummary
  showing: boolean
  canSwitch: boolean
  open: boolean
  onToggle: () => void
  onLeft: () => void
  viewerId: string
}) {
  const { busy, message, run } = useCommunityAction()
  const turn = useTimedValue(open ? 1 : 0, { duration: MOTION_BASE, easing: EASE, reduceMotion: ReduceMotion.System })
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }))
  const highlighted = showing && canSwitch
  return (
    <View style={[styles.row, highlighted ? styles.rowShowing : null]}>
      <Press
        onPress={onToggle}
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${community.name}. ${community.role === "organizer" ? "Organizer, " : ""}${members(community.memberCount)}`}
        pressedScale={0.985}
        style={styles.rowHeader}
      >
        <CommunityTile community={community} />
        <View style={styles.rowText}>
          <T size={text.base} w="medium" numberOfLines={1}>
            {community.name}
          </T>
          <View style={styles.rowMeta}>
            {community.role === "organizer" && (
              <>
                <Crown size={sp(3)} color={AMBER} strokeWidth={2} />
                <T size={text.xs} c={colors.mutedForeground}>
                  Organizer ·
                </T>
              </>
            )}
            <T size={text.xs} c={colors.mutedForeground} numberOfLines={1}>
              {members(community.memberCount)}
            </T>
          </View>
        </View>
        <Animated.View style={chevron}>
          <ChevronDown size={sp(4)} color={mutedFg(0.7)} strokeWidth={2} />
        </Animated.View>
      </Press>
      {canSwitch && (
        // Under the name (aligned with it), so the name and member count keep the full width.
        <View style={styles.showRow}>
          {showing ? (
            <View style={styles.showingPill}>
              <T size={px(11)} w="medium" c="#99f6e4">
                Showing on hub
              </T>
            </View>
          ) : (
            <Btn
              size="sm"
              variant="outline"
              disabled={busy}
              busy={busy}
              onPress={() => void run(() => communitiesApi.setActive(community.id), { success: false })}
            >
              Show on hub
            </Btn>
          )}
        </View>
      )}
      {message ? (
        <View style={styles.rowNote}>
          <Note kind="error">{message}</Note>
        </View>
      ) : null}
      <Collapse open={open} lazy>
        <View style={styles.manage}>
          <CommunityManage communityId={community.id} viewerId={viewerId} onLeft={onLeft} />
        </View>
      </Collapse>
    </View>
  )
}

/** One community opened: organizer edits, invites, members, and leaving. */
function CommunityManage({
  communityId,
  viewerId,
  onLeft,
}: {
  communityId: string
  viewerId: string
  onLeft: () => void
}) {
  const { data: detail, error, refetch } = useCommunityDetail(communityId)
  const action = useCommunityAction()
  const { busy, message, run } = action

  if (!detail) {
    return error ? (
      <View style={styles.stack}>
        <Note kind="error">{communityError(error)}</Note>
        <Btn size="sm" variant="outline" onPress={() => void refetch()}>
          Try again
        </Btn>
      </View>
    ) : (
      <Skeleton style={styles.loading} />
    )
  }
  const organizer = detail.role === "organizer"

  return (
    <View style={styles.sections}>
      {organizer && <OrganizerEdit detail={detail} action={action} />}
      {organizer && <InvitePeople detail={detail} action={action} />}

      <View style={styles.stack} accessibilityLabel="Members">
        <Caption>{`Members · ${detail.members.length}`}</Caption>
        {detail.members.map((member) => {
          const you = member.id === viewerId
          return (
            <View key={member.id} style={styles.person}>
              <ProfileAvatar user={member} size="sm" noPhotoStyle="color" />
              <View style={styles.personText}>
                <T size={text.sm} numberOfLines={1}>
                  {member.name}
                  {you ? (
                    <T size={px(11)} w="medium" c="#99f6e4">
                      {"  You"}
                    </T>
                  ) : null}
                </T>
                {member.role === "organizer" && (
                  <T size={px(11)} c={alpha(AMBER, 0.9)}>
                    Organizer
                  </T>
                )}
              </View>
              {organizer && !you && (
                <View style={styles.personActions}>
                  <Btn
                    size="sm"
                    variant="ghost"
                    color={colors.mutedForeground}
                    disabled={busy}
                    onPress={() =>
                      void run(() =>
                        communitiesApi.setRole(communityId, member.id, member.role === "organizer" ? "member" : "organizer"),
                      )
                    }
                  >
                    {member.role === "organizer" ? "Make member" : "Make organizer"}
                  </Btn>
                  <ConfirmBtn
                    label="Remove"
                    confirmLabel="Remove?"
                    disabled={busy}
                    onConfirm={() => void run(() => communitiesApi.removeMember(communityId, member.id))}
                  />
                </View>
              )}
            </View>
          )
        })}
      </View>

      <NoteReveal kind="error" text={message} size={text.xs} />

      <View style={styles.footer}>
        <Hint>Leaving hides you from its members and them from you.</Hint>
        <View style={styles.footerButtons}>
          <ConfirmBtn
            label="Leave"
            confirmLabel="Leave community?"
            disabled={busy}
            onConfirm={async () => {
              if (await run(() => communitiesApi.removeMember(communityId, viewerId))) onLeft()
            }}
          />
          {organizer && !detail.isDefault && (
            <ConfirmBtn
              label="Delete"
              confirmLabel="Delete for everyone?"
              icon
              disabled={busy}
              onConfirm={async () => {
                if (await run(() => communitiesApi.remove(communityId))) onLeft()
              }}
            />
          )}
        </View>
      </View>
    </View>
  )
}

type Action = ReturnType<typeof useCommunityAction>

function OrganizerEdit({ detail, action }: { detail: CommunityDetail; action: Action }) {
  const { busy, run } = action
  const [name, setName] = useState(detail.name)
  const [pickError, setPickError] = useState("")
  // A rename saved (or made elsewhere) shows here once the community reloads.
  const saved = useRef(detail.name)
  useEffect(() => {
    if (detail.name !== saved.current) {
      saved.current = detail.name
      setName(detail.name)
    }
  }, [detail.name])
  const trimmed = name.trim()
  const dirty = Boolean(trimmed) && trimmed !== detail.name

  async function pick() {
    if (busy) return
    setPickError("")
    let result: ImagePicker.ImagePickerResult
    try {
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      })
    } catch {
      setPickError("Photos are not available here.")
      return
    }
    const asset = result.canceled ? null : result.assets[0]
    if (!asset) return
    if (asset.mimeType && !ALLOWED_TYPES.includes(asset.mimeType)) {
      setPickError("Use a JPEG, PNG, or WebP image.")
      return
    }
    void run(() => communitiesApi.uploadImage(detail.id, asset))
  }

  return (
    <View style={styles.stack} accessibilityLabel="Edit community">
      <View style={styles.imageRow}>
        <CommunityTile community={detail} size="lg" />
        <View style={styles.wrapRow}>
          <Btn size="sm" icon={ImageUp} disabled={busy} onPress={() => void pick()}>
            {detail.imageUrl ? "Change image" : "Add image"}
          </Btn>
          {detail.imageUrl ? (
            <Btn
              size="sm"
              variant="ghost"
              color={colors.mutedForeground}
              disabled={busy}
              onPress={() => void run(() => communitiesApi.removeImage(detail.id))}
            >
              Remove image
            </Btn>
          ) : null}
        </View>
      </View>
      <NoteReveal kind="error" text={pickError} size={text.xs} />
      <Collapse open={!detail.imageUrl}>
        <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Tile colour">
          {COMMUNITY_COLORS.map((color) => {
            const selected = detail.color === color
            return (
              <Press
                key={color}
                onPress={() => {
                  if (!selected) void run(() => communitiesApi.update(detail.id, { color }), { success: false })
                }}
                disabled={busy}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={"Colour " + color}
                hitSlop={4}
                style={[styles.swatch, selected ? styles.swatchSelected : null]}
              >
                <View style={[styles.swatchFill, { backgroundColor: color }]} />
              </Press>
            )
          })}
        </View>
      </Collapse>
      <View style={styles.inputRow}>
        <Input
          value={name}
          onChangeText={setName}
          maxLength={COMMUNITY_NAME_MAX}
          accessibilityLabel="Community name"
          returnKeyType="done"
          onSubmitEditing={() => {
            if (dirty) void run(() => communitiesApi.update(detail.id, { name: trimmed }))
          }}
          style={styles.input}
        />
        <Btn
          size="sm"
          variant="outline"
          disabled={busy || !dirty}
          onPress={() => void run(() => communitiesApi.update(detail.id, { name: trimmed }))}
        >
          Save name
        </Btn>
      </View>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <T size={text.sm}>New profiles join automatically</T>
          <Hint>Anyone who creates a profile on theGRID starts in this community.</Hint>
        </View>
        <Switch
          checked={detail.autoJoin}
          disabled={busy}
          accessibilityLabel="New profiles join automatically"
          onChange={(autoJoin) => void run(() => communitiesApi.update(detail.id, { autoJoin }), { success: false })}
        />
      </View>
    </View>
  )
}

function InvitePeople({ detail, action }: { detail: CommunityDetail; action: Action }) {
  const { busy, run } = action
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<CommunityInviteCandidate[] | null>(null)
  const trimmed = query.trim()
  const searching = trimmed.length >= COMMUNITY_SEARCH_MIN
  useEffect(() => {
    if (!searching) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      communitiesApi
        .search(detail.id, trimmed, controller.signal)
        .then((data) => setResults(data.candidates))
        .catch(() => {
          if (!controller.signal.aborted) setResults([])
        })
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
    // pendingInvites: refresh the "Invited" marks after inviting someone.
  }, [detail.id, trimmed, searching, detail.pendingInvites])

  return (
    <View style={styles.stack} accessibilityLabel="Invite people">
      <Caption>Invite people</Caption>
      <View>
        <View pointerEvents="none" style={styles.searchIcon}>
          <Search size={sp(4)} color={colors.mutedForeground} strokeWidth={2} />
        </View>
        <Input
          value={query}
          onChangeText={setQuery}
          placeholder="Search by name"
          accessibilityLabel="Search profiles by name"
          autoCorrect={false}
          autoCapitalize="words"
          returnKeyType="search"
          style={styles.searchInput}
        />
      </View>
      <Collapse open={searching && results != null}>
        <View style={styles.list} accessibilityLabel="Matching profiles">
          {results?.length === 0 && <Hint>No one by that name who isn’t already a member.</Hint>}
          {results?.map((person) => (
            <View key={person.id} style={styles.person}>
              <ProfileAvatar user={person} size="sm" noPhotoStyle="color" />
              <View style={styles.personText}>
                <T size={text.sm} numberOfLines={1}>
                  {person.name}
                </T>
                <T size={px(11)} c={colors.mutedForeground}>
                  On theGRID since {sinceLabel(person.since)}
                </T>
              </View>
              {person.invited ? (
                <T size={text.xs} c={colors.mutedForeground}>
                  Invited
                </T>
              ) : (
                <Btn
                  size="sm"
                  variant="outline"
                  icon={UserPlus}
                  disabled={busy}
                  onPress={() => void run(() => communitiesApi.invite(detail.id, person.id))}
                >
                  Invite
                </Btn>
              )}
            </View>
          ))}
        </View>
      </Collapse>
      {detail.pendingInvites.length > 0 && (
        <View style={styles.list}>
          <T size={text.xs} c={colors.mutedForeground}>
            Waiting for an answer
          </T>
          {detail.pendingInvites.map((invite) => (
            <View key={invite.id} style={[styles.person, styles.personSingle]}>
              <ProfileAvatar user={invite.user} size="sm" noPhotoStyle="color" />
              <T size={text.sm} numberOfLines={1} style={styles.personText}>
                {invite.user.name}
              </T>
              <Btn
                size="sm"
                variant="ghost"
                icon={X}
                color={colors.mutedForeground}
                disabled={busy}
                onPress={() => void run(() => communitiesApi.withdraw(detail.id, invite.id), { success: false })}
              >
                Withdraw
              </Btn>
            </View>
          ))}
        </View>
      )}
      <Hint>They join only if they accept.</Hint>
    </View>
  )
}

function CreateCommunity({ onCreated }: { onCreated: (community: CommunitySummary) => void }) {
  const [name, setName] = useState("")
  const { busy, message, run } = useCommunityAction()
  const trimmed = name.trim()
  const submit = async () => {
    if (!trimmed || busy) return
    const made: { community: CommunitySummary | null } = { community: null }
    const ok = await run(async () => {
      made.community = await communitiesApi.create(trimmed)
    })
    if (ok && made.community) {
      setName("")
      onCreated(made.community)
    }
  }
  return (
    <View style={[styles.stack, styles.create]} accessibilityLabel="New community">
      <Caption>Start a community</Caption>
      <View style={styles.inputRow}>
        <Input
          value={name}
          onChangeText={setName}
          maxLength={COMMUNITY_NAME_MAX}
          placeholder="Gym, family, work…"
          accessibilityLabel="New community name"
          returnKeyType="done"
          onSubmitEditing={() => void submit()}
          style={styles.input}
        />
        <Btn size="sm" icon={Plus} busy={busy} disabled={!trimmed} onPress={() => void submit()}>
          Create
        </Btn>
      </View>
      <NoteReveal kind="error" text={message} size={text.xs} />
      <Hint>You’ll be its organizer: you can name it, add an image and invite people.</Hint>
    </View>
  )
}

/**
 * A button that asks once more before it acts: the first tap turns it red
 * with the question ("Leave community?"), the second acts. Left alone, it
 * goes back after a few seconds.
 */
function ConfirmBtn({
  label,
  confirmLabel,
  onConfirm,
  disabled,
  icon,
}: {
  label: string
  confirmLabel: string
  onConfirm: () => void | Promise<void>
  disabled?: boolean
  icon?: boolean
}) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(false), CONFIRM_MS)
    return () => clearTimeout(timer)
  }, [armed])
  return (
    <Btn
      size="sm"
      variant={armed ? "destructive" : "ghost"}
      color={armed ? undefined : colors.mutedForeground}
      icon={icon ? Trash2 : undefined}
      disabled={disabled}
      accessibilityLabel={armed ? `${confirmLabel} Tap again to confirm.` : label}
      onPress={() => {
        if (!armed) {
          haptic("light")
          setArmed(true)
          return
        }
        setArmed(false)
        void onConfirm()
      }}
    >
      {armed ? confirmLabel : label}
    </Btn>
  )
}

function Caption({ children, color = colors.mutedForeground }: { children: string; color?: string }) {
  return (
    <T v="hudCaption" c={color} accessibilityRole="header">
      {children}
    </T>
  )
}

function Hint({ children }: { children: string }) {
  return (
    <T size={px(11)} c={mutedFg(0.8)} style={{ lineHeight: leading.relaxed(px(11)) }}>
      {children}
    </T>
  )
}

function sinceLabel(month: string) {
  const [year, m] = month.split("-").map(Number)
  if (!year || !m) return month
  return new Date(Date.UTC(year, m - 1, 15)).toLocaleDateString(undefined, { month: "short", year: "numeric", timeZone: "UTC" })
}

const styles = StyleSheet.create({
  sections: { gap: sp(5) },
  stack: { gap: sp(2.5) },
  list: { gap: sp(1) },
  loading: { height: rem(6), borderRadius: radius["2xl"] },
  row: {
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.02),
    overflow: "hidden",
  },
  rowShowing: { borderColor: alpha(SHOWING, 0.3) },
  rowHeader: { flexDirection: "row", alignItems: "center", gap: sp(3), padding: sp(3) },
  rowText: { flex: 1, minWidth: 0, gap: sp(0.5) },
  rowMeta: { flexDirection: "row", alignItems: "center", gap: sp(1) },
  showRow: { flexDirection: "row", marginTop: -sp(1), paddingBottom: sp(3), paddingLeft: rem(2.75) + sp(6), paddingRight: sp(3) },
  showingPill: {
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: alpha(SHOWING, 0.3),
    backgroundColor: alpha(SHOWING, 0.1),
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(1),
  },
  rowNote: { paddingHorizontal: sp(3), paddingBottom: sp(3) },
  manage: { borderTopWidth: 1, borderTopColor: white(0.1), padding: sp(3) },
  person: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: sp(3), rowGap: sp(1), paddingVertical: sp(1.5) },
  personSingle: { flexWrap: "nowrap" },
  personText: { flex: 1, minWidth: rem(6) },
  personActions: { flexDirection: "row", gap: sp(1), marginLeft: "auto" },
  footer: {
    gap: sp(2),
    borderTopWidth: 1,
    borderTopColor: white(0.1),
    paddingTop: sp(3),
  },
  footerButtons: { flexDirection: "row", flexWrap: "wrap", gap: sp(1), justifyContent: "flex-end" },
  imageRow: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  wrapRow: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: sp(2), paddingVertical: sp(0.5) },
  swatch: {
    width: rem(1.75),
    height: rem(1.75),
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  swatchSelected: { borderColor: colors.foreground },
  swatchFill: { width: rem(1.25), height: rem(1.25), borderRadius: radius.full },
  inputRow: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  input: { flex: 1 },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(3) },
  switchText: { flex: 1, gap: sp(0.5) },
  searchIcon: { position: "absolute", left: sp(3), top: 0, bottom: 0, justifyContent: "center", zIndex: 1 },
  searchInput: { paddingLeft: sp(9) },
  create: { borderTopWidth: 1, borderTopColor: white(0.1), paddingTop: sp(4) },
})
