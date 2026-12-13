/**
 * The log-food sheet: three places to get a food (Search, Library, Quick
 * add), the portion view, the saved-food editor and the recipe builder, with
 * the meal being built pinned underneath. One sheet; the views switch inside
 * it. Port of src/components/calories/LogFoodDialog.tsx.
 *
 * Three views belong to the components in `features/foodlog/capture/`
 * (search this file for "MOUNT POINT"): the barcode scanner, the photo
 * estimator and the restaurant menus, mounted by `CaptureHandOff`.
 */
import { format } from "date-fns"
import { Barcode, BookOpen, PencilLine, Search, X, type LucideIcon } from "lucide-react-native"
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react"
import { Keyboard, Platform, StyleSheet, TextInput, View, type LayoutChangeEvent } from "react-native"
import Animated, {
  FadeIn,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from "react-native-reanimated"

import type { DraftMealItem } from "@/lib/calories/log-food"
import { MEAL_SLOT_ACCENT, MEAL_SLOT_LABEL, MEAL_SLOT_RANGE_LABEL } from "@/lib/calories/meal-slots"

import { Tx } from "~/features/hub/areas/food/parts"
import { Reveal, Settle, TintSwap, useSwapped } from "~/features/profile/motion"
import { FoodBrowser } from "~/features/foodlog/FoodBrowser"
import { MealTray } from "~/features/foodlog/MealTray"
import { FOOD_PRIMARY, GUTTER } from "~/features/foodlog/parts"
import { BarcodeScanner } from "~/features/foodlog/capture/BarcodeScanner"
import { PhotoCalorieEstimator } from "~/features/foodlog/capture/PhotoCalorieEstimator"
import { RestaurantMenuBrowser } from "~/features/foodlog/capture/RestaurantMenuBrowser"
import { QuickAddPanel } from "~/features/foodlog/QuickAddPanel"
import { RecipeCreator } from "~/features/foodlog/RecipeCreator"
import { SavedFoodEditor } from "~/features/foodlog/SavedFoodEditor"
import type {
  BarcodeScannerProps,
  FoodLogRequest,
  PhotoCalorieEstimatorProps,
  RestaurantMenuBrowserProps,
} from "~/features/foodlog/types"
import { useLogFood } from "~/features/foodlog/useLogFood"
import { parseDayKey, useActiveDate } from "~/state/ActiveDate"
import { alpha, colors, fg, mutedFg, px, radius, sp, ui, white } from "~/theme"
import { Button } from "~/ui/Button"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { Sheet } from "~/ui/Sheet"
import { T, fontFamily } from "~/ui/Text"
import { ease, easeGlide, exit } from "~/ui/motion"

type SearchInput = ComponentRef<typeof TextInput>
type ComposerScreen = "search" | "library" | "manual" | "recipe"
type ComposerTab = Exclude<ComposerScreen, "recipe">
/** A view handed to one of the capture components. */
type Capture = "barcode" | "photo" | "restaurant"

/**
 * Three places to get a food, and that is all. Scanning is a button in the
 * search area, photo estimation lives inside Quick add (it only ever fills
 * that form), and restaurant menus are a shelf in the Library.
 */
const COMPOSER_TABS: ReadonlyArray<{ id: ComposerTab; label: string; icon: LucideIcon }> = [
  { id: "search", label: "Search", icon: Search },
  { id: "library", label: "Library", icon: BookOpen },
  { id: "manual", label: "Quick add", icon: PencilLine },
]

const displayDate = (day: string) => format(parseDayKey(day), "EEEE, MMMM d")

export function LogFoodComposer({
  open,
  request,
  draftMealItems,
  setDraftMealItems,
  onClose,
  onSaved,
}: {
  open: boolean
  request: FoodLogRequest
  draftMealItems: DraftMealItem[]
  setDraftMealItems: Dispatch<SetStateAction<DraftMealItem[]>>
  onClose: () => void
  onSaved: () => void
}) {
  const { activeDate } = useActiveDate()
  const state = useLogFood({ request, draftMealItems, setDraftMealItems, onSaved })
  const [screen, setScreen] = useState<ComposerScreen>("search")
  const [capture, setCapture] = useState<Capture | null>(null)
  const [portionOpen, setPortionOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [barcodeScan, setBarcodeScan] = useState<{ code: string; id: number } | null>(null)
  const keyboardOpen = useKeyboardOpen()
  const searchInputRef = useRef<SearchInput>(null)

  const editingEntry = state.editingEntry != null
  const editingMeal = state.editingMeal != null
  const visibleScreen: ComposerScreen = editingEntry ? "manual" : screen
  const editingSaved = state.editingSavedMealId != null
  const slot = state.mealSlot
  const slotLabel = MEAL_SLOT_LABEL[slot]
  const browsing = (visibleScreen === "search" || visibleScreen === "library") && !editingSaved && capture == null

  function showScreen(next: ComposerScreen) {
    state.cancelEditSavedMeal()
    setCapture(null)
    setScreen(next)
  }

  function close() {
    // A meal being edited, or ingredients gathered for a recipe, are not a meal to log later.
    if (editingMeal || state.showRecipeCreator) setDraftMealItems([])
    onClose()
  }

  /* ── What the three capture components hand back ─────────────────────── */

  /** BarcodeScanner `onDetected`: back to Search, with that code looked up. */
  const handleBarcodeDetected: BarcodeScannerProps["onDetected"] = (value) => {
    setCapture(null)
    setScreen("search")
    setQuery(value)
    setBarcodeScan({ code: value, id: Date.now() })
  }

  /** PhotoCalorieEstimator `onUsePrefill`: Quick add's fields are filled, ready to add or save. */
  const handlePhotoPrefill: PhotoCalorieEstimatorProps["onUsePrefill"] = (prefill) => {
    state.handlePhotoPrefill(prefill)
    setCapture(null)
  }

  /** RestaurantMenuBrowser `onAdd`: the menu item goes into the meal tray, like any search result. */
  const handleRestaurantAdd: RestaurantMenuBrowserProps["onAdd"] = (food, portion) => {
    state.handleFoodSelect(food, portion)
  }

  const closeCapture = () => setCapture(null)

  const handlePortionChange = useCallback((value: boolean) => setPortionOpen(value), [])

  const title = portionOpen
    ? "Food details"
    : editingSaved
      ? "Edit saved food"
      : editingEntry
        ? "Edit food"
        : editingMeal
          ? `Edit ${slotLabel.toLowerCase()}`
          : "Add food"
  const editedDay = (state.editingEntry ?? state.editingMeal?.entries[0])?.date.split("T")[0]
  const subtitle = editedDay ? `${displayDate(editedDay)} · ${slotLabel}` : displayDate(activeDate)

  const showTabs = !portionOpen && !editingSaved && !editingEntry && visibleScreen !== "recipe" && capture == null
  // Which view fills the body: a change settles the new one in (the web's `food-browse-in`).
  const bodyKey = capture ?? (editingSaved ? "saved" : visibleScreen === "manual" || visibleScreen === "recipe" ? visibleScreen : "browse")
  const bodySwapped = useSwapped(bodyKey)
  // The tray holds the meal; the recipe builder and the editors carry their own buttons.
  const showTray =
    !editingEntry &&
    !editingSaved &&
    !portionOpen &&
    visibleScreen !== "recipe" &&
    capture !== "barcode" &&
    capture !== "photo" &&
    (draftMealItems.length > 0 || editingMeal)

  const footer = editingEntry ? (
    <View style={styles.editButtons}>
      <Button variant="outline" size="lg" onPress={close} style={styles.fill}>
        Cancel
      </Button>
      <Button
        color={FOOD_PRIMARY}
        size="lg"
        loading={state.savingEntry}
        disabled={state.vacationBlocksEditingEntry}
        onPress={() => void state.handleSubmit()}
        style={styles.fill}
      >
        Save changes
      </Button>
    </View>
  ) : showTray ? (
    <MealTray
      state={state}
      slotLabel={slotLabel}
      keyboardOpen={keyboardOpen}
      buildingRecipe={state.showRecipeCreator}
      onBackToRecipe={() => showScreen("recipe")}
    />
  ) : undefined

  return (
    <Sheet open={open} onClose={close} title={title} subtitle={subtitle} accent={FOOD_PRIMARY} scroll={false} footer={footer}>
      {/* The slot and the tabs fold away while a food's details, an editor or a capture view has the sheet. */}
      <Reveal open={showTabs}>
        <View style={styles.header}>
          {!keyboardOpen ? (
            <View
              style={styles.slotChip}
              accessible
              accessibilityLabel={`Logging into the ${slotLabel.toLowerCase()} block`}
            >
              <View style={[styles.slotDot, { backgroundColor: MEAL_SLOT_ACCENT[slot] }]} />
              <Tx size={px(10)} w="semibold" c={fg(0.75)} style={styles.slotChipText}>
                {slotLabel}
              </Tx>
              <Tx size={px(10)} c={mutedFg(0.5)} style={styles.slotChipText}>
                {MEAL_SLOT_RANGE_LABEL[slot]}
              </Tx>
            </View>
          ) : null}
          <ComposerTabs
            // Kept mounted while folded away; the recipe builder belongs to the Library.
            value={visibleScreen === "recipe" ? "library" : visibleScreen}
            onChange={(id) => {
              Keyboard.dismiss()
              showScreen(id)
            }}
          />
        </View>
      </Reveal>

      {state.vacationBlocksLog && !editingEntry && !editingMeal ? (
        <View style={styles.vacation}>
          <T v="xs" c="rgba(254, 243, 199, 0.85)">
            Food logging is paused by vacation mode until {state.vacationResumeLabel}.
          </T>
        </View>
      ) : null}

      <Reveal open={browsing && !portionOpen}>
        <FoodSearchBar
          inputRef={searchInputRef}
          query={query}
          mode={visibleScreen === "library" ? "library" : "search"}
          onQueryChange={setQuery}
          onScan={() => {
            Keyboard.dismiss()
            setCapture("barcode")
          }}
        />
      </Reveal>

      {/* `food-browse-in`: 6pt up and in over 220ms on the dock's curve; still on first show. */}
      <Settle key={bodyKey} animate={bodySwapped} y={6} duration={220} delay={40} easing={easeGlide} style={styles.fill}>
        {capture === "barcode" ? (
          /*
           * MOUNT POINT 1 of 3: the barcode scanner.
           * Mount `BarcodeScanner` from `~/features/foodlog/capture/BarcodeScanner` here, in place of
           * `Pending`. It fills this view (flex: 1). Props (`BarcodeScannerProps` in types.ts):
           *   <BarcodeScanner onClose={closeCapture} onDetected={handleBarcodeDetected} />
           * `onDetected(code)` must be called once with the digits read: the sheet returns to Search,
           * puts the code in the search field and looks it up (/api/food-search?barcode=…).
           */
          <CaptureHandOff kind="barcode" onClose={closeCapture} onDetected={handleBarcodeDetected} />
        ) : capture === "photo" ? (
          /*
           * MOUNT POINT 2 of 3: the photo calorie estimator.
           * Mount `PhotoCalorieEstimator` from `~/features/foodlog/capture/PhotoCalorieEstimator` here,
           * in place of `Pending`. It fills this view (flex: 1). Props (`PhotoCalorieEstimatorProps`):
           *   <PhotoCalorieEstimator onClose={closeCapture} onUsePrefill={handlePhotoPrefill}
           *     disabled={state.vacationBlocksLog} />
           * `onUsePrefill({ description, calories, protein, carbs, fat, imageUrl })` must be called when
           * the user takes an item or the total: Quick add's fields are filled and this view closes.
           */
          <CaptureHandOff
            kind="photo"
            onClose={closeCapture}
            onUsePrefill={handlePhotoPrefill}
            disabled={state.vacationBlocksLog}
          />
        ) : capture === "restaurant" ? (
          /*
           * MOUNT POINT 3 of 3: the restaurant menus.
           * Mount `RestaurantMenuBrowser` from `~/features/foodlog/capture/RestaurantMenuBrowser` here,
           * in place of `Pending`. It fills this view (flex: 1); the meal tray stays pinned under it.
           * Props (`RestaurantMenuBrowserProps`):
           *   <RestaurantMenuBrowser onClose={closeCapture} onAdd={handleRestaurantAdd} />
           * `onAdd(food, { amount, unit, multiplier })` must be called for each menu item the user adds:
           * it goes into the meal tray at that portion. The view stays open so more can be added.
           */
          <CaptureHandOff kind="restaurant" onClose={closeCapture} onAdd={handleRestaurantAdd} />
        ) : editingSaved ? (
          <SavedFoodEditor state={state} />
        ) : visibleScreen === "manual" ? (
          <QuickAddPanel
            state={state}
            onOpenPhoto={() => {
              Keyboard.dismiss()
              setCapture("photo")
            }}
            onAdded={() => {
              Keyboard.dismiss()
              setScreen("search")
            }}
          />
        ) : visibleScreen === "recipe" ? (
          <RecipeCreator
            state={state}
            onBack={() => {
              setDraftMealItems([])
              state.resetRecipeCreator()
              setScreen("library")
            }}
            onAddIngredients={() => setScreen("search")}
            onSaved={() => {
              // The ingredients belonged to the recipe, not to today's log.
              setDraftMealItems([])
              setScreen("library")
            }}
          />
        ) : (
          <FoodBrowser
            savedMeals={state.savedMeals}
            recipes={state.recipes}
            mealSlot={slot}
            query={query}
            mode={visibleScreen === "library" ? "library" : "search"}
            barcodeScan={barcodeScan}
            suggestionRevision={state.suggestionRevision}
            onSuggestionsChanged={state.suggestionsChanged}
            onOpenRestaurants={() => {
              Keyboard.dismiss()
              setCapture("restaurant")
            }}
            onCreateRecipe={() => {
              Keyboard.dismiss()
              setDraftMealItems([])
              state.setShowRecipeCreator(true)
              setScreen("recipe")
            }}
            onAddCatalog={state.handleFoodSelect}
            onAddSaved={state.handleUseSavedMeal}
            onAddFrequent={state.handleUseFrequentFood}
            // Ingredients drop into the tray below, where the meal is assembled.
            onAddRecipe={state.handleUseRecipe}
            onSaveCatalog={state.handleSaveSearchFood}
            onEditSaved={(food) => {
              Keyboard.dismiss()
              state.openEditSavedMeal(food)
            }}
            onPortionChange={handlePortionChange}
          />
        )}
      </Settle>
    </Sheet>
  )
}

/**
 * The capture component for a mount point. The scanner is an overlay, so it
 * gets the whole view; the photo estimator and the restaurant menus scroll by
 * themselves inside the sheet's gutters.
 */
function CaptureHandOff(
  props:
    | ({ kind: "barcode" } & BarcodeScannerProps)
    | ({ kind: "photo" } & PhotoCalorieEstimatorProps)
    | ({ kind: "restaurant" } & RestaurantMenuBrowserProps),
) {
  if (props.kind === "barcode") {
    return (
      <View style={styles.fill}>
        <BarcodeScanner onClose={props.onClose} onDetected={props.onDetected} />
      </View>
    )
  }
  return (
    <View style={styles.captureBody}>
      {props.kind === "photo" ? (
        <PhotoCalorieEstimator onClose={props.onClose} onUsePrefill={props.onUsePrefill} disabled={props.disabled} />
      ) : (
        <RestaurantMenuBrowser onClose={props.onClose} onAdd={props.onAdd} />
      )}
    </View>
  )
}

/** True while the keyboard is up: the sheet gives its height to the results. */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const ios = Platform.OS === "ios"
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () => setOpen(true))
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setOpen(false))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])
  return open
}

/* ── Search / Library / Quick add ───────────────────────────────────────── */

const TAB_GAP = 2

/** The web's stretched `Segmented`: a tinted thumb slides under the chosen tab. */
function ComposerTabs({ value, onChange }: { value: ComposerTab; onChange: (value: ComposerTab) => void }) {
  const [width, setWidth] = useState(0)
  const index = COMPOSER_TABS.findIndex((tab) => tab.id === value)
  const tabWidth = Math.max(0, (width - TAB_GAP * (COMPOSER_TABS.length - 1)) / COMPOSER_TABS.length)
  // The web's Segmented thumb: --motion-base on --motion-ease.
  const offset = useDerivedValue(
    () =>
      withTiming(index * (tabWidth + TAB_GAP), { duration: 280, easing: ease, reduceMotion: ReduceMotion.System }),
    [index, tabWidth],
  )
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }] }))
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)

  return (
    <View style={styles.tabs} accessibilityRole="tablist" accessibilityLabel="Food logging method">
      <View style={styles.tabsInner} onLayout={onLayout}>
        {width > 0 ? <Animated.View style={[styles.tabThumb, { width: tabWidth }, thumb]} /> : null}
        {COMPOSER_TABS.map(({ id, label, icon: Icon }) => {
          const selected = id === value
          return (
            <Press
              key={id}
              onPress={() => onChange(id)}
              pressedScale={0.97}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={label}
              style={styles.tab}
            >
              {/* The label takes the accent as the thumb arrives (`transition-[color] duration-200`). */}
              <TintSwap
                on={selected}
                style={styles.tabLabel}
                render={(active) => {
                  const color = active ? FOOD_PRIMARY : colors.mutedForeground
                  return (
                    <>
                      <Icon size={sp(3.5)} color={color} strokeWidth={2} />
                      <T v="xs" w="medium" c={color} numberOfLines={1}>
                        {label}
                      </T>
                    </>
                  )
                }}
              />
            </Press>
          )
        })}
      </View>
    </View>
  )
}

/** The clear button fades in with the first letter typed. */
const clearIn = FadeIn.duration(160).easing(ease)

/** Search stays in normal flow above the independently scrolling results. */
function FoodSearchBar({
  inputRef,
  query,
  mode,
  onQueryChange,
  onScan,
}: {
  inputRef: RefObject<SearchInput | null>
  query: string
  mode: "search" | "library"
  onQueryChange: (value: string) => void
  onScan: () => void
}) {
  const [focused, setFocused] = useState(false)
  const placeholder = mode === "library" ? "Search your library" : "Search for a food"
  return (
    <View style={styles.searchBar}>
      <View style={styles.searchField}>
        <TextInput
          ref={inputRef}
          value={query}
          onChangeText={onQueryChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          placeholderTextColor={mutedFg(0.6)}
          selectionColor={FOOD_PRIMARY}
          keyboardAppearance="dark"
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          maxFontSizeMultiplier={1.25}
          accessibilityLabel={placeholder}
          style={[styles.searchInput, focused && styles.searchInputFocused]}
        />
        <View style={styles.searchIcon} pointerEvents="none">
          <Search size={sp(4)} color={mutedFg(0.5)} strokeWidth={2} />
        </View>
        {query ? (
          <Animated.View entering={clearIn} exiting={exit.fade} style={styles.searchClear}>
            <Press
              onPress={() => {
                onQueryChange("")
                inputRef.current?.focus()
              }}
              accessibilityLabel="Clear search"
              hitSlop={6}
              style={styles.searchClearButton}
            >
              <X size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2} />
            </Press>
          </Animated.View>
        ) : null}
      </View>
      <Press
        onPress={() => {
          haptic("light")
          onScan()
        }}
        feedback={false}
        accessibilityLabel="Scan a barcode"
        style={styles.scan}
      >
        <Barcode size={sp(5)} color={fg(0.75)} strokeWidth={2} />
      </Press>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  captureBody: { flex: 1, paddingHorizontal: GUTTER, paddingTop: sp(2) },

  header: {
    gap: sp(3),
    paddingHorizontal: GUTTER,
    paddingVertical: sp(3),
    borderBottomWidth: 1,
    borderBottomColor: white(0.07),
  },
  slotChip: {
    alignSelf: "flex-start",
    height: sp(6),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.025),
    paddingHorizontal: sp(2),
  },
  slotDot: { width: sp(1.5), height: sp(1.5), borderRadius: radius.full },
  slotChipText: { letterSpacing: px(10) * 0.025 },

  tabs: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
    padding: TAB_GAP,
  },
  tabsInner: { flexDirection: "row", gap: TAB_GAP },
  tabThumb: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: radius.md,
    backgroundColor: alpha(FOOD_PRIMARY, 0.1),
  },
  tabLabel: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(1) },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: sp(10),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1),
    borderRadius: radius.md,
    paddingHorizontal: sp(2),
  },

  vacation: {
    marginHorizontal: GUTTER,
    marginTop: sp(3),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.2)",
    backgroundColor: "rgba(251, 191, 36, 0.06)",
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
  },

  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: GUTTER,
    paddingVertical: sp(3),
    borderBottomWidth: 1,
    borderBottomColor: white(0.06),
  },
  searchField: { flex: 1, minWidth: 0, justifyContent: "center" },
  searchInput: {
    height: sp(11),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
    paddingVertical: 0,
    paddingLeft: sp(10),
    paddingRight: sp(9),
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: ui(16),
    outlineWidth: 0,
  },
  searchInputFocused: { borderColor: alpha(FOOD_PRIMARY, 0.5), backgroundColor: white(0.05) },
  searchIcon: { position: "absolute", left: sp(3.5) },
  searchClear: { position: "absolute", right: sp(1.5) },
  searchClearButton: {
    width: sp(8),
    height: sp(8),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.full,
  },
  scan: {
    width: sp(11),
    height: sp(11),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
  },

  editButtons: { flexDirection: "row", gap: sp(2) },
})
