/**
 * The sheet that creates or edits a habit (name, icon, colour) and deletes it
 * after a confirmation. Port of the dialog at the foot of
 * src/components/hub/HabitsPanel.tsx.
 */
import { Trash2 } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { ReduceMotion, useAnimatedStyle, useDerivedValue, withTiming } from "react-native-reanimated"

import { apiSend } from "~/data/query"
import { COLOR_OPTIONS, ICON_MAP, ICON_OPTIONS, type Habit } from "~/features/habits/model"
import { messageOf } from "~/features/profile/data"
import { TW_EASE, TintSwap, ToneLayer } from "~/features/profile/motion"
import { Btn, FieldLabel, Input, NoteReveal, leading, text } from "~/features/profile/ui"
import { alpha, colors, radius, sp, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { Sheet } from "~/ui/Sheet"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"

/** Which habit the sheet edits (null = a new one); `seq` changes on every open so the form starts clean. */
export type HabitFormTarget = { habit: Habit | null; seq: number }

type Props = {
  open: boolean
  target: HabitFormTarget
  onClose: () => void
  onCreated: (habit: Habit) => void
  onUpdated: (habit: Habit) => void
  onDeleted: (id: string) => void
}

export function HabitFormSheet(props: Props) {
  const { open, target, onClose } = props
  return (
    <Sheet open={open} onClose={onClose} title={target.habit ? "Edit habit" : "New habit"}>
      <HabitForm key={target.seq} {...props} />
    </Sheet>
  )
}

function HabitForm({ target, onClose, onCreated, onUpdated, onDeleted }: Props) {
  const editing = target.habit
  const [name, setName] = useState(editing?.name ?? "")
  const [icon, setIcon] = useState(editing?.icon ?? "check")
  const [color, setColor] = useState(editing?.color ?? "#22c55e")
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const trimmed = name.trim()

  async function submit() {
    if (!trimmed || busy) return
    setBusy(true)
    setError("")
    try {
      if (editing) {
        onUpdated(await apiSend<Habit>("PUT", "/api/habits", { id: editing.id, name: trimmed, icon, color }))
      } else {
        onCreated(await apiSend<Habit>("POST", "/api/habits", { name: trimmed, icon, color }))
      }
      haptic("success")
      onClose()
    } catch (caught) {
      haptic("error")
      setError(messageOf(caught, editing ? "Could not save this habit." : "Could not create this habit."))
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!editing || busy) return
    setBusy(true)
    setError("")
    try {
      await apiSend("DELETE", `/api/habits?id=${editing.id}`)
      haptic("success")
      onDeleted(editing.id)
      onClose()
    } catch (caught) {
      haptic("error")
      setError(messageOf(caught, "Could not delete this habit."))
    } finally {
      setBusy(false)
    }
  }

  // The confirmation and the form give way to each other in place.
  const confirming = deleteConfirm && editing != null
  return (
    <Swap swapKey={confirming}>
      {confirming ? (
      <View style={styles.stack}>
        <T size={text.sm} c={colors.mutedForeground} style={{ lineHeight: leading.relaxed(text.sm) }}>
          Delete{" "}
          <T size={text.sm} w="medium" style={{ lineHeight: leading.relaxed(text.sm) }}>
            &ldquo;{name}&rdquo;
          </T>
          ? This cannot be undone.
        </T>
        <NoteReveal kind="error" text={error} gap={STACK_GAP} />
        <View style={styles.confirmRow}>
          <Btn variant="outline" onPress={() => setDeleteConfirm(false)} disabled={busy} style={styles.grow}>
            Cancel
          </Btn>
          <Btn variant="destructive" icon={Trash2} onPress={() => void confirmDelete()} busy={busy} style={styles.grow}>
            Delete
          </Btn>
        </View>
      </View>
      ) : (
      <View style={styles.stack}>
      <Input
        placeholder="Habit name"
        value={name}
        onChangeText={setName}
        onSubmitEditing={() => void submit()}
        returnKeyType="done"
        autoFocus={!editing}
        maxLength={80}
        accessibilityLabel="Habit name"
      />

      <View style={styles.group}>
        <FieldLabel>Icon</FieldLabel>
        <View style={styles.icons} accessibilityRole="radiogroup" accessibilityLabel="Icon">
          {ICON_OPTIONS.map((key) => {
            const Icon = ICON_MAP[key]
            const selected = icon === key
            return (
              <Press
                key={key}
                onPress={() => setIcon(key)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={`Icon ${key}`}
                hitSlop={2}
                style={styles.iconChoice}
              >
                {/* Chosen: the card takes the selected tone and the glyph the habit colour (`.ui-press`, 180ms). */}
                <ToneLayer on={selected} off={ICON_IDLE} onTone={ICON_SELECTED} radius={radius.xl} />
                <TintSwap
                  on={selected}
                  duration={180}
                  style={styles.iconGlyph}
                  render={(active) => <Icon size={sp(3.5)} color={active ? color : colors.foreground} strokeWidth={2} />}
                />
              </Press>
            )
          })}
        </View>
      </View>

      <View style={styles.group}>
        <FieldLabel>Color</FieldLabel>
        <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Color">
          {COLOR_OPTIONS.map((option) => {
            const selected = color === option
            return (
              <Press
                key={option}
                onPress={() => setColor(option)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={`Color ${option}`}
                hitSlop={7}
                style={styles.swatchTarget}
              >
                <Swatch color={option} selected={selected} />
              </Press>
            )
          })}
        </View>
      </View>

      <NoteReveal kind="error" text={error} gap={STACK_GAP} />

      <Btn onPress={() => void submit()} disabled={!trimmed} busy={busy}>
        {editing ? "Save changes" : "Create habit"}
      </Btn>

      {editing ? (
        <Btn variant="destructive" icon={Trash2} onPress={() => setDeleteConfirm(true)} disabled={busy}>
          Delete habit
        </Btn>
      ) : null}
      </View>
      )}
    </Swap>
  )
}

/** A colour choice: the chosen one grows a little and takes a ring (`scale-110 ring-2`, 150ms). */
function Swatch({ color, selected }: { color: string; selected: boolean }) {
  const p = useDerivedValue(
    () => withTiming(selected ? 1 : 0, { duration: 150, easing: TW_EASE, reduceMotion: ReduceMotion.System }),
    [selected],
  )
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: 1 + p.value * 0.1 }] }))
  const ring = useAnimatedStyle(() => ({ opacity: p.value }))
  return (
    <Animated.View style={[styles.swatch, { backgroundColor: color }, grow]}>
      <Animated.View pointerEvents="none" style={[styles.swatchRing, ring]} />
    </Animated.View>
  )
}

const STACK_GAP = sp(4)
const ICON_IDLE = { borderColor: white(0.1), backgroundColor: white(0.025) }
const ICON_SELECTED = { borderColor: alpha(colors.primary, 0.35), backgroundColor: alpha(colors.primary, 0.07) }

const styles = StyleSheet.create({
  group: { gap: sp(2) },
  icons: { flexDirection: "row", flexWrap: "wrap", gap: sp(1.5) },
  // The Sheet lays its content out with this gap; the swap keeps it.
  stack: { gap: STACK_GAP },
  iconChoice: {
    width: sp(10),
    height: sp(10),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  iconGlyph: { flex: 1, alignItems: "center", justifyContent: "center" },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
  swatchTarget: { width: sp(7), height: sp(7) },
  swatch: { flex: 1, borderRadius: radius.lg },
  // `ring-2 ring-white/40`: a 2pt ring just outside the swatch.
  swatchRing: { position: "absolute", left: -2, top: -2, right: -2, bottom: -2, borderRadius: radius.lg + 2, borderWidth: 2, borderColor: white(0.4) },
  confirmRow: { flexDirection: "row", gap: sp(2) },
  grow: { flex: 1 },
})
