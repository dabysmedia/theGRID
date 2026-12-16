/**
 * The profile's Communities section: invites waiting for you, the communities
 * you're in (tap one to see its members, leave it, or, as its organizer,
 * rename it, give it an image or colour, invite people by name and manage
 * roles), which one the hub shows, and starting a new one. Port of
 * src/components/communities/CommunitiesSettings.tsx.
 */
import { Check, ChevronDown, Crown, ImageUp, Plus, Search, Trash2, UserPlus, Users, X } from "lucide-react-native"
import { useEffect, useRef, useState } from "react"
import { StyleSheet, useWindowDimensions, View } from "react-native"
import Animated, { ReduceMotion, useAnimatedStyle } from "react-native-reanimated"

import { COMMUNITY_COLORS, COMMUNITY_NAME_MAX, COMMUNITY_SEARCH_MIN } from "@/lib/communities/rules"
import type { CommunityDetail, CommunityInviteCandidate, CommunityPerson, CommunitySummary } from "@/lib/communities/types"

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
import { glassControl, inset, panel } from "~/features/hub/glass"
import { CardWash } from "~/features/hub/viewCard"
import { pickSquareImage } from "~/features/profile/avatarUpload"
import { useFriends, useOpenPerson } from "~/features/profile/friends"
import { SocialHeading } from "~/features/profile/SocialHeading"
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

export function CommunitiesSettings({ faces }: { faces: ReadonlyMap<string, CommunityPerson[]> }) {
  const { width, fontScale } = useWindowDimensions()
  const user = useUser()
  const { data, error, refetch } = useCommunities()
  const invites = useCommunityAction()
  const [creating, setCreating] = useState(false)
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
    <View style={styles.directory}>
      <SocialHeading
        title="Communities"
        count={data.communities.length}
        accent={SHOWING}
        action={creating ? "Cancel" : "New"}
        icon={creating ? X : Plus}
        onPress={() => setCreating(!creating)}
      />
      {creating && (
        <CreateCommunity onCreated={(community) => {
          setOpen(community.id)
          setCreating(false)
        }} />
      )}
      {data.invites.length > 0 && (
        <View style={[styles.stack, styles.invites]} accessibilityLabel="Invites">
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
        {data.communities.length === 0 ? (
          <View style={styles.empty}>
            <Users size={24} color={SHOWING} />
            <View style={styles.rowText}>
              <T w="semibold">Start your first community</T>
              <T size={13} c="#acb9c5">Create one with your training partners or accept an invitation.</T>
            </View>
          </View>
        ) : (
          data.communities.map((community) => (
            <CommunityRow
              key={community.id}
              community={community}
              preview={width >= 390 && fontScale <= 1.1 ? faces.get(community.id) : undefined}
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
    </View>
  )
}

function CommunityRow({
  community,
  preview,
  showing,
  canSwitch,
  open,
  onToggle,
  onLeft,
  viewerId,
}: {
  community: CommunitySummary
  preview?: CommunityPerson[]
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
  const accent = /^#[0-9a-f]{6}$/i.test(community.color) ? community.color : SHOWING
  return (
    <View style={[styles.row, showing && styles.rowShowing]}>
      <CardWash accent={accent} strength={showing ? 0.17 : 0.09} />
      <Press
        onPress={onToggle}
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${community.name}. ${showing ? "Showing on Hub. " : ""}${community.role === "organizer" ? "Organizer, " : ""}${members(community.memberCount)}`}
        pressedScale={0.985}
        style={styles.rowHeader}
      >
        <CommunityTile community={community} />
        <View style={styles.rowText}>
          <T size={16} w="semibold" numberOfLines={2} style={styles.groupName}>
            {community.name}
          </T>
          <View style={styles.rowMeta}>
            {community.role === "organizer" && (
              <View style={styles.role}>
                <Crown size={13} color={AMBER} strokeWidth={2} />
                <T size={12} c="#e2c88a">Organizer</T>
              </View>
            )}
            <T size={12} c="#b0bbc5">{members(community.memberCount)}</T>
          </View>
          {showing && (
            <View style={styles.showingPill}>
              <View style={styles.liveDot} />
              <T size={11} w="semibold" c="#99f6e4">On Hub</T>
            </View>
          )}
        </View>
        {!!preview?.length && (
          <View style={styles.faces} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {preview.map((person) => (
              <View key={person.id} style={styles.face}>
                <ProfileAvatar user={person} size="sm" noPhotoStyle="color" />
              </View>
            ))}
          </View>
        )}
        <Animated.View style={chevron}>
          <ChevronDown size={sp(4)} color={mutedFg(0.7)} strokeWidth={2} />
        </Animated.View>
      </Press>
      {message ? (
        <View style={styles.rowNote}>
          <Note kind="error">{message}</Note>
        </View>
      ) : null}
      <Collapse open={open} lazy>
        <View style={styles.manage}>
          {canSwitch && !showing && (
            <Btn
              size="sm"
              variant="outline"
              color="#99f6e4"
              style={styles.switchButton}
              busy={busy}
              disabled={busy}
              onPress={() => void run(() => communitiesApi.setActive(community.id), { success: false })}
            >
              Show on Hub
            </Btn>
          )}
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
  const openPerson = useOpenPerson()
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
      {organizer && detail.joinRequests.length > 0 && <WaitingToJoin detail={detail} action={action} />}
      <InviteFriends detail={detail} organizer={organizer} />
      {organizer && <InvitePeople detail={detail} action={action} />}

      <View style={styles.stack} accessibilityLabel="Members">
        <Caption>{`Members · ${detail.members.length}`}</Caption>
        {detail.members.map((member) => {
          const you = member.id === viewerId
          return (
            <View key={member.id} style={styles.person}>
              <Press
                onPress={() => openPerson(member.id)}
                disabled={you}
                accessibilityLabel={you ? member.name : "Open " + member.name + "’s profile"}
                pressedOpacity={0.7}
                style={styles.personWho}
              >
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
              </Press>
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
  // The image has its own: an upload takes a moment and its answer shows next to it.
  const picture = useCommunityAction()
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

  const imageBusy = busy || picture.busy
  async function pick() {
    if (imageBusy) return
    setPickError("")
    picture.setMessage("")
    const picked = await pickSquareImage()
    if (picked.kind === "refused") return setPickError(picked.message)
    if (picked.kind !== "picked") return
    await picture.run(() => communitiesApi.uploadImage(detail.id, picked.asset))
  }

  return (
    <View style={styles.stack} accessibilityLabel="Edit community">
      <View style={styles.imageRow}>
        <CommunityTile community={detail} size="lg" />
        <View style={styles.wrapRow}>
          <Btn size="sm" icon={ImageUp} busy={picture.busy} disabled={imageBusy} onPress={() => void pick()}>
            {detail.imageUrl ? "Change image" : "Add image"}
          </Btn>
          {detail.imageUrl ? (
            <Btn
              size="sm"
              variant="ghost"
              color={colors.mutedForeground}
              disabled={imageBusy}
              onPress={() => {
                setPickError("")
                void picture.run(() => communitiesApi.removeImage(detail.id), { success: false })
              }}
            >
              Remove image
            </Btn>
          ) : null}
        </View>
      </View>
      <NoteReveal kind="error" text={pickError || picture.message} size={text.xs} />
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
          <T size={text.sm}>Approve new members</T>
          <Hint>
            {detail.approveMembers
              ? "People who ask to join, or whom a member invites, wait for an organizer’s yes."
              : "Anyone a member invites, or a friend of a member who asks, joins straight away."}
          </Hint>
        </View>
        <Switch
          checked={detail.approveMembers}
          disabled={busy}
          accessibilityLabel="Approve new members"
          onChange={(approveMembers) => void run(() => communitiesApi.update(detail.id, { approveMembers }), { success: false })}
        />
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

/** Organizers: people who asked to join, or accepted a member's invite, waiting to be let in. */
function WaitingToJoin({ detail, action }: { detail: CommunityDetail; action: Action }) {
  const { busy, run } = action
  const openPerson = useOpenPerson()
  return (
    <View style={styles.stack} accessibilityLabel="Waiting to join">
      <Caption color={colors.primary}>{`Waiting to join · ${detail.joinRequests.length}`}</Caption>
      {detail.joinRequests.map((request) => (
        <View key={request.id} style={styles.person}>
          <Press onPress={() => openPerson(request.user.id)} style={styles.personWho} accessibilityLabel={"Open " + request.user.name + "’s profile"} pressedOpacity={0.7}>
            <ProfileAvatar user={request.user} size="sm" noPhotoStyle="color" />
            <View style={styles.personText}>
              <T size={text.sm} numberOfLines={1}>
                {request.user.name}
              </T>
              <T size={px(11)} c={colors.mutedForeground}>
                {request.invitedBy ? `Invited by ${request.invitedBy}, accepted` : "Asked to join"}
              </T>
            </View>
          </Press>
          <View style={styles.personActions}>
            <Btn size="sm" icon={Check} disabled={busy} onPress={() => void run(() => communitiesApi.answerJoin(request.id, "approve"))}>
              Let in
            </Btn>
            <Btn
              size="sm"
              variant="ghost"
              color={colors.mutedForeground}
              disabled={busy}
              onPress={() => void run(() => communitiesApi.answerJoin(request.id, "decline"), { success: false })}
            >
              Decline
            </Btn>
          </View>
        </View>
      ))}
    </View>
  )
}

/** Any member: invite friends who aren't in it yet. */
function InviteFriends({ detail, organizer }: { detail: CommunityDetail; organizer: boolean }) {
  const { friends, ready } = useFriends()
  const { busy, message, run } = useCommunityAction()
  const openPerson = useOpenPerson()
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set())
  const inside = new Set([
    ...detail.members.map((member) => member.id),
    ...detail.joinRequests.map((request) => request.user.id),
  ])
  const invited = new Set([...detail.pendingInvites.map((invite) => invite.user.id), ...sent])
  const candidates = friends.filter((friend) => !inside.has(friend.id))
  if (!ready || candidates.length === 0) return null
  return (
    <View style={styles.stack} accessibilityLabel="Invite friends">
      <Caption>Invite friends</Caption>
      {candidates.map((friend) => (
        <View key={friend.id} style={[styles.person, styles.personSingle]}>
          <Press onPress={() => openPerson(friend.id)} style={styles.personWho} accessibilityLabel={"Open " + friend.name + "’s profile"} pressedOpacity={0.7}>
            <ProfileAvatar user={friend} size="sm" noPhotoStyle="color" />
            <T size={text.sm} numberOfLines={1} style={styles.personText}>
              {friend.name}
            </T>
          </Press>
          {invited.has(friend.id) ? (
            <T size={text.xs} c={colors.mutedForeground}>
              Invited
            </T>
          ) : (
            <Btn
              size="sm"
              variant="outline"
              icon={UserPlus}
              disabled={busy}
              onPress={async () => {
                if (await run(() => communitiesApi.invite(detail.id, friend.id))) setSent((prev) => new Set(prev).add(friend.id))
              }}
            >
              Invite
            </Btn>
          )}
        </View>
      ))}
      <NoteReveal kind="error" text={message} size={text.xs} />
      <Hint>
        {!organizer && detail.approveMembers
          ? "They join once they accept and an organizer approves."
          : "They join once they accept."}
      </Hint>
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
      <Caption>Invite anyone by name</Caption>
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
          autoFocus
          placeholder="Community name"
          accessibilityLabel="New community name"
          returnKeyType="done"
          onSubmitEditing={() => void submit()}
          style={styles.input}
        />
        <Btn size="sm" icon={Plus} style={styles.switchButton} color="#99f6e4" busy={busy} disabled={!trimmed} onPress={() => void submit()}>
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
  directory: { gap: 11 },
  groupName: { letterSpacing: -0.4, color: "#f2f6f7" },
  empty: { ...panel, flexDirection: "row", alignItems: "center", gap: 14, padding: 18, borderRadius: radius["2xl"] },
  invites: { ...panel, padding: 16, borderRadius: radius["2xl"] },
  sections: { gap: sp(5) },
  stack: { gap: sp(2.5) },
  list: { gap: sp(1) },
  loading: { height: rem(6), borderRadius: radius["2xl"] },
  row: {
    borderRadius: radius["2xl"],
    ...panel,
    overflow: "hidden",
  },
  rowShowing: { borderColor: alpha(SHOWING, 0.23), borderTopColor: alpha(SHOWING, 0.42) },
  rowHeader: { flexDirection: "row", alignItems: "center", gap: sp(3), padding: sp(3) },
  faces: { flexDirection: "row", paddingLeft: 11 },
  face: { marginLeft: -11, borderRadius: radius.full, borderWidth: 2, borderColor: "#101419", overflow: "hidden" },
  rowText: { flex: 1, minWidth: 0, gap: sp(0.5) },
  role: { flexDirection: "row", alignItems: "center", gap: 4 },
  rowMeta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 9, rowGap: 2 },
  switchButton: { ...glassControl(SHOWING), borderRadius: radius.full },
  liveDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: SHOWING, boxShadow: "0 0 7px #5eead488" },
  showingPill: {
    alignSelf: "flex-start",
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: alpha(SHOWING, 0.3),
    backgroundColor: alpha(SHOWING, 0.1),
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  rowNote: { paddingHorizontal: sp(3), paddingBottom: sp(3) },
  manage: { gap: sp(4), borderTopWidth: 1, borderTopColor: white(0.1), padding: sp(3) },
  person: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: sp(3), rowGap: sp(1), paddingVertical: sp(1.5) },
  personSingle: { flexWrap: "nowrap" },
  personWho: { flex: 1, minWidth: rem(9), flexDirection: "row", alignItems: "center", gap: sp(3) },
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
  create: { ...inset, padding: 16, borderRadius: radius["2xl"], borderWidth: 1, borderColor: alpha(SHOWING, 0.26) },
})
