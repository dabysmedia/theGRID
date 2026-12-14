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
 */
import { useQueryClient } from "@tanstack/react-query"
import { Users } from "lucide-react-native"
import { memo, useEffect, useState } from "react"
import { Platform, StyleSheet, View } from "react-native"

import type { CommunityMember } from "@/lib/community"

import Animated from "react-native-reanimated"

import { useCommunities } from "~/features/communities/api"
import { CommunityBar } from "~/features/communities/CommunityBar"
import { communityMonthPath, useCommunitySwapStyle, useShownCommunity } from "~/features/communities/swap"
import { MemberCard } from "~/features/hub/areas/grade/MemberCard"
import { useCrewModel, useGradeModel } from "~/features/hub/areas/grade/model"
import { MemberMonth } from "~/features/hub/areas/grade/MonthGrid"
import { CREW_COLOR, round } from "~/features/hub/areas/grade/palette"
import { FeedAreaTitle, FeedMoreCollapse, FeedMoreToggle, FeedSection } from "~/features/hub/feed/Feed"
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
  const { community, activeDate, results, ranked, userId, viewingToday, week, today } = useCrewModel(communityId, date)
  if (!community) return null

  // The first two, then (past them) those ranked above you, you, and those below:
  // the two runs either side of you fold away until "All" opens them.
  const peek = ranked.slice(0, CREW_PEEK_COUNT)
  const yourIndex = ranked.findIndex((member) => member.id === userId)
  const youPast = yourIndex >= CREW_PEEK_COUNT
  const above = youPast ? ranked.slice(CREW_PEEK_COUNT, yourIndex) : ranked.slice(CREW_PEEK_COUNT)
  const below = youPast ? ranked.slice(yourIndex + 1) : []
  const card = (member: CommunityMember, index: number) => {
    const you = member.id === userId
    return (
      <MemberCard
        key={member.id}
        index={index}
        member={member}
        you={you}
        entry={community.days[activeDate]?.[member.id]}
        today={viewingToday}
        result={results?.[member.id]}
        week={week}
        days={community.days}
        headerAction={
          you
            ? { label: yourDayOpen ? "Fold your day" : "Show your day", open: yourDayOpen }
            : {
                label: monthFor === member.id ? `Hide ${member.name}’s calendar` : `Show ${member.name}’s calendar`,
                open: monthFor === member.id,
              }
        }
        inlineMonth={
          you ? undefined : <MemberMonth member={member} community={community} communityId={communityId} today={today} />
        }
        onToggle={() =>
          you ? onYourDayOpen((open) => !open) : onMonthFor((current) => (current === member.id ? null : member.id))
        }
        weekGrades={week.map((day) => community.standings?.daily[day]?.[member.id]?.grade)}
      />
    )
  }
  // A run of the crew past the first two, folded until "All". Kept mounted: it grows and shrinks, it never pops in.
  const run = (members: CommunityMember[], from: number, label: string) =>
    members.length > 0 && (
      <FeedMoreCollapse open={crewOpen}>
        <View style={[styles.list, styles.rest]} accessibilityLabel={label}>
          {members.map((member, index) => card(member, from + index))}
        </View>
      </FeedMoreCollapse>
    )
  return (
    <>
      {peek.length > 0 && <View style={styles.list}>{peek.map((member, index) => card(member, index))}</View>}
      {run(above, CREW_PEEK_COUNT, youPast ? "The crew ranked above you" : "The rest of the crew")}
      {youPast && <View style={styles.rest}>{card(ranked[yourIndex], yourIndex)}</View>}
      {run(below, yourIndex + 1, "The crew ranked below you")}
    </>
  )
})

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
