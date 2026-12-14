/**
 * Community activity: the crew's day, ranked, each member in the same card. The
 * first two are always there, and so is your own row, in its place,
 * highlighted, its day folded until you open it (the grade hero above shows
 * it). "All N" in the header grows everyone else in around you, and a member's
 * name grows their month inside their card. Port of `HubTodayActivity` and
 * `HubCrewPeek` in HubGradeHero.tsx and their FeedSection in WeeklyHero.tsx.
 */
import { Users } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import type { CommunityMember } from "@/lib/community"

import Animated from "react-native-reanimated"

import { CommunityBar } from "~/features/communities/CommunityBar"
import { useCommunitySwapStyle } from "~/features/communities/swap"
import { MemberCard } from "~/features/hub/areas/grade/MemberCard"
import { useGradeModel } from "~/features/hub/areas/grade/model"
import { MemberMonth } from "~/features/hub/areas/grade/MonthGrid"
import { CREW_COLOR, round } from "~/features/hub/areas/grade/palette"
import { FeedAreaTitle, FeedMoreCollapse, FeedMoreToggle, FeedSection } from "~/features/hub/feed/Feed"
import { colors, sp, white } from "~/theme"
import { T } from "~/features/hub/areas/grade/Text"

/** Crew members shown before "All N" pulls in the rest. */
const CREW_PEEK_COUNT = 2
const SECTION = "Community activity"

export function CrewArea() {
  const model = useGradeModel()
  // The crew fades and slides as one community gives way to another.
  const swapStyle = useCommunitySwapStyle()
  /** Everyone is shown, not just the first two. */
  const [crewOpen, setCrewOpen] = useState(false)
  /** The member whose month is open in their card (tap a name). */
  const [monthFor, setMonthFor] = useState<string | null>(null)
  /** Your own row's day is open (it starts folded: the grade hero shows it). */
  const [yourDayOpen, setYourDayOpen] = useState(false)
  const { community, activeDate, results, ranked, userId, viewingToday, week, today } = model

  // The first two, then (past them) those ranked above you, you, and those below:
  // the two runs either side of you fold away until "All" opens them.
  const peek = ranked.slice(0, CREW_PEEK_COUNT)
  const yourIndex = ranked.findIndex((member) => member.id === userId)
  const youPast = yourIndex >= CREW_PEEK_COUNT
  const above = youPast ? ranked.slice(CREW_PEEK_COUNT, yourIndex) : ranked.slice(CREW_PEEK_COUNT)
  const below = youPast ? ranked.slice(yourIndex + 1) : []
  const hasMore = above.length + below.length > 0
  const card = (member: CommunityMember, index: number) => {
    if (!community) return null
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
        inlineMonth={you ? undefined : <MemberMonth member={member} community={community} today={today} />}
        onToggle={() =>
          you ? setYourDayOpen((open) => !open) : setMonthFor((current) => (current === member.id ? null : member.id))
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

  const detail = community ? (
    <View style={styles.detail}>
      {/* Invites, and which community this shows when you're in several. Folded for one. */}
      <CommunityBar />
      <Animated.View style={swapStyle}>
        {peek.length > 0 && <View style={styles.list}>{peek.map((member, index) => card(member, index))}</View>}
        {run(above, CREW_PEEK_COUNT, youPast ? "The crew ranked above you" : "The rest of the crew")}
        {youPast && <View style={styles.rest}>{card(ranked[yourIndex], yourIndex)}</View>}
        {run(below, yourIndex + 1, "The crew ranked below you")}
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
            // Opening glides the crew to the top of the feed, as every area's More does.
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

const styles = StyleSheet.create({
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
