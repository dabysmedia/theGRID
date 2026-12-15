/**
 * Editing a saved food: its name, numbers and category, or deleting it from
 * the library. Port of `SavedFoodEditor` in LogFoodDialog.tsx.
 */
import { ChevronLeft, Trash2 } from "lucide-react-native"
import { ScrollView, StyleSheet, View } from "react-native"

import { SAVED_FOOD_CATEGORIES } from "@/lib/calories/saved-food-category"

import { Tx } from "~/features/hub/areas/food/parts"
import { FOOD_PRIMARY, GUTTER, LabeledInput, PillLink, SurfaceCard, cleanDecimal } from "~/features/foodlog/parts"
import type { LogFoodState } from "~/features/foodlog/useLogFood"
import { Reveal, TintSwap, ToneLayer, useHeld } from "~/features/profile/motion"
import { alpha, colors, px, radius, sp, white } from "~/theme"
import { Button } from "~/ui/Button"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"

export function SavedFoodEditor({ state }: { state: LogFoodState }) {
  const food = state.savedMeals.find((meal) => meal.id === state.editingSavedMealId)
  const numbers = [
    ["Calories", state.editSavedCal, state.setEditSavedCal],
    ["Protein (g)", state.editSavedProtein, state.setEditSavedProtein],
    ["Carbs (g)", state.editSavedCarbs, state.setEditSavedCarbs],
    ["Fat (g)", state.editSavedFat, state.setEditSavedFat],
  ] as const
  const busy = state.savingSavedMealEdit || state.pendingSavedDeleteBusy
  const error = useHeld(state.editSavedError)

  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <PillLink icon={ChevronLeft} label="Back to foods" onPress={state.cancelEditSavedMeal} />

      <SurfaceCard style={styles.intro}>
        <T v="sm" w="medium">
          Your food, your numbers
        </T>
        <T v="xs" c={colors.mutedForeground} style={styles.introBody}>
          Nutrition per {food ? `${food.servingAmount} ${food.servingUnit}` : "serving"}. Changes apply to future
          additions; your logged meals stay as they are.
        </T>
      </SurfaceCard>

      <View style={styles.fields}>
        <LabeledInput label="Name" value={state.editSavedName} onChangeText={state.setEditSavedName} />
        {[numbers.slice(0, 2), numbers.slice(2)].map((pair, index) => (
          <View key={index} style={styles.pair}>
            {pair.map(([label, value, setValue]) => (
              <LabeledInput
                key={label}
                label={label}
                value={value}
                onChangeText={(text) => setValue(cleanDecimal(text))}
                keyboardType="decimal-pad"
                style={styles.fill}
              />
            ))}
          </View>
        ))}
      </View>

      <View>
        <T v="xs" w="medium" c={colors.mutedForeground}>
          Category
        </T>
        <View style={styles.categories}>
          {SAVED_FOOD_CATEGORIES.map((category) => {
            const active = state.editSavedCategory === category.id
            return (
              <Press
                key={category.id}
                onPress={() => state.setEditSavedCategory(category.id)}
                accessibilityState={{ selected: active }}
                style={styles.category}
              >
                {/* `.ui-press`: the chosen chip's tint fades over (180ms). */}
                <ToneLayer on={active} off={CATEGORY_IDLE} onTone={CATEGORY_ACTIVE} radius={radius.full} />
                <TintSwap
                  on={active}
                  duration={180}
                  render={(selected) => (
                    <Tx size={px(11)} w="medium" c={selected ? FOOD_PRIMARY : colors.mutedForeground}>
                      {category.label}
                    </Tx>
                  )}
                />
              </Press>
            )
          })}
        </View>
      </View>

      <Reveal open={!!state.editSavedError} gap={CONTENT_GAP}>
        <T v="sm" c={colors.destructive} accessibilityRole="alert">
          {error}
        </T>
      </Reveal>

      <Button
        color={FOOD_PRIMARY}
        size="lg"
        loading={state.savingSavedMealEdit}
        disabled={busy}
        onPress={() => void state.handleUpdateSavedMeal()}
      >
        {state.savingSavedMealEdit ? "Saving…" : "Save food"}
      </Button>

      {/* The delete link gives way to its confirmation in place. */}
      <Swap swapKey={state.pendingSavedDelete != null}>
        {state.pendingSavedDelete ? (
          <View style={styles.confirm}>
            <T v="sm">
              Delete “{state.pendingSavedDelete.name}” from your saved foods? Previously logged meals will remain.
            </T>
            <View style={styles.pair}>
              <Button
                variant="outline"
                disabled={state.pendingSavedDeleteBusy}
                onPress={() => state.setPendingSavedDelete(null)}
                style={styles.fill}
              >
                Keep food
              </Button>
              <Button
                color={colors.destructive}
                loading={state.pendingSavedDeleteBusy}
                onPress={() => void state.executePendingSavedDelete()}
                style={styles.fill}
              >
                {state.pendingSavedDeleteBusy ? "Deleting…" : "Delete food"}
              </Button>
            </View>
          </View>
        ) : (
          <Press
            onPress={() => {
              if (food) state.requestDeleteSavedMeal(food.id, food.name)
            }}
            disabled={state.savingSavedMealEdit}
            pressedOpacity={0.6}
            style={styles.delete}
          >
            <Trash2 size={sp(4)} color={colors.destructive} strokeWidth={2} />
            <T v="sm" w="medium" c={colors.destructive}>
              Delete saved food
            </T>
          </Press>
        )}
      </Swap>
    </ScrollView>
  )
}

const CONTENT_GAP = sp(5)
const CATEGORY_ACTIVE = { borderColor: alpha(FOOD_PRIMARY, 0.3), backgroundColor: alpha(FOOD_PRIMARY, 0.1) }
const CATEGORY_IDLE = { borderColor: white(0.15), backgroundColor: white(0.03) }

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingHorizontal: GUTTER, paddingVertical: sp(4), gap: CONTENT_GAP },
  intro: { padding: sp(4) },
  introBody: { marginTop: sp(1), lineHeight: sp(3) * 1.625 },
  fields: { gap: sp(4) },
  pair: { flexDirection: "row", gap: sp(4) },

  categories: { flexDirection: "row", flexWrap: "wrap", gap: sp(1.5), marginTop: sp(2) },
  category: {
    height: sp(8),
    justifyContent: "center",
    borderRadius: radius.full,
    // The visible border is the ToneLayer's, drawn over this one.
    borderWidth: 1,
    borderColor: "transparent",
    paddingHorizontal: sp(2.5),
  },

  confirm: {
    gap: sp(3),
    padding: sp(4),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(colors.destructive, 0.25),
    backgroundColor: alpha(colors.destructive, 0.05),
  },
  delete: {
    height: sp(11),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: radius.xl,
  },
})
