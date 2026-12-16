/**
 * The profile's Friends section: requests waiting for your answer, your friends (tap one for
 * their profile), and a sheet to find people (from your communities, or anyone by name), answer
 * and send requests. A request lands in the other person's bell; friends see each other's
 * profiles and communities.
 */
import { Check, ChevronRight, Clock, Search, UserCheck, UserPlus, Users } from "lucide-react-native"
import { useState, type ReactNode } from "react"
import { StyleSheet, View } from "react-native"

import type { FriendPerson } from "@/lib/friends-directory"

import { glassControl, inset, LIME_INK, panel } from "~/features/hub/glass"
import { CardWash } from "~/features/hub/viewCard"
import { useFriendActions, useOpenPerson, usePeopleSearch, type useFriends } from "~/features/profile/friends"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { SocialHeading } from "~/features/profile/SocialHeading"
import { Input, Note, Skeleton } from "~/features/profile/ui"
import { colors, radius, white } from "~/theme"
import { Press } from "~/ui/Press"
import { Sheet } from "~/ui/Sheet"
import { T } from "~/ui/Text"

type Roster = ReturnType<typeof useFriends>
export type Actions = ReturnType<typeof useFriendActions>

export function FriendsList({ roster, hasGroups, onCommunities }: {
  roster: Roster
  hasGroups: boolean
  onCommunities: () => void
}) {
  const [open, setOpen] = useState(false)
  const actions = useFriendActions()
  const openPerson = useOpenPerson()
  const { friends, incoming, suggestions, ready, loading, error } = roster
  const preview = friends.slice(0, 3)
  const nobody = ready && !friends.length && !incoming.length

  return (
    <View style={styles.stack}>
      <SocialHeading
        title="Friends"
        count={ready ? friends.length : undefined}
        accent={LIME_INK}
        action={friends.length ? "Manage" : "Find friends"}
        icon={UserPlus}
        onPress={() => setOpen(true)}
      />
      <View style={styles.card}>
        <CardWash accent={LIME_INK} strength={0.075} />
        {!ready && error && !loading ? (
          <Press onPress={roster.retry} style={styles.empty} accessibilityLabel={error + " Retry"}>
            <T c={LIME_INK}>{error} Retry</T>
          </Press>
        ) : !ready ? (
          <Skeleton style={styles.skeleton} />
        ) : nobody ? (
          <Press style={styles.empty} onPress={() => (suggestions.length || hasGroups ? setOpen(true) : onCommunities())} accessibilityLabel="Find friends">
            <T w="semibold" size={15}>Find your training partners</T>
            <T size={13} c="#abb6c1">
              Send a friend request. Friends see each other’s profiles and communities, even outside a community.
            </T>
          </Press>
        ) : (
          <>
            {incoming.length > 0 && (
              <>
                <T style={styles.label} w="semibold">Friend requests</T>
                {incoming.map((request) => (
                  <Person key={request.id} person={request.person} onOpen={() => openPerson(request.person.id)}>
                    <RequestAnswer requestId={request.id} actions={actions} />
                  </Person>
                ))}
              </>
            )}
            {incoming.length > 0 && preview.length > 0 && <T style={styles.label} w="semibold">Your friends</T>}
            {preview.map((friend) => (
              <Person key={friend.id} person={friend} onOpen={() => openPerson(friend.id)}>
                <ChevronRight size={17} color={colors.mutedForeground} />
              </Person>
            ))}
            <Press style={styles.foot} onPress={() => setOpen(true)} accessibilityLabel="Manage friends">
              <T size={12} c="#aab6bf" style={styles.flex}>
                {friends.length > preview.length ? "See all " + friends.length + " friends" : "Find more people"}
              </T>
              <ChevronRight size={15} color={colors.mutedForeground} />
            </Press>
          </>
        )}
        {ready && actions.error && !open ? <Note kind="error">{actions.error.message}</Note> : null}
      </View>
      <FriendsSheet open={open} onClose={() => setOpen(false)} roster={roster} actions={actions} />
    </View>
  )
}

/**
 * Everything about friends: search, requests, your friends and people from your communities.
 * Tapping someone puts the sheet away and opens their profile in the hub.
 */
function FriendsSheet({ open, onClose, roster, actions }: { open: boolean; onClose: () => void; roster: Roster; actions: Actions }) {
  const [query, setQuery] = useState("")
  const search = usePeopleSearch(open ? query : "")
  const openPerson = useOpenPerson()
  const { friends, incoming, outgoing, suggestions } = roster
  const setViewing = (id: string) => {
    onClose()
    openPerson(id)
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Friends"
      accent={LIME_INK}
      subtitle="Friends see each other’s profiles and communities. A request lands in their notifications."
    >
        <>
          <View style={styles.search}>
            <Search size={17} color="#aeb9c5" />
            <Input
              value={query}
              onChangeText={setQuery}
              autoCorrect={false}
              autoCapitalize="words"
              placeholder="Search people by name"
              placeholderTextColor="#909ba7"
              accessibilityLabel="Search people by name"
              style={styles.input}
              clearButtonMode="while-editing"
            />
          </View>
          {actions.error ? <Note kind="error">{actions.error.message}</Note> : null}
          {search.searching ? (
            <Section title="On theGRID">
              {search.error ? <Note kind="error">{search.error}</Note> : null}
              {search.results == null ? (
                <Skeleton style={styles.skeleton} />
              ) : search.results.length === 0 ? (
                <T c="#b5bfca" style={styles.note}>No one by that name.</T>
              ) : (
                search.results.map((person) => (
                  <Person key={person.id} person={person} onOpen={person.relation === "none" ? undefined : () => setViewing(person.id)}>
                    {person.relation === "friend" ? (
                      <Status icon={UserCheck} label="Friends" />
                    ) : person.relation === "incoming" && person.requestId ? (
                      <RequestAnswer requestId={person.requestId} actions={actions} />
                    ) : person.relation === "outgoing" && person.requestId ? (
                      <Cancel requestId={person.requestId} actions={actions} />
                    ) : (
                      <Add personId={person.id} actions={actions} />
                    )}
                  </Person>
                ))
              )}
            </Section>
          ) : (
            <>
              {incoming.length > 0 && (
                <Section title="Friend requests">
                  {incoming.map((request) => (
                    <Person key={request.id} person={request.person} onOpen={() => setViewing(request.person.id)}>
                      <RequestAnswer requestId={request.id} actions={actions} />
                    </Person>
                  ))}
                </Section>
              )}
              {friends.length > 0 && (
                <Section title={`Your friends · ${friends.length}`}>
                  {friends.map((friend) => (
                    <Person key={friend.id} person={friend} onOpen={() => setViewing(friend.id)}>
                      <ChevronRight size={17} color={colors.mutedForeground} />
                    </Person>
                  ))}
                </Section>
              )}
              {outgoing.length > 0 && (
                <Section title="Sent">
                  {outgoing.map((request) => (
                    <Person key={request.id} person={request.person} onOpen={() => setViewing(request.person.id)}>
                      <Cancel requestId={request.id} actions={actions} />
                    </Person>
                  ))}
                </Section>
              )}
              {suggestions.length > 0 && (
                <Section title="In your communities">
                  {suggestions.map((person) => (
                    <Person key={person.id} person={person} onOpen={() => setViewing(person.id)}>
                      <Add personId={person.id} actions={actions} />
                    </Person>
                  ))}
                </Section>
              )}
              {!friends.length && !incoming.length && !outgoing.length && !suggestions.length && (
                <T c="#b5bfca" style={styles.note}>Search for someone by name to send a friend request.</T>
              )}
            </>
          )}
        </>
    </Sheet>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <T style={styles.label} w="semibold">{title}</T>
      {children}
    </View>
  )
}

/** A person's row: their photo and name (tap for their page), and an action on the right. */
export function Person({ person, onOpen, children }: { person: FriendPerson; onOpen?: () => void; children: ReactNode }) {
  const identity = (
    <>
      <ProfileAvatar user={person} noPhotoStyle="color" />
      <View style={styles.flex}>
        <T w="semibold" size={15} numberOfLines={1} style={styles.name}>{person.name}</T>
        {person.groups.length > 0 ? (
          <T c="#a5b2bd" size={12} numberOfLines={1}>{person.groups.join(" · ")}</T>
        ) : null}
      </View>
    </>
  )
  return (
    <View style={styles.row}>
      {onOpen ? (
        <Press onPress={onOpen} style={styles.identity} accessibilityLabel={"Open " + person.name + "’s profile"} pressedOpacity={0.7}>
          {identity}
        </Press>
      ) : (
        <View style={styles.identity}>{identity}</View>
      )}
      {children}
    </View>
  )
}

export function Add({ personId, actions }: { personId: string; actions: Actions }) {
  return (
    <Press disabled={actions.busy != null} accessibilityLabel="Send friend request" onPress={() => void actions.request(personId)} hitSlop={6} style={styles.add}>
      <UserPlus size={15} color={LIME_INK} />
      <T size={12} w="semibold" c={LIME_INK}>{actions.busy === personId ? "Sending…" : "Add"}</T>
    </Press>
  )
}

export function Cancel({ requestId, actions }: { requestId: string; actions: Actions }) {
  return (
    <Press disabled={actions.busy != null} accessibilityLabel="Cancel friend request" onPress={() => void actions.cancel(requestId)} hitSlop={6} style={styles.quiet}>
      <Clock size={14} color="#ced7de" />
      <T size={12} w="semibold" c="#ced7de">Requested</T>
    </Press>
  )
}

export function RequestAnswer({ requestId, actions }: { requestId: string; actions: Actions }) {
  const busy = actions.busy != null
  return (
    <View style={styles.answer}>
      <Press disabled={busy} accessibilityLabel="Accept friend request" onPress={() => void actions.answer(requestId, "accept")} hitSlop={4} style={styles.add}>
        <Check size={15} color={LIME_INK} />
        <T size={12} w="semibold" c={LIME_INK}>Accept</T>
      </Press>
      <Press disabled={busy} accessibilityLabel="Decline friend request" onPress={() => void actions.answer(requestId, "decline")} hitSlop={4} style={styles.quiet}>
        <T size={12} w="semibold" c="#ced7de">Decline</T>
      </Press>
    </View>
  )
}

export function Status({ icon: Icon, label }: { icon: typeof Users; label: string }) {
  return (
    <View style={styles.statusChip}>
      <Icon size={14} color={LIME_INK} />
      <T size={12} w="semibold" c={LIME_INK}>{label}</T>
    </View>
  )
}

const action = { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 5, minHeight: 33, paddingHorizontal: 10, borderRadius: 99 } as const
/** The friends card's look, shared with the Friends section on someone else's profile. */
export const friendStyles = StyleSheet.create({
  stack: { gap: 11 },
  card: { ...panel, overflow: "hidden", borderRadius: radius["2xl"], paddingHorizontal: 16 },
  label: { marginTop: 14, marginBottom: 3, textTransform: "uppercase", letterSpacing: 1.1, color: "#aab5bd", fontSize: 10 },
  row: { minHeight: 68, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 10 },
  identity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  name: { color: "#f0f3f6", letterSpacing: -0.3 },
  add: { ...action, ...glassControl(LIME_INK) },
  quiet: { ...action, borderWidth: 1, borderColor: white(0.1), backgroundColor: white(0.025) },
  answer: { flexDirection: "row", gap: 6 },
  statusChip: { ...action, paddingHorizontal: 4 },
  foot: { borderTopWidth: 1, borderTopColor: white(0.08), flexDirection: "row", alignItems: "center", minHeight: 44 },
  search: { ...inset, flexDirection: "row", alignItems: "center", paddingHorizontal: 13, borderRadius: 15, borderWidth: 1, borderColor: white(0.13) },
  input: { flex: 1, backgroundColor: "transparent", borderWidth: 0, minHeight: 46, fontSize: 14 },
  empty: { paddingVertical: 20, gap: 5 },
  skeleton: { marginVertical: 14, height: 62, borderRadius: radius.lg },
  note: { paddingVertical: 14 },
})
const styles = friendStyles
