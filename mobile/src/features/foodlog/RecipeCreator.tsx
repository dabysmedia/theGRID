/**
 * Building a recipe: a name, an optional picture and the ingredients gathered
 * from search, saved to the library to be logged in one tap. Port of
 * `RecipeCreator` in LogFoodDialog.tsx; the picture comes from the photo library.
 */
import { Image } from "expo-image"
import * as ImagePicker from "expo-image-picker"
import { ChevronLeft, ImagePlus, Plus, Save } from "lucide-react-native"
import { ScrollView, StyleSheet, View } from "react-native"
import Animated, { LayoutAnimationConfig } from "react-native-reanimated"

import { draftMealItemTotals } from "@/lib/calories/log-food"

import { resolveFoodImage } from "~/features/hub/areas/food/foodLog"
import { Tx } from "~/features/hub/areas/food/parts"
import { FOOD_PRIMARY, GUTTER, LabeledInput, PillLink, SurfaceCard } from "~/features/foodlog/parts"
import type { LogFoodState } from "~/features/foodlog/useLogFood"
import { Reveal, useHeld } from "~/features/profile/motion"
import { colors, fg, mutedFg, px, radius, sp, white } from "~/theme"
import { Button } from "~/ui/Button"
import { absoluteFill } from "~/ui/layout"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"
import { enter, exit } from "~/ui/motion"

const UPLOADABLE = new Set(["image/jpeg", "image/png", "image/webp"])
const CONTENT_GAP = sp(4)

export function RecipeCreator({
  state,
  onBack,
  onAddIngredients,
  onSaved,
}: {
  state: LogFoodState
  onBack: () => void
  onAddIngredients: () => void
  onSaved: () => void
}) {
  const picture = resolveFoodImage(state.recipeImageUrl)
  const count = state.draftMealItems.length
  const error = useHeld(state.recipeError)

  async function pickPicture() {
    if (state.recipeImageUploading) return
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 })
      const asset = result.canceled ? null : result.assets[0]
      if (!asset) return
      // The server takes JPEG, PNG or WebP; anything else the library hands over is sent as JPEG.
      const type = asset.mimeType && UPLOADABLE.has(asset.mimeType) ? asset.mimeType : "image/jpeg"
      await state.handleRecipeImage({ uri: asset.uri, name: asset.fileName ?? `recipe.${type.split("/")[1]}`, type })
    } catch {
      // The picker could not open (no photo access): nothing changes.
    }
  }

  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <PillLink icon={ChevronLeft} label="Back to library" size="xs" onPress={onBack} />

      <View>
        <T v="xs" w="medium" c={colors.mutedForeground}>
          New recipe
        </T>
        <T v="lg" w="semibold" accessibilityRole="header" style={styles.title}>
          Build it once, log it in a tap
        </T>
      </View>

      <LabeledInput
        label="Recipe name"
        value={state.recipeName}
        onChangeText={state.setRecipeName}
        placeholder="Chicken rice bowl"
        autoFocus={count === 0}
        returnKeyType="done"
      />

      <Press
        onPress={() => void pickPicture()}
        disabled={state.recipeImageUploading}
        pressedScale={0.99}
        accessibilityLabel={picture ? "Change picture" : "Add a recipe picture"}
        style={styles.picture}
      >
        {/* The empty prompt gives way to the picture with a cross-fade. */}
        <LayoutAnimationConfig skipEntering>
          <Animated.View key={picture ? "picture" : "empty"} entering={enter.fade} exiting={exit.fade} style={styles.pictureFace}>
            {picture ? (
              <>
                <Image source={{ uri: picture }} contentFit="cover" transition={160} accessible={false} style={styles.pictureImage} />
                <View style={styles.pictureBadge}>
                  <Tx size={px(10)} w="semibold" c={colors.white}>
                    Change picture
                  </Tx>
                </View>
              </>
            ) : (
              <>
                <ImagePlus size={sp(6)} color={mutedFg(0.6)} strokeWidth={2} />
                <T v="xs" w="semibold" style={styles.pictureTitle}>
                  Add a recipe picture
                </T>
                <T v="xs" c={colors.mutedForeground} style={styles.pictureHint}>
                  JPEG, PNG or WebP · 6 MB max
                </T>
              </>
            )}
          </Animated.View>
        </LayoutAnimationConfig>
      </Press>

      <SurfaceCard style={styles.ingredients}>
        <View style={styles.ingredientsHead}>
          <T v="xs" w="medium" c={colors.mutedForeground}>
            Ingredients
          </T>
          <Tx size={px(11)} c={mutedFg(0.6)} tabular>
            {state.draftTotals.calories.toLocaleString()} cal
          </Tx>
        </View>
        {count === 0 ? (
          <Tx size={px(11)} c={mutedFg(0.55)} style={styles.ingredientsEmpty}>
            No ingredients yet — search for the foods that make up this recipe.
          </Tx>
        ) : (
          <View style={styles.ingredientList}>
            {state.draftMealItems.map((item) => (
              <View key={item.id} style={styles.ingredient}>
                <Tx size={px(12)} c={fg(0.85)} numberOfLines={1} style={styles.fill}>
                  {item.description || "Ingredient"}
                  {item.quantity !== 1 ? (
                    <Tx size={px(12)} c={mutedFg(0.5)}>
                      {" "}
                      ×{item.quantity}
                    </Tx>
                  ) : null}
                </Tx>
                <Tx size={px(12)} c={mutedFg(0.6)} tabular>
                  {draftMealItemTotals(item).calories.toLocaleString()}
                </Tx>
              </View>
            ))}
          </View>
        )}
        <Press onPress={onAddIngredients} feedback="light" style={styles.addIngredient}>
          <Plus size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2} />
          <T v="xs" w="medium" c={colors.mutedForeground}>
            {count === 0 ? "Add ingredients" : "Add another ingredient"}
          </T>
        </Press>
      </SurfaceCard>

      <Reveal open={!!state.recipeError} gap={CONTENT_GAP}>
        <T v="xs" c={colors.destructive} accessibilityRole="alert">
          {error}
        </T>
      </Reveal>

      <Button
        color={FOOD_PRIMARY}
        size="lg"
        icon={state.recipeImageUploading || state.recipeSaving ? undefined : Save}
        loading={state.recipeSaving}
        disabled={state.recipeImageUploading}
        onPress={() => {
          void state.handleSaveRecipe().then((saved) => {
            if (saved) onSaved()
          })
        }}
      >
        {state.recipeImageUploading ? "Uploading picture…" : state.recipeSaving ? "Saving recipe…" : "Save recipe"}
      </Button>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingHorizontal: GUTTER, paddingVertical: sp(4), gap: CONTENT_GAP },
  title: { marginTop: sp(1) },

  picture: {
    aspectRatio: 16 / 9,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radius.xl,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.15),
    backgroundColor: white(0.025),
  },
  pictureFace: { ...absoluteFill, alignItems: "center", justifyContent: "center" },
  pictureImage: { ...absoluteFill },
  pictureBadge: {
    borderRadius: radius.full,
    backgroundColor: "rgba(0, 0, 0, 0.65)",
    paddingHorizontal: sp(3),
    paddingVertical: sp(1.5),
  },
  pictureTitle: { marginTop: sp(2) },
  pictureHint: { marginTop: sp(1) },

  ingredients: { paddingHorizontal: sp(4), paddingVertical: sp(3.5) },
  ingredientsHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(3) },
  ingredientsEmpty: { marginTop: sp(2), lineHeight: px(11) * 1.625 },
  ingredientList: { marginTop: sp(2), gap: sp(1.5) },
  ingredient: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(3) },
  addIngredient: {
    height: sp(10),
    marginTop: sp(3),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.15),
    backgroundColor: white(0.03),
  },
})
