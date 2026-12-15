/**
 * The crew leaderboard, inside the grade hero (its toggle is the hero's rank
 * chip). One row per member: rank (a medal for the top three), who, their XP
 * as a bar against the leader's, and their average day grade. This month or
 * all time; the row to chase is called out above. Port of HubLeaderboard.tsx.
 */
import { format } from "date-fns"
import { LinearGradient } from "expo-linear-gradient"
import { Trophy } from "lucide-react-native"
import { useEffect, useId, useState } from "react"
import { StyleSheet, View } from "react-native"
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated"
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg"

import { gradeFromPoints, type CommunityMember, type CommunityStandings } from "@/lib/community"
import { stepsDayKey } from "@/lib/steps-day"

import { inset } from "~/features/hub/glass"
import { GradeLetterBadge } from "~/features/hub/areas/grade/GradeBadge"
import { GRADE_COLOR, round, tw } from "~/features/hub/areas/grade/palette"
import { ColorLayer, MemberAvatar, Rule } from "~/features/hub/areas/grade/parts"
import { parseDayKey } from "~/state/ActiveDate"
import { alpha, colors, px, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { Press } from "~/ui/Press"
import { T } from "~/features/hub/areas/grade/Text"
import { enter, useMotionReduced } from "~/ui/motion"

type Range = "month" | "all"

/** Medal colours for the top three. */
const MEDAL = ["#facc15", "#cbd5e1", "#d97706"] as const
const MEDAL_TEXT = "#0b0f14"
const RANK_SIZE = sp(6)

export function Leaderboard({
  standings,
  members,
  userId,
}: {
  standings: CommunityStandings
  members: CommunityMember[]
  userId: string
}) {
  const [range, setRange] = useState<Range>("month")
  const ranks = (range === "month" ? standings.monthRanks : standings.accountRanks) ?? {}
  const xp = (range === "month" ? standings.monthXp : standings.accountXp) ?? {}
  const ranked = [...members].sort((a, b) => (ranks[a.id] ?? Infinity) - (ranks[b.id] ?? Infinity))
  const leader = Math.max(1, ...ranked.map((member) => xp[member.id] ?? 0))
  const yourXp = xp[userId] ?? 0
  const chase = ranked.filter((member) => (xp[member.id] ?? 0) > yourXp).at(-1)
  const monthName = format(parseDayKey((standings.xpMonth ?? stepsDayKey().slice(0, 7)) + "-01"), "MMMM")
  const averageOf = (id: string) =>
    range === "month"
      ? standings.monthGrades?.[id]?.averagePoints
      : standings.accountAverages?.[id]?.grades?.averagePoints

  return (
    <View style={styles.board}>
      <Rule />
      <View style={styles.head}>
        <View style={styles.title}>
          <Trophy size={sp(3.5)} color={alpha(tw.amber300, 0.8)} strokeWidth={2} />
          <T v="hudMicro" numberOfLines={1} accessibilityRole="header" style={styles.titleText}>
            Leaderboard
          </T>
        </View>
        <View style={styles.ranges} accessibilityLabel="Leaderboard range">
          {(
            [
              ["month", monthName],
              ["all", "All time"],
            ] as const
          ).map(([value, label]) => {
            const selected = range === value
            return (
              <Press
                key={value}
                onPress={() => setRange(value)}
                accessibilityState={{ selected }}
                hitSlop={{ top: 8, bottom: 8 }}
                style={styles.range}
              >
                {/* transition-colors: the picked range's pill eases across. */}
                <ColorLayer bg={selected ? white(0.1) : white(0)} style={styles.rangeFace} />
                <T size={px(11)} w="semibold" c={selected ? colors.foreground : colors.mutedForeground}>
                  {label}
                </T>
              </Press>
            )
          })}
        </View>
      </View>

      {chase && (
        // Comes in again with each range, as the bars below regrow.
        <Animated.View key={range} entering={enter.fade} style={styles.chase}>
          <T size={px(12)} c={colors.mutedForeground}>
            <T size={px(12)} w="semibold" c={tw.amber200} tabular>
              {((xp[chase.id] ?? 0) - yourXp + 1).toLocaleString("en-US")} XP
            </T>{" "}
            to pass {chase.name}
          </T>
        </Animated.View>
      )}

      <View style={styles.rows} accessibilityLabel={range === "month" ? `${monthName} XP` : "All-time XP"}>
        {ranked.map((member, index) => {
          const rank = ranks[member.id]
          const value = xp[member.id] ?? 0
          const you = member.id === userId
          const average = averageOf(member.id)
          const grade = average != null ? gradeFromPoints(average) : null
          const medal = rank != null && rank <= 3 ? MEDAL[rank - 1] : null
          const barColor = grade ? GRADE_COLOR[grade] : tw.slate400
          return (
            <View
              key={member.id}
              style={[styles.row, you ? styles.rowYou : null]}
              accessible
              accessibilityLabel={`${rank != null ? `Rank ${rank}` : "Unranked"}, ${member.name}${you ? " (you)" : ""}, ${value.toLocaleString("en-US")} XP${grade ? `, average day grade ${grade}` : ""}`}
            >
              <View style={[styles.rank, medal ? { boxShadow: `0 0 10px ${alpha(medal, 0.45)}` } : null]}>
                {medal && <Medal color={medal} />}
                <T size={px(11)} w="bold" c={medal ? MEDAL_TEXT : colors.mutedForeground} tabular>
                  {rank ?? "–"}
                </T>
              </View>
              <MemberAvatar member={member} />
              <View style={styles.body}>
                <View style={styles.nameRow}>
                  <T size={px(13)} w="semibold" numberOfLines={1} style={styles.name}>
                    {member.name}
                    {you && (
                      <T size={px(10)} w="medium" c={tw.teal200}>
                        {"  "}You
                      </T>
                    )}
                  </T>
                  <T size={px(11)} c={colors.mutedForeground} tabular style={styles.xp}>
                    <T size={px(11)} w="semibold" tabular>
                      {value.toLocaleString("en-US")}
                    </T>{" "}
                    XP
                  </T>
                </View>
                <View style={styles.barRow}>
                  <View style={styles.track}>
                    {/* Remounts with the range, so the bars grow again. */}
                    <Bar
                      key={range}
                      index={index}
                      width={Math.max(value > 0 ? 3 : 0, (value / leader) * 100)}
                      color={barColor}
                    />
                  </View>
                  {grade && (
                    <GradeLetterBadge grade={grade} size={px(18)} radius={px(5)} letter={px(10)} />
                  )}
                </View>
              </View>
            </View>
          )
        })}
      </View>
    </View>
  )
}

/** A member's XP against the leader's: grows out from the left, each row a beat after the last. */
function Bar({ index, width, color }: { index: number; width: number; color: string }) {
  const reduced = useMotionReduced()
  const grow = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    grow.value = withDelay(
      reduced ? 0 : index * 60 + 120,
      withTiming(1, { duration: reduced ? 0 : 700, easing: Easing.bezier(0.22, 1, 0.36, 1) }),
    )
  }, [index, reduced, grow])
  const animated = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.001, grow.value) }] }))
  return (
    <Animated.View style={[styles.bar, { width: `${width}%` }, animated]}>
      <LinearGradient
        colors={[alpha(color, 0.45), color]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  )
}

/** A medal: lit from the top left. */
function Medal({ color }: { color: string }) {
  const id = "medal" + useId().replace(/[^a-zA-Z0-9]/g, "")
  return (
    <Svg width="100%" height="100%" style={styles.medal} viewBox="0 0 24 24">
      <Defs>
        <RadialGradient id={id} cx="0.35" cy="0.3" r="0.955" gradientUnits="objectBoundingBox">
          <Stop offset="0" stopColor={colors.white} />
          <Stop offset="0.55" stopColor={color} />
        </RadialGradient>
      </Defs>
      <Circle cx={12} cy={12} r={12} fill={`url(#${id})`} />
    </Svg>
  )
}

const styles = StyleSheet.create({
  board: { marginTop: sp(4) },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(2), paddingTop: sp(3) },
  title: { flexDirection: "row", alignItems: "center", gap: sp(1.5), flexShrink: 1, minWidth: 0 },
  titleText: { flexShrink: 1 },
  ranges: {
    flexDirection: "row",
    flexShrink: 0,
    borderRadius: round.full,
    borderWidth: 1,
    borderColor: white(0.1),
    ...inset,
    padding: sp(0.5),
  },
  range: {
    minHeight: sp(7),
    paddingHorizontal: sp(2.5),
    borderRadius: round.full,
    alignItems: "center",
    justifyContent: "center",
  },
  rangeFace: { borderRadius: round.full },
  chase: { marginTop: sp(2) },
  rows: { marginTop: sp(2.5), gap: sp(1) },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2.5),
    borderRadius: round.xl,
    borderWidth: 1,
    borderColor: "transparent",
    paddingHorizontal: sp(2) - 1,
    paddingVertical: sp(1.5) - 1,
  },
  rowYou: { backgroundImage: `linear-gradient(120deg, ${alpha(tw.teal300, 0.12)}, ${alpha(tw.teal300, 0.025)})`, borderColor: alpha(tw.teal300, 0.25) },
  rank: { width: RANK_SIZE, height: RANK_SIZE, borderRadius: RANK_SIZE / 2, alignItems: "center", justifyContent: "center" },
  medal: { ...absoluteFill },
  body: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(2) },
  name: { flexShrink: 1, minWidth: 0 },
  xp: { flexShrink: 0 },
  barRow: { flexDirection: "row", alignItems: "center", gap: sp(2), marginTop: sp(1) },
  track: {
    flex: 1,
    minWidth: 0,
    height: sp(1.5),
    borderRadius: round.full,
    backgroundColor: white(0.06),
    overflow: "hidden",
  },
  bar: { height: "100%", borderRadius: round.full, overflow: "hidden", transformOrigin: "left" },
})
