/**
 * The log-food screen: three places to get a food (Search, Library, Quick
 * add) side by side, swiped between or picked from the tabs, with the meal
 * being built pinned underneath. A food's portion, the saved-food editor, the
 * recipe builder and the capture views (barcode, photo, restaurant menus)
 * slide in over the whole screen, each swiped back from the left edge or
 * closed with the back control, onto the list that is still underneath. The
 * screen itself is pushed like any other, so the back swipe from the edge
 * leaves it. Port of src/components/calories/LogFoodDialog.tsx; the web
 * presents it as a dialog, a phone as a screen of its own.
 */
import { format } from "date-fns"
import { useNavigation } from "expo-router"
import { Barcode, BookOpen, ChevronLeft, PencilLine, Search, X, type LucideIcon } from "lucide-react-native"
import {
  useEffect,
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

import type { DraftMealItem } from "@/lib/calories/log-food"
import { MEAL_SLOT_ACCENT, MEAL_SLOT_LABEL, MEAL_SLOT_RANGE_LABEL } from "@/lib/calories/meal-slots"

import { Tx } from "~/features/hub/areas/food/parts"
import { Reveal, TintSwap } from "~/features/profile/motion"
import { FoodBrowser } from "~/features/foodlog/FoodBrowser"
import { MealTray } from "~/features/foodlog/MealTray"
import { FOOD_PRIMARY, GUTTER } from "~/features/foodlog/parts"
import { PortionPanel, usePortion } from "~/features/foodlog/portion"
import { BarcodeScanner } from "~/features/foodlog/capture/BarcodeScanner"
import { PhotoCalorieEstimator } from "~/features/foodlog/capture/PhotoCalorieEstimator"
import { RestaurantMenuBrowser } from "~/features/foodlog/capture/RestaurantMenuBrowser"
import { QuickAddPanel } from "~/features/foodlog/QuickAddPanel"
import { RecipeCreator } from "~/features/foodlog/RecipeCreator"
import { SavedFoodEditor } from "~/features/foodlog/SavedFoodEditor"
import { SlideOver } from "~/features/foodlog/SlideOver"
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
import { T, fontFamily } from "~/ui/Text"
import { ease, exit } from "~/ui/motion"

type SearchInput = ComponentRef<typeof TextInput>
type ComposerTab = "search" | "library" | "manual"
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
const pageOf = (tab: ComposerTab) => COMPOSER_TABS.findIndex((entry) => entry.id === tab)

const displayDate = (day: string) => format(parseDayKey(day), "EEEE, MMMM d")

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
  const [libraryQuery, setLibraryQuery] = useState("")
  const [barcodeScan, setBarcodeScan] = useState<{ code: string; id: number } | null>(null)
  const [added, setAdded] = useState<{ name: string; id: number } | null>(null)
  const keyboardOpen = useKeyboardOpen()
  const searchInputRef = useRef<SearchInput>(null)
  const libraryInputRef = useRef<SearchInput>(null)

  const portion = usePortion({
    onAddCatalog: state.handleFoodSelect,
    onAddSaved: state.handleUseSavedMeal,
    onAddFrequent: state.handleUseFrequentFood,
    onAdded: (name) => setAdded({ name, id: Date.now() }),
  })

  const editingEntry = state.editingEntry != null
  const editingMeal = state.editingMeal != null
  const editingSaved = state.editingSavedMealId != null
  const slot = state.mealSlot
  const slotLabel = MEAL_SLOT_LABEL[slot]
  const portionOpen = portion.selected != null
  /** Something has slid in over the pages: the back swipe belongs to it, not to the screen. */
  const covered = portionOpen || capture != null || editingSaved || recipeOpen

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
  // Library and Quick add mount a moment after the screen, so a swipe finds them ready.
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
    goTo("library", false)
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
    else if (editingSaved) state.cancelEditSavedMeal()
    else if (recipeOpen) closeRecipe()
    else leave()
  }

  /* ── What the three capture components hand back ─────────────────────── */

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

  /** RestaurantMenuBrowser `onAdd`: the menu item goes into the meal tray, like any search result. */
  const handleRestaurantAdd: RestaurantMenuBrowserProps["onAdd"] = (food, portionChoice) => {
    state.handleFoodSelect(food, portionChoice)
  }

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

  // The tray holds the meal; the recipe builder and the editors carry their own buttons.
  const showTray =
    !editingEntry &&
    !editingSaved &&
    !portionOpen &&
    !recipeOpen &&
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
  ) : showTray ? (
    <MealTray
      state={state}
      slotLabel={slotLabel}
      keyboardOpen={keyboardOpen}
      buildingRecipe={state.showRecipeCreator}
      onBackToRecipe={() => setRecipeOpen(true)}
    />
  ) : undefined

  const browserProps = {
    savedMeals: state.savedMeals,
    recipes: state.recipes,
    mealSlot: slot,
    barcodeScan,
    suggestionRevision: state.suggestionRevision,
    onSuggestionsChanged: state.suggestionsChanged,
    onOpenRestaurants: () => {
      Keyboard.dismiss()
      setCapture("restaurant")
    },
    onCreateRecipe: () => {
      Keyboard.dismiss()
      setDraftMealItems([])
      state.setShowRecipeCreator(true)
      setRecipeOpen(true)
    },
    onAddCatalog: state.handleFoodSelect,
    onAddSaved: state.handleUseSavedMeal,
    onAddFrequent: state.handleUseFrequentFood,
    // Ingredients drop into the tray below, where the meal is assembled.
    onAddRecipe: state.handleUseRecipe,
    onSaveCatalog: state.handleSaveSearchFood,
    onEditSaved: (food: Parameters<typeof state.openEditSavedMeal>[0]) => {
      Keyboard.dismiss()
      state.openEditSavedMeal(food)
    },
    onOpenFood: portion.open,
  }

  const quickAdd = (
    <QuickAddPanel
      state={state}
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
          style={styles.back}
        >
          <ChevronLeft size={sp(5)} color={fg(0.85)} strokeWidth={2.2} />
        </Press>
        <View style={styles.headerText}>
          <T v="lg" w="semibold" numberOfLines={1} accessibilityRole="header">
            {title}
          </T>
          <T v="xs" c={mutedFg(0.8)} numberOfLines={1}>
            {subtitle}
          </T>
        </View>
      </View>

      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.body}>
          {editingEntry ? (
            quickAdd
          ) : (
            <>
              <View style={styles.tabsHeader}>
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
                  value={tab}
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

              {/* Search, Library and Quick add, side by side: swipe between them or pick a tab. */}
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
                    mode="search"
                    onQueryChange={setSearchQuery}
                    onScan={() => {
                      Keyboard.dismiss()
                      setCapture("barcode")
                    }}
                  />
                  <FoodBrowser
                    {...browserProps}
                    query={searchQuery}
                    mode="search"
                    onQueryChange={setSearchQuery}
                    added={tab === "search" ? added : null}
                  />
                </Page>
                <Page width={width} height={pagerHeight}>
                  {warm || tab === "library" ? (
                    <>
                      <FoodSearchBar
                        inputRef={libraryInputRef}
                        query={libraryQuery}
                        mode="library"
                        onQueryChange={setLibraryQuery}
                      />
                      <FoodBrowser
                        {...browserProps}
                        query={libraryQuery}
                        mode="library"
                        barcodeScan={null}
                        added={tab === "library" ? added : null}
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
                goTo("library", false)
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
              onAdd={handleRestaurantAdd}
              photoDisabled={state.vacationBlocksLog}
            />
          </SlideOver>
          <SlideOver open={portionOpen} onBack={portion.close}>
            <PortionPanel portion={portion} slotLabel={slotLabel} />
          </SlideOver>
        </View>

        {footer ? <View style={styles.footer}>{footer}</View> : null}
        {/* The home indicator's room, while the keyboard is not taking it. */}
        {!keyboardOpen ? <View style={{ height: insets.bottom }} /> : null}
      </KeyboardAvoidingView>
    </View>
  )
}

/** One page of the pager: the screen's width, the pager's height. */
function Page({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  return <View style={{ width, height }}>{children}</View>
}

/**
 * The capture component that is open. The scanner is an overlay, so it gets
 * the whole view; the photo estimator and the restaurant menus scroll by
 * themselves inside the screen's gutters.
 */
function CaptureView({
  capture,
  onClose,
  onDetected,
  onUsePrefill,
  onAdd,
  photoDisabled,
}: {
  capture: Capture | null
  onClose: () => void
  onDetected: BarcodeScannerProps["onDetected"]
  onUsePrefill: PhotoCalorieEstimatorProps["onUsePrefill"]
  onAdd: RestaurantMenuBrowserProps["onAdd"]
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
  if (capture === "restaurant") {
    return (
      <View style={styles.captureBody}>
        <RestaurantMenuBrowser onClose={onClose} onAdd={onAdd} />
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

/* ── Search / Library / Quick add ───────────────────────────────────────── */

const TAB_GAP = 2

/**
 * The web's stretched `Segmented`: a tinted thumb under the chosen tab. Here
 * the thumb rides the pages under the finger as they are swiped, and the
 * label takes the accent once a page settles.
 */
function ComposerTabs({
  value,
  position,
  onChange,
}: {
  value: ComposerTab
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
  /** Search has the scanner; the Library does not. */
  onScan?: () => void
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
      {onScan ? (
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
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    paddingLeft: sp(3),
    paddingRight: GUTTER,
    paddingTop: sp(2),
    paddingBottom: sp(3),
    borderBottomWidth: 1,
    borderBottomColor: alpha(FOOD_PRIMARY, 0.25),
  },
  back: {
    width: sp(10),
    height: sp(10),
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: white(0.05),
    borderWidth: 1,
    borderColor: white(0.08),
  },
  headerText: { flex: 1, minWidth: 0, gap: sp(0.5) },
  // The box the slide-overs cover: everything between the header and the tray.
  body: { flex: 1, overflow: "hidden" },
  captureBody: { flex: 1, paddingHorizontal: GUTTER, paddingTop: sp(2) },
  footer: {
    paddingHorizontal: sp(5),
    paddingTop: sp(3),
    paddingBottom: sp(3),
    borderTopWidth: 1,
    borderTopColor: white(0.07),
    gap: sp(2),
    backgroundColor: colors.background,
  },

  tabsHeader: {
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
