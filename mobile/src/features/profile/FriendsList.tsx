import { ChevronRight, Search, UserPlus, Users } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import { glassControl, inset, LIME_INK, panel } from "~/features/hub/glass"
import { CardWash } from "~/features/hub/viewCard"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { SocialHeading } from "~/features/profile/SocialHeading"
import type { Friend, useFriends } from "~/features/profile/friends"
import { Input, Note, Skeleton } from "~/features/profile/ui"
import { colors, radius, white } from "~/theme"
import { Press } from "~/ui/Press"
import { Sheet } from "~/ui/Sheet"
import { T } from "~/ui/Text"

type Roster = ReturnType<typeof useFriends>

export function FriendsList({ roster, hasGroups, onCommunities }: {
  roster: Roster
  hasGroups: boolean
  onCommunities: () => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const { friends, people, loading, missing, ready, error } = roster
  const hasFriends = friends.length > 0
  const preview = (hasFriends ? friends : people).slice(0, 3)
  const needle = query.trim().toLowerCase()
  const matches = people.filter((person) =>
    [person.name, ...person.groups].some((label) => label.toLowerCase().includes(needle)),
  )
  const show = (name = "") => {
    setQuery(name)
    setOpen(true)
  }
  const canBrowse = ready && people.length > 0

  return (
    <View style={styles.stack}>
      <SocialHeading
        title="Friends"
        count={ready && !missing ? friends.length : undefined}
        accent={LIME_INK}
        action={canBrowse ? (hasFriends ? "Manage" : "Find friends") : "Communities"}
        icon={canBrowse ? UserPlus : Users}
        onPress={canBrowse ? () => show() : onCommunities}
      />
      <View style={styles.card}>
        <CardWash accent={LIME_INK} strength={0.075} />
        {!ready && error ? (
          <Press onPress={roster.retry} style={styles.empty}><T c={LIME_INK}>{error} Retry</T></Press>
        ) : !ready || (!people.length && loading) ? (
          <Skeleton style={styles.skeleton} />
        ) : !people.length ? (
          <View style={styles.empty}>
            <T w="semibold" size={15}>Find your training partners</T>
            <T size={13} c="#abb6c1">
              {!hasGroups ? "Join or create a community below to add friends."
                : missing ? "Community members haven’t loaded yet."
                : "Invite someone to your community to start your list."}
            </T>
          </View>
        ) : (
          <>
            {!hasFriends && <T style={styles.label} w="semibold">In your communities</T>}
            {preview.map((friend) => (
              <Person key={friend.id} friend={friend} roster={roster} onView={hasFriends ? () => show(friend.name) : undefined} />
            ))}
            <Press style={styles.foot} onPress={() => show()} accessibilityLabel="Manage friends">
              <T size={12} c="#aab6bf" style={styles.flex}>
                {friends.length > preview.length ? "See all " + friends.length + " friends" : "Saved on this device only"}
              </T>
              <ChevronRight size={15} color={colors.mutedForeground} />
            </Press>
          </>
        )}
        {ready && !!error && !open && <Note kind="error">{error}</Note>}
      </View>
      <Sheet open={open} onClose={() => setOpen(false)} title="Friends" accent={LIME_INK}
        subtitle="Only you see this list on this device. Adding someone won’t send a request.">
        <View style={styles.search}>
          <Search size={17} color="#aeb9c5" />
          <Input
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            placeholder="Search people or communities"
            placeholderTextColor="#909ba7"
            accessibilityLabel="Search people or communities"
            style={styles.input}
            clearButtonMode="while-editing"
          />
        </View>
        {!!error && <Note kind="error">{error}</Note>}
        {[
          { title: "Your friends", list: matches.filter(({ id }) => roster.selected.has(id)) },
          { title: "In your communities", list: matches.filter(({ id }) => !roster.selected.has(id)) },
        ].map(({ title, list }) => list.length > 0 && (
          <View key={title} style={styles.card}>
            <T style={styles.label} w="semibold">{title}</T>
            {list.map((friend) => <Person key={friend.id} friend={friend} roster={roster} />)}
          </View>
        ))}
        {!matches.length && <T c="#b5bfca">{needle ? "No matches. Try another name." : "No members available."}</T>}
      </Sheet>
    </View>
  )
}

function Person({ friend, roster, onView }: { friend: Friend; roster: Roster; onView?: () => void }) {
  const added = roster.selected.has(friend.id)
  const label = added ? "Remove " + friend.name + " from friends" : "Add " + friend.name + " to friends"
  const identity = (
    <>
      <ProfileAvatar user={friend} noPhotoStyle="color" />
      <View style={styles.flex}>
        <T w="semibold" size={15} numberOfLines={1} style={styles.name}>{friend.name}</T>
        <T c="#a5b2bd" size={12} numberOfLines={1}>{friend.groups.join(" · ")}</T>
      </View>
    </>
  )
  if (onView) {
    return (
      <Press onPress={onView} style={styles.row} accessibilityLabel={"Manage " + friend.name + " in friends"}>
        {identity}
        <ChevronRight size={17} color={colors.mutedForeground} />
      </Press>
    )
  }
  return (
    <View style={styles.row}>
      {identity}
      <Press disabled={roster.saving} accessibilityLabel={label} onPress={() => void roster.toggle(friend.id)}
        hitSlop={6} style={added ? styles.added : styles.add}>
        {!added && <UserPlus size={15} color={LIME_INK} />}
        <T size={12} w="semibold" c={added ? "#ced7de" : LIME_INK}>{added ? "Remove" : "Add"}</T>
      </Press>
    </View>
  )
}

const action = { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 5, minHeight: 33, paddingHorizontal: 10, borderRadius: 99 } as const
const styles = StyleSheet.create({
  stack: { gap: 11 },
  card: { ...panel, overflow: "hidden", borderRadius: radius["2xl"], paddingHorizontal: 16 },
  label: { marginTop: 14, marginBottom: 3, textTransform: "uppercase", letterSpacing: 1.1, color: "#aab5bd", fontSize: 10 },
  row: { minHeight: 68, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  name: { color: "#f0f3f6", letterSpacing: -0.3 },
  add: { ...action, ...glassControl(LIME_INK) },
  added: { ...action, borderWidth: 1, borderColor: white(0.1), backgroundColor: white(0.025) },
  foot: { borderTopWidth: 1, borderTopColor: white(0.08), flexDirection: "row", alignItems: "center", minHeight: 44 },
  search: { ...inset, flexDirection: "row", alignItems: "center", paddingHorizontal: 13, borderRadius: 15, borderWidth: 1, borderColor: white(0.13) },
  input: { flex: 1, backgroundColor: "transparent", borderWidth: 0, minHeight: 46, fontSize: 14 },
  empty: { paddingVertical: 20, gap: 5 },
  skeleton: { marginVertical: 14, height: 62, borderRadius: radius.lg },
})
