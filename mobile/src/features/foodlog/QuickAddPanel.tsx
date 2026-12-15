/**
 * Quick add: calories, a description and optional macros typed by hand, added
 * to the meal or kept in the library; also the form that edits one logged
 * food. The calories are the card's headline, in the food area's colour, and
 * each macro is labelled in the hub's colour for it. Port of
 * `ManualEntryPanel` in LogFoodDialog.tsx.
 */
import { Camera, Check, Plus, Save } from "lucide-react-native"
import { useEffect, useRef, type ComponentRef } from "react"
import { ScrollView, StyleSheet, TextInput, View } from "react-native"

import { FOOD_COLOR, MACRO_COLOR, Tx, blockCardStyle } from "~/features/hub/areas/food/parts"
import { FOOD_PRIMARY, FieldLabel, GUTTER, LabeledInput, LinkCard, cleanDecimal } from "~/features/foodlog/parts"
import type { LogFoodState } from "~/features/foodlog/useLogFood"
import { Reveal, useHeld } from "~/features/profile/motion"
import { colors, mutedFg, px, sp, ui } from "~/theme"
import { Button } from "~/ui/Button"
import { T, fontFamily } from "~/ui/Text"

export function QuickAddPanel({
  state,
  accent = FOOD_PRIMARY,
  active,
  onOpenPhoto,
  onAdded,
}: {
  state: LogFoodState
  /** The block the food goes into: the add button, a field being typed in. */
  accent?: string
  /** Photo estimation only ever fills this form, so its entry lives here. */
  onOpenPhoto: () => void
  /** What was typed went into the meal. */
  onAdded: () => void
  /**
   * It is the page in view. The calories field takes the focus each time it
   * comes into view (the web focuses it as the tab opens); a page waiting off
   * to the side must not, or it would pull the keyboard up from another page.
   */
  active: boolean
}) {
  const caloriesRef = useRef<ComponentRef<typeof TextInput>>(null)
  useEffect(() => {
    if (!active) return
    // Once the page has settled into view.
    const timer = setTimeout(() => caloriesRef.current?.focus(), 120)
    return () => clearTimeout(timer)
  }, [active])
  const editing = state.editingEntry != null
  const disabled = (state.vacationBlocksLog && !editing) || state.vacationBlocksEditingEntry
  // Held so a cleared error folds away with its words still on it.
  const saveError = useHeld(state.quickSaveError)
  const postError = useHeld(state.postMealError)

  async function submit() {
    if (await state.handleSubmit()) onAdded()
  }

  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {!editing ? (
        <LinkCard
          icon={Camera}
          title="Estimate from a photo"
          caption="Fills the fields below for you"
          accent={null}
          disabled={state.vacationBlocksLog}
          onPress={onOpenPhoto}
          accessibilityLabel="Estimate from a photo. Fills the fields below for you"
        />
      ) : null}

      <View style={[blockCardStyle(FOOD_COLOR, true), styles.caloriesCard]}>
        <Tx size={px(10)} w="semibold" c={FOOD_COLOR} style={styles.caloriesTitle}>
          CALORIES
        </Tx>
        <TextInput
          value={state.calories}
          onChangeText={(text) => state.setCalories(text.replace(/[^0-9]/g, "").slice(0, 5))}
          keyboardType="number-pad"
          keyboardAppearance="dark"
          placeholder="0"
          placeholderTextColor={mutedFg(0.6)}
          selectionColor={FOOD_PRIMARY}
          editable={!disabled}
          ref={caloriesRef}
          maxFontSizeMultiplier={1.25}
          accessibilityLabel="Calories"
          style={styles.calories}
        />
      </View>

      <LabeledInput
        label="Food description"
        value={state.description}
        onChangeText={state.setDescription}
        placeholder="What did you eat?"
        accent={accent}
        editable={!disabled}
        returnKeyType="done"
      />

      <View>
        <FieldLabel label="Macros" note="Optional" />
        <View style={styles.macros}>
          {(
            [
              ["Protein", state.protein, state.setProtein],
              ["Carbs", state.carbs, state.setCarbs],
              ["Fat", state.fat, state.setFat],
            ] as const
          ).map(([label, value, setValue]) => (
            <LabeledInput
              key={label}
              label={label}
              labelColor={label === "Protein" ? MACRO_COLOR.protein : label === "Carbs" ? MACRO_COLOR.carbs : MACRO_COLOR.fat}
              suffix="g"
              value={value}
              onChangeText={(text) => setValue(cleanDecimal(text))}
              placeholder="0"
              keyboardType="decimal-pad"
              accent={accent}
              editable={!disabled}
              style={styles.fill}
            />
          ))}
        </View>
      </View>

      {!editing ? (
        <View style={styles.actions}>
          <T size={px(11)} c={mutedFg(0.6)} style={styles.hint}>
            Add to meal logs this once. Save food keeps it with your saved foods.
          </T>
          <View style={styles.buttons}>
            <Button
              variant="outline"
              size="lg"
              icon={state.quickFoodSaved ? Check : Save}
              disabled={state.quickSaveBusy || state.quickFoodSaved}
              onPress={() => void state.handleSaveCurrentAsFrequent()}
            >
              {state.quickSaveBusy ? "Saving…" : state.quickFoodSaved ? "Saved" : "Save food"}
            </Button>
            <Button color={accent} size="lg" icon={Plus} disabled={disabled} onPress={() => void submit()} style={styles.fill}>
              Add to meal
            </Button>
          </View>
          <Reveal open={!!state.quickSaveError} gap={ACTIONS_GAP}>
            <T v="xs" c={colors.destructive} accessibilityRole="alert">
              {saveError}
            </T>
          </Reveal>
        </View>
      ) : (
        <Reveal open={!!state.postMealError} gap={CONTENT_GAP}>
          <T v="xs" c={colors.destructive} accessibilityRole="alert">
            {postError}
          </T>
        </Reveal>
      )}
    </ScrollView>
  )
}

const CONTENT_GAP = sp(4)
const ACTIONS_GAP = sp(2)

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingHorizontal: GUTTER, paddingVertical: sp(4), gap: CONTENT_GAP },

  caloriesCard: { padding: sp(4) },
  caloriesTitle: { letterSpacing: px(10) * 0.14 },
  calories: {
    height: sp(16),
    padding: 0,
    textAlign: "center",
    color: colors.foreground,
    fontFamily: fontFamily.semibold,
    fontSize: ui(40),
    fontVariant: ["tabular-nums"],
    outlineWidth: 0,
  },

  macros: { flexDirection: "row", gap: sp(2), marginTop: sp(2.5) },
  actions: { gap: ACTIONS_GAP },
  hint: { lineHeight: px(11) * 1.625 },
  buttons: { flexDirection: "row", gap: sp(2) },
})
