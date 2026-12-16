/**
 * The log-food screen, drawn as the inside of the hub's Food area: its header
 * is the area's (the icon tile, the day's calories and what is left), with the
 * time block being logged into as a quiet line under the title (it was chosen
 * on the hub, by the block's own add button), and below it three places to
 * get a food (Search, Restaurants, Quick add) side by side,
 * swiped between or picked from the tabs, with the meal being built pinned
 * underneath in a block card that says what the day comes to once it is
 * logged. A restaurant's menu, a food's portion, the saved-food editor, the
 * recipe builder and the capture views (barcode, photo) slide in over the
 * whole screen, each swiped back from the left edge or
 * closed with the back control, onto the list that is still underneath. The
 * screen itself is pushed like any other, so the back swipe from the edge
 * leaves it. Port of src/components/calories/LogFoodDialog.tsx; the web
 * presents it as a dialog, a phone as a screen of its own.
 */
import { format, isToday } from "date-fns"
import { useNavigation } from "expo-router"
import { ChevronLeft, PencilLine, ScanBarcode, Search, Store, Utensils, X, type LucideIcon } from "lucide-react-native"
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react"
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from "react-native"
import Animated, {
  FadeIn,
  runOnJS,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { FALLBACK_CALORIE_GOAL_MODE, parseCalorieGoalMode } from "@/lib/calorie-goal-mode"
import type { CalorieEntry, DraftMealItem, Recipe } from "@/lib/calories/log-food"
import { MEAL_SLOT_ACCENT, MEAL_SLOT_LABEL } from "@/lib/calories/meal-slots"
import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"

import { useApi } from "~/data/query"
import {
  CalorieStatusMark,
  FOOD_COLOR,
  compactCalorieStatus,
  type CalorieStatus,
} from "~/features/hub/areas/food/parts"
import { useDashboard } from "~/features/hub/data"
import { FeedAreaTitle, FeedIconTile } from "~/features/hub/feed/Feed"
import { TintSwap, useTween } from "~/features/profile/motion"
import { FoodBrowser } from "~/features/foodlog/FoodBrowser"
import { MealTray } from "~/features/foodlog/MealTray"
import { FOOD_PRIMARY, GUTTER, RAISED, WEB_NO_OUTLINE, controlStyle } from "~/features/foodlog/parts"
import { PortionPanel, usePortion } from "~/features/foodlog/portion"
import { BarcodeScanner } from "~/features/foodlog/capture/BarcodeScanner"
import { PhotoCalorieEstimator } from "~/features/foodlog/capture/PhotoCalorieEstimator"
import { QuickAddPanel } from "~/features/foodlog/QuickAddPanel"
import { RecipeCreator } from "~/features/foodlog/RecipeCreator"
import { RecipePickBar, RecipeView, useRecipeSheet } from "~/features/foodlog/RecipeView"
import { RestaurantGallery, RestaurantMenuView } from "~/features/foodlog/RestaurantsPage"
import { SavedFoodEditor } from "~/features/foodlog/SavedFoodEditor"
import { SlideOver } from "~/features/foodlog/SlideOver"
import type { BarcodeScannerProps, FoodLogRequest, PhotoCalorieEstimatorProps } from "~/features/foodlog/types"
import { useFoodActions } from "~/features/foodlog/useFoodActions"
import { useLogFood } from "~/features/foodlog/useLogFood"
import { parseDayKey, useActiveDate } from "~/state/ActiveDate"
import { alpha, colors, fg, mutedFg, radius, rem, sp, ui, white } from "~/theme"
import { Button } from "~/ui/Button"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"
import { ease, exit } from "~/ui/motion"

type SearchInput = ComponentRef<typeof TextInput>
type ComposerTab = "search" | "restaurants" | "manual"
/** A view handed to one of the capture components. */
type Capture = "barcode" | "photo"

/**
 * Three places to get a food, and that is all. Search holds the user's own
 * foods and recipes as well as the database, and scanning is a button in its
 * bar; restaurants (FatSecret's, menus and all) have a tab of their own; photo
 * estimation lives inside Quick add (it only ever fills that form).
 */
const COMPOSER_TABS: ReadonlyArray<{ id: ComposerTab; label: string; icon: LucideIcon }> = [
  { id: "search", label: "Search", icon: Search },
  { id: "restaurants", label: "Restaurants", icon: Store },
  { id: "manual", label: "Quick add", icon: PencilLine },
]
const pageOf = (tab: ComposerTab) => COMPOSER_TABS.findIndex((entry) => entry.id === tab)

/** The header says "Today", or the date in short: it shares the line with the block. */
const displayDate = (day: string) => (isToday(parseDayKey(day)) ? "Today" : format(parseDayKey(day), "EEE, MMM d"))

export function LogFoodComposer({
  request,
  draftMealItems,
  setDraftMealItems,
  onClose,
  onSaved,
}: {
  request: FoodLogRequest
  draftMealItems: DraftMealItem[]
  setDraftMealItems: Dispatch<SetStateAction<DraftMealItem[]>>
  /** Leave the screen. */
  onClose: () => void
  onSaved: () => void
}) {
  const { activeDate } = useActiveDate()
  const navigation = useNavigation()
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const state = useLogFood({ request, draftMealItems, setDraftMealItems, onSaved })
  const [tab, setTab] = useState<ComposerTab>("search")
  const [recipeOpen, setRecipeOpen] = useState(false)
  const [capture, setCapture] = useState<Capture | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [restaurantQuery, setRestaurantQuery] = useState("")
  /** The restaurant whose menu is open, over the tabs. */
  const [restaurant, setRestaurant] = useState<string | null>(null)
  const [barcodeScan, setBarcodeScan] = useState<{ code: string; id: number } | null>(null)
  const [added, setAdded] = useState<{ name: string; id: number } | null>(null)
  const keyboardOpen = useKeyboardOpen()
  const searchInputRef = useRef<SearchInput>(null)
  const restaurantInputRef = useRef<SearchInput>(null)

  const actions = useFoodActions({
    onSuggestionsChanged: state.suggestionsChanged,
    isSaved: (target) => state.savedMealFor(target) != null,
    onSave: state.saveToSavedFoods,
    onRemove: state.removeFromSavedFoods,
  })

  const portion = usePortion({
    onAddCatalog: state.handleFoodSelect,
    onAddSaved: state.handleUseSavedMeal,
    onAddFrequent: state.handleUseFrequentFood,
    onAdded: (name) => setAdded({ name, id: Date.now() }),
    onUpdateDraft: (id, patch) =>
      setDraftMealItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item))),
  })
  const removeDraft = (id: string) => setDraftMealItems((current) => current.filter((item) => item.id !== id))

  // A recipe's details: opened from Search, or from a recipe already in the meal.
  const recipeSheet = useRecipeSheet(state.recipes)
  const recipeSheetOpen = recipeSheet.sheet != null && !recipeSheet.picking
  const picking = recipeSheet.sheet != null && recipeSheet.picking
  const { setAddTarget } = state
  const { addFrom } = recipeSheet
  // Picking an ingredient for it: every add on the screen goes to the recipe, not the meal.
  useEffect(() => {
    setAddTarget(picking ? addFrom : null)
    return () => setAddTarget(null)
  }, [picking, addFrom, setAddTarget])

  /** A food in the meal: a recipe opens as a recipe, anything else in its portion view. */
  const openDraft = (item: DraftMealItem) => {
    Keyboard.dismiss()
    if (item.ingredients && item.ingredients.length > 0) recipeSheet.open({ kind: "draft", item })
    else portion.open({ kind: "draft", food: item })
  }

  // Opened from a food in the hub's timeline: straight to that food's details, the block's meal behind it.
  const focusedOnce = useRef(false)
  useEffect(() => {
    if (focusedOnce.current || !request.focusEntryId) return
    focusedOnce.current = true
    const item = draftMealItems.find((candidate) => candidate.entryId === request.focusEntryId)
    if (item) openDraft(item)
    // Once per opening, with the meal as it arrived.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const editingEntry = state.editingEntry != null
  const editingMeal = state.editingMeal != null
  const editingSaved = state.editingSavedMealId != null
  const slot = state.mealSlot
  const slotLabel = MEAL_SLOT_LABEL[slot]
  /** The block being logged into colours the screen: the + buttons, the tabs, a field being typed in. */
  const accent = MEAL_SLOT_ACCENT[slot]
  const portionOpen = portion.selected != null
  const menuOpen = restaurant != null
  /** Something has slid in over the pages: the back swipe belongs to it, not to the screen. */
  const covered = portionOpen || menuOpen || capture != null || editingSaved || recipeOpen || recipeSheet.sheet != null

  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !covered })
  }, [navigation, covered])

  // Leaving by the back swipe skips close(); a meal being edited or a recipe's
  // ingredients are still not a meal to log later.
  const discardOnLeave = useRef(false)
  discardOnLeave.current = editingMeal || state.showRecipeCreator
  useEffect(
    () => () => {
      if (discardOnLeave.current) setDraftMealItems([])
    },
    [setDraftMealItems],
  )

  /* ── The pages ─────────────────────────────────────────────────────── */

  const pager = useAnimatedRef<Animated.ScrollView>()
  // Each page is sized to the pager outright: flex would collapse them inside a sideways scroller.
  const [pagerHeight, setPagerHeight] = useState(0)
  const scrollX = useSharedValue(0)
  const pagePosition = useDerivedValue(() => scrollX.value / Math.max(1, width))
  // Restaurants and Quick add mount a moment after the screen, so a swipe finds them ready.
  const [warm, setWarm] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setWarm(true), 350)
    return () => clearTimeout(timer)
  }, [])

  /** Where a swipe came to rest. */
  const settledAt = (x: number) => {
    const next = COMPOSER_TABS[Math.max(0, Math.min(COMPOSER_TABS.length - 1, Math.round(x / Math.max(1, width))))].id
    if (next === tab) return
    Keyboard.dismiss()
    haptic("select")
    setTab(next)
  }
  const onPagerScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x
    },
    onMomentumEnd: (event) => {
      runOnJS(settledAt)(event.contentOffset.x)
    },
  })

  function goTo(next: ComposerTab, animated = true) {
    setTab(next)
    pager.current?.scrollTo({ x: pageOf(next) * width, animated })
  }

  /* ── Back, and leaving ─────────────────────────────────────────────── */

  function closeRecipe() {
    setDraftMealItems([])
    state.resetRecipeCreator()
    setRecipeOpen(false)
    goTo("search", false)
  }

  function leave() {
    // A meal being edited, or ingredients gathered for a recipe, are not a meal to log later.
    if (editingMeal || state.showRecipeCreator) setDraftMealItems([])
    onClose()
  }

  /** The header's back control: whatever slid in last goes first. */
  function back() {
    if (portionOpen) portion.close()
    else if (capture != null) setCapture(null)
    else if (menuOpen) setRestaurant(null)
    else if (editingSaved) state.cancelEditSavedMeal()
    else if (picking) recipeSheet.stopPicking()
    else if (recipeSheetOpen) recipeSheet.close()
    else if (recipeOpen) closeRecipe()
    else leave()
  }

  /* ── What the capture components hand back ───────────────────────────── */

  /** BarcodeScanner `onDetected`: back to Search, with that code looked up. */
  const handleBarcodeDetected: BarcodeScannerProps["onDetected"] = (value) => {
    setCapture(null)
    goTo("search", false)
    setSearchQuery(value)
    setBarcodeScan({ code: value, id: Date.now() })
  }

  /** PhotoCalorieEstimator `onUsePrefill`: Quick add's fields are filled, ready to add or save. */
  const handlePhotoPrefill: PhotoCalorieEstimatorProps["onUsePrefill"] = (prefill) => {
    state.handlePhotoPrefill(prefill)
    setCapture(null)
  }

  const title = portionOpen
    ? "Food details"
    : recipeSheetOpen
      ? "Recipe"
      : picking && !menuOpen
        ? "Ingredient"
        : menuOpen
      ? restaurant
      : editingSaved
      ? "Edit saved food"
      : editingEntry
        ? "Edit food"
        : editingMeal
          ? `Edit ${slotLabel.toLowerCase()}`
          : "Add food"
  const editedDay = (state.editingEntry ?? state.editingMeal?.entries[0])?.date.split("T")[0]
  const dateLabel = displayDate(editedDay ?? activeDate)
  // The day's figures are the hub's, for the day in view; a food from another day goes without them.
  const day = useDayBudget(activeDate, !editedDay || editedDay === activeDate)
  // What the day comes to once the meal is logged (an edited block's own foods count once).
  const editedIds = new Set((state.editingMeal?.entries ?? []).map((entry) => entry.id))
  const editedCalories = day
    ? day.entries.filter((entry) => editedIds.has(entry.id)).reduce((sum, entry) => sum + entry.calories, 0)
    : 0
  const projection = day
    ? {
        before: day.consumed - editedCalories,
        after: day.consumed - editedCalories + state.draftTotals.calories,
        target: day.target,
        status: compactCalorieStatus(day.consumed - editedCalories + state.draftTotals.calories, day.target, day.mode),
      }
    : null

  // The tray holds the meal; the recipe builder and the editors carry their own buttons.
  const showTray =
    !editingEntry &&
    !editingSaved &&
    !portionOpen &&
    !recipeOpen &&
    recipeSheet.sheet == null &&
    capture !== "barcode" &&
    capture !== "photo" &&
    (draftMealItems.length > 0 || editingMeal)

  const footer = editingEntry ? (
    <View style={styles.editButtons}>
      <Button variant="outline" size="lg" onPress={leave} style={styles.fill}>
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
  ) : picking && !portionOpen && capture == null ? (
    <RecipePickBar recipeSheet={recipeSheet} />
  ) : showTray ? (
    <MealTray
      state={state}
      slotLabel={slotLabel}
      slot={slot}
      projection={projection}
      keyboardOpen={keyboardOpen}
      buildingRecipe={state.showRecipeCreator}
      onBackToRecipe={() => setRecipeOpen(true)}
      onOpenItem={openDraft}
    />
  ) : undefined

  const browserProps = {
    savedMeals: state.savedMeals,
    recipes: state.recipes,
    mealSlot: slot,
    barcodeScan,
    suggestionRevision: state.suggestionRevision,
    onSuggestionsChanged: state.suggestionsChanged,
    onCreateRecipe: () => {
      Keyboard.dismiss()
      setDraftMealItems([])
      state.setShowRecipeCreator(true)
      setRecipeOpen(true)
    },
    onNewSavedFood: () => {
      Keyboard.dismiss()
      goTo("manual")
    },
    onAddCatalog: state.handleFoodSelect,
    onAddSaved: state.handleUseSavedMeal,
    onAddFrequent: state.handleUseFrequentFood,
    // The + adds a recipe whole, as one food; the row opens its details. While
    // ingredients are being gathered (picking for a recipe, or building one), the row adds it too.
    onAddRecipe: (recipe: Recipe) => state.handleUseRecipe(recipe),
    onOpenRecipe: (recipe: Recipe) => {
      if (picking || state.showRecipeCreator) {
        state.handleUseRecipe(recipe)
        return
      }
      Keyboard.dismiss()
      recipeSheet.open({ kind: "recipe", recipe })
    },
    addedTo: picking && recipeSheet.sheet ? recipeSheet.sheet.name : undefined,
    onOpenFood: portion.open,
    actions,
  }

  const quickAdd = (
    <QuickAddPanel
      state={state}
      accent={accent}
      active={editingEntry || (tab === "manual" && !covered)}
      onOpenPhoto={() => {
        Keyboard.dismiss()
        setCapture("photo")
      }}
      onAdded={() => {
        Keyboard.dismiss()
        goTo("search")
      }}
    />
  )

  return (
    <View style={styles.screen}>
      <View style={{ height: insets.top }} />
      <View style={styles.header}>
        <Press
          onPress={back}
          accessibilityLabel={covered ? "Back" : "Back to Overview"}
          hitSlop={8}
          pressedScale={0.94}
          style={[styles.back, controlStyle()]}
        >
          <ChevronLeft size={sp(5)} color={fg(0.85)} strokeWidth={2.2} />
        </Press>
        <FeedIconTile icon={Utensils} color={FOOD_COLOR} />
        <View style={styles.headerText}>
          <FeedAreaTitle color={FOOD_COLOR}>{title}</FeedAreaTitle>
          {/* The block was picked on the hub; here it is only said, in its colour's dot. */}
          <View style={styles.subtitle} accessible accessibilityLabel={`${slotLabel}, ${dateLabel}`}>
            <View style={[styles.subtitleDot, { backgroundColor: accent }]} />
            <T v="xs" w="medium" c={fg(0.72)} numberOfLines={1} style={styles.noShrink}>
              {slotLabel}
            </T>
            <T v="xs" c={mutedFg(0.55)} numberOfLines={1} style={styles.shrink}>
              · {dateLabel}
            </T>
          </View>
        </View>
        {day ? <DayFigures consumed={day.consumed} status={compactCalorieStatus(day.consumed, day.target, day.mode)} /> : null}
      </View>

      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.body}>
          {editingEntry ? (
            quickAdd
          ) : (
            <>
              <View style={styles.tabsHeader}>
                <ComposerTabs
                  value={tab}
                  accent={accent}
                  position={pagePosition}
                  onChange={(id) => {
                    Keyboard.dismiss()
                    goTo(id)
                  }}
                />
              </View>

              {state.vacationBlocksLog && !editingMeal ? (
                <View style={styles.vacation}>
                  <T v="xs" c="rgba(254, 243, 199, 0.85)">
                    Food logging is paused by vacation mode until {state.vacationResumeLabel}.
                  </T>
                </View>
              ) : null}

              {/* Search, Restaurants and Quick add, side by side: swipe between them or pick a tab. */}
              <Animated.ScrollView
                ref={pager}
                horizontal
                pagingEnabled
                bounces={false}
                directionalLockEnabled
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                onScroll={onPagerScroll}
                scrollEventThrottle={16}
                onLayout={(event) => setPagerHeight(event.nativeEvent.layout.height)}
                style={styles.fill}
              >
                <Page width={width} height={pagerHeight}>
                  <FoodSearchBar
                    inputRef={searchInputRef}
                    query={searchQuery}
                    accent={accent}
                    onQueryChange={setSearchQuery}
                    onScan={() => {
                      Keyboard.dismiss()
                      setCapture("barcode")
                    }}
                  />
                  <FoodBrowser
                    {...browserProps}
                    query={searchQuery}
                    onQueryChange={setSearchQuery}
                    added={tab === "search" && !menuOpen ? added : null}
                  />
                </Page>
                <Page width={width} height={pagerHeight}>
                  {warm || tab === "restaurants" ? (
                    <>
                      <FoodSearchBar
                        inputRef={restaurantInputRef}
                        query={restaurantQuery}
                        placeholder="Search restaurants"
                        accent={accent}
                        onQueryChange={setRestaurantQuery}
                      />
                      <RestaurantGallery
                        query={restaurantQuery}
                        active={tab === "restaurants"}
                        accent={accent}
                        onOpen={(name) => {
                          Keyboard.dismiss()
                          setRestaurant(name)
                        }}
                      />
                    </>
                  ) : null}
                </Page>
                <Page width={width} height={pagerHeight}>
                  {warm || tab === "manual" ? quickAdd : null}
                </Page>
              </Animated.ScrollView>
            </>
          )}

          {/* What slides in over the pages, bottom to top. */}
          <SlideOver open={recipeOpen} onBack={closeRecipe}>
            <RecipeCreator
              state={state}
              onBack={closeRecipe}
              onAddIngredients={() => {
                setRecipeOpen(false)
                goTo("search", false)
              }}
              onSaved={() => {
                // The ingredients belonged to the recipe, not to today's log.
                setDraftMealItems([])
                setRecipeOpen(false)
                goTo("search", false)
              }}
            />
          </SlideOver>
          <SlideOver open={editingSaved} onBack={state.cancelEditSavedMeal}>
            <SavedFoodEditor state={state} />
          </SlideOver>
          <SlideOver open={capture != null} onBack={() => setCapture(null)}>
            <CaptureView
              capture={capture}
              onClose={() => setCapture(null)}
              onDetected={handleBarcodeDetected}
              onUsePrefill={handlePhotoPrefill}
              photoDisabled={state.vacationBlocksLog}
            />
          </SlideOver>
          <SlideOver open={recipeSheetOpen} onBack={recipeSheet.close}>
            <RecipeView
              recipeSheet={recipeSheet}
              slotLabel={slotLabel}
              accent={accent}
              onConfirm={(ingredients, quantity) => {
                const sheet = recipeSheet.sheet
                if (!sheet) return
                if (sheet.source.kind === "draft") {
                  state.updateDraftRecipe(sheet.source.item.id, ingredients, quantity)
                } else {
                  state.handleUseRecipe(sheet.source.recipe, { ingredients, quantity })
                  setAdded({ name: sheet.name, id: Date.now() })
                }
                recipeSheet.close()
              }}
              onSaveRecipe={state.handleUpdateRecipe}
              onDeleteRecipe={state.handleDeleteRecipe}
            />
          </SlideOver>
          <SlideOver open={menuOpen} onBack={() => setRestaurant(null)}>
            {restaurant ? (
              <RestaurantMenuView
                key={restaurant}
                restaurant={restaurant}
                slotLabel={slotLabel}
                accent={accent}
                added={menuOpen ? added : null}
                onOpenFood={(food) => {
                  Keyboard.dismiss()
                  portion.open({ kind: "catalog", food })
                }}
                // FatSecret's serving as listed; the portion view is for anything else.
                onAdd={(food) => state.handleFoodSelect(food, { amount: 1, unit: "serving", multiplier: 1 })}
              />
            ) : null}
          </SlideOver>
          <SlideOver open={portionOpen} onBack={portion.close}>
            <PortionPanel
              portion={portion}
              slotLabel={slotLabel}
              accent={accent}
              actions={actions}
              onEditSaved={(food) => {
                portion.close()
                state.openEditSavedMeal(food)
              }}
              onRemoveDraft={removeDraft}
              addLabel={picking && recipeSheet.sheet ? `Add to ${recipeSheet.sheet.name}` : undefined}
            />
          </SlideOver>
        </View>

        {footer ? (
          <View style={styles.footer}>
            {/* The list fades into the tray rather than stopping at a line. */}
            <View style={styles.footerFade} pointerEvents="none" />
            {footer}
          </View>
        ) : null}
        {/* The home indicator's room, while the keyboard is not taking it. */}
        {!keyboardOpen ? <View style={{ height: insets.bottom }} /> : null}
      </KeyboardAvoidingView>
    </View>
  )
}

type DayBudget = {
  entries: CalorieEntry[]
  consumed: number
  target: number
  mode: ReturnType<typeof parseCalorieGoalMode> & {}
}

/**
 * The day as the hub's Food area reads it: what is logged, and the goal and how
 * it is read (cut, maintain, bulk). Shares the hub's
 * queries, so it is there as soon as the screen is. Null until it loads, and
 * for a day other than the one in view.
 */
function useDayBudget(day: string, enabled: boolean): DayBudget | null {
  const { data, ready } = useDashboard()
  const query = useApi<CalorieEntry[]>(enabled ? `/api/calories?date=${day}` : null)
  const rows = Array.isArray(query.data) && !query.isPlaceholderData ? query.data : null
  return useMemo(() => {
    if (!enabled || !ready || !rows) return null
    return {
      entries: rows,
      consumed: rows.reduce((sum, entry) => sum + entry.calories, 0),
      target: data.calories.goal ?? TRACKING_TARGET_DEFAULTS.calories,
      mode: parseCalorieGoalMode(data.calories.mode) ?? FALLBACK_CALORIE_GOAL_MODE,
    }
  }, [enabled, ready, rows, data.calories.goal, data.calories.mode])
}

/** The header's right end: the day's calories and, under them, what is left (the hub's status mark). */
function DayFigures({ consumed, status }: { consumed: number; status: CalorieStatus }) {
  const shown = Math.round(useTween(consumed, 400))
  return (
    <View style={styles.figures} accessible accessibilityLabel={`${Math.round(consumed).toLocaleString()} calories eaten today`}>
      <View style={styles.eaten}>
        <T v="lg" w="semibold" tabular style={styles.eatenNumber}>
          {shown.toLocaleString()}
        </T>
        <T v="xs" c={colors.mutedForeground}>
          cal
        </T>
      </View>
      <CalorieStatusMark status={status} style={styles.figuresStatus} />
    </View>
  )
}

/** One page of the pager: the screen's width, the pager's height. */
function Page({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  return <View style={{ width, height }}>{children}</View>
}

/**
 * The capture component that is open. The scanner is an overlay, so it gets
 * the whole view; the photo estimator scrolls by itself inside the screen's
 * gutters.
 */
function CaptureView({
  capture,
  onClose,
  onDetected,
  onUsePrefill,
  photoDisabled,
}: {
  capture: Capture | null
  onClose: () => void
  onDetected: BarcodeScannerProps["onDetected"]
  onUsePrefill: PhotoCalorieEstimatorProps["onUsePrefill"]
  photoDisabled: boolean
}) {
  if (capture === "barcode") {
    return (
      <View style={styles.fill}>
        <BarcodeScanner onClose={onClose} onDetected={onDetected} />
      </View>
    )
  }
  if (capture === "photo") {
    return (
      <View style={styles.captureBody}>
        <PhotoCalorieEstimator onClose={onClose} onUsePrefill={onUsePrefill} disabled={photoDisabled} />
      </View>
    )
  }
  return null
}

/** True while the keyboard is up: the screen gives its height to the results. */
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

/* ── Search / Restaurants / Quick add ───────────────────────────────────── */

const TAB_GAP = 2

/**
 * The web's stretched `Segmented`: a flat track, and under the chosen tab the
 * screen's one raised pane, riding the pages under the finger as they are
 * swiped. The tab's icon takes the block's colour once a page settles.
 */
function ComposerTabs({
  value,
  accent,
  position,
  onChange,
}: {
  value: ComposerTab
  /** The block being logged into: the chosen tab's icon. */
  accent: string
  /** Where the pages are, in pages (0 = Search), as they scroll. */
  position: SharedValue<number>
  onChange: (value: ComposerTab) => void
}) {
  const [width, setWidth] = useState(0)
  const tabWidth = Math.max(0, (width - TAB_GAP * (COMPOSER_TABS.length - 1)) / COMPOSER_TABS.length)
  const step = tabWidth + TAB_GAP
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: position.value * step }] }))
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)

  return (
    <View style={[styles.tabs, controlStyle()]} accessibilityRole="tablist" accessibilityLabel="Food logging method">
      <View style={styles.tabsInner} onLayout={onLayout}>
        {width > 0 ? <Animated.View style={[styles.tabThumb, RAISED, { width: tabWidth }, thumb]} /> : null}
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
                  return (
                    <>
                      <Icon size={sp(3.5)} color={active ? accent : mutedFg(0.6)} strokeWidth={2} />
                      <T v="xs" w={active ? "semibold" : "medium"} c={active ? fg(0.95) : mutedFg(0.7)} numberOfLines={1}>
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

/**
 * One flat bar: the glass, what you type, and at its end the way out (clear)
 * or, on Search, the scanner behind a hairline. It stays in normal flow above
 * the results, which scroll by themselves. While it has the cursor its edge
 * and icon take the block's colour; nothing else about it moves.
 */
function FoodSearchBar({
  inputRef,
  query,
  placeholder = "Search foods and brands",
  accent,
  onQueryChange,
  onScan,
}: {
  inputRef: RefObject<SearchInput | null>
  query: string
  placeholder?: string
  /** The colour the bar's edge takes while it has the cursor. */
  accent: string
  onQueryChange: (value: string) => void
  /** Search has the scanner; Restaurants does not. */
  onScan?: () => void
}) {
  const [focused, setFocused] = useState(false)
  return (
    <View style={styles.searchBar}>
      <View style={[styles.searchField, focused && { borderColor: alpha(accent, 0.45) }]}>
        <Search size={sp(4)} color={focused ? accent : mutedFg(0.5)} strokeWidth={2} />
        <TextInput
          ref={inputRef}
          value={query}
          onChangeText={onQueryChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          placeholderTextColor={mutedFg(0.5)}
          selectionColor={accent}
          keyboardAppearance="dark"
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          maxFontSizeMultiplier={1.25}
          accessibilityLabel={placeholder}
          style={styles.searchInput}
        />
        {query ? (
          <Animated.View entering={clearIn} exiting={exit.fade}>
            <Press
              onPress={() => {
                onQueryChange("")
                inputRef.current?.focus()
              }}
              accessibilityLabel="Clear search"
              hitSlop={8}
              style={styles.searchClear}
            >
              <X size={sp(3)} color={fg(0.8)} strokeWidth={2.5} />
            </Press>
          </Animated.View>
        ) : null}
        {onScan ? (
          <>
            <View style={styles.searchRule} />
            <Press
              onPress={() => {
                haptic("light")
                onScan()
              }}
              feedback={false}
              pressedOpacity={0.6}
              accessibilityLabel="Scan a barcode"
              hitSlop={6}
              style={styles.scan}
            >
              <ScanBarcode size={sp(5)} color={fg(0.7)} strokeWidth={1.8} />
            </Press>
          </>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2.5),
    paddingLeft: sp(3),
    paddingRight: GUTTER,
    paddingTop: sp(2),
    paddingBottom: sp(2.5),
  },
  figures: { alignItems: "flex-end", flexShrink: 0 },
  eaten: { flexDirection: "row", alignItems: "baseline", gap: sp(1) },
  eatenNumber: { lineHeight: rem(1.5), letterSpacing: rem(1.125) * -0.025 },
  figuresStatus: { marginLeft: 0, marginTop: -sp(0.5) },
  back: {
    width: sp(10),
    height: sp(10),
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
  },
  headerText: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  noShrink: { flexShrink: 0 },
  subtitle: { flexDirection: "row", alignItems: "center", gap: sp(1.5), marginTop: sp(0.5) },
  subtitleDot: { width: sp(1.5), height: sp(1.5), borderRadius: radius.full },
  // The box the slide-overs cover: everything between the header and the tray.
  body: { flex: 1, overflow: "hidden" },
  captureBody: { flex: 1, paddingHorizontal: GUTTER, paddingTop: sp(2) },
  footer: {
    paddingHorizontal: sp(5),
    paddingTop: sp(2),
    paddingBottom: sp(3),
    gap: sp(2),
    backgroundColor: colors.background,
  },
  footerFade: {
    position: "absolute",
    left: 0,
    right: 0,
    top: -sp(6),
    height: sp(6),
    backgroundImage: `linear-gradient(180deg, ${alpha(colors.background, 0)}, ${colors.background})`,
  },

  // A little room above the tabs, so the edge of a view sliding over them never shows a sliver of them.
  tabsHeader: {
    paddingHorizontal: GUTTER,
    paddingTop: sp(0.5),
    paddingBottom: sp(1),
  },

  tabs: { borderRadius: radius.full, padding: TAB_GAP + 1 },
  tabsInner: { flexDirection: "row", gap: TAB_GAP },
  tabThumb: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: radius.full,
  },
  tabLabel: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(1) },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: sp(9),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1),
    borderRadius: radius.full,
    // Tight sides: "Restaurants" has to fit a third of a 390-point screen.
    paddingHorizontal: sp(0.5),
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

  searchBar: { paddingHorizontal: GUTTER, paddingTop: sp(3) },
  searchField: {
    height: sp(12),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2.5),
    paddingLeft: sp(3.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.06),
    backgroundColor: white(0.045),
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    alignSelf: "stretch",
    backgroundColor: "transparent",
    paddingVertical: 0,
    paddingHorizontal: 0,
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: ui(16),
    outlineWidth: 0,
    ...WEB_NO_OUTLINE,
  },
  // The clear button: a small filled disc, iOS's own.
  searchClear: {
    width: sp(5),
    height: sp(5),
    marginRight: sp(3),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.full,
    backgroundColor: white(0.14),
  },
  searchRule: { width: 1, height: sp(6), backgroundColor: white(0.08) },
  scan: { width: sp(12), alignSelf: "stretch", alignItems: "center", justifyContent: "center" },

  editButtons: { flexDirection: "row", gap: sp(2) },
})
