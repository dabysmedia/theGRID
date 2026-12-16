/**
 * Someone else's profile, as the hub shows it (the "person" view, opened with `useOpenPerson`):
 * laid out exactly like your own (ProfileScreen), from the same pieces. Their banner and photo,
 * name, level and bio, their figures, their trophy case, their friends and their communities.
 * Where your profile has its edit controls, theirs has where you stand: add them, take a request
 * back, answer theirs, or, as friends, remove them (asked twice). Friends see each other's friends
 * and communities (ask to join one, or answer an invite waiting for you there), and the
 * communities of yours you could invite them to. Your own avatar stays in the header's circle;
 * tapping it brings your own profile back.
 */
import { Check, ChevronRight, Clock, UserCheck, UserMinus, UserPlus, Users, X } from "lucide-react-native"
import { useEffect, useRef, useState, type ComponentRef } from "react"
import { StyleSheet, View, type LayoutChangeEvent } from "react-native"
import Animated, { useAnimatedScrollHandler, type SharedValue } from "react-native-reanimated"

import type { InviteTarget, PersonCommunity, PersonFriend, PersonProfile } from "@/lib/friends-directory"
import { trophyById } from "@/lib/trophies"

import { communitiesApi, communityError, useCommunityAction } from "~/features/communities/api"
import { CommunityTile } from "~/features/communities/CommunityTile"
import { LIME_INK } from "~/features/hub/glass"
import { CardWash, VIEW_TOP, cardStyles } from "~/features/hub/viewCard"
import { CASCADE, Cascade, ViewCascade } from "~/features/profile/cascade"
import { Cover } from "~/features/profile/Cover"
import { useFriendActions, useOpenPerson, usePerson } from "~/features/profile/friends"
import { Add, Cancel, friendStyles, Person, RequestAnswer, Status, type Actions } from "~/features/profile/FriendsList"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { Figure, profileStyles as ps } from "~/features/profile/ProfileScreen"
import { SocialHeading } from "~/features/profile/SocialHeading"
import { Btn, Note, Skeleton, text } from "~/features/profile/ui"
import type { TrophyEntry } from "~/features/trophies/data"
import { TrophyCaseSection } from "~/features/trophies/TrophyCase"
import { TrophyViewer } from "~/features/trophies/TrophyViewer"
import { accents, colors, mutedFg, px, radius, sp, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { useMotionReduced } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

const CREW = accents.crew
/** How long a "Remove friend?" or "Take back?" waits for the second tap. */
const CONFIRM_MS = 4000
/** Their friends shown before "See all". */
const FRIENDS_PREVIEW = 5
type Section = "friends" | "communities" | "trophies"

/**
 * The view, in the hub's layer for it. `topInset`, `scrollY` and `reveal` as for ProfileView;
 * `active` is whether it is in front (it re-reads them each time it comes back in).
 */
export function PersonView({
  personId,
  topInset,
  scrollY,
  reveal,
  active,
}: {
  personId: string
  topInset: number
  scrollY: SharedValue<number>
  reveal: SharedValue<number>
  active: boolean
}) {
  return (
    <ViewCascade reveal={reveal}>
      <PersonContent personId={personId} topInset={topInset} scrollY={scrollY} active={active} />
    </ViewCascade>
  )
}

function PersonContent({
  personId,
  topInset,
  scrollY,
  active,
}: {
  personId: string
  topInset: number
  scrollY: SharedValue<number>
  active: boolean
}) {
  const { data, error, refetch } = usePerson(personId)
  const scroller = useRef<ComponentRef<typeof Animated.ScrollView>>(null)
  const positions = useRef<Partial<Record<Section, number>>>({})
  const reduced = useMotionReduced()
  const measure = (section: Section) => (event: LayoutChangeEvent) => {
    positions.current[section] = event.nativeEvent.layout.y
  }
  const jump = (section: Section) => {
    const y = positions.current[section]
    if (y != null) scroller.current?.scrollTo({ y: Math.max(0, y - topInset - VIEW_TOP), animated: !reduced })
  }
  // Someone new starts at the top.
  useEffect(() => {
    scrollY.set(0)
  }, [scrollY])
  // Brought back in front: where you stand with them may have changed since (the bell, your list).
  const wasActive = useRef(active)
  useEffect(() => {
    if (active && !wasActive.current) void refetch()
    wasActive.current = active
  }, [active, refetch])
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.set(event.contentOffset.y)
    },
  })

  return (
    <Animated.ScrollView
      ref={scroller}
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={[ps.content, { paddingTop: topInset + VIEW_TOP }]}
      scrollIndicatorInsets={{ top: topInset }}
      showsVerticalScrollIndicator={false}
    >
      {data ? (
        <PersonPage profile={data} measure={measure} jump={jump} />
      ) : (
        <Cascade at={CASCADE.card}>
          <View style={[cardStyles.card, ps.card]}>
            <CardWash accent={LIME_INK} />
            <Cover preset={null} photo={null} style={ps.cover} />
            <View style={[ps.cardBody, styles.waiting]}>
              {error ? (
                <>
                  <Note kind="error">{error.status === 404 ? "This profile isn’t available." : communityError(error)}</Note>
                  {error.status !== 404 ? (
                    <Btn size="sm" variant="outline" onPress={() => void refetch()}>
                      Try again
                    </Btn>
                  ) : null}
                </>
              ) : (
                <>
                  <Skeleton style={styles.skeletonName} />
                  <Skeleton style={styles.skeletonLine} />
                </>
              )}
            </View>
          </View>
        </Cascade>
      )}
    </Animated.ScrollView>
  )
}

function PersonPage({
  profile,
  measure,
  jump,
}: {
  profile: PersonProfile
  measure: (section: Section) => (event: LayoutChangeEvent) => void
  jump: (section: Section) => void
}) {
  const { person, relation, level } = profile
  const actions = useFriendActions()
  const [openTrophy, setOpenTrophy] = useState<string | null>(null)
  const [caseOpen, setCaseOpen] = useState(false)
  const accent = /^#[0-9a-f]{6}$/i.test(person.avatarColor) ? person.avatarColor : "#c4d632"
  const month = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", year: "numeric" })
  const identity = [
    profile.friendsSince ? `Friends since ${month(profile.friendsSince)}` : profile.sharedCommunities[0],
    `Since ${month(person.joinedAt)}`,
  ]
    .filter(Boolean)
    .join(" · ")
  const entries = trophyEntries(profile.trophies.won)
  const openEntry = entries.find((entry) => entry.trophy.id === openTrophy) ?? null
  const pinnedIds = profile.trophies.pinned ? profile.trophies.showcase : []
  const first = firstName(person.name)

  return (
    <>
      <Cascade at={CASCADE.card}>
        <View style={[cardStyles.card, ps.card]} accessibilityLabel={`${person.name}’s profile`}>
          <CardWash accent={accent} />
          <Cover preset={person.coverPreset} photo={person.coverUrl} style={ps.cover} />
          <View style={ps.cardBody}>
            <View style={ps.photoRow}>
              <View style={ps.avatarRing}>
                <ProfileAvatar user={person} size="xl" noPhotoStyle="color" />
              </View>
              {relation !== "self" ? <Relation profile={profile} actions={actions} /> : null}
            </View>

            <T size={text["2xl"]} w="bold" accessibilityRole="header" numberOfLines={2} style={ps.name}>
              {person.name}
            </T>
            <View style={ps.levelRow}>
              {level ? (
                <View style={ps.levelChip}>
                  <T size={px(11)} w="bold" c={colors.primary} style={ps.levelChipNumber} tabular>
                    LVL {level.level}
                  </T>
                  <T size={text.xs} c={colors.foreground} style={ps.kelly}>
                    {level.name}
                  </T>
                </View>
              ) : null}
              {identity ? (
                <T size={text.xs} c={colors.mutedForeground} numberOfLines={1} style={ps.identity}>
                  {identity}
                </T>
              ) : null}
            </View>
            {person.bio ? (
              <T size={text.sm} c={colors.foreground} style={ps.bio}>
                {person.bio}
              </T>
            ) : null}
            {relation === "incoming" ? (
              <T size={text.xs} c={mutedFg(0.85)} style={styles.asking}>
                {`${first} sent you a friend request.`}
              </T>
            ) : null}
            {actions.error ? (
              <View style={styles.asking}>
                <Note kind="error">{actions.error.message}</Note>
              </View>
            ) : null}

            <View style={ps.figures}>
              <Figure label="Friends" value={String(profile.friendCount)} onPress={() => jump("friends")} />
              <View style={ps.figureRule} />
              <Figure
                label="Communities"
                value={profile.communities ? String(profile.communities.length) : "—"}
                onPress={() => jump("communities")}
              />
              <View style={ps.figureRule} />
              <Figure label="Trophies" value={String(profile.trophies.earned)} onPress={() => jump("trophies")} />
            </View>
          </View>
        </View>
      </Cascade>

      <View onLayout={measure("trophies")}>
        <Cascade at={CASCADE.tabs}>
          <TrophyCaseSection
            entries={entries}
            showcase={profile.trophies.showcase}
            pinned={profile.trophies.pinned}
            loading={false}
            error={false}
            retry={noop}
            open={caseOpen}
            onToggle={() => setCaseOpen((open) => !open)}
            onOpen={setOpenTrophy}
            onLocked={noop}
            emptyNote={`${first} hasn’t won a trophy yet.`}
          />
        </Cascade>
      </View>
      <View onLayout={measure("friends")}>
        <Cascade at={CASCADE.content}>
          <TheirFriends profile={profile} actions={actions} />
        </Cascade>
      </View>
      <View onLayout={measure("communities")}>
        <Cascade at={0.44}>
          <TheirCommunities profile={profile} />
        </Cascade>
      </View>
      {profile.inviteTargets.length > 0 ? (
        <Cascade at={0.5}>
          <View style={friendStyles.stack}>
            <SocialHeading title={`Invite ${first}`} accent={CREW} />
            <View style={friendStyles.card}>
              <CardWash accent={CREW} strength={0.075} />
              {profile.inviteTargets.map((target, i) => (
                <InviteInto key={target.id} target={target} personId={person.id} first={i === 0} />
              ))}
            </View>
          </View>
        </Cascade>
      ) : null}
      <TrophyViewer entry={openEntry} showcase={pinnedIds} onClose={() => setOpenTrophy(null)} readOnly />
    </>
  )
}

function noop() {}

function firstName(name: string): string {
  return name.split(" ")[0] || name
}

/** Their won trophies as the case shows them (nothing locked, nothing new: those are theirs to see). */
function trophyEntries(won: PersonProfile["trophies"]["won"]): TrophyEntry[] {
  return won.flatMap(({ id, earnedAt }) => {
    const trophy = trophyById(id)
    if (!trophy) return []
    return [{ trophy, state: { id, earned: true, earnedAt, isNew: false, current: trophy.target, target: trophy.target } }]
  })
}

/**
 * Where your profile's "Edit profile" sits: where you stand with them. Add friend · Requested
 * (tap twice to take it back) · Accept / Decline · Friends (tap twice to remove them).
 */
function Relation({ profile, actions }: { profile: PersonProfile; actions: Actions }) {
  const { person, relation, requestId } = profile
  const busy = actions.busy != null
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(false), CONFIRM_MS)
    return () => clearTimeout(timer)
  }, [armed])
  const twice = (then: () => void) => () => {
    if (!armed) {
      haptic("light")
      setArmed(true)
      return
    }
    setArmed(false)
    then()
  }

  if (relation === "incoming" && requestId) {
    return (
      <View style={styles.answer}>
        <Btn size="sm" icon={Check} busy={busy} onPress={() => void actions.answer(requestId, "accept")} style={styles.pill}>
          Accept
        </Btn>
        <Btn
          size="sm"
          variant="outline"
          color={colors.mutedForeground}
          disabled={busy}
          accessibilityLabel="Decline friend request"
          onPress={() => void actions.answer(requestId, "decline")}
          style={[ps.editButton, styles.inRow]}
        >
          Decline
        </Btn>
      </View>
    )
  }
  if (relation === "outgoing" && requestId) {
    return (
      <Btn
        size="sm"
        variant={armed ? "destructive" : "outline"}
        icon={armed ? X : Clock}
        color={armed ? undefined : colors.mutedForeground}
        disabled={busy}
        accessibilityLabel={armed ? "Take the friend request back? Tap again to confirm." : "Friend request sent. Tap twice to take it back."}
        onPress={twice(() => void actions.cancel(requestId))}
        style={ps.editButton}
      >
        {armed ? "Take back?" : "Requested"}
      </Btn>
    )
  }
  if (relation === "friend") {
    return (
      <Btn
        size="sm"
        variant={armed ? "destructive" : "outline"}
        icon={armed ? UserMinus : UserCheck}
        color={armed ? undefined : LIME_INK}
        disabled={busy}
        accessibilityLabel={armed ? "Remove friend? Tap again to confirm." : "Friends. Tap twice to remove."}
        onPress={twice(() => void actions.unfriend(person.id))}
        style={ps.editButton}
      >
        {armed ? "Remove friend?" : "Friends"}
      </Btn>
    )
  }
  return (
    <Btn size="sm" icon={UserPlus} busy={busy} onPress={() => void actions.request(person.id)} style={[styles.pill, styles.alone]}>
      Add friend
    </Btn>
  )
}

/** Their friends, as on your profile, each with where you stand with them. */
function TheirFriends({ profile, actions }: { profile: PersonProfile; actions: Actions }) {
  const [all, setAll] = useState(false)
  const openPerson = useOpenPerson()
  const { person, friends } = profile
  const first = firstName(person.name)
  const shown = friends ? (all ? friends : friends.slice(0, FRIENDS_PREVIEW)) : []
  return (
    <View style={friendStyles.stack}>
      <SocialHeading title="Friends" count={profile.friendCount} accent={LIME_INK} />
      <View style={friendStyles.card}>
        <CardWash accent={LIME_INK} strength={0.075} />
        {friends == null ? (
          <View style={friendStyles.empty}>
            <T size={13} c="#abb6c1">{`Once you’re friends, you’ll see who ${first} trains with.`}</T>
          </View>
        ) : friends.length === 0 ? (
          <View style={friendStyles.empty}>
            <T size={13} c="#abb6c1">{`${first} hasn’t added any friends yet.`}</T>
          </View>
        ) : (
          <>
            {shown.map((friend) => (
              <Person
                key={friend.id}
                person={{ ...friend, groups: [] }}
                onOpen={friend.canOpen ? () => openPerson(friend.id) : undefined}
              >
                <TheirFriendAction friend={friend} actions={actions} />
              </Person>
            ))}
            {friends.length > FRIENDS_PREVIEW ? (
              <Press
                style={friendStyles.foot}
                onPress={() => setAll((open) => !open)}
                accessibilityLabel={all ? "Show fewer friends" : `See all ${friends.length} friends`}
              >
                <T size={12} c="#aab6bf" style={friendStyles.flex}>
                  {all ? "Show fewer" : `See all ${friends.length} friends`}
                </T>
                <ChevronRight size={15} color={colors.mutedForeground} />
              </Press>
            ) : null}
          </>
        )}
      </View>
    </View>
  )
}

function TheirFriendAction({ friend, actions }: { friend: PersonFriend; actions: Actions }) {
  if (friend.relation === "self") return <Status icon={UserCheck} label="You" />
  if (friend.relation === "friend") return <ChevronRight size={17} color={colors.mutedForeground} />
  if (friend.relation === "incoming" && friend.requestId) return <RequestAnswer requestId={friend.requestId} actions={actions} />
  if (friend.relation === "outgoing" && friend.requestId) return <Cancel requestId={friend.requestId} actions={actions} />
  return <Add personId={friend.id} actions={actions} />
}

/** Their communities, as on your profile: you're in it, answer its invite, ask to join, or take the ask back. */
function TheirCommunities({ profile }: { profile: PersonProfile }) {
  const { person, communities } = profile
  const first = firstName(person.name)
  return (
    <View style={friendStyles.stack}>
      <SocialHeading title="Communities" count={communities?.length} accent={CREW} />
      <View style={friendStyles.card}>
        <CardWash accent={CREW} strength={0.075} />
        {communities == null ? (
          <View style={friendStyles.empty}>
            <T size={13} c="#abb6c1">
              {`Once you’re friends, you’ll see the communities ${first} is in.`}
              {profile.sharedCommunities.length ? ` You’re both in ${profile.sharedCommunities.join(", ")}.` : ""}
            </T>
          </View>
        ) : communities.length === 0 ? (
          <View style={friendStyles.empty}>
            <T size={13} c="#abb6c1">{`${first} isn’t in a community yet.`}</T>
          </View>
        ) : (
          communities.map((community, i) => <TheirCommunity key={community.id} community={community} first={i === 0} />)
        )}
      </View>
    </View>
  )
}

function TheirCommunity({ community, first }: { community: PersonCommunity; first: boolean }) {
  const { busy, message, run } = useCommunityAction()
  return (
    <View style={[styles.row, !first && styles.rule]}>
      <CommunityTile community={community} size="sm" />
      <View style={styles.rowText}>
        <T size={15} w="semibold" numberOfLines={1} style={friendStyles.name}>
          {community.name}
        </T>
        <T size={12} c="#a5b2bd" numberOfLines={1}>
          {community.memberCount} {community.memberCount === 1 ? "member" : "members"}
          {community.status === "requested" ? " · Waiting for an organizer" : ""}
        </T>
        {message ? <Note kind="error">{message}</Note> : null}
      </View>
      {community.status === "member" ? (
        <Status icon={Check} label="You’re in" />
      ) : community.status === "invited" && community.inviteId ? (
        <Press
          disabled={busy}
          accessibilityLabel={`Accept the invite to ${community.name}`}
          onPress={() => void run(() => communitiesApi.respond(community.inviteId!, "accept"))}
          hitSlop={6}
          style={friendStyles.add}
        >
          <Check size={15} color={LIME_INK} />
          <T size={12} w="semibold" c={LIME_INK}>{busy ? "Joining…" : "Accept invite"}</T>
        </Press>
      ) : community.status === "requested" ? (
        <Press
          disabled={busy}
          accessibilityLabel={`Take back your ask to join ${community.name}`}
          onPress={() => void run(() => communitiesApi.cancelJoin(community.id), { success: false })}
          hitSlop={6}
          style={friendStyles.quiet}
        >
          <Clock size={14} color="#ced7de" />
          <T size={12} w="semibold" c="#ced7de">Asked</T>
        </Press>
      ) : (
        <Press
          disabled={busy}
          accessibilityLabel={`${community.approveMembers ? "Ask to join" : "Join"} ${community.name}`}
          onPress={() => void run(() => communitiesApi.join(community.id))}
          hitSlop={6}
          style={[friendStyles.quiet, styles.crew]}
        >
          <Users size={15} color={CREW} />
          <T size={12} w="semibold" c={CREW}>{busy ? "Sending…" : community.approveMembers ? "Ask to join" : "Join"}</T>
        </Press>
      )}
    </View>
  )
}

/** One of your communities you could invite them to. */
function InviteInto({ target, personId, first }: { target: InviteTarget; personId: string; first: boolean }) {
  const { busy, message, run } = useCommunityAction()
  return (
    <View style={[styles.row, !first && styles.rule]}>
      <CommunityTile community={target} size="sm" />
      <View style={styles.rowText}>
        <T size={15} w="semibold" numberOfLines={1} style={friendStyles.name}>
          {target.name}
        </T>
        <T size={12} c="#a5b2bd" numberOfLines={2}>
          {target.invited
            ? "Invited · waiting for their answer"
            : target.needsApproval
              ? "An organizer lets them in after they accept"
              : `${target.memberCount} ${target.memberCount === 1 ? "member" : "members"}`}
        </T>
        {message ? <Note kind="error">{message}</Note> : null}
      </View>
      {target.invited ? (
        <Status icon={Check} label="Invited" />
      ) : (
        <Press
          disabled={busy}
          accessibilityLabel={`Invite them to ${target.name}`}
          onPress={() => void run(() => communitiesApi.invite(target.id, personId))}
          hitSlop={6}
          style={[friendStyles.quiet, styles.crew]}
        >
          <UserPlus size={15} color={CREW} />
          <T size={12} w="semibold" c={CREW}>{busy ? "Sending…" : "Invite"}</T>
        </Press>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  waiting: { gap: sp(2.5), paddingTop: sp(4) },
  skeletonName: { height: sp(7), width: "55%", borderRadius: radius.md },
  skeletonLine: { height: sp(4), width: "80%", borderRadius: radius.md },
  // Clear of the banner, level with the lower half of the photo (as "Edit profile" is).
  answer: { flexDirection: "row", gap: sp(2), marginTop: ps.editButton.marginTop },
  pill: { borderRadius: radius.full },
  alone: { marginTop: ps.editButton.marginTop },
  inRow: { marginTop: 0 },
  asking: { marginTop: sp(2) },
  row: { minHeight: 68, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 12 },
  rule: { borderTopWidth: 1, borderTopColor: white(0.06) },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  crew: { borderColor: CREW + "55", backgroundColor: CREW + "14" },
})
