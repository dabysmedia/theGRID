/**
 * Community activity: the crew's day, ranked, each member in the same card. The
 * first two are always there, and so is your own row, in its place,
 * highlighted, its day folded until you open it (the grade hero above shows
 * it). "All N" in the header grows everyone else in around you, and a member's
 * name grows their month inside their card. Port of `HubTodayActivity` and
 * `HubCrewPeek` in HubGradeHero.tsx and their FeedSection in WeeklyHero.tsx.
 *
 * In more than one community, each has its own crew: the one shown, and the
 * others built ahead, out of sight, while the app is idle (each once its month
 * has loaded). Switching community then only shows one and hides the other:
 * a crew built with the tap took most of a second on a phone running a dev
 * build (six cards, eighteen hundred components), so the people came in well
 * after the chip. A crew out of sight catches up with the viewed day and the
 * open cards only while the app is idle (`useIdleValue`).
 *
 * The cards are one list in rank order, each in a row of its own whose open
 * state is all that differs between the first two, you, and the folded rest.
 * Another day often ranks the crew differently, and a card that had to move
 * from one list into another was built again (two of them came to a thousand
 * components on a phone); now it only moves.
 */
import { useQueryClient } from "@tanstack/react-query"
import { Users } from "lucide-react-native"
import { memo, useEffect, useState } from "react"
import { Platform, StyleSheet, View } from "react-native"

import type { CommunityMember, CommunityMonth } from "@/lib/community"
import { stepsDayKeysEndingAt } from "@/lib/steps-day"

import Animated from "react-native-reanimated"

import { useCommunities } from "~/features/communities/api"
import { CommunityBar } from "~/features/communities/CommunityBar"
import { communityMonthPath, useCommunitySwapStyle, useShownCommunity } from "~/features/communities/swap"
import { MemberCard } from "~/features/hub/areas/grade/MemberCard"
import { useCrewModel, useGradeModel } from "~/features/hub/areas/grade/model"
import { MemberMonth } from "~/features/hub/areas/grade/MonthGrid"
import { CREW_COLOR, round } from "~/features/hub/areas/grade/palette"
import { FeedAreaTitle, FeedMoreRow, FeedMoreToggle, FeedSection } from "~/features/hub/feed/Feed"
import { useUser } from "~/session/SessionContext"
import { colors, sp, white } from "~/theme"
import { T } from "~/features/hub/areas/grade/Text"
import { useIdleValue, whenIdle } from "~/ui/idle"

/** Crew members shown before "All N" pulls in the rest. */
const CREW_PEEK_COUNT = 2
const SECTION = "Community activity"
/** How long after the hub appears the other communities' crews are built (at the first idle moment after it). */
const CREWS_AHEAD_MS = 2000

export function CrewArea() {
  // The shown community's crew, for the header ("All N") and the loading and error states.
  const model = useGradeModel()
  // The crew fades and slides as one community gives way to another.
  const swapStyle = useCommunitySwapStyle()
  /** Everyone is shown, not just the first two. */
  const [crewOpen, setCrewOpen] = useState(false)
  /** The member whose month is open in their card (tap a name). */
  const [monthFor, setMonthFor] = useState<string | null>(null)
  /** Your own row's day is open (it starts folded: the grade hero shows it). */
  const [yourDayOpen, setYourDayOpen] = useState(false)
  const { community, activeDate, ranked, userId } = model
  const shownId = useShownCommunity().id
  const crews = useCrewsAhead(shownId, activeDate.slice(0, 7))

  // What a crew out of sight shows: the same, caught up only while the app is idle.
  const idleDate = useIdleValue(activeDate)
  const idleOpen = useIdleValue(crewOpen)
  const idleMonthFor = useIdleValue(monthFor)
  const idleYourDayOpen = useIdleValue(yourDayOpen)

  const yourIndex = ranked.findIndex((member) => member.id === userId)
  const hasMore = ranked.length - CREW_PEEK_COUNT - (yourIndex >= CREW_PEEK_COUNT ? 1 : 0) > 0

  const detail = community ? (
    <View style={styles.detail}>
      {/* Invites, and which community this shows when you're in several. Folded for one. */}
      <CommunityBar />
      <Animated.View style={swapStyle}>
        {crews.map((id) => {
          const shown = id === shownId
          return (
            <View
              key={id ?? "none"}
              style={shown ? null : styles.ahead}
              pointerEvents={shown ? "auto" : "none"}
              accessibilityElementsHidden={!shown}
              importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
            >
              <Crew
                communityId={id}
                date={shown ? activeDate : idleDate}
                crewOpen={shown ? crewOpen : idleOpen}
                monthFor={shown ? monthFor : idleMonthFor}
                yourDayOpen={shown ? yourDayOpen : idleYourDayOpen}
                onMonthFor={setMonthFor}
                onYourDayOpen={setYourDayOpen}
              />
            </View>
          )
        })}
      </Animated.View>
    </View>
  ) : model.error ? (
    <View style={styles.detail}>
      <T v="xs" c={colors.mutedForeground} accessibilityRole="alert" style={styles.unavailable}>
        The crew is unavailable right now. Pull down to try again.
      </T>
    </View>
  ) : (
    <View style={[styles.detail, styles.list]} accessible accessibilityLabel="Loading the crew">
      <View style={styles.skeleton} />
      <View style={styles.skeleton} />
    </View>
  )

  return (
    // Each card stays whole as it goes; its rows recede one by one as each
    // reaches the top, as the calendar's do (leaveUnder).
    <FeedSection label={SECTION} show={!model.planning} accent={CREW_COLOR} detail={detail} fold={false} leaveUnder>
      <View style={styles.header}>
        <View style={styles.title}>
          <Users size={sp(5)} color={CREW_COLOR} strokeWidth={2} />
          <View style={styles.titleText}>
            <FeedAreaTitle color={CREW_COLOR}>Community activity</FeedAreaTitle>
          </View>
        </View>
        {hasMore && (
          <FeedMoreToggle
            open={crewOpen}
            // Opening grows everyone in where they are; the feed keeps its place.
            onOpenChange={setCrewOpen}
            color={CREW_COLOR}
            title="Crew"
            label={`All ${model.members.length}`}
            shape="pill"
          />
        )}
      </View>
    </FeedSection>
  )
}

/**
 * The communities whose crew is mounted: the shown one, and the others once
 * they have been built ahead (one at a time, at idle, each once its month is
 * in the cache, so building it is one go and not a load and then a build).
 * A crew that has been shown stays.
 */
function useCrewsAhead(shownId: string | null, month: string): (string | null)[] {
  const client = useQueryClient()
  const user = useUser()
  const { data } = useCommunities()
  const ids = (data?.communities ?? []).map((c) => c.id)
  const [built, setBuilt] = useState<string[]>([])
  if (shownId != null && !built.includes(shownId)) setBuilt([...built, shownId])
  const next = ids.find((id) => !built.includes(id))
  useEffect(() => {
    if (next == null) return
    let cancel = () => {}
    const build = () => {
      // Not loaded yet (it is fetched ahead a moment after the hub appears): later.
      if (client.getQueryData(["api", user.id, communityMonthPath(month, next)]) == null) {
        cancel = whenIdle(build, CREWS_AHEAD_MS)
        return
      }
      setBuilt((list) => (list.includes(next) ? list : [...list, next]))
    }
    cancel = whenIdle(build, CREWS_AHEAD_MS)
    return () => cancel()
  }, [client, month, next, user.id])
  // In no community, the crew is the viewer's own.
  if (ids.length === 0) return [shownId]
  return ids.filter((id) => id === shownId || built.includes(id))
}

/** One community's crew: the first two, you in your place, and the rest folded until "All". */
const Crew = memo(function Crew({
  communityId,
  date,
  crewOpen,
  monthFor,
  yourDayOpen,
  onMonthFor,
  onYourDayOpen,
}: {
  communityId: string | null
  date: string
  crewOpen: boolean
  monthFor: string | null
  yourDayOpen: boolean
  onMonthFor: (update: (current: string | null) => string | null) => void
  onYourDayOpen: (update: (open: boolean) => boolean) => void
}) {
  const { community, ranked, userId, today } = useCrewModel(communityId, date)
  if (!community) return null

  // Everyone in rank order: the first two and you always there, the rest folded
  // away (either side of you) until "All" opens them. A folded card is kept
  // mounted: it grows and shrinks, it never pops in.
  return (
    <View>
      {ranked.map((member, index) => {
        const shown = index < CREW_PEEK_COUNT || member.id === userId
        return (
          <FeedMoreRow key={member.id} shown={shown} open={crewOpen}>
            <View style={index > 0 ? styles.rest : null}>
              <CrewCard
                community={community}
                communityId={communityId}
                member={member}
                index={index}
                you={member.id === userId}
                date={date}
                live={shown || crewOpen}
                today={today}
                open={member.id === userId ? yourDayOpen : monthFor === member.id}
                onMonthFor={onMonthFor}
                onYourDayOpen={onYourDayOpen}
              />
            </View>
          </FeedMoreRow>
        )
      })}
    </View>
  )
})

/**
 * One member's card. Folded away until "All", it follows the viewed day only
 * while the app is idle: picking a day builds only the cards in sight.
 */
function CrewCard({
  community,
  communityId,
  member,
  index,
  you,
  date,
  live,
  today,
  open,
  onMonthFor,
  onYourDayOpen,
}: {
  community: CommunityMonth
  communityId: string | null
  member: CommunityMember
  index: number
  you: boolean
  date: string
  /** In sight (or "All" is open): it follows the day at once. */
  live: boolean
  today: string
  /** Your day, or this member's month, is open in the card. */
  open: boolean
  onMonthFor: (update: (current: string | null) => string | null) => void
  onYourDayOpen: (update: (open: boolean) => boolean) => void
}) {
  const day = useIdleValue(date, live)
  const week = stepsDayKeysEndingAt(day, 7)
  return (
    <MemberCard
      index={index}
      member={member}
      you={you}
      entry={community.days[day]?.[member.id]}
      today={day === today}
      result={community.standings?.daily[day]?.[member.id]}
      week={week}
      days={community.days}
      headerAction={
        you
          ? { label: open ? "Fold your day" : "Show your day", open }
          : { label: open ? `Hide ${member.name}’s calendar` : `Show ${member.name}’s calendar`, open }
      }
      inlineMonth={
        you ? undefined : <MemberMonth member={member} community={community} communityId={communityId} today={today} />
      }
      onToggle={() =>
        you ? onYourDayOpen((current) => !current) : onMonthFor((current) => (current === member.id ? null : member.id))
      }
      weekGrades={week.map((weekDay) => community.standings?.daily[weekDay]?.[member.id]?.grade)}
    />
  )
}

const styles = StyleSheet.create({
  // Another community's crew, built ahead: laid over the shown one, out of sight and out of reach.
  // The browser hides it outright (its pointer-events: none does not reach every descendant).
  ahead: Platform.select({
    web: { display: "none" },
    default: { position: "absolute", top: 0, left: 0, right: 0, opacity: 0 },
  }),
  header: {
    minHeight: sp(9),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(2),
    paddingHorizontal: sp(0.5),
  },
  title: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(2) },
  titleText: { flexShrink: 1, minWidth: 0 },
  // The crew's cards sit half as far under their title as other areas' details do.
  detail: { marginTop: -sp(2) },
  list: { gap: sp(2) },
  rest: { paddingTop: sp(2) },
  unavailable: { paddingHorizontal: sp(0.5) },
  skeleton: {
    height: sp(56),
    borderRadius: round.xl,
    borderWidth: 1,
    borderColor: white(0.06),
    backgroundColor: white(0.025),
  },
})
