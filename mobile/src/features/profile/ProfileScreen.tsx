/** Profile lives under the Hub header. Keep the avatar landing spot aligned with
 * AvatarFlight, and measure each shortcut in scroll-content coordinates. */
import { Camera, ChevronRight, PenLine, Settings } from "lucide-react-native"
import { useEffect, useRef, useState, type ComponentRef } from "react"
import { StyleSheet, View, type LayoutChangeEvent } from "react-native"
import Animated, { useAnimatedScrollHandler, type SharedValue } from "react-native-reanimated"

import type { SessionUser } from "~/api/session"
import { useCommunities } from "~/features/communities/api"
import { CommunitiesSettings } from "~/features/communities/CommunitiesSettings"
import { Landed } from "~/features/hub/Flight"
import { glassControl, LIME_INK, panel } from "~/features/hub/glass"
import { CardWash, CARD_PAD, COVER_H, PROFILE_PHOTO_SIZE, PROFILE_PHOTO_SPOT, VIEW_TOP, cardStyles } from "~/features/hub/viewCard"
import { hubView } from "~/features/hub/hubView"
import { CASCADE, Cascade, HANDOFF, ViewCascade } from "~/features/profile/cascade"
import { Cover } from "~/features/profile/Cover"
import { formatNumber, useOverview, useProgressSnapshot } from "~/features/profile/data"
import { EditProfile } from "~/features/profile/EditProfile"
import { useFriends } from "~/features/profile/friends"
import { FriendsList } from "~/features/profile/FriendsList"
import { Reveal, useHeld } from "~/features/profile/motion"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { ProgressTab } from "~/features/profile/ProgressTab"
import { Btn, leading, text } from "~/features/profile/ui"
import { useTrophyCase } from "~/features/trophies/data"
import { LockedTrophies } from "~/features/trophies/LockedTrophies"
import { TrophyCaseSection } from "~/features/trophies/TrophyCase"
import { TrophyViewer } from "~/features/trophies/TrophyViewer"
import { useUser } from "~/session/SessionContext"
import { alpha, colors, mutedFg, px, radius, sp, white } from "~/theme"
import { useMotionReduced } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { SCREEN_GUTTER } from "~/ui/Screen"
import { Sheet } from "~/ui/Sheet"
import { T, kellySlab } from "~/ui/Text"

const LANDED = HANDOFF.high
const BADGE_SPAN = 1 - LANDED
type Section = "friends" | "communities" | "trophies"

/**
 * Where the card's photo sits, from the left of the profile and from the top of its content (add the
 * header's height, take away the scroll): the avatar flies here from the header, onto the banner's edge.
 */
export const PROFILE_PHOTO = PROFILE_PHOTO_SPOT

/**
 * The profile as the hub shows it. `topInset` is the height of the hub's
 * floating header (the content starts below it and scrolls up under it);
 * `scrollY` receives the scroll offset, for the header's frost and the
 * avatar's flight; `reveal` is the hub's timeline, 0 (the feed) to 1.
 */
export function ProfileView({
  topInset,
  scrollY,
  reveal,
}: {
  topInset: number
  scrollY: SharedValue<number>
  reveal: SharedValue<number>
}) {
  const user = useUser()
  return (
    <ViewCascade reveal={reveal}>
      <ProfileContent key={user.id} user={user} topInset={topInset} scrollY={scrollY} reveal={reveal} />
    </ViewCascade>
  )
}

function ProfileContent({
  user,
  topInset,
  scrollY,
  reveal,
}: {
  user: SessionUser
  topInset: number
  scrollY: SharedValue<number>
  reveal: SharedValue<number>
}) {
  const { snapshot, loading } = useProgressSnapshot()
  const { overview } = useOverview()
  const trophies = useTrophyCase()
  const [openTrophy, setOpenTrophy] = useState<string | null>(null)
  const [caseOpen, setCaseOpen] = useState(false)
  const [lockedOpen, setLockedOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const communities = useCommunities().data
  const community = communities?.communities.find((entry) => entry.id === communities.activeCommunityId)
  const roster = useFriends()
  const [progress, setProgress] = useState(false)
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
  // A new profile (another one signed in) starts at the top.
  useEffect(() => {
    scrollY.set(0)
  }, [scrollY])
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.set(event.contentOffset.y)
    },
  })
  // Held so the level block, which grows in once the snapshot lands, never empties while it shows.
  const level = useHeld(snapshot?.level)
  const accent = /^#[0-9a-f]{6}$/i.test(user.avatarColor) ? user.avatarColor : "#c4d632"
  const joined = overview?.joinedAt
    ? new Date(overview.joinedAt).toLocaleDateString(undefined, { month: "short", year: "numeric" })
    : null
  const identity = [community?.name, joined ? `Since ${joined}` : null].filter(Boolean).join(" · ")
  const openEntry = trophies.entries.find((entry) => entry.trophy.id === openTrophy) ?? null
  const showcase = trophies.data?.showcase ?? []
  // What the member pinned themselves. Until they pin any, the front holds their best three, picked
  // for them; pinning then starts from nothing rather than asking which of those to swap out.
  const pinnedIds = trophies.data?.showcasePinned ? showcase : []
  return (
    <>
      <Animated.ScrollView
        ref={scroller}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[styles.content, { paddingTop: topInset + VIEW_TOP }]}
        scrollIndicatorInsets={{ top: topInset }}
        showsVerticalScrollIndicator={false}
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
      >
        <Cascade at={CASCADE.card}>
          <View style={[cardStyles.card, styles.card]} accessibilityLabel="Your profile">
            <CardWash accent={accent} />
            <Cover preset={user.coverPreset} photo={user.coverUrl} style={styles.cover} />
            <View style={styles.cardBody}>
              <View style={styles.photoRow}>
                <Press onPress={() => setEditing(true)} accessibilityLabel="Edit profile photo and banner" pressedScale={0.95} style={styles.avatarButton}>
                  {/* The photo is the header's avatar, flown here: it shows once the flight has landed. */}
                  <Landed reveal={reveal}>
                    <View style={styles.avatarRing}>
                      <ProfileAvatar user={user} size="xl" noPhotoStyle="color" />
                    </View>
                  </Landed>
                  {/* The badge is the card's own: it fades in on the photo once that has landed. */}
                  <Cascade at={LANDED} span={BADGE_SPAN} drop={0} style={styles.cameraBadge}>
                    <Camera size={sp(3)} color={colors.mutedForeground} strokeWidth={2} />
                  </Cascade>
                </Press>
                <Btn size="sm" variant="outline" icon={PenLine} onPress={() => setEditing(true)} style={styles.editButton}>
                  Edit profile
                </Btn>
              </View>

              <T size={text["2xl"]} w="bold" accessibilityRole="header" numberOfLines={2} style={styles.name}>
                {user.name}
              </T>
              <Reveal open={level != null}>
                {level ? (
                  <View style={styles.levelRow}>
                    <View style={styles.levelChip}>
                      <T size={px(11)} w="bold" c={colors.primary} style={styles.levelChipNumber} tabular>
                        LVL {level.level}
                      </T>
                      <T size={text.xs} c={colors.foreground} style={styles.kelly}>
                        {level.name}
                      </T>
                    </View>
                    {identity ? (
                      <T size={text.xs} c={colors.mutedForeground} numberOfLines={1} style={styles.identity}>
                        {identity}
                      </T>
                    ) : null}
                  </View>
                ) : null}
              </Reveal>
              {user.bio ? (
                <T size={text.sm} c={colors.foreground} style={styles.bio}>
                  {user.bio}
                </T>
              ) : (
                <Press onPress={() => setEditing(true)} accessibilityLabel="Add a bio" pressedOpacity={0.6} style={styles.addBio} hitSlop={6}>
                  <T size={text.sm} c={mutedFg(0.7)}>
                    Add a line about yourself
                  </T>
                </Press>
              )}

              <Reveal open={snapshot?.level != null}>
                {level && (
                  <Press style={styles.level} onPress={() => setProgress(true)} accessibilityLabel="View progress and consistency">
                    <View
                      style={styles.xpTrack}
                      accessible
                      accessibilityRole="progressbar"
                      accessibilityLabel={`XP toward level ${level.level + 1}`}
                      accessibilityValue={{ min: 0, max: level.xpForNext, now: level.xpIntoLevel }}
                    >
                      <View
                        style={[
                          styles.xpFill,
                          { width: `${Math.max(0, Math.min(100, (level.xpIntoLevel / Math.max(level.xpForNext, 1)) * 100))}%` },
                        ]}
                      />
                    </View>
                    <View style={styles.xpRow}>
                      <T size={text.xs} c={colors.mutedForeground} tabular style={styles.xpText}>
                        {formatNumber(level.xp)} XP
                      </T>
                      <T size={text.xs} c={colors.mutedForeground} tabular style={styles.xpText}>
                        {formatNumber(level.xpForNext - level.xpIntoLevel)} to level {level.level + 1}
                      </T>
                    </View>
                    <View style={styles.progressLink}>
                      <T size={12} w="semibold" c={LIME_INK}>View progress</T>
                      <ChevronRight size={14} color={LIME_INK} />
                    </View>
                  </Press>
                )}
              </Reveal>

              <View style={styles.figures}>
                <Figure label="Friends" value={roster.ready ? String(roster.friends.length) : "—"} onPress={() => jump("friends")} />
                <View style={styles.figureRule} />
                <Figure label="Communities" value={communities ? String(communities.communities.length) : "—"} onPress={() => jump("communities")} />
                <View style={styles.figureRule} />
                <Figure label="Trophies" value={trophies.loading ? "—" : String(trophies.earned)} onPress={() => jump("trophies")} />
              </View>
            </View>
          </View>
        </Cascade>

        <View onLayout={measure("trophies")}>
          <Cascade at={CASCADE.tabs}>
            <TrophyCaseSection
              entries={trophies.entries}
              showcase={showcase}
              pinned={trophies.data?.showcasePinned ?? false}
              loading={trophies.loading}
              error={trophies.error}
              retry={trophies.retry}
              open={caseOpen}
              onToggle={() => setCaseOpen((open) => !open)}
              onOpen={setOpenTrophy}
              onLocked={() => setLockedOpen(true)}
            />
          </Cascade>
        </View>
        <View onLayout={measure("friends")}>
          <Cascade at={CASCADE.content}>
            <FriendsList roster={roster} hasGroups={!!communities?.communities.length} onCommunities={() => jump("communities")} />
          </Cascade>
        </View>
        <View onLayout={measure("communities")}>
          <Cascade at={0.44}>
            <CommunitiesSettings faces={roster.faces} />
          </Cascade>
        </View>
        <Cascade at={0.5}>
          <Press onPress={() => hubView.show("settings")} style={styles.settings} accessibilityLabel="Settings and account">
            <Settings size={16} color="#adbac5" />
            <T size={13} w="medium" c="#c6d1da">Settings & account</T>
            <ChevronRight size={15} color="#96a4af" />
          </Press>
        </Cascade>
      </Animated.ScrollView>
      <Sheet open={progress} title="Progress" onClose={() => setProgress(false)} accent={LIME_INK}>
        <ProgressTab snapshot={snapshot} loading={loading} />
      </Sheet>
      <TrophyViewer entry={openEntry} showcase={pinnedIds} onClose={() => setOpenTrophy(null)} />
      <LockedTrophies visible={lockedOpen} entries={trophies.entries} showcase={pinnedIds} onClose={() => setLockedOpen(false)} />
      <EditProfile visible={editing} onClose={() => setEditing(false)} />
    </>
  )
}

export function Figure({ value, label, onPress }: { value: string; label: string; onPress: () => void }) {
  return (
    <Press onPress={onPress} style={styles.figure} accessibilityLabel={label + ", " + value} pressedOpacity={0.6}>
      <T size={20} w="semibold" tabular numberOfLines={1} style={styles.figureValue}>{value}</T>
      <T size={12} c="#b0bbc5" numberOfLines={1} adjustsFontSizeToFit>{label}</T>
    </Press>
  )
}

/** The profile's look, shared with someone else's profile (PersonProfile), which is laid out the same. */
export const profileStyles = StyleSheet.create({
  content: { paddingHorizontal: SCREEN_GUTTER, paddingBottom: sp(16), gap: 22 },
  card: { ...panel, backgroundColor: "transparent", padding: 0 },
  settings: {
    ...glassControl("#a0b2c1"),
    alignSelf: "center", flexDirection: "row", gap: 8, alignItems: "center",
    borderRadius: radius.full, minHeight: 44, paddingHorizontal: 17, marginTop: 6,
  },
  progressLink: { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 6 },
  cover: { height: COVER_H },
  cardBody: { paddingHorizontal: CARD_PAD, paddingBottom: CARD_PAD },
  // Half over the banner's foot (PROFILE_PHOTO_SPOT): the photo's middle on its edge.
  photoRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", marginTop: -PROFILE_PHOTO_SIZE / 2 },
  avatarButton: { borderRadius: radius.full },
  avatarRing: { borderRadius: radius.full, boxShadow: `0 0 0 3px ${colors.card}` },
  // Clear of the banner, level with the lower half of the photo.
  editButton: { ...glassControl("#abbbc8"), borderRadius: radius.full, marginTop: PROFILE_PHOTO_SIZE / 2 + sp(2.5) },
  cameraBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: sp(5),
    height: sp(5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  kelly: { fontFamily: kellySlab, letterSpacing: 0 },
  name: { letterSpacing: -0.85, color: "#f6f8fa", lineHeight: leading.tight(text["2xl"]), marginTop: sp(3) },
  levelRow: { flexDirection: "row", alignItems: "center", gap: sp(2), marginTop: sp(1.5) },
  levelChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: sp(1.5),
    paddingHorizontal: sp(2),
    paddingVertical: sp(0.5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.3),
    backgroundColor: alpha(colors.primary, 0.08),
  },
  levelChipNumber: { letterSpacing: 0.8, lineHeight: leading.snug(px(11)) },
  identity: { flexShrink: 1, lineHeight: leading.snug(text.xs) },
  bio: { marginTop: sp(3), lineHeight: leading.relaxed(text.sm) },
  addBio: { alignSelf: "flex-start", marginTop: sp(3) },
  level: { marginTop: sp(4) },
  xpTrack: { height: sp(1), borderRadius: radius.full, backgroundColor: white(0.08), overflow: "hidden" },
  xpFill: { height: "100%", borderRadius: radius.full, backgroundImage: "linear-gradient(90deg, #99b34b, #e3ed19)" },
  xpRow: { flexDirection: "row", justifyContent: "space-between", marginTop: sp(1.5) },
  xpText: { lineHeight: leading.snug(text.xs) },
  figures: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: sp(4),
    paddingTop: sp(3),
    borderTopWidth: 1,
    borderTopColor: white(0.07),
  },
  figure: { flex: 1, minHeight: 44, alignItems: "center", gap: sp(0.5) },
  figureRule: { width: 1, height: sp(7), backgroundColor: white(0.08) },
  figureValue: { letterSpacing: -0.7, lineHeight: 24, color: "#f6f8fa" },
})
const styles = profileStyles
