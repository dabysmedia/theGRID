/**
 * Training's scroll detail: one dot per day of the week or rotation, the goal
 * as a segmented bar, and whatever is planned for the viewed day. Port of
 * `TrainingDetail` in the web app's src/components/hub/HubFeedDetails.tsx.
 */
import { LinearGradient } from "expo-linear-gradient"
import { Check, Dumbbell } from "lucide-react-native"
import { StyleSheet, View } from "react-native"

import { FeedDetailCard } from "~/features/hub/feed/Feed"
import { DetailHeading, GrowX, Rise, Strong } from "~/features/hub/feed/marks"
import { alpha, colors, mutedFg, px, rem, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"

import { T } from "./Text"
import { LIME, LIME_300, LIME_DOT_TOP } from "./palette"

/** The tick or count on a done day's lime dot (`text-black`). */
const DONE_INK = "#000000"

export function TrainingDetail({
  values,
  labels,
  dayIndex,
  count,
  goal,
  rotation,
  planned,
}: {
  /** Sessions logged on each day of the current week / rotation. */
  values: number[]
  labels: string[]
  /** Index of the viewed day within the period. */
  dayIndex: number
  count: number
  goal: number
  rotation: boolean
  planned: Array<{ id: string; name: string }>
}) {
  const left = Math.max(0, goal - count)
  const segments = Math.max(goal, 1)
  const dayStagger = { step: 0.06, span: 0.06 * Math.max(values.length - 1, 0) }
  const barStagger = { step: 0.1, span: 0.1 * (segments - 1) }

  return (
    <FeedDetailCard accent={LIME}>
      <DetailHeading title={rotation ? "This rotation" : "This week"}>
        <Strong>{count}</Strong> of {goal} sessions
      </DetailHeading>

      <View style={styles.days} accessibilityRole="list">
        {values.map((sessions, index) => {
          const done = sessions > 0
          const current = index === dayIndex
          const future = index > dayIndex
          return (
            <Rise
              key={index}
              index={index}
              {...dayStagger}
              style={styles.day}
            >
              <View
                style={styles.dayInner}
                accessible
                accessibilityLabel={`${labels[index] ?? `Day ${index + 1}`}: ${
                  done ? `${sessions} ${sessions === 1 ? "session" : "sessions"}` : future ? "upcoming" : "no session"
                }${current ? ", viewed day" : ""}`}
              >
                <View
                  style={[
                    styles.dot,
                    done
                      ? styles.dotDone
                      : current
                        ? styles.dotCurrent
                        : future
                          ? styles.dotFuture
                          : styles.dotPast,
                  ]}
                >
                  {done ? (
                    <>
                      <LinearGradient
                        colors={["#fbffb1", LIME_DOT_TOP, LIME]}
                        start={{ x: 0.3, y: 0 }}
                        end={{ x: 0.7, y: 1 }}
                        style={styles.dotFill}
                      />
                      {/* In a view of its own so it stacks above the fill in the browser build too. */}
                      <View>
                        {sessions > 1 ? (
                          <T size={px(11)} w="bold" c={DONE_INK} tabular>
                            {sessions}
                          </T>
                        ) : (
                          <Check size={sp(3.5)} color={DONE_INK} strokeWidth={3} />
                        )}
                      </View>
                    </>
                  ) : current ? (
                    <View style={styles.currentPip} />
                  ) : future ? null : (
                    <T size={px(11)} w="bold" c={mutedFg(0.4)}>
                      ·
                    </T>
                  )}
                </View>
                <T
                  size={px(10)}
                  w={current ? "semibold" : "regular"}
                  c={current ? colors.foreground : mutedFg(0.65)}
                  numberOfLines={1}
                >
                  {labels[index] ?? ""}
                </T>
              </View>
            </Rise>
          )
        })}
      </View>

      <View
        style={styles.segments}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${count} of ${goal} sessions done`}
      >
        {Array.from({ length: segments }, (_, index) => (
          <View key={index} style={styles.segment}>
            {index < count && <GrowX index={index} {...barStagger} style={styles.segmentFill} />}
          </View>
        ))}
      </View>
      <T size={px(10)} c={colors.mutedForeground} style={styles.goalNote}>
        {left > 0
          ? `${left} more to hit your ${rotation ? "rotation" : "weekly"} goal`
          : `${rotation ? "Rotation" : "Weekly"} goal met`}
      </T>

      {planned.length > 0 && (
        <View style={styles.planned} accessibilityRole="list">
          {planned.map((plan) => (
            <View key={plan.id} style={styles.plan} accessible accessibilityLabel={`${plan.name}, planned`}>
              <Dumbbell size={sp(3.5)} color={LIME_300} strokeWidth={2} />
              <T v="xs" w="semibold" c={colors.foreground} numberOfLines={1} style={styles.planName}>
                {plan.name}
              </T>
              <T size={px(10)} w="medium" c={alpha(LIME_300, 0.8)} style={styles.planTag}>
                Planned
              </T>
            </View>
          ))}
        </View>
      )}
    </FeedDetailCard>
  )
}

const styles = StyleSheet.create({
  days: { flexDirection: "row", gap: sp(1), marginTop: sp(3) },
  day: { flex: 1, minWidth: 0 },
  dayInner: { alignItems: "center", gap: sp(1) },
  dot: {
    width: "100%",
    maxWidth: sp(9),
    aspectRatio: 1,
    borderRadius: 9999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  dotDone: { borderColor: "transparent", boxShadow: "0 0 13px rgba(196, 214, 50, 0.44)" },
  dotCurrent: { borderStyle: "dashed", borderColor: alpha(LIME, 0.8) },
  dotFuture: { borderColor: white(0.07) },
  dotPast: { borderColor: white(0.1) },
  dotFill: { ...absoluteFill, margin: -1, borderRadius: 9999 },
  currentPip: { width: sp(1.5), height: sp(1.5), borderRadius: 9999, backgroundColor: LIME },
  segments: { flexDirection: "row", gap: sp(1), marginTop: sp(3) },
  segment: {
    flex: 1,
    minWidth: 0,
    height: sp(1.5),
    borderRadius: 9999,
    overflow: "hidden",
    backgroundColor: white(0.08),
  },
  segmentFill: {
    height: "100%",
    borderRadius: 9999,
    backgroundColor: LIME,
    boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.32)",
  },
  goalNote: { marginTop: sp(1.5) },
  planned: { marginTop: sp(3), gap: sp(1.5) },
  plan: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: alpha(LIME, 0.2),
    backgroundColor: alpha(LIME, 0.06),
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(2),
  },
  planName: { flex: 1, minWidth: 0 },
  planTag: { textTransform: "uppercase", letterSpacing: px(10) * 0.025 },
})
