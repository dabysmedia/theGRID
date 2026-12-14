/**
 * Today's activity: the crew's day, each member in the same card as your own.
 * The first two are always there; "All N" in the header grows the list to
 * everyone in place, and a member's name grows their month inside their card.
 * Port of `HubTodayActivity` and `HubCrewPeek` in HubGradeHero.tsx and their
 * FeedSection in WeeklyHero.tsx. Your own day sits in the grade hero above.
 */
import { Users } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import type { CommunityMember } from "@/lib/community"

import { MemberCard } from "~/features/hub/areas/grade/MemberCard"
import { useGradeModel } from "~/features/hub/areas/grade/model"
import { MemberMonth } from "~/features/hub/areas/grade/MonthGrid"
import { CREW_COLOR, round } from "~/features/hub/areas/grade/palette"
import { FeedAreaTitle, FeedMoreCollapse, FeedMoreToggle, FeedSection, useFocusSection } from "~/features/hub/feed/Feed"
import { colors, sp, white } from "~/theme"
import { T } from "~/features/hub/areas/grade/Text"

/** Crew members shown before "All N" pulls in the rest. */
const CREW_PEEK_COUNT = 2
const SECTION = "Today’s activity"

export function CrewArea() {
  const model = useGradeModel()
  const focus = useFocusSection()
  /** Everyone is shown, not just the first two. */
  const [crewOpen, setCrewOpen] = useState(false)
  /** The member whose month is open in their card (tap a name). */
  const [monthFor, setMonthFor] = useState<string | null>(null)
  const { community, activeDate, results, others, viewingToday, week, today } = model

  const peek = others.slice(0, CREW_PEEK_COUNT)
  const rest = others.slice(CREW_PEEK_COUNT)
  const card = (member: CommunityMember, index: number) =>
    community && (
      <MemberCard
        key={member.id}
        index={index}
        member={member}
        entry={community.days[activeDate]?.[member.id]}
        today={viewingToday}
        result={results?.[member.id]}
        week={week}
        days={community.days}
        headerAction={{
          label: monthFor === member.id ? `Hide ${member.name}’s calendar` : `Show ${member.name}’s calendar`,
          open: monthFor === member.id,
        }}
        inlineMonth={<MemberMonth member={member} community={community} today={today} />}
        onToggle={() => setMonthFor((current) => (current === member.id ? null : member.id))}
        weekGrades={week.map((day) => community.standings?.daily[day]?.[member.id]?.grade)}
      />
    )

  const detail = community ? (
    <View style={styles.detail}>
      {peek.length > 0 && <View style={styles.list}>{peek.map(card)}</View>}
      {rest.length > 0 && (
        // Kept mounted: the list grows and shrinks, it never pops in.
        <FeedMoreCollapse open={crewOpen}>
          <View style={[styles.list, styles.rest]} accessibilityLabel="The rest of the crew">
            {rest.map((member, index) => card(member, index + peek.length))}
          </View>
        </FeedMoreCollapse>
      )}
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
            <FeedAreaTitle color={CREW_COLOR}>{viewingToday ? "Today’s activity" : "Activity that day"}</FeedAreaTitle>
          </View>
        </View>
        {others.length > CREW_PEEK_COUNT && (
          <FeedMoreToggle
            open={crewOpen}
            onOpenChange={(open) => {
              setCrewOpen(open)
              // Opening brings the crew to the top of the feed, as every area's More does.
              if (open) setTimeout(() => focus(SECTION), 60)
            }}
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
