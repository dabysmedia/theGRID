/**
 * The first thing a freshly started workout asks: which routine today? Each
 * saved routine is a card with its cover. Freehand asks one more thing, the
 * muscle group, and builds the session from it; its last option is an empty
 * workout, truly free. (A workout scheduled for the day skips this: it starts
 * with its own movements.)
 *
 * Phone-only: the web starts a free workout straight on its focus picker.
 * Motion: the two steps cross-fade in place; the cards rise in once.
 */
import { Image } from "expo-image"
import { LinearGradient } from "expo-linear-gradient"
import { ChevronLeft, Dumbbell, Hand, Plus } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"
import Animated from "react-native-reanimated"

import type { WorkoutFocus } from "@/lib/workouts/free-form-recommender"
import type { TrainingSplitFocus } from "@/lib/workouts/training-split"

import { coverImageUri } from "~/features/hub/areas/training/parts"
import { parseExercises } from "~/features/workouts/helpers"
import type { TemplateExercise, WorkoutTemplate } from "~/features/workouts/types"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, ui, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { enter } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"

import { lime, primary, Rise, Spinner } from "./ui"

export function StartChooser({
  routines,
  focuses,
  busyFocus,
  error,
  onPickRoutine,
  onPickFocus,
  onBlank,
}: {
  routines: WorkoutTemplate[]
  /** The training split's focuses (Push, Pull, Legs…). */
  focuses: TrainingSplitFocus[]
  /** The focus being built into a session, while it is. */
  busyFocus: WorkoutFocus | null
  error: string | null
  onPickRoutine: (routine: WorkoutTemplate) => void
  onPickFocus: (focus: WorkoutFocus) => void
  onBlank: () => void
}) {
  const usable = routines.filter((routine) => parseExercises<TemplateExercise>(routine.exercises).length > 0)
  const [step, setStep] = useState<"routine" | "focus">(usable.length > 0 ? "routine" : "focus")
  const busy = busyFocus != null

  return (
    <Swap swapKey={step}>
      {step === "routine" ? (
        <View style={styles.step}>
          <T size={rem(1.5)} w="semibold" accessibilityRole="header" style={styles.title}>
            Which routine today?
          </T>
          <View style={styles.grid}>
            {usable.map((routine, index) => (
              <Rise key={routine.id} delay={Math.min(index, 6) * 45} style={styles.cell}>
                <RoutineCard routine={routine} onPress={() => onPickRoutine(routine)} />
              </Rise>
            ))}
          </View>
          <Rise delay={Math.min(usable.length, 6) * 45 + 40}>
            <Press onPress={() => setStep("focus")} feedback="light" pressedScale={0.985} style={styles.freehand}>
              <View style={styles.freehandIcon}>
                <Hand size={sp(5)} color={colors.primary} strokeWidth={2} />
              </View>
              <View style={styles.freehandText}>
                <T size={ui(16)} w="semibold">
                  Freehand
                </T>
                <T size={px(11)} c={mutedFg(0.6)}>
                  Pick a muscle group
                </T>
              </View>
            </Press>
          </Rise>
        </View>
      ) : (
        <View style={styles.step}>
          {usable.length > 0 ? (
            <Press
              onPress={() => setStep("routine")}
              disabled={busy}
              pressedScale={1}
              pressedOpacity={0.6}
              hitSlop={10}
              accessibilityLabel="Back to routines"
              style={styles.back}
            >
              <ChevronLeft size={sp(4)} color={mutedFg(0.7)} strokeWidth={2} />
              <T size={ui(13)} w="medium" c={mutedFg(0.7)}>
                Routines
              </T>
            </Press>
          ) : null}
          <T size={rem(1.5)} w="semibold" accessibilityRole="header" style={styles.title}>
            Which muscles today?
          </T>
          <View style={styles.grid}>
            {focuses.map((option, index) => {
              const building = busyFocus === option.id
              return (
                <Rise key={option.id} delay={index * 45} style={focuses.length === 1 ? styles.cellWide : styles.cell}>
                  <Press
                    disabled={busy}
                    onPress={() => onPickFocus(option.id as WorkoutFocus)}
                    pressedScale={0.98}
                    style={[styles.focus, building ? styles.focusBusy : null, busy && !building ? styles.dimmed : null]}
                  >
                    <T size={ui(16)} w="semibold">
                      {option.label}
                    </T>
                    <T size={px(11)} c={mutedFg(0.6)} numberOfLines={2} style={styles.focusHint}>
                      {option.hint}
                    </T>
                    {building ? (
                      <Animated.View entering={enter.fade} style={styles.building}>
                        <Spinner size={sp(3)} color={colors.primary} />
                        <T size={px(10)} w="semibold" c={colors.primary} style={styles.buildingText}>
                          Building
                        </T>
                      </Animated.View>
                    ) : null}
                  </Press>
                </Rise>
              )
            })}
          </View>
          {error ? (
            <Animated.View entering={enter.fade}>
              <T size={px(12)} c={colors.destructive} accessibilityRole="alert" style={styles.error}>
                {error}
              </T>
            </Animated.View>
          ) : null}
          <Rise delay={focuses.length * 45 + 40}>
            <Press onPress={onBlank} disabled={busy} feedback="light" pressedScale={0.985} style={styles.blank}>
              <Plus size={sp(4)} color={mutedFg(0.75)} strokeWidth={2} />
              <T size={ui(14)} w="medium" c={mutedFg(0.8)}>
                Empty workout
              </T>
            </Press>
          </Rise>
        </View>
      )}
    </Swap>
  )
}

/** A saved routine as a card: its cover (or a lime wash), its name and how many movements. */
function RoutineCard({ routine, onPress }: { routine: WorkoutTemplate; onPress: () => void }) {
  const cover = coverImageUri(routine.coverImageUrl)
  const count = parseExercises<TemplateExercise>(routine.exercises).length
  return (
    <Press
      onPress={onPress}
      feedback="medium"
      pressedScale={0.97}
      accessibilityLabel={`Start ${routine.name}, ${count} ${count === 1 ? "exercise" : "exercises"}`}
      style={styles.card}
    >
      {cover ? (
        <Image source={{ uri: cover }} style={absoluteFill} contentFit="cover" transition={160} accessible={false} />
      ) : (
        <LinearGradient
          colors={[lime(0.14), lime(0.03), white(0.02)]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[absoluteFill, styles.placeholder]}
        >
          <Dumbbell size={sp(9)} color={lime(0.3)} strokeWidth={1.5} />
        </LinearGradient>
      )}
      <LinearGradient
        colors={["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0.45)", "rgba(0, 0, 0, 0.82)"]}
        locations={[0.25, 0.6, 1]}
        style={absoluteFill}
      />
      <View style={styles.cardText}>
        <T size={ui(15)} w="semibold" c={fg(0.98)} numberOfLines={2} style={styles.cardName}>
          {routine.name}
        </T>
        <T size={px(10)} c={white(0.7)} tabular>
          {count} {count === 1 ? "exercise" : "exercises"}
        </T>
      </View>
    </Press>
  )
}

const styles = StyleSheet.create({
  step: { gap: sp(4), paddingBottom: sp(4) },
  title: { lineHeight: rem(1.5) * 1.2, letterSpacing: rem(1.5) * -0.025 },
  back: { flexDirection: "row", alignItems: "center", gap: sp(0.5), alignSelf: "flex-start", marginBottom: -sp(2) },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: sp(2.5) },
  cell: { width: "48.5%" },
  cellWide: { width: "100%" },
  card: {
    aspectRatio: 1,
    overflow: "hidden",
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
    justifyContent: "flex-end",
  },
  placeholder: { alignItems: "center", justifyContent: "center", paddingBottom: sp(8) },
  cardText: { padding: sp(3), gap: sp(0.5) },
  cardName: { lineHeight: ui(15) * 1.25 },
  freehand: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: primary(0.25),
    backgroundColor: primary(0.07),
    paddingHorizontal: sp(4),
    paddingVertical: sp(3.5),
  },
  freehandIcon: {
    width: sp(10),
    height: sp(10),
    borderRadius: radius.full,
    backgroundColor: primary(0.12),
    alignItems: "center",
    justifyContent: "center",
  },
  freehandText: { flex: 1, minWidth: 0, gap: sp(0.5) },
  focus: {
    minHeight: rem(6),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.025),
    paddingHorizontal: sp(4),
    paddingVertical: sp(4),
  },
  focusBusy: { borderColor: primary(0.45), backgroundColor: primary(0.15) },
  dimmed: { opacity: 0.45 },
  focusHint: { marginTop: sp(1), lineHeight: px(11) * 1.4 },
  building: { marginTop: sp(2), flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  buildingText: { textTransform: "uppercase", letterSpacing: px(10) * 0.05 },
  error: { textAlign: "center" },
  blank: {
    height: sp(12),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.14),
  },
})

/** The empty workout before its first movement: one clear way to add it, and a way back to the chooser. */
export function BlankStart({ onAdd, onChoose }: { onAdd: () => void; onChoose: () => void }) {
  return (
    <View style={blankStyles.root}>
      <View style={blankStyles.icon}>
        <Dumbbell size={sp(7)} color={primary(0.7)} strokeWidth={1.75} />
      </View>
      <T size={rem(1.25)} w="semibold" style={blankStyles.title}>
        Add your first exercise
      </T>
      <Press onPress={onAdd} feedback="medium" style={blankStyles.add}>
        <Plus size={sp(4.5)} color={colors.primary} strokeWidth={2} />
        <T size={ui(15)} w="semibold" c={colors.primary}>
          Add exercise
        </T>
      </Press>
      <Press onPress={onChoose} pressedScale={1} pressedOpacity={0.6} hitSlop={8} style={blankStyles.choose}>
        <T size={ui(13)} w="medium" c={mutedFg(0.65)}>
          Pick a routine instead
        </T>
      </Press>
    </View>
  )
}

const blankStyles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: sp(10) },
  icon: {
    width: sp(18),
    height: sp(18),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: primary(0.2),
    backgroundColor: primary(0.08),
    alignItems: "center",
    justifyContent: "center",
  },
  title: { marginTop: sp(5) },
  add: {
    marginTop: sp(6),
    height: sp(13),
    width: "100%",
    maxWidth: rem(18),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: primary(0.3),
    backgroundColor: primary(0.12),
    boxShadow: `0 0 28px ${alpha(colors.primary, 0.08)}`,
  },
  choose: { marginTop: sp(4), paddingVertical: sp(2) },
})
