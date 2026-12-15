/**
 * The (i) beside the day's grade, and the one explanation of day grades and
 * leaderboard ranking it opens, drawn as an infographic. Port of
 * GradeRulesInfo.tsx: every number comes from `@/lib/grid-progress` and
 * `@/lib/community`, so the sheet can never disagree with the grading itself.
 */
import { LinearGradient } from "expo-linear-gradient"
import type { LucideIcon } from "lucide-react-native"
import {
  Activity,
  ArrowRight,
  Check,
  CheckSquare,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Gauge,
  HeartPulse,
  Info,
  Moon,
  NotebookPen,
  PenLine,
  RefreshCw,
  Sparkles,
  Trophy,
} from "lucide-react-native"
import { Fragment, useState, type ReactNode } from "react"
import { StyleSheet, View } from "react-native"

import { GRADE_POINTS } from "@/lib/community"
import {
  A_FLOOR_CARDIO_ONLY_MINUTES,
  A_FLOOR_CARDIO_WITH_STEPS_MINUTES,
  A_FLOOR_CARDIO_WITH_WORKOUT_MINUTES,
  A_FLOOR_STEPS_WITH_WORKOUT,
  A_LINE,
  B_LINE,
  BASE_MAX_POINTS,
  CALORIE_OVERSHOOT_ZERO,
  FOOD_BONUS_MAX,
  GRADE_POINT_WEIGHTS,
  INACTIVE_STEPS_MAX,
  REAL_CARDIO_MINUTES,
  SYNCED_ONLY_XP_FACTOR,
  cardioEffortMultiplier,
  type DailyGrade,
} from "@/lib/grid-progress"

import { inset } from "~/features/hub/glass"
import { GradeLetterBadge } from "~/features/hub/areas/grade/GradeBadge"
import { CARDIO, round, tw } from "~/features/hub/areas/grade/palette"
import { alpha, colors, fg, mutedFg, px, rem, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { Sheet } from "~/ui/Sheet"
import { T } from "~/features/hub/areas/grade/Text"
import { kellySlab } from "~/ui/Text"

/** Point components in bar order; colours follow the member card's tracker icons. */
const POINT_PARTS: { key: keyof typeof GRADE_POINT_WEIGHTS; label: string; icon: LucideIcon; color: string }[] = [
  { key: "workout", label: "Workout", icon: Dumbbell, color: tw.amber300 },
  { key: "cardio", label: "Cardio", icon: Activity, color: CARDIO.fill },
  { key: "steps", label: "Steps", icon: Footprints, color: tw.sky300 },
  { key: "sleep", label: "Sleep", icon: Moon, color: tw.indigo300 },
  { key: "water", label: "Water", icon: Droplets, color: tw.blue400 },
  { key: "habits", label: "Habits", icon: CheckSquare, color: tw.lime300 },
  { key: "journal", label: "Journal", icon: NotebookPen, color: tw.pink300 },
]

/** Cardio-minute multiplier range from heart rate (easiest zone → hardest zone). */
const HR_EASY = cardioEffortMultiplier(1, 100)
const HR_HARD = cardioEffortMultiplier(100, 100)

const GRADE_CAPTIONS: { grade: DailyGrade; caption: string }[] = [
  { grade: "S", caption: "full combo" },
  { grade: "A", caption: `${A_LINE}+` },
  { grade: "B", caption: `${B_LINE}+` },
  { grade: "C", caption: "any active day" },
  { grade: "F", caption: "dead day" },
]

const RANKING_NODES: { icon: LucideIcon; label: string; sub: string; color: string }[] = [
  { icon: Gauge, label: "Day score", sub: "food incl.", color: fg(0.8) },
  { icon: Sparkles, label: "XP", sub: "= score", color: colors.primary },
  { icon: Trophy, label: "Leaderboard", sub: "Month · All Time", color: tw.amber300 },
]

const ICON = sp(3.5)

/** The (i) button and its sheet. */
export function GradeRulesInfo() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Press
        onPress={() => setOpen(true)}
        accessibilityLabel="How grades and ranking work"
        pressedOpacity={0.6}
        style={styles.trigger}
      >
        <Info size={sp(4)} color={mutedFg(0.7)} strokeWidth={2} />
      </Press>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="How grades and ranking work"
        subtitle={`Day score out of ${BASE_MAX_POINTS} → grade → XP`}
      >
        <GradeRules />
      </Sheet>
    </>
  )
}

function GradeRules() {
  const workout = <Token icon={Dumbbell} color={tw.amber300} label="workout" />
  const cardio = (minutes: number) => (
    <Token icon={Activity} color={CARDIO.fill} value={`${minutes}m`} label={`${minutes}+ minutes of cardio`} />
  )
  const stepGoal = <Token icon={Footprints} color={tw.sky300} value="goal" label="step goal hit" />
  const workoutSteps = (
    <Token
      icon={Footprints}
      color={tw.sky300}
      value={`${A_FLOOR_STEPS_WITH_WORKOUT / 1000}k`}
      label={`${A_FLOOR_STEPS_WITH_WORKOUT.toLocaleString("en-US")}+ steps`}
    />
  )
  const noWorkout = <Token icon={Dumbbell} color={tw.amber300} label="no workout" crossed />
  const noCardio = <Token icon={Activity} color={CARDIO.fill} label="no cardio" crossed />

  return (
    <>
      {/* POINTS: one bar totalling 100, the food bonus outside it */}
      <Section title="Points" aside={`= ${BASE_MAX_POINTS}`}>
        <View
          style={styles.pointsBar}
          accessible
          accessibilityRole="image"
          accessibilityLabel={POINT_PARTS.map((part) => `${part.label} ${GRADE_POINT_WEIGHTS[part.key]}`).join(", ")}
        >
          {POINT_PARTS.map((part, index) => {
            const points = GRADE_POINT_WEIGHTS[part.key]
            return (
              <View
                key={part.key}
                style={[
                  styles.pointsPart,
                  { flexGrow: points, backgroundColor: part.color },
                  index < POINT_PARTS.length - 1 ? styles.pointsDivider : null,
                ]}
              >
                {points >= 8 ? (
                  <T size={px(10)} w="bold" c="rgba(0, 0, 0, 0.75)" tabular>
                    {points}
                  </T>
                ) : null}
              </View>
            )
          })}
        </View>
        <View style={styles.tiles}>
          {POINT_PARTS.map((part) => (
            <View key={part.key} style={styles.tile}>
              <part.icon size={sp(4)} color={part.color} strokeWidth={2} />
              <T size={rem(1.125)} style={styles.tileNumber}>
                {GRADE_POINT_WEIGHTS[part.key]}
              </T>
              <T size={px(10)} c={colors.mutedForeground} style={styles.tileLabel}>
                {part.label}
              </T>
            </View>
          ))}
          <View style={[styles.tile, styles.tileBonus]}>
            <Flame size={sp(4)} color={tw.orange300} strokeWidth={2} />
            <T size={rem(1.125)} c={tw.orange200} style={styles.tileNumber}>
              +{FOOD_BONUS_MAX}
            </T>
            <T size={px(10)} c={alpha(tw.orange200, 0.8)} style={styles.tileLabel}>
              Food bonus
            </T>
          </View>
        </View>
        <View style={styles.notes}>
          <View
            style={styles.note}
            accessible
            accessibilityLabel={`Cardio minutes weighted by heart rate: harder sessions count more. Easy times ${HR_EASY}, hard times ${HR_HARD}`}
          >
            <Activity size={ICON} color={CARDIO.fill} strokeWidth={2} />
            <HeartPulse size={ICON} color={tw.rose300} strokeWidth={2} />
            <T size={px(10)} c={colors.mutedForeground}>
              easy ×{HR_EASY}
            </T>
            <LinearGradient
              colors={[alpha(CARDIO.fill, 0.4), CARDIO.fill, tw.rose400]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.effort}
            />
            <T size={px(10)} c={colors.mutedForeground}>
              hard ×{HR_HARD}
            </T>
          </View>
          <View style={styles.note}>
            <Flame size={ICON} color={tw.orange300} strokeWidth={2} />
            <T size={px(10)} c={alpha(tw.orange200, 0.8)} style={styles.noteText}>
              full on goal, fades to 0 by {Math.round(CALORIE_OVERSHOOT_ZERO * 100)}% off · no log never lowers a grade
            </T>
          </View>
        </View>
      </Section>

      {/* GRADES */}
      <Section title="Grades">
        <View style={styles.grades}>
          {GRADE_CAPTIONS.map(({ grade, caption }) => (
            <View key={grade} style={styles.gradeColumn}>
              <Badge grade={grade} size={sp(9)} />
              <T size={px(10)} w="semibold" c={fg(0.85)} style={styles.gradeCaption}>
                {caption}
              </T>
            </View>
          ))}
        </View>
        <View style={styles.deadDay}>
          <Badge grade="F" size={sp(5)} letter={px(11)} radius={round.md} />
          <T size={px(10)} c={colors.mutedForeground}>
            =
          </T>
          <Token
            icon={Footprints}
            color={tw.sky300}
            value={`<${INACTIVE_STEPS_MAX.toLocaleString("en-US")}`}
            label={`under ${INACTIVE_STEPS_MAX.toLocaleString("en-US")} steps`}
          />
          <Plus />
          {noWorkout}
          <Plus />
          {noCardio}
        </View>
      </Section>

      {/* GUARANTEED MINIMUMS */}
      <Section title="Guaranteed minimums" aside="at least">
        <View style={styles.recipes}>
          <Recipe result={<Badge grade="A" />}>
            {workout}
            <Plus />
            {cardio(A_FLOOR_CARDIO_WITH_WORKOUT_MINUTES)}
          </Recipe>
          <Recipe result={<Badge grade="A" />}>
            {workout}
            <Plus />
            {workoutSteps}
          </Recipe>
          <Recipe result={<Badge grade="A" />}>{cardio(A_FLOOR_CARDIO_ONLY_MINUTES)}</Recipe>
          <Recipe result={<Badge grade="A" />}>
            {stepGoal}
            <Plus />
            {cardio(A_FLOOR_CARDIO_WITH_STEPS_MINUTES)}
          </Recipe>
          <Recipe result={<Badge grade="B" />}>{workout}</Recipe>
          <Recipe result={<Badge grade="B" />}>{cardio(REAL_CARDIO_MINUTES)}</Recipe>
          <Recipe result={<Badge grade="B" />}>{stepGoal}</Recipe>
        </View>
      </Section>

      {/* STEPS-ONLY CAP: never an A */}
      <Section title="Steps only · never A" aside="at most">
        <View style={styles.recipes}>
          {(
            [
              { value: "goal", label: "step goal hit", grade: "B" },
              { value: "<goal", label: "under step goal", grade: "C" },
            ] as const
          ).map((row) => (
            <Recipe
              key={row.grade}
              result={
                <>
                  <View style={styles.struck} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                    <Badge grade="A" />
                    <View style={styles.strike} />
                  </View>
                  <Badge grade={row.grade} />
                </>
              }
            >
              <Token icon={Footprints} color={tw.sky300} value={row.value} label={row.label} />
              <Plus />
              {noWorkout}
              <Plus />
              {noCardio}
            </Recipe>
          ))}
        </View>
      </Section>

      {/* S TIER */}
      <Section title="S tier · full combo">
        <Recipe result={<Badge grade="S" size={sp(9)} />}>
          {[
            workout,
            cardio(REAL_CARDIO_MINUTES),
            stepGoal,
            <Token
              key="food"
              icon={Flame}
              color={tw.orange300}
              value="on goal"
              label="food logged on calorie goal"
            />,
          ].map((token, i) => (
            <View key={i} style={styles.checked}>
              <Check size={ICON} color={tw.emerald300} strokeWidth={2} />
              {token}
            </View>
          ))}
        </Recipe>
      </Section>

      {/* RANKING */}
      <Section title="Ranking">
        <View style={styles.ranking}>
          {RANKING_NODES.map((node, i) => (
            <Fragment key={node.label}>
              {i > 0 && <ArrowRight size={ICON} color={mutedFg(0.6)} strokeWidth={2} />}
              <View style={styles.node}>
                <node.icon size={sp(4)} color={node.color} strokeWidth={2} />
                <T size={px(11)} w="semibold" numberOfLines={1}>
                  {node.label}
                </T>
                <T size={px(9)} c={colors.mutedForeground} numberOfLines={1} style={styles.nodeSub}>
                  {node.sub}
                </T>
              </View>
            </Fragment>
          ))}
        </View>
        <View style={styles.sources}>
          <View style={[styles.source, styles.sourceLogged]}>
            <PenLine size={ICON} color={tw.emerald300} strokeWidth={2} />
            <T size={px(10)} c={colors.mutedForeground} numberOfLines={1} style={styles.sourceText}>
              You log something
            </T>
            <T size={rem(0.875)} c={tw.emerald200} style={styles.sourceShare}>
              100%
            </T>
          </View>
          <View style={styles.source}>
            <RefreshCw size={ICON} color={colors.mutedForeground} strokeWidth={2} />
            <T size={px(10)} c={colors.mutedForeground} numberOfLines={1} style={styles.sourceText}>
              Synced only
            </T>
            <T size={rem(0.875)} c={fg(0.8)} style={styles.sourceShare}>
              {Math.round(SYNCED_ONLY_XP_FACTOR * 100)}%
            </T>
          </View>
        </View>
      </Section>

      <View style={styles.footnote}>
      <T size={px(10)} c={mutedFg(0.8)} style={styles.footnoteText}>
        # on a card = rank of that day’s score · Avg grade:{" "}
        {(Object.keys(GRADE_POINTS) as DailyGrade[]).map((grade) => `${grade} ${GRADE_POINTS[grade]}`).join(" · ")}
      </T>
      </View>
    </>
  )
}

function Section({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <T size={px(10)} w="semibold" c={fg(0.8)} style={styles.sectionTitle} accessibilityRole="header">
          {title.toUpperCase()}
        </T>
        {aside && (
          <T size={px(9)} c={colors.mutedForeground} style={styles.sectionAside}>
            {aside.toUpperCase()}
          </T>
        )}
      </View>
      {children}
    </View>
  )
}

/** One icon chip in a recipe: tracker icon plus an optional number or qualifier. */
function Token({
  icon: Icon,
  color,
  value,
  label,
  crossed = false,
}: {
  icon: LucideIcon
  color: string
  value?: string
  /** What the chip says to a screen reader. */
  label: string
  crossed?: boolean
}) {
  return (
    <View style={styles.token} accessible accessibilityLabel={label}>
      <Icon size={ICON} color={color} strokeWidth={2} opacity={crossed ? 0.5 : 1} />
      {value ? (
        <T size={px(11)} w="semibold" c={fg(0.9)} tabular>
          {value}
        </T>
      ) : null}
      {crossed && <View style={styles.tokenStrike} />}
    </View>
  )
}

function Plus() {
  return (
    <T size={px(11)} c={mutedFg(0.6)} importantForAccessibility="no" accessibilityElementsHidden>
      +
    </T>
  )
}

function Badge({
  grade,
  size = sp(7),
  letter = rem(0.875),
  radius = round.lg,
}: {
  grade: DailyGrade
  size?: number
  letter?: number
  radius?: number
}) {
  return <GradeLetterBadge grade={grade} size={size} radius={radius} letter={letter} />
}

/** Icon recipe → arrow → grade badge. */
function Recipe({ children, result }: { children: ReactNode; result: ReactNode }) {
  return (
    <View style={styles.recipe}>
      <View style={styles.recipeParts}>{children}</View>
      <ArrowRight size={ICON} color={mutedFg(0.6)} strokeWidth={2} />
      <View style={styles.recipeResult}>{result}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  trigger: {
    width: sp(11),
    height: sp(11),
    marginRight: -sp(1.5),
    borderRadius: round.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  section: { gap: sp(2) },
  sectionHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(2) },
  sectionTitle: { letterSpacing: px(10) * 0.025 },
  sectionAside: { letterSpacing: px(9) * 0.025 },
  pointsBar: {
    height: sp(6),
    flexDirection: "row",
    overflow: "hidden",
    borderRadius: round.md,
    boxShadow: `0 0 0 1px ${white(0.1)}`,
  },
  pointsPart: { flexBasis: 0, minWidth: 0, alignItems: "center", justifyContent: "center" },
  pointsDivider: { borderRightWidth: 1, borderRightColor: "rgba(0, 0, 0, 0.3)" },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: sp(1.5) },
  // Four to a row, with three gaps between them.
  tile: {
    flexBasis: "22%",
    flexGrow: 1,
    alignItems: "center",
    borderRadius: round.lg,
    borderWidth: 1,
    borderColor: white(0.09),
    ...inset,
    paddingHorizontal: sp(1),
    paddingVertical: sp(1.5),
  },
  tileBonus: {
    borderStyle: "dashed",
    borderColor: alpha(tw.orange300, 0.5),
    backgroundImage: `linear-gradient(145deg, ${alpha(tw.orange400, 0.13)}, ${alpha(tw.orange400, 0.03)})`,
  },
  tileNumber: { fontFamily: kellySlab, letterSpacing: 0, lineHeight: rem(1.125) * 1.25 },
  tileLabel: { lineHeight: px(10) },
  notes: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: sp(3),
    rowGap: sp(1),
  },
  note: { flexDirection: "row", alignItems: "center", gap: sp(1), maxWidth: "100%" },
  // The food note runs longer than the line on a phone: it wraps beside its flame.
  noteText: { flexShrink: 1 },
  effort: { width: sp(10), height: sp(1.5), borderRadius: round.full },
  grades: { flexDirection: "row", gap: sp(1) },
  gradeColumn: { flex: 1, alignItems: "center", gap: sp(1) },
  gradeCaption: { textAlign: "center", lineHeight: px(10) * 1.25 },
  deadDay: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: sp(1) },
  recipes: { gap: sp(1.5) },
  recipe: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  recipeParts: { flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(1) },
  recipeResult: { flexDirection: "row", alignItems: "center", gap: sp(1) },
  token: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    borderRadius: round.md,
    backgroundColor: white(0.06),
    paddingHorizontal: sp(1.5),
    paddingVertical: sp(0.5),
    minHeight: px(11) * 1.5 + sp(1),
  },
  tokenStrike: {
    position: "absolute",
    left: sp(1),
    right: sp(1),
    top: "50%",
    height: 1,
    backgroundColor: tw.rose300,
    transform: [{ rotate: "-20deg" }],
  },
  struck: { opacity: 0.4 },
  strike: {
    position: "absolute",
    left: sp(0.5),
    right: sp(0.5),
    top: "50%",
    height: 2,
    marginTop: -1,
    borderRadius: 1,
    backgroundColor: tw.rose300,
    transform: [{ rotate: "-45deg" }],
  },
  checked: { flexDirection: "row", alignItems: "center", gap: sp(0.5) },
  ranking: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  node: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    borderRadius: round.lg,
    backgroundColor: white(0.035),
    paddingHorizontal: sp(1),
    paddingVertical: sp(1.5),
  },
  nodeSub: { lineHeight: px(9) * 1.25 },
  sources: { flexDirection: "row", gap: sp(1.5) },
  source: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: round.lg,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.035),
    paddingHorizontal: sp(2),
    paddingVertical: sp(1),
  },
  sourceLogged: { borderColor: alpha(tw.emerald300, 0.3), backgroundColor: alpha(tw.emerald400, 0.07) },
  sourceText: { flex: 1, minWidth: 0 },
  sourceShare: { fontFamily: kellySlab, letterSpacing: 0 },
  footnote: { borderTopWidth: 1, borderTopColor: white(0.1), paddingTop: sp(2) },
  footnoteText: { lineHeight: px(10) * 1.625 },
})
