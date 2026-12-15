/**
 * One member's day: who, their rank and grade, what they did, and (for the
 * crew) a small week. Your own sits bare inside the grade hero; each crew
 * member's is a card whose name grows their month in place. Port of
 * MemberActivityCard, MemberDayActivityList and MemberMiniWeek in
 * CommunityPanel.tsx, as the hub feed uses them (`compact`).
 */
import { format } from "date-fns"
import { useQueryClient } from "@tanstack/react-query"
import { Activity, ChevronRight, Dumbbell, Flame, Footprints, HeartPulse, Moon, Pencil, RefreshCw } from "lucide-react-native"
import { useEffect, useState, type ReactNode } from "react"
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated"

import { cardioLineDetails } from "@/lib/cardio"
import { CARDIO_INTENSITY } from "@/lib/cardio-intensity"
import type { CommunityActivity, CommunityMember, CommunityMonth } from "@/lib/community"
import type { DailyGrade } from "@/lib/grid-progress"
import { isOnVacation, vacationSpanOn } from "@/lib/vacation-mode"
import type { TodayPlanEditTarget } from "@/lib/workouts/plan-day"

import { inset, panel } from "~/features/hub/glass"
import { DailyGradeBadge, GradeLetterBadge } from "~/features/hub/areas/grade/GradeBadge"
import { weekTraining } from "~/features/hub/areas/grade/model"
import { CARDIO, round, trainingDayStyle, tw, VACATION, VACATION_TONE } from "~/features/hub/areas/grade/palette"
import {
  Arrive,
  MemberAvatar,
  Slide,
  SlideLine,
  TrainingFill,
  useToggleTurn,
  VacationMark,
} from "~/features/hub/areas/grade/parts"
import { PlanDay } from "~/features/hub/areas/grade/PlanDay"
import { FeedCardLight, FeedLeaveRow } from "~/features/hub/feed/Feed"
import { STALE_SYNC_MS, syncedAgo, syncWearablesNow, useWearableSyncing } from "~/features/hub/wearableSync"
import { Pop } from "~/features/hub/feed/marks"
import { parseDayKey } from "~/state/ActiveDate"
import { alpha, colors, fg, mutedFg, px, rem, sp, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T } from "~/features/hub/areas/grade/Text"

/** Planner controls for today, shown in the viewer's own card when "Edit plan" is open. */
export interface TodayPlanEditor {
  target: TodayPlanEditTarget
  date: string
  userId: string
  trainingSplit?: string | null
  timeZone?: string | null
}

const LINES = { step: 0.08, span: 0.64 }
const WEEK = { step: 0.07, span: 0.42 }
/** A line that heads a row of a crew card (name, section labels): it slides out to its side. */
const HEAD = { index: 0, step: 0.08, span: 0.64 }

/**
 * A row of a crew card. In the feed each one recedes on its own as it reaches
 * the top while the card stays whole (FeedLeaveRow); elsewhere a plain View.
 */
function Row({ leave, style, children }: { leave: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return leave ? <FeedLeaveRow style={style}>{children}</FeedLeaveRow> : <View style={style}>{children}</View>
}

/** A row's leading line: slides off to the left as its row recedes in the feed. */
function Lead({ motion, style, children }: { motion: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return motion ? (
    <SlideLine {...HEAD} style={style}>
      {children}
    </SlideLine>
  ) : (
    <View style={style}>{children}</View>
  )
}

export function MemberCard({
  member,
  entry,
  today,
  result,
  week,
  days,
  index,
  planEditor,
  bare = false,
  weekGrades,
  headerAction,
  inlineMonth,
  onToggle,
  you = false,
  ownSync = false,
}: {
  /**
   * Your own card in the grade hero: your wearable line reads how long ago it
   * last synced (amber once stale or failing), with a button to sync it now.
   */
  ownSync?: boolean
  /**
   * Your own row in the ranked crew list: highlighted and tagged "You", its
   * day folded to the header until the name opens it (`headerAction.open`).
   * The grade hero above already shows your day.
   */
  you?: boolean
  member: CommunityMember
  entry?: CommunityActivity
  /** The viewed day is today (wording, and the wearable line). */
  today: boolean
  result?: { rank: number; grade: DailyGrade }
  week: string[]
  days: CommunityMonth["days"]
  index: number
  /** Only for the signed-in user's own card on their today, when a plan is still editable. */
  planEditor?: TodayPlanEditor | null
  /** No card of its own: the content sits straight inside whatever holds it (the grade hero). */
  bare?: boolean
  /** The member's last seven days, each badged with that day's grade (one per day of `week`). */
  weekGrades?: Array<DailyGrade | undefined>
  /** What tapping the name does: its label and whether what it opens is open. */
  headerAction: { label: string; open: boolean }
  /** This member's month, grown inside the card while `headerAction.open`. */
  inlineMonth?: ReactNode
  onToggle: () => void
}) {
  const wearable = member.wearable
  const [editOpen, setEditOpen] = useState(false)
  // Nothing left to edit (cleared, started, or logged): close, so it doesn't reopen later.
  if (editOpen && !planEditor) setEditOpen(false)
  const editing = editOpen && planEditor != null
  const editTargetKey = !planEditor
    ? null
    : planEditor.target.kind === "workout"
      ? "workout:" + planEditor.target.index
      : "cardio"
  const editButton = (key: string) =>
    editTargetKey === key ? <EditPlanButton open={editing} onToggle={() => setEditOpen((value) => !value)} /> : null
  /** A crew card in the feed: its pieces follow the feed's scroll. */
  const feedMotion = weekGrades != null
  const open = headerAction.open

  const turn = useToggleTurn(open)
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 90}deg` }] }))

  // The viewed day is the last of `week`. On vacation there is no rank or grade, just a palm tree.
  const away = vacationSpanOn(member.vacations, week[week.length - 1] ?? "")
  const rankBadge = away ? (
    <View
      style={styles.vacationChip}
      accessible
      accessibilityLabel={`On vacation, back ${format(parseDayKey(away.until), "MMMM d")}`}
    >
      <VacationMark size={sp(4.5)} radius={px(5)} />
      <T size={px(11)} w="medium" c={VACATION.soft}>
        Vacation
      </T>
    </View>
  ) : result && (
    <View style={styles.result}>
      <T size={rem(1)} w="semibold" c={colors.mutedForeground} tabular accessibilityLabel={`Daily rank ${result.rank}`}>
        #{result.rank}
      </T>
      <DailyGradeBadge grade={result.grade} />
    </View>
  )

  const body = (
    <View style={bare ? null : [styles.card, you && styles.cardYou]}>
      {!bare && (
        <FeedCardLight radius={round.xl} color={you ? tw.teal300 : undefined} glow={0.085} under={0.035} />
      )}
      <Row leave={feedMotion} style={styles.header}>
        <Lead motion={feedMotion} style={styles.whoSlot}>
          <Press
            onPress={onToggle}
            accessibilityLabel={headerAction.label}
            accessibilityState={{ expanded: open }}
            pressedScale={0.985}
            style={styles.who}
          >
            <MemberAvatar member={member} />
            <View style={styles.whoText}>
              <View style={styles.nameRow}>
                <T v="sm" w="semibold" style={styles.name}>
                  {member.name}
                </T>
                {you && (
                  <T size={px(10)} w="medium" c={tw.teal200}>
                    You
                  </T>
                )}
                <Animated.View style={chevron}>
                  <ChevronRight size={sp(3.5)} color={open ? tw.teal200 : colors.mutedForeground} strokeWidth={2} />
                </Animated.View>
              </View>
              {away ? (
                <T v="xs" c={VACATION.text} numberOfLines={1}>
                  On vacation · back {format(parseDayKey(away.until), "MMM d")}
                </T>
              ) : today && ownSync && wearable ? (
                <OwnWearableLine wearable={wearable} />
              ) : today ? (
                <T v="xs" c={colors.mutedForeground}>
                  {wearable
                    ? wearable.provider +
                      (wearable.needsAttention
                        ? " · Sync needs attention"
                        : wearable.lastSyncAt
                          ? " · Synced " + format(new Date(wearable.lastSyncAt), "MMM d, h:mm a")
                          : " · Waiting for first sync")
                    : "No wearable connected"}
                </T>
              ) : null}
            </View>
          </Press>
        </Lead>
        {rankBadge && (feedMotion ? <Pop>{rankBadge}</Pop> : rankBadge)}
      </Row>

      <Fold folded={you} open={open}>
        <View style={styles.day}>
          <Row leave={feedMotion}>
            <Lead motion={feedMotion}>
              <T size={px(10)} w="semibold" c={colors.mutedForeground} style={styles.caps}>
                {today ? "TODAY’S ACTIVITY" : "ACTIVITY FOR THIS DAY"}
              </T>
            </Lead>
          </Row>
          <DayActivityList entry={entry} editButton={editButton} feedMotion={feedMotion} />
          <Collapse open={editing} lazy>
            {planEditor && (
              <View style={styles.editorSlot}>
                <View style={styles.editor}>
                  <T size={px(11)} c={mutedFg(0.65)} style={styles.editorNote}>
                    Swap or clear what’s still just a plan. Workouts you’ve started or finished and cardio you’ve logged
                    stay as they are.
                  </T>
                  <PlanDay
                    key={planEditor.userId + planEditor.date}
                    date={planEditor.date}
                    userId={planEditor.userId}
                    trainingSplit={planEditor.trainingSplit}
                    timeZone={planEditor.timeZone}
                  />
                </View>
              </View>
            )}
          </Collapse>
          {weekGrades && <MiniWeek member={member} week={week} days={days} grades={weekGrades} />}
        </View>
      </Fold>

      {inlineMonth != null && (
        // Badges on the last column hang over the edge: room for them inside the clip.
        <Collapse open={open} lazy style={styles.monthClip}>
          <View style={styles.monthInner}>{inlineMonth}</View>
        </Collapse>
      )}
    </View>
  )

  // animate-fade-up with stagger(index + 3): a one-time rise as the card first shows.
  return (
    <Arrive delay={45 * Math.min(index + 3, 7)}>
      {feedMotion ? (
        <Slide index={Math.min(index, 9)} step={0.1} span={0.9}>
          {body}
        </Slide>
      ) : (
        body
      )}
    </Arrive>
  )
}

/** The time now, moved on every minute (for "synced 4 min ago"). */
function useMinuteNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])
  return now
}

/**
 * Your wearable and when it last synced, so a quiet sync shows for what it is
 * (amber once it is over two hours old or failing). SyncNowButton, next to the
 * grade's (i) at the top of the hero, syncs it now, as pulling the hub down does.
 */
function OwnWearableLine({ wearable }: { wearable: NonNullable<CommunityMember["wearable"]> }) {
  const syncing = useWearableSyncing()
  const now = useMinuteNow()
  const stale = wearable.lastSyncAt == null || now - Date.parse(wearable.lastSyncAt) > STALE_SYNC_MS
  const warn = wearable.needsAttention || stale
  const state = syncing
    ? "syncing…"
    : wearable.needsAttention
      ? "sync needs attention"
      : wearable.lastSyncAt
        ? syncedAgo(wearable.lastSyncAt, now)
        : "waiting for first sync"
  return (
    <T v="xs" c={warn && !syncing ? colors.amber : colors.mutedForeground} numberOfLines={1}>
      {wearable.provider} · {state}
    </T>
  )
}

/** Syncs your wearables now; turns while a sync (this or a pull down the hub) runs. */
export function SyncNowButton({ provider, style }: { provider: string; style?: StyleProp<ViewStyle> }) {
  const client = useQueryClient()
  const syncing = useWearableSyncing()
  return (
    <Press
      onPress={() => {
        haptic("light")
        void syncWearablesNow(client)
      }}
      hitSlop={10}
      pressedScale={0.9}
      accessibilityLabel={`Sync ${provider} now`}
      accessibilityState={{ busy: syncing }}
      style={style ?? styles.syncButton}
    >
      <Spin spinning={syncing}>
        <RefreshCw size={sp(3.5)} color={syncing ? tw.teal200 : mutedFg(0.75)} strokeWidth={2.25} />
      </Spin>
    </Press>
  )
}

/** Turns its child round and round while `spinning`. */
function Spin({ spinning, children }: { spinning: boolean; children: ReactNode }) {
  const turn = useSharedValue(0)
  useEffect(() => {
    if (spinning) {
      turn.value = 0
      turn.value = withRepeat(withTiming(1, { duration: 800, easing: Easing.linear }), -1)
    } else {
      cancelAnimation(turn)
      turn.value = 0
    }
  }, [spinning, turn])
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 360}deg` }] }))
  return <Animated.View style={style}>{children}</Animated.View>
}

/** Your own row's day, folded until opened; anyone else's, as it is. */
function Fold({ folded, open, children }: { folded: boolean; open: boolean; children: ReactNode }) {
  return folded ? <Collapse open={open}>{children}</Collapse> : <>{children}</>
}

/** Small, quiet "Edit plan" toggle next to the viewer's own planned item today. */
function EditPlanButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <Press
      onPress={onToggle}
      accessibilityState={{ expanded: open }}
      hitSlop={12}
      pressedOpacity={0.7}
      style={styles.editButton}
    >
      <Pencil size={sp(3)} color={mutedFg(0.7)} strokeWidth={2} />
      <T size={px(11)} w="medium" c={mutedFg(0.7)}>
        {open ? "Done" : "Edit plan"}
      </T>
    </Press>
  )
}

/** One member's activity for a day, a line per thing. */
function DayActivityList({
  entry,
  editButton,
  feedMotion,
}: {
  entry?: CommunityActivity
  /** Renders the "Edit plan" toggle for a planned item key ("workout:<i>" | "cardio"). */
  editButton: (key: string) => ReactNode
  /** In the feed: the lines come in one at a time. */
  feedMotion: boolean
}) {
  const lines: Array<{ key: string; node: ReactNode }> = []
  entry?.training.forEach((workout, i) => {
    lines.push({
      key: "workout" + i,
      node: (
        <>
          <Dumbbell size={sp(4)} color={tw.amber300} strokeWidth={2} style={styles.lineIcon} />
          <T v="sm" c={fg(0.85)} style={styles.lineText}>
            {workout.name}
            {workout.planned ? " · Planned" : ""}
            {workout.minutes != null ? " · " + workout.minutes + " min" : ""}
          </T>
          {editButton("workout:" + i)}
        </>
      ),
    })
  })
  if (entry?.plannedCardioMinutes != null) {
    lines.push({
      key: "plannedCardio",
      node: (
        <>
          <Activity size={sp(4)} color={alpha(CARDIO.fill, 0.6)} strokeWidth={2} style={styles.lineIcon} />
          <T v="sm" c={fg(0.85)} style={styles.lineText}>
            Cardio · Planned · {entry.plannedCardioMinutes} min
          </T>
          {editButton("cardio")}
        </>
      ),
    })
  }
  entry?.cardio.forEach((session, i) => {
    const details = cardioLineDetails(session)
    const intensity = session.intensity ? CARDIO_INTENSITY[session.intensity] : null
    lines.push({
      key: "cardio" + i,
      node: (
        <>
          <Activity size={sp(4)} color={CARDIO.fill} strokeWidth={2} style={styles.lineIcon} />
          <View style={styles.cardioLine}>
            <T v="sm" c={fg(0.85)}>
              {session.name} · {details.minutes}
              {details.heartRate != null ? " · " : ""}
            </T>
            {details.heartRate != null && (
              <View style={styles.heartRate} accessible accessibilityLabel={`Average heart rate ${details.heartRate}`}>
                <HeartPulse size={sp(3.5)} color={tw.rose300} strokeWidth={2} />
                <T v="sm" c={fg(0.85)} tabular>
                  {details.heartRate}
                </T>
              </View>
            )}
            {/* What kind of session it was, read from its heart rate (LISS, tempo, HIIT, …). */}
            {intensity && (
              <T size={rem(0.875) * 0.92} w="semibold" c={intensity.color} accessibilityHint={intensity.meaning}>
                {" "}
                ({intensity.label})
              </T>
            )}
          </View>
        </>
      ),
    })
  })
  lines.push({
    key: "steps",
    node: (
      <>
        <Footprints size={sp(4)} color={tw.sky300} strokeWidth={2} />
        {entry?.steps == null ? (
          <T v="sm" c={colors.mutedForeground}>
            No steps received
          </T>
        ) : (
          <T v="sm" c={fg(0.85)}>
            {entry.steps.toLocaleString("en-US")} steps
          </T>
        )}
      </>
    ),
  })
  if (entry?.sleepHours != null) {
    lines.push({
      key: "sleep",
      node: (
        <>
          <Moon size={sp(4)} color={tw.indigo300} strokeWidth={2} />
          <T v="sm" c={fg(0.85)}>
            {entry.sleepHours.toLocaleString("en-US")} hr sleep
          </T>
        </>
      ),
    })
  }
  if (entry?.calories != null) {
    lines.push({
      key: "calories",
      node: (
        <>
          <Flame size={sp(4)} color={tw.orange300} strokeWidth={2} />
          <T v="sm" c={fg(0.85)}>
            {entry.calories.toLocaleString("en-US")} calories logged
          </T>
        </>
      ),
    })
  }
  return (
    <View style={styles.lines}>
      {lines.map((line, i) =>
        feedMotion ? (
          <FeedLeaveRow key={line.key}>
            <SlideLine index={Math.min(i, 8)} {...LINES} style={styles.line}>
              {line.node}
            </SlideLine>
          </FeedLeaveRow>
        ) : (
          <View key={line.key} style={styles.line}>
            {line.node}
          </View>
        ),
      )}
    </View>
  )
}

/**
 * A crew card's small week: the last seven days coloured by training (the same
 * colours as the calendar) with each graded day's letter badged on its corner.
 */
function MiniWeek({
  member,
  days,
  week,
  grades,
}: {
  member: CommunityMember
  days: CommunityMonth["days"]
  week: string[]
  grades: Array<DailyGrade | undefined>
}) {
  const { training, workoutCount, cardioMinutes } = weekTraining(days, week, member.id)
  return (
    <View style={styles.week}>
      {/* Each row recedes on its own as it reaches the top (the card stays whole). */}
      <FeedLeaveRow style={styles.weekHead}>
        <SlideLine {...HEAD}>
          <T size={px(10)} w="semibold" c={colors.mutedForeground} style={styles.caps}>
            LAST 7 DAYS
          </T>
        </SlideLine>
        <SlideLine {...HEAD} from="right">
          <T size={px(11)} c={colors.mutedForeground} tabular>
            {workoutCount} {workoutCount === 1 ? "workout" : "workouts"} · {cardioMinutes} min cardio
          </T>
        </SlideLine>
      </FeedLeaveRow>
      <FeedLeaveRow style={styles.tiles} accessibilityLabel={`${member.name}’s last seven days`}>
        {week.map((day, index) => {
          const away = isOnVacation(member.vacations, day)
          const tone = away ? VACATION_TONE : trainingDayStyle(training[index].workouts, training[index].cardioMinutes, days[day]?.[member.id]?.steps)
          const grade = away ? undefined : grades[index]
          const date = parseDayKey(day)
          return (
            <Pop key={day} index={index} {...WEEK} style={styles.tileSlot}>
              <View
                style={styles.tile}
                accessible
                accessibilityLabel={`${format(date, "EEEE, MMM d")}: ${tone.label}${grade ? `, grade ${grade}` : ""}`}
              >
                <TrainingFill tone={tone} />
                <T size={px(10)} w={tone.bold ? "bold" : "regular"} c={tone.color ?? colors.foreground}>
                  {format(date, "EEEEE")}
                </T>
              </View>
              {grade && (
                <View style={styles.tileGrade} pointerEvents="none">
                  <GradeLetterBadge grade={grade} size={sp(3.5)} radius={px(4)} letter={px(8)} />
                </View>
              )}
              {away && (
                <View style={styles.tileGrade} pointerEvents="none">
                  <VacationMark />
                </View>
              )}
            </Pop>
          )
        })}
      </FeedLeaveRow>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    borderRadius: round.xl,
    ...panel,
    padding: sp(3),
  },
  // Level with the wearable line under the name.
  syncButton: { width: sp(8), height: sp(8), alignItems: "center", justifyContent: "center", borderRadius: 9999, backgroundColor: white(0.035) },
  // Your own row, in the crew's teal.
  cardYou: { borderColor: alpha(tw.teal300, 0.24), borderTopColor: alpha(tw.teal300, 0.36) },
  header: { flexDirection: "row", alignItems: "flex-start", gap: sp(2) },
  whoSlot: { flex: 1, minWidth: 0 },
  who: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: sp(2),
    margin: -sp(1),
    padding: sp(1),
    borderRadius: round.lg,
  },
  whoText: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: sp(1) },
  name: { flexShrink: 1 },
  result: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: round.lg,
    backgroundColor: white(0.035),
    paddingLeft: sp(1.5),
  },
  vacationChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: round.lg,
    backgroundColor: alpha(VACATION.fill, 0.1),
    paddingVertical: sp(1),
    paddingLeft: sp(1),
    paddingRight: sp(2),
  },
  day: { paddingTop: sp(3) },
  caps: { fontSize: 10, letterSpacing: 1, color: "#99a4af" },
  lines: { gap: sp(1.5), marginTop: sp(3) },
  line: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  lineIcon: { alignSelf: "flex-start", marginTop: sp(0.5) },
  lineText: { flexShrink: 1, minWidth: 0 },
  cardioLine: { flexShrink: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", alignItems: "center" },
  heartRate: { flexDirection: "row", alignItems: "center", gap: sp(0.5) },
  editButton: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    borderRadius: round.md,
    paddingHorizontal: sp(1.5),
    paddingVertical: sp(0.5),
  },
  editorSlot: { paddingTop: sp(3) },
  editor: {
    gap: sp(2),
    borderRadius: round.lg,
    borderWidth: 1,
    borderColor: white(0.1),
    ...inset,
    padding: sp(3),
  },
  editorNote: { lineHeight: px(11) * 1.375 },
  week: { marginTop: sp(3), borderTopWidth: 1, borderTopColor: white(0.1), paddingTop: sp(3) },
  weekHead: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: sp(2),
    rowGap: sp(0.5),
  },
  tiles: { flexDirection: "row", gap: sp(1.5), marginTop: sp(2) },
  tileSlot: { flex: 1 },
  tile: { height: sp(7), borderRadius: round.md, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  tileGrade: {
    position: "absolute",
    right: -sp(1),
    top: -sp(1),
    borderRadius: px(4),
    backgroundColor: colors.background,
    boxShadow: "0 1px 3px rgba(0, 0, 0, 0.55)",
  },
  monthClip: { marginHorizontal: -sp(2.5) },
  monthInner: { paddingHorizontal: sp(2.5) },
})
