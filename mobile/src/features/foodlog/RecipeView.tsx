/**
 * A recipe's details: what is in it and how much, changed right here before
 * it goes into the meal. Tapping a recipe on Search opens it (its + adds it
 * whole, as one food); a recipe already in the meal opens it too, to change.
 *
 * - The picture and name in the block's card, with Save to recipe / Reset
 *   once something changed, and Delete for a saved recipe.
 * - How many of the recipe (½, 1, 1½, 2 or any amount), and what that comes to.
 * - Every ingredient with its own amount (− / + or typed) and a remove, and
 *   Add ingredient, which goes back to Search with every add landing here
 *   until Back to recipe (see the pick bar at the bottom of this file).
 *
 * The state lives in useRecipeSheet, which the log-food screen owns, so the
 * view can be slid away to pick an ingredient and come back as it was.
 */
import { Image } from "expo-image"
import { BookOpen, Check, Minus, Plus, RotateCcw, Save, Trash2, X, type LucideIcon } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from "react-native"
import Animated, { LayoutAnimationConfig } from "react-native-reanimated"

import type { DraftMealItem, Recipe } from "@/lib/calories/log-food"
import { measurementUnitLabel, portionStep } from "@/lib/calories/measurements"
import {
  draftIngredientOfRow,
  ingredientTotals,
  ingredientsOfDraft,
  sameIngredients,
  scaleIngredient,
  withIngredientAmount,
  type DraftIngredient,
} from "@/lib/calories/recipe-draft"

import { resolveFoodImage } from "~/features/hub/areas/food/foodLog"
import { MACRO_COLOR, MacroPill, RED, ROUND, Tx, blockCardStyle } from "~/features/hub/areas/food/parts"
import { FatSecretAttribution } from "~/features/foodlog/FatSecretAttribution"
import { FOOD_PRIMARY, FoodArtwork, GUTTER, ShelfCard, SurfaceCard, cleanDecimal, controlStyle } from "~/features/foodlog/parts"
import { PortionMacros } from "~/features/foodlog/PortionView"
import { Reveal, useHeld, useTween } from "~/features/profile/motion"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, ui, white } from "~/theme"
import { Button } from "~/ui/Button"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"
import { enter, exit, layout } from "~/ui/motion"

/** Parts of the recipe offered as one tap. */
const MULTIPLES = [
  { value: 0.5, label: "½" },
  { value: 1, label: "1" },
  { value: 1.5, label: "1½" },
  { value: 2, label: "2" },
] as const

const round4 = (value: number) => Math.round(value * 10000) / 10000

/** Where the open recipe came from: the saved recipes, or the meal being built. */
export type RecipeSource = { kind: "recipe"; recipe: Recipe } | { kind: "draft"; item: DraftMealItem }

type Sheet = {
  source: RecipeSource
  name: string
  imageUrl: string | null
  /** The saved recipe behind it, when there is one: Save to recipe writes to it. */
  recipeId: string | null
  /** As it opened: Reset goes back to this. */
  initial: DraftIngredient[]
  /** For one recipe; `amount` is how many. */
  ingredients: DraftIngredient[]
  amount: string
  /** Rows keep their keys while others are added and removed. */
  keys: number[]
}

let nextKey = 1
const keysFor = (count: number) => Array.from({ length: count }, () => nextKey++)

export type RecipeSheetState = ReturnType<typeof useRecipeSheet>

export function useRecipeSheet(recipes: Recipe[]) {
  const [sheet, setSheet] = useState<Sheet | null>(null)
  /** Search is open to pick an ingredient for this recipe. */
  const [picking, setPicking] = useState(false)
  /** The last food picked into the recipe, for the pick bar's "added" line. */
  const [picked, setPicked] = useState<{ name: string; id: number } | null>(null)

  function open(source: RecipeSource) {
    if (source.kind === "recipe") {
      const ingredients = source.recipe.ingredients.map(draftIngredientOfRow)
      setSheet({
        source,
        name: source.recipe.name,
        imageUrl: source.recipe.imageUrl,
        recipeId: source.recipe.id,
        initial: ingredients,
        ingredients,
        amount: "1",
        keys: keysFor(ingredients.length),
      })
    } else {
      // A meal item holds its ingredients at the amount it was added at: shown per one recipe here.
      const item = source.item
      const basis = item.portionAmount && item.portionAmount > 0 ? item.portionAmount : 1
      const ingredients = (item.ingredients ?? []).map((ingredient) => scaleIngredient(ingredient, 1 / basis))
      setSheet({
        source,
        name: item.description || "Recipe",
        imageUrl: item.imageUrl ?? null,
        recipeId: item.recipeId ?? null,
        initial: ingredients,
        ingredients,
        amount: String(round4(basis * (item.quantity > 0 ? item.quantity : 1))),
        keys: keysFor(ingredients.length),
      })
    }
    setPicking(false)
  }

  function close() {
    setSheet(null)
    setPicking(false)
  }

  const update = useCallback((change: (current: Sheet) => Sheet) => {
    setSheet((current) => (current ? change(current) : current))
  }, [])

  /** A food picked on Search while picking: it joins the recipe (a recipe brings all of its own). */
  const addFrom = useCallback(
    (item: DraftMealItem) => {
      const added = ingredientsOfDraft(item)
      update((current) => ({
        ...current,
        ingredients: [...current.ingredients, ...added],
        keys: [...current.keys, ...keysFor(added.length)],
      }))
      setPicked({ name: item.description || "Ingredient", id: Date.now() })
    },
    [update],
  )

  return {
    sheet,
    /** The saved recipe behind the open one, as it is now (it may load, or be saved, after opening). */
    recipe: sheet?.recipeId ? (recipes.find((recipe) => recipe.id === sheet.recipeId) ?? null) : null,
    picking,
    picked,
    open,
    close,
    startPicking: () => setPicking(true),
    stopPicking: () => setPicking(false),
    addFrom,
    setAmount: (amount: string) => update((current) => ({ ...current, amount })),
    setIngredientAmount: (index: number, amount: number) =>
      update((current) => ({
        ...current,
        ingredients: current.ingredients.map((item, at) => (at === index ? withIngredientAmount(item, amount) : item)),
      })),
    removeIngredient: (index: number) =>
      update((current) => ({
        ...current,
        ingredients: current.ingredients.filter((_, at) => at !== index),
        keys: current.keys.filter((_, at) => at !== index),
      })),
    reset: () =>
      update((current) => ({ ...current, ingredients: current.initial, keys: keysFor(current.initial.length) })),
    /** The recipe was saved with these ingredients: they are the recipe now. */
    markSaved: (recipe: Recipe) =>
      update((current) => ({
        ...current,
        source: current.source.kind === "recipe" ? { kind: "recipe", recipe } : current.source,
        initial: current.source.kind === "recipe" ? recipe.ingredients.map(draftIngredientOfRow) : current.initial,
      })),
  }
}

export function RecipeView({
  recipeSheet,
  slotLabel,
  accent,
  onConfirm,
  onSaveRecipe,
  onDeleteRecipe,
}: {
  recipeSheet: RecipeSheetState
  slotLabel: string
  /** The block the recipe goes into. */
  accent: string
  /** Add to the meal (a saved recipe) or update it (one already in the meal). */
  onConfirm: (ingredients: DraftIngredient[], quantity: number) => void
  onSaveRecipe: (recipe: Recipe, ingredients: DraftIngredient[]) => Promise<Recipe | null>
  onDeleteRecipe: (recipe: Recipe) => Promise<boolean>
}) {
  const { sheet, recipe } = recipeSheet
  const [busy, setBusy] = useState<"save" | "delete" | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const heldError = useHeld(error)

  // A recipe opened again starts without the last one's question or error.
  const sheetName = sheet?.name
  useEffect(() => {
    setConfirmDelete(false)
    setError(null)
  }, [sheetName])

  const ingredients = sheet?.ingredients ?? []
  const totals = ingredientTotals(ingredients)
  const multiplier = Number(sheet?.amount)
  const validAmount = Number.isFinite(multiplier) && multiplier > 0
  const shownTotal = Math.round(useTween(validAmount ? totals.calories * multiplier : 0, 300))
  if (!sheet) return null

  const inMeal = sheet.source.kind === "draft"
  const changedFromRecipe = recipe != null && !sameIngredients(recipe.ingredients.map(draftIngredientOfRow), ingredients)
  const changed = !sameIngredients(sheet.initial, ingredients)
  const scaled = (value: number | null) => (value == null || !validAmount ? null : Math.round(value * multiplier * 10) / 10)
  const picture = resolveFoodImage(sheet.imageUrl)
  const fromFatSecret = ingredients.some((item) => item.fatsecret)
  const step = portionStep("serving")

  async function save() {
    if (!recipe || busy) return
    setBusy("save")
    setError(null)
    const saved = await onSaveRecipe(recipe, ingredients)
    setBusy(null)
    if (saved) recipeSheet.markSaved(saved)
    else setError("The recipe could not be saved. Check your connection and try again.")
  }

  async function remove() {
    if (!recipe || busy) return
    if (!confirmDelete) {
      haptic("warning")
      setConfirmDelete(true)
      return
    }
    setBusy("delete")
    setError(null)
    const ok = await onDeleteRecipe(recipe)
    setBusy(null)
    if (ok) recipeSheet.close()
    else setError("The recipe could not be deleted. Try again.")
  }

  return (
    <View style={styles.fill}>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* The recipe, in the block's card: its picture across the top when it has one. */}
        <View style={[blockCardStyle(accent, true), styles.hero]}>
          {picture ? (
            <View style={styles.cover}>
              <Image source={{ uri: picture }} contentFit="cover" transition={160} accessible={false} style={styles.coverImage} />
              <View style={styles.coverShade} pointerEvents="none" />
            </View>
          ) : null}
          <View style={styles.heroBody}>
            <View style={styles.head}>
              {picture ? null : <FoodArtwork src={null} label={sheet.name} recipe />}
              <View style={styles.headText}>
                <View style={styles.kicker}>
                  <BookOpen size={sp(3)} color={alpha(accent, 0.9)} strokeWidth={2} />
                  <Tx size={px(10)} w="semibold" c={alpha(accent, 0.9)} style={styles.kickerText}>
                    {inMeal ? `RECIPE · IN ${slotLabel.toUpperCase()}` : "RECIPE"}
                  </Tx>
                </View>
                <T v="lg" w="semibold" accessibilityRole="header" style={styles.name}>
                  {sheet.name}
                </T>
                <Tx size={px(11)} c={mutedFg(0.65)} style={styles.subtitle} tabular>
                  {ingredients.length} ingredient{ingredients.length === 1 ? "" : "s"} · {totals.calories.toLocaleString()} cal per recipe
                </Tx>
              </View>
            </View>
            {(changed || changedFromRecipe || (recipe && !inMeal)) ? (
              <View style={styles.actions}>
                {recipe && changedFromRecipe ? (
                  <Action icon={Save} label="Save to recipe" busy={busy === "save"} onPress={() => void save()} lit />
                ) : null}
                {changed ? <Action icon={RotateCcw} label="Reset" onPress={recipeSheet.reset} /> : null}
                {recipe && !inMeal ? (
                  <Action
                    icon={Trash2}
                    label={confirmDelete ? "Tap again to delete" : "Delete"}
                    busy={busy === "delete"}
                    danger={confirmDelete}
                    onPress={() => void remove()}
                  />
                ) : null}
              </View>
            ) : null}
            <Reveal open={error != null} gap={sp(2)}>
              <Tx size={px(11)} c={colors.destructive} accessibilityRole="alert">
                {heldError}
              </Tx>
            </Reveal>
          </View>
        </View>

        {/* How much of it. */}
        <SurfaceCard style={styles.amountCard}>
          <View style={styles.amountHead}>
            <Tx size={px(10)} w="semibold" c={mutedFg(0.6)} style={styles.label}>
              HOW MUCH
            </Tx>
            <Tx size={px(10)} c={mutedFg(0.5)}>
              1 = the whole recipe
            </Tx>
          </View>
          <View style={styles.stepper}>
            <Press
              onPress={() => recipeSheet.setAmount(String(Math.max(step, round4((validAmount ? multiplier : 1) - step))))}
              disabled={!validAmount || multiplier <= step}
              accessibilityLabel="Less of the recipe"
              pressedScale={0.92}
              style={[styles.step, controlStyle()]}
            >
              <Minus size={sp(5)} color={colors.foreground} strokeWidth={2} />
            </Press>
            <View style={styles.amountBox}>
              <TextInput
                value={sheet.amount}
                onChangeText={(text) => recipeSheet.setAmount(cleanDecimal(text))}
                keyboardType="decimal-pad"
                returnKeyType="done"
                selectTextOnFocus
                keyboardAppearance="dark"
                selectionColor={FOOD_PRIMARY}
                maxFontSizeMultiplier={1.25}
                accessibilityLabel="How many of the recipe"
                style={styles.amount}
              />
              <T v="hudUnit" style={styles.amountUnit}>
                {multiplier === 1 ? "recipe" : "recipes"}
              </T>
            </View>
            <Press
              onPress={() => recipeSheet.setAmount(String(round4((validAmount ? multiplier : 0) + step)))}
              accessibilityLabel="More of the recipe"
              pressedScale={0.92}
              style={[styles.step, controlStyle()]}
            >
              <Plus size={sp(5)} color={colors.foreground} strokeWidth={2} />
            </Press>
          </View>
          <View style={styles.multiples}>
            {MULTIPLES.map((part) => {
              const selected = validAmount && Math.abs(multiplier - part.value) < 0.001
              return (
                <Press
                  key={part.value}
                  onPress={() => recipeSheet.setAmount(String(part.value))}
                  feedback="light"
                  pressedScale={0.94}
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${part.value} of the recipe`}
                  style={[styles.multiple, selected && { borderColor: alpha(accent, 0.45), backgroundColor: alpha(accent, 0.14) }]}
                >
                  <Tx size={ui(13)} w="semibold" c={selected ? accent : fg(0.8)} tabular>
                    {part.label}×
                  </Tx>
                </Press>
              )
            })}
          </View>
        </SurfaceCard>

        <PortionMacros
          calories={scaled(totals.calories)}
          protein={scaled(totals.protein)}
          carbs={scaled(totals.carbs)}
          fat={scaled(totals.fat)}
        />

        {/* What is in it: each amount its own, for one recipe. */}
        <ShelfCard
          title="Ingredients"
          accent={null}
          style={styles.ingredients}
          trailing={
            <Tx size={px(9)} c={mutedFg(0.5)} tabular style={styles.ingredientsCaption}>
              {`${ingredients.length} · ${totals.calories.toLocaleString()} CAL`}
            </Tx>
          }
        >
          <LayoutAnimationConfig skipEntering>
            {ingredients.map((item, index) => (
              <Animated.View
                key={sheet.keys[index] ?? index}
                entering={enter.fadeUp}
                exiting={exit.row}
                layout={layout.smooth}
              >
                <IngredientRow
                  item={item}
                  first={index === 0}
                  onAmount={(amount) => recipeSheet.setIngredientAmount(index, amount)}
                  onRemove={() => {
                    haptic("light")
                    recipeSheet.removeIngredient(index)
                  }}
                />
              </Animated.View>
            ))}
          </LayoutAnimationConfig>
          {ingredients.length === 0 ? (
            <Tx size={px(11)} c={mutedFg(0.55)} style={styles.emptyNote}>
              Nothing in it yet. Add the foods that make it up.
            </Tx>
          ) : null}
          <Press
            onPress={() => {
              haptic("light")
              recipeSheet.startPicking()
            }}
            pressedScale={0.99}
            accessibilityLabel="Add an ingredient"
            style={styles.addIngredient}
          >
            <Plus size={sp(3.5)} color={fg(0.7)} strokeWidth={2} />
            <T v="xs" w="medium" c={fg(0.75)}>
              Add ingredient
            </T>
          </Press>
        </ShelfCard>
        {fromFatSecret ? <FatSecretAttribution /> : null}
      </ScrollView>

      <View style={styles.action}>
        <Button
          color={accent}
          size="lg"
          icon={inMeal ? Check : Plus}
          disabled={!validAmount || ingredients.length === 0}
          onPress={() => onConfirm(ingredients, multiplier)}
        >
          {`${inMeal ? "Update" : `Add to ${slotLabel.toLowerCase()}`} · ${shownTotal.toLocaleString()} cal`}
        </Button>
      </View>
    </View>
  )
}

/** One ingredient: picture, name, macros and calories, and under them its amount (− / typed / +) and a remove. */
function IngredientRow({
  item,
  first,
  onAmount,
  onRemove,
}: {
  item: DraftIngredient
  first: boolean
  onAmount: (amount: number) => void
  onRemove: () => void
}) {
  const [text, setText] = useState(String(item.portionAmount))
  const [editing, setEditing] = useState(false)
  // The field follows the amount while it is not being typed in.
  const shownText = editing ? text : String(Math.round(item.portionAmount * 100) / 100)
  const step = portionStep(item.portionUnit)
  const calories = Math.round(useTween(item.calories, 300))
  const unit = measurementUnitLabel(item.portionUnit, item.portionAmount)

  return (
    <View style={[styles.row, !first && styles.rowRule]}>
      <View style={styles.rowTop}>
        <FoodArtwork src={item.imageUrl} label={item.name} size="sm" />
        <View style={styles.rowText}>
          <Tx size={ui(13)} w="medium" c={fg(0.92)} numberOfLines={2} style={styles.rowName}>
            {item.name}
          </Tx>
          <View style={styles.rowMeta}>
            {item.protein != null ? <MacroPill value={item.protein} letter="P" color={MACRO_COLOR.protein} /> : null}
            {item.fat != null ? <MacroPill value={item.fat} letter="F" color={MACRO_COLOR.fat} /> : null}
            {item.carbs != null ? <MacroPill value={item.carbs} letter="C" color={MACRO_COLOR.carbs} /> : null}
          </View>
        </View>
        <View style={styles.rowCalories}>
          <Tx size={ui(13)} w="semibold" c={alpha(RED[100], 0.9)} tabular>
            {calories.toLocaleString()}
          </Tx>
          <Tx size={px(8)} w="semibold" c={mutedFg(0.45)} style={styles.calUnit}>
            CAL
          </Tx>
        </View>
      </View>
      <View style={styles.rowControls}>
        <View style={[styles.miniStepper, controlStyle()]}>
          <Press
            onPress={() => onAmount(Math.max(step, round4(item.portionAmount - step)))}
            disabled={item.portionAmount <= step}
            accessibilityLabel={`Less ${item.name}`}
            hitSlop={4}
            pressedScale={0.9}
            style={styles.miniStep}
          >
            <Minus size={sp(3.5)} color={item.portionAmount <= step ? mutedFg(0.3) : fg(0.85)} strokeWidth={2} />
          </Press>
          <View style={styles.miniValue}>
            <TextInput
              value={shownText}
              onFocus={() => {
                setText(String(Math.round(item.portionAmount * 100) / 100))
                setEditing(true)
              }}
              onBlur={() => setEditing(false)}
              onChangeText={(value) => {
                const clean = cleanDecimal(value)
                setText(clean)
                const amount = Number(clean)
                if (Number.isFinite(amount) && amount > 0) onAmount(amount)
              }}
              keyboardType="decimal-pad"
              returnKeyType="done"
              selectTextOnFocus
              keyboardAppearance="dark"
              selectionColor={FOOD_PRIMARY}
              maxFontSizeMultiplier={1.25}
              accessibilityLabel={`Amount of ${item.name}, in ${unit}`}
              // As wide as what it holds, so the unit sits right after the number.
              style={[styles.miniAmount, { width: Math.max(2, shownText.length) * ui(9) + sp(1) }]}
            />
            <Tx size={px(11)} c={mutedFg(0.6)} style={styles.miniUnit} numberOfLines={1}>
              {unit}
            </Tx>
          </View>
          <Press
            onPress={() => onAmount(round4(item.portionAmount + step))}
            accessibilityLabel={`More ${item.name}`}
            hitSlop={4}
            pressedScale={0.9}
            style={styles.miniStep}
          >
            <Plus size={sp(3.5)} color={fg(0.85)} strokeWidth={2} />
          </Press>
        </View>
        <Press
          onPress={onRemove}
          accessibilityLabel={`Remove ${item.name}`}
          hitSlop={6}
          pressedScale={0.9}
          style={[styles.remove, controlStyle()]}
        >
          <X size={sp(3.5)} color={mutedFg(0.75)} strokeWidth={2} />
        </Press>
      </View>
    </View>
  )
}

/** A quiet pill under the recipe's name; `lit` for the one change worth keeping. */
function Action({
  icon: Icon,
  label,
  onPress,
  busy,
  lit,
  danger,
}: {
  icon: LucideIcon
  label: string
  onPress: () => void
  busy?: boolean
  lit?: boolean
  danger?: boolean
}) {
  const tone = danger ? colors.destructive : lit ? fg(0.95) : fg(0.78)
  return (
    <Press
      onPress={onPress}
      disabled={busy}
      pressedOpacity={0.6}
      accessibilityLabel={label}
      accessibilityState={{ busy }}
      style={[
        styles.pill,
        lit && styles.pillLit,
        danger && { borderColor: alpha(colors.destructive, 0.4), backgroundColor: alpha(colors.destructive, 0.1) },
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={mutedFg(0.6)} style={styles.spinner} />
      ) : (
        <Icon size={sp(3.5)} color={danger ? colors.destructive : lit ? fg(0.92) : mutedFg(0.75)} strokeWidth={2} />
      )}
      <Tx size={px(11)} w="medium" c={tone}>
        {label}
      </Tx>
    </Press>
  )
}

/**
 * Pinned under Search while an ingredient is being picked: which recipe the
 * adds go to, what it holds now, and the way back to it.
 */
export function RecipePickBar({ recipeSheet }: { recipeSheet: RecipeSheetState }) {
  const { sheet, picked } = recipeSheet
  const heldPicked = useHeld(picked?.name)
  const [shownPick, setShownPick] = useState<number | null>(null)
  useEffect(() => {
    if (!picked) return
    setShownPick(picked.id)
    const timer = setTimeout(() => setShownPick(null), 2200)
    return () => clearTimeout(timer)
  }, [picked])
  if (!sheet) return null
  const totals = ingredientTotals(sheet.ingredients)
  return (
    <View style={[blockCardStyle(FOOD_PRIMARY, true), styles.pickBar]}>
      <View style={styles.pickHead}>
        <BookOpen size={sp(3.5)} color={FOOD_PRIMARY} strokeWidth={2} />
        <View style={styles.fill}>
          <Tx size={px(10)} w="semibold" c={FOOD_PRIMARY} style={styles.kickerText} numberOfLines={1}>
            ADDING TO {sheet.name.toUpperCase()}
          </Tx>
          <Tx size={px(11)} c={mutedFg(0.7)} tabular numberOfLines={1} style={styles.pickMeta}>
            {sheet.ingredients.length} ingredient{sheet.ingredients.length === 1 ? "" : "s"} ·{" "}
            {totals.calories.toLocaleString()} cal
          </Tx>
        </View>
      </View>
      <Reveal open={shownPick != null} gap={sp(2)}>
        <View style={styles.picked}>
          <Check size={sp(3.5)} color={FOOD_PRIMARY} strokeWidth={2.25} />
          <Tx size={px(11)} c={fg(0.85)} numberOfLines={1} style={styles.fill}>
            {heldPicked} added
          </Tx>
        </View>
      </Reveal>
      <Button color={FOOD_PRIMARY} size="lg" onPress={recipeSheet.stopPicking}>
        Back to recipe
      </Button>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  content: { paddingHorizontal: GUTTER, paddingTop: sp(3), paddingBottom: sp(4), gap: sp(3) },

  hero: { overflow: "hidden" },
  cover: { aspectRatio: 16 / 9, backgroundColor: white(0.035) },
  coverImage: { ...absoluteFill },
  coverShade: {
    ...absoluteFill,
    backgroundImage: `linear-gradient(180deg, rgba(0, 0, 0, 0) 55%, rgba(0, 0, 0, 0.35))`,
  },
  heroBody: { padding: sp(3.5) },
  head: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  headText: { flex: 1, minWidth: 0 },
  kicker: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  kickerText: { letterSpacing: px(10) * 0.14 },
  name: { marginTop: sp(1), lineHeight: rem(1.125) * 1.3, letterSpacing: rem(1.125) * -0.02 },
  subtitle: { marginTop: sp(0.5) },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: sp(2), marginTop: sp(3) },

  pill: {
    height: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.04),
    paddingHorizontal: sp(3),
  },
  pillLit: { borderColor: white(0.22), backgroundColor: white(0.1) },
  spinner: { width: sp(3.5), height: sp(3.5), transform: [{ scale: 0.6 }] },

  amountCard: { padding: sp(3) },
  amountHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginBottom: sp(2) },
  label: { letterSpacing: px(10) * 0.14 },
  stepper: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  step: { width: sp(11), height: sp(11), alignItems: "center", justifyContent: "center", borderRadius: radius.full },
  amountBox: { flex: 1, minWidth: 0, alignItems: "center" },
  amount: {
    alignSelf: "stretch",
    height: sp(12),
    padding: 0,
    textAlign: "center",
    color: colors.foreground,
    fontFamily: fontFamily.semibold,
    fontSize: ui(28),
    fontVariant: ["tabular-nums"],
    outlineWidth: 0,
  },
  amountUnit: { marginTop: sp(0.5) },
  multiples: { flexDirection: "row", gap: sp(1.5), marginTop: sp(3) },
  multiple: {
    flex: 1,
    height: sp(9),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: ROUND.lg,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
  },

  ingredients: { paddingBottom: sp(3) },
  ingredientsCaption: { marginLeft: "auto", letterSpacing: px(9) * 0.05 },
  emptyNote: { paddingHorizontal: sp(1.5), paddingVertical: sp(2), lineHeight: px(11) * 1.625 },
  row: { paddingHorizontal: sp(1.5), paddingVertical: sp(2.5), gap: sp(2) },
  rowRule: { borderTopWidth: 1, borderTopColor: white(0.05) },
  rowTop: { flexDirection: "row", alignItems: "center", gap: sp(2.5) },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { lineHeight: ui(13) * 1.375 },
  rowMeta: { flexDirection: "row", flexWrap: "wrap", columnGap: sp(2), rowGap: sp(0.5), marginTop: sp(0.5) },
  rowCalories: { alignItems: "flex-end" },
  calUnit: { letterSpacing: px(8) * 0.12 },
  // The amount sits under the text, lined up with the name.
  rowControls: { flexDirection: "row", alignItems: "center", gap: sp(2), paddingLeft: sp(9) + sp(2.5) },
  miniStepper: {
    flex: 1,
    height: sp(9),
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.full,
  },
  miniStep: { width: sp(9), height: "100%", alignItems: "center", justifyContent: "center" },
  // The amount and its unit, centred between − and +.
  miniValue: { flex: 1, minWidth: 0, height: "100%", flexDirection: "row", alignItems: "center", justifyContent: "center" },
  miniAmount: {
    height: "100%",
    padding: 0,
    textAlign: "right",
    color: colors.foreground,
    fontFamily: fontFamily.semibold,
    fontSize: ui(14),
    fontVariant: ["tabular-nums"],
    outlineWidth: 0,
  },
  miniUnit: { flexShrink: 1, marginLeft: sp(1.5) },
  remove: { width: sp(9), height: sp(9), borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  addIngredient: {
    height: sp(10),
    marginTop: sp(2),
    marginHorizontal: sp(0.5),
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

  action: { paddingHorizontal: GUTTER, paddingTop: sp(2), paddingBottom: sp(4) },

  pickBar: { padding: sp(3), gap: sp(2.5) },
  pickHead: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  pickMeta: { marginTop: sp(0.5) },
  picked: { flexDirection: "row", alignItems: "center", gap: sp(2) },
})
