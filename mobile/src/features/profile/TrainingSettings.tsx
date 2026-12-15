/**
 * The Program tab's "Training plan" settings: the split a free-form workout
 * starts from, and the style the workout coach sets volume and effort by.
 * Ports of src/components/TrainingSplitSettings.tsx and TrainingStyleSettings.tsx.
 */
import { Activity, Dumbbell, HeartPulse, Layers, Save, Weight, type LucideIcon } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import {
  TRAINING_SPLITS,
  TRAINING_SPLIT_DEFINITIONS,
  normalizeTrainingSplit,
  type TrainingSplit,
} from "@/lib/workouts/training-split"
import {
  TRAINING_STYLES,
  TRAINING_STYLE_DEFINITIONS,
  normalizeTrainingStyle,
  type TrainingStyle,
} from "@/lib/workouts/training-style"

import { apiSend, useLogSaved } from "~/data/query"
import { messageOf, useRefreshUser } from "~/features/profile/data"
import { BlockHeading, Btn, NoteReveal, OptionCard, leading, text } from "~/features/profile/ui"
import { useUser } from "~/session/SessionContext"
import { alpha, colors, mutedFg, px, radius, sp } from "~/theme"
import { haptic } from "~/ui/haptics"
import { T } from "~/ui/Text"

const AMBER_400 = "#fbbf24"
/** The settings block's `gap`, folded into each result line's reveal. */
const BLOCK_GAP = sp(4)

const STYLE_DETAILS: Record<TrainingStyle, { Icon: LucideIcon; points: string[] }> = {
  science_based: {
    Icon: Activity,
    points: ["Existing progression behavior", "Adaptive working-set volume", "8–12 reps · 2 RIR default"],
  },
  classic: {
    Icon: Dumbbell,
    points: ["2 hard sets per exercise", "Heavier 6–10 rep target", "Aim 1 RIR · failure optional"],
  },
  strength: {
    Icon: Weight,
    points: ["5 sets of 5 per exercise", "Heavy load · aim 2 RIR", "Add weight once all five sets land"],
  },
  general: {
    Icon: HeartPulse,
    points: ["3 sets per exercise", "Lighter 10–15 rep target", "Aim 3 RIR · well short of failure"],
  },
}

const SAVED_MESSAGES: Record<TrainingStyle, string> = {
  science_based: "Science-Based saved. Existing adaptive progression behavior is active.",
  classic: "Classic saved. New workouts use two hard sets per exercise and near-failure guidance.",
  strength: "Strength 5×5 saved. New workouts use five sets of five on a heavy load.",
  general: "General fitness saved. New workouts use three easier sets of 10–15 reps.",
}

/** The save button with its "Saved per profile" note, then the result line. */
function SaveRow({
  label,
  busy,
  dirty,
  onSave,
  error,
  message,
}: {
  label: string
  busy: boolean
  dirty: boolean
  onSave: () => void
  error: string
  message: string
}) {
  return (
    <>
      <View style={styles.saveRow}>
        <Btn size="sm" icon={Save} disabled={!dirty} busy={busy} onPress={onSave}>
          {busy ? "Saving…" : label}
        </Btn>
        <T size={px(10)} c={mutedFg(0.55)}>
          Saved per profile
        </T>
      </View>
      <NoteReveal kind="error" text={error} gap={BLOCK_GAP} />
      <NoteReveal kind="message" text={message} gap={BLOCK_GAP} />
    </>
  )
}

export function TrainingSplitSettings() {
  const user = useUser()
  const refreshUser = useRefreshUser()
  const logSaved = useLogSaved()
  const saved = normalizeTrainingSplit(user.trainingSplit)
  const [selected, setSelected] = useState<TrainingSplit>(saved)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const dirty = selected !== saved

  async function save() {
    if (!dirty || busy) return
    setBusy(true)
    setMessage("")
    setError("")
    try {
      await apiSend("PATCH", "/api/user/training-split", { trainingSplit: selected })
      await refreshUser()
      void logSaved()
      haptic("success")
      setMessage(`${TRAINING_SPLIT_DEFINITIONS[selected].label} saved. Free-form workouts now start from this rotation.`)
    } catch (caught) {
      haptic("error")
      setError(messageOf(caught, "Could not save training split."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.block}>
      <BlockHeading
        title="Training split"
        description="This controls the focus choices and exercise order when starting a free-form workout."
      />
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="Training split">
        {TRAINING_SPLITS.map((split) => {
          const definition = TRAINING_SPLIT_DEFINITIONS[split]
          return (
            <OptionCard
              key={split}
              selected={selected === split}
              icon={Layers}
              title={definition.label}
              description={definition.description}
              disabled={busy}
              onPress={() => {
                setSelected(split)
                setMessage("")
                setError("")
              }}
            />
          )
        })}
      </View>
      <SaveRow label="Save training split" busy={busy} dirty={dirty} onSave={() => void save()} error={error} message={message} />
    </View>
  )
}

export function TrainingStyleSettings() {
  const user = useUser()
  const refreshUser = useRefreshUser()
  const logSaved = useLogSaved()
  const saved = normalizeTrainingStyle(user.trainingStyle)
  const [selected, setSelected] = useState<TrainingStyle>(saved)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const dirty = selected !== saved

  async function save() {
    if (busy || !dirty) return
    setBusy(true)
    setMessage("")
    setError("")
    try {
      await apiSend("PATCH", "/api/user/training-style", { trainingStyle: selected })
      await refreshUser()
      void logSaved()
      haptic("success")
      setMessage(SAVED_MESSAGES[selected])
    } catch (caught) {
      haptic("error")
      setError(messageOf(caught, "Could not save training style."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.block}>
      <BlockHeading
        title="Training style"
        description="Choose how the workout coach sets volume, effort, and progressive-overload targets for this profile."
      />
      <View style={styles.optionsWide} accessibilityRole="radiogroup" accessibilityLabel="Training style">
        {TRAINING_STYLES.map((style) => {
          const definition = TRAINING_STYLE_DEFINITIONS[style]
          const details = STYLE_DETAILS[style]
          const active = selected === style
          return (
            <OptionCard
              key={style}
              selected={active}
              icon={details.Icon}
              title={definition.label}
              description={definition.description}
              disabled={busy}
              onPress={() => {
                setSelected(style)
                setMessage("")
                setError("")
              }}
              style={styles.styleCard}
            >
              <View style={styles.points}>
                {details.points.map((point) => (
                  <View key={point} style={styles.point}>
                    <View style={[styles.pointDot, { backgroundColor: active ? colors.primary : mutedFg(0.45) }]} />
                    <T size={text.xs} c={colors.mutedForeground} style={styles.pointText}>
                      {point}
                    </T>
                  </View>
                ))}
              </View>
            </OptionCard>
          )
        })}
      </View>
      <View style={styles.caution}>
        <T size={px(10)} c={mutedFg(0.75)} style={{ lineHeight: leading.relaxed(px(10)) }}>
          Classic treats failure as optional, not required. Keep reps controlled and stop a set if pain appears or
          technique breaks down.
        </T>
      </View>
      <SaveRow label="Save training style" busy={busy} dirty={dirty} onSave={() => void save()} error={error} message={message} />
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: BLOCK_GAP },
  options: { gap: sp(2) },
  optionsWide: { gap: sp(2.5) },
  styleCard: { padding: sp(4) },
  points: { marginTop: sp(3), gap: sp(1.5) },
  point: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  pointDot: { width: sp(1), height: sp(1), borderRadius: radius.full },
  pointText: { flex: 1, lineHeight: leading.snug(text.xs) },
  caution: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(AMBER_400, 0.15),
    backgroundColor: alpha(AMBER_400, 0.045),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
  },
  saveRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(2) },
})
