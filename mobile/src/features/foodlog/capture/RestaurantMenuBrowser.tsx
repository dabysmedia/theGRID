/**
 * Port of the web's RestaurantMenuBrowser.tsx: the restaurant list with its
 * search, one restaurant's menu in sections, and the portion panel of a menu
 * item (unit, amount, scaled nutrition, "Add to meal"). The menus come from
 * /api/restaurant-menu in one request and are filtered on the device, as on
 * the web.
 *
 * The component fills the space it is given and scrolls inside it (the web
 * version sits in the dialog's own scroller). `onClose`, when given, adds a
 * back link above the restaurant list.
 */
import type { RestaurantMenu, RestaurantMenuItem } from "@/lib/calories/restaurant-menu-catalog"
import {
  availableFoodUnits,
  foodPortionMultiplier,
  measurementUnitLabel,
  type FoodMeasurementUnit,
} from "@/lib/calories/measurements"
import { LinearGradient } from "expo-linear-gradient"
import * as WebBrowser from "expo-web-browser"
import { ArrowUpRight, ChevronRight, MapPin, Plus, Store } from "lucide-react-native"
import { useDeferredValue, useState, type ReactNode } from "react"
import { ActivityIndicator, FlatList, ScrollView, SectionList, StyleSheet, TextInput, View } from "react-native"

import { BackPill, CaptureButton, Description, FOOD_PRIMARY, SearchField, surfaceCard } from "~/features/foodlog/capture/parts"
import type { CatalogFoodResult, PortionSelection } from "~/features/foodlog/types"
import { Settle, useSwapped, useTween } from "~/features/profile/motion"
import { foodEmojiForLabel } from "~/features/hub/areas/food/foodLog"
import { useApi } from "~/data/query"
import { accents, alpha, colors, mutedFg, px, radius, rem, sp, ui, white } from "~/theme"
import { Segmented } from "~/ui/Field"
import { absoluteFill } from "~/ui/layout"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"
import { easeGlide } from "~/ui/motion"

export type RestaurantMenuBrowserProps = {
  onAdd: (food: CatalogFoodResult, portion: PortionSelection) => void
  /** Native only: leave the menus. Shows a back link above the restaurant list. */
  onClose?: () => void
}

const UNAVAILABLE = "Restaurant menus are unavailable."
const RED = accents.calories

export function RestaurantMenuBrowser({ onAdd, onClose }: RestaurantMenuBrowserProps) {
  const menus = useApi<{ restaurants?: RestaurantMenu[] }>("/api/restaurant-menu", { staleTime: 60 * 60_000 })
  const [query, setQuery] = useState("")
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(null)
  const [selectedFood, setSelectedFood] = useState<CatalogFoodResult | null>(null)
  // Filtering is local; deferring it keeps typing smooth on long menus.
  const normalizedQuery = useDeferredValue(query).trim().toLowerCase()

  const restaurants = Array.isArray(menus.data?.restaurants) ? menus.data.restaurants : null
  const selectedRestaurant = restaurants?.find((restaurant) => restaurant.id === selectedRestaurantId) ?? null

  if (selectedFood) {
    return (
      <Stage view="portion" forward>
        <RestaurantPortionPanel
          food={selectedFood}
          onBack={() => setSelectedFood(null)}
          onAdd={(food, portion) => {
            onAdd(food, portion)
            setSelectedFood(null)
          }}
        />
      </Stage>
    )
  }

  if (!restaurants) {
    return (
      <Stage view={menus.isLoading ? "loading" : "error"}>
        <View style={styles.fill}>
          {onClose ? (
            <View style={styles.topPad}>
              <BackPill label="Library" onPress={onClose} />
            </View>
          ) : null}
          {menus.isLoading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.mutedForeground} accessibilityLabel="Loading restaurant menus" />
            </View>
          ) : (
            <View style={styles.error}>
              <T v="sm" c={colors.destructive} accessibilityRole="alert">
                {UNAVAILABLE}
              </T>
            </View>
          )}
        </View>
      </Stage>
    )
  }

  if (selectedRestaurant) {
    return (
      <Stage view="menu" forward>
        <RestaurantMenuView
          restaurant={selectedRestaurant}
          query={query}
          normalizedQuery={normalizedQuery}
          onQueryChange={setQuery}
          onBack={() => {
            setSelectedRestaurantId(null)
            setQuery("")
          }}
          onSelect={(menuItem) => setSelectedFood(toCatalogFood(selectedRestaurant, menuItem))}
        />
      </Stage>
    )
  }

  const matchesName = (restaurant: RestaurantMenu) =>
    [restaurant.name, ...restaurant.aliases].some((name) => name.toLowerCase().includes(normalizedQuery))
  const visibleRestaurants = restaurants.filter(
    (restaurant) =>
      !normalizedQuery ||
      matchesName(restaurant) ||
      restaurant.sections.some((section) =>
        section.items.some((menuItem) => menuItem.name.toLowerCase().includes(normalizedQuery)),
      ),
  )

  return (
    <Stage view="list">
      <FlatList
        style={styles.fill}
        contentContainerStyle={styles.listContent}
        data={visibleRestaurants}
        keyExtractor={(restaurant) => restaurant.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        ItemSeparatorComponent={Gap2}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            {onClose ? <BackPill label="Library" onPress={onClose} /> : null}
            <SearchField value={query} onChangeText={setQuery} placeholder="Search restaurants or menu items" />
            <View style={styles.headingRow}>
              <T v="sm" w="semibold" accessibilityRole="header">
                Restaurant menus
              </T>
              <Description>{visibleRestaurants.length} restaurants</Description>
            </View>
          </View>
        }
        renderItem={({ item: restaurant }) => {
          const menuItems = restaurant.sections.flatMap((section) => section.items)
          const matchCount = normalizedQuery
            ? menuItems.filter((menuItem) => menuItem.name.toLowerCase().includes(normalizedQuery)).length
            : menuItems.length
          return (
            <Press
              onPress={() => {
                setSelectedRestaurantId(restaurant.id)
                // A search that found the restaurant by name would hide its whole menu.
                if (matchesName(restaurant)) setQuery("")
              }}
              pressedScale={0.985}
              style={styles.restaurant}
            >
              <RestaurantMark restaurant={restaurant} />
              <View style={styles.rowText}>
                <T v="sm" w="semibold" numberOfLines={1}>
                  {restaurant.name}
                </T>
                <Description style={styles.mt1}>
                  {normalizedQuery && matchCount > 0
                    ? `${matchCount} matching item${matchCount === 1 ? "" : "s"}`
                    : `${menuItems.length} menu items`}
                </Description>
              </View>
              <ChevronRight size={sp(4)} color={mutedFg(0.4)} strokeWidth={2} />
            </Press>
          )
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Store size={sp(6)} color={mutedFg(0.35)} strokeWidth={2} />
            <T v="sm" w="semibold" style={styles.mt3}>
              No restaurant found
            </T>
            <Description style={styles.mt1}>Try a chain name or a menu item such as “nuggets”.</Description>
          </View>
        }
        ListFooterComponent={
          <View style={styles.note}>
            <MapPin size={sp(3.5)} color={alpha(RED, 0.7)} strokeWidth={2} style={styles.noteIcon} />
            <Description style={styles.rowText}>
              US standard menu values. Portions, recipes, and availability can vary by location.
            </Description>
          </View>
        }
      />
    </Stage>
  )
}


/**
 * The one view on screen (list, menu, portion, loading): each change settles
 * the new one in, as the composer's own views do. Still on first show.
 */
function Stage({ view, forward = false, children }: { view: string; forward?: boolean; children: ReactNode }) {
  const swapped = useSwapped(view)
  // A menu or a food's portion comes in from the right (`food-detail-in`); the way back rises in (`food-browse-in`).
  return forward ? (
    <Settle key={view} animate={swapped} x={12} duration={260} easing={easeGlide} style={styles.fill}>
      {children}
    </Settle>
  ) : (
    <Settle key={view} animate={swapped} y={6} duration={220} easing={easeGlide} style={styles.fill}>
      {children}
    </Settle>
  )
}

function Gap2() {
  return <View style={styles.gap2} />
}

function RestaurantMenuView({
  restaurant,
  query,
  normalizedQuery,
  onQueryChange,
  onBack,
  onSelect,
}: {
  restaurant: RestaurantMenu
  query: string
  normalizedQuery: string
  onQueryChange: (value: string) => void
  onBack: () => void
  onSelect: (menuItem: RestaurantMenuItem) => void
}) {
  const sections = restaurant.sections
    .map((section) => ({
      id: section.id,
      name: section.name,
      data: section.items.filter((menuItem) => !normalizedQuery || menuItem.name.toLowerCase().includes(normalizedQuery)),
    }))
    .filter((section) => section.data.length > 0)

  return (
    <SectionList
      style={styles.fill}
      contentContainerStyle={styles.listContent}
      sections={sections}
      keyExtractor={(menuItem) => menuItem.id}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        <View style={styles.menuHeader}>
          <BackPill label="All restaurants" onPress={onBack} />
          <View style={styles.menuCard}>
            <RestaurantMark restaurant={restaurant} large />
            <View style={styles.rowText}>
              <T v="xl" w="semibold" accessibilityRole="header">
                {restaurant.name}
              </T>
              <Description style={styles.mt1}>{restaurant.region} standard menu</Description>
            </View>
            <Press
              onPress={() => void WebBrowser.openBrowserAsync(restaurant.sourceUrl).catch(() => {})}
              accessibilityRole="link"
              accessibilityLabel={`Open ${restaurant.sourceLabel}`}
              style={styles.sourceLink}
            >
              <ArrowUpRight size={sp(4)} color={colors.mutedForeground} strokeWidth={2} />
            </Press>
          </View>
          <SearchField value={query} onChangeText={onQueryChange} placeholder={`Search ${restaurant.name}'s menu`} />
        </View>
      }
      renderSectionHeader={({ section }) => (
        <View style={styles.sectionHeader}>
          <T v="sm" w="semibold" accessibilityRole="header">
            {section.name}
          </T>
          <Description>{section.data.length} items</Description>
        </View>
      )}
      renderSectionFooter={() => <View style={styles.gap4} />}
      ItemSeparatorComponent={Hairline}
      renderItem={({ item: menuItem }) => (
        <Press
          onPress={() => onSelect(menuItem)}
          pressedScale={0.985}
          accessibilityLabel={`${menuItem.name}, ${menuItem.calories} calories, ${menuItem.serving}. Choose a portion`}
          style={styles.menuItem}
        >
          <View style={styles.foodIcon}>
            <T size={rem(1.125)} style={styles.emoji}>
              {foodEmojiForLabel(menuItem.name)}
            </T>
          </View>
          <View style={styles.rowText}>
            <T size={ui(13)} w="medium" numberOfLines={1}>
              {menuItem.name}
            </T>
            <View style={styles.itemMeta}>
              <Meta>{menuItem.serving}</Meta>
              {menuItem.protein != null ? <Meta>P {menuItem.protein}g</Meta> : null}
              {menuItem.carbs != null ? <Meta>C {menuItem.carbs}g</Meta> : null}
              {menuItem.fat != null ? <Meta>F {menuItem.fat}g</Meta> : null}
            </View>
          </View>
          <View style={styles.itemCalories}>
            <T v="sm" w="semibold" c="rgba(254, 202, 202, 0.9)" tabular>
              {menuItem.calories}
            </T>
            <T size={px(11)} c={colors.mutedForeground}>
              cal
            </T>
          </View>
          <View style={styles.addChip}>
            <LinearGradient
              colors={["rgba(141, 25, 32, 0.42)", "rgba(76, 16, 17, 0.25)"]}
              start={{ x: 0.35, y: 0 }}
              end={{ x: 0.65, y: 1 }}
              style={absoluteFill}
            />
            <Plus size={rem(1)} color="rgba(255, 131, 130, 0.96)" strokeWidth={2} />
          </View>
        </Press>
      )}
      ListEmptyComponent={
        <View style={styles.empty}>
          <T v="sm" w="semibold">
            No menu items found
          </T>
          <Description style={styles.mt1}>Try a shorter food name.</Description>
        </View>
      }
      ListFooterComponent={
        <Description style={styles.pb2}>
          Nutrition is estimated from {restaurant.sourceLabel}. Customizations and local preparation can change these values.
        </Description>
      }
    />
  )
}

function Hairline() {
  return <View style={styles.hairline} />
}

function Meta({ children }: { children: React.ReactNode }) {
  return (
    <T size={px(11)} c={colors.mutedForeground} tabular>
      {children}
    </T>
  )
}

function RestaurantPortionPanel({
  food,
  onBack,
  onAdd,
}: {
  food: CatalogFoodResult
  onBack: () => void
  onAdd: (food: CatalogFoodResult, portion: PortionSelection) => void
}) {
  const [amount, setAmount] = useState("1")
  const [unit, setUnit] = useState<FoodMeasurementUnit>("serving")
  // Decimal keypads type a comma in some regions.
  const numericAmount = Number(amount.replace(",", "."))
  const multiplier = foodPortionMultiplier({
    amount: numericAmount,
    unit,
    basisAmount: 1,
    basisUnit: "serving",
    servingWeightG: food.serving_size_g,
  })
  const units = availableFoodUnits("serving", food.serving_size_g)
  const scale = (value: number | null) =>
    value == null || multiplier == null ? null : Math.round(value * multiplier * 10) / 10

  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={styles.portionContent}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      automaticallyAdjustKeyboardInsets
      showsVerticalScrollIndicator={false}
    >
      <BackPill label="Back to menu" onPress={onBack} />
      <View>
        <T v="xs" w="medium" c={colors.mutedForeground}>
          {food.brand_name}
        </T>
        <T v="xl" w="semibold" style={styles.mt1} accessibilityRole="header">
          {food.food_name}
        </T>
        <Description style={styles.mt1}>{food.serving_description}</Description>
      </View>

      <Segmented
        value={unit}
        color={FOOD_PRIMARY}
        onChange={(option) => {
          setUnit(option)
          if (option === "g") setAmount(String(food.serving_size_g ?? 100))
          else if (option === "oz") {
            setAmount(String(Math.round(((food.serving_size_g ?? 28.35) / 28.3495) * 10) / 10))
          } else setAmount("1")
        }}
        options={units.map((option) => ({
          value: option,
          label: option === "g" ? "Grams" : option === "oz" ? "Ounces" : "Servings",
        }))}
      />

      <View style={styles.portionCard}>
        <LinearGradient colors={[white(0.04), "transparent", alpha(RED, 0.06)]} style={absoluteFill} />
        <T v="xs" w="medium" c={colors.mutedForeground} style={styles.mb1}>
          Portion
        </T>
        <TextInput
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          inputMode="decimal"
          autoFocus
          selectTextOnFocus
          accessibilityLabel="Portion amount"
          selectionColor={FOOD_PRIMARY}
          keyboardAppearance="dark"
          style={styles.portionInput}
        />
        <T v="hudUnit" style={styles.mt1}>
          {measurementUnitLabel(unit, numericAmount)}
        </T>
      </View>

      <View style={styles.nutrition}>
        <NutritionCell label="Calories" value={scale(food.calories)} first />
        <NutritionCell label="Protein" value={scale(food.protein)} suffix="g" />
        <NutritionCell label="Carbs" value={scale(food.carbs)} suffix="g" />
        <NutritionCell label="Fat" value={scale(food.fat)} suffix="g" />
      </View>

      <CaptureButton
        color={FOOD_PRIMARY}
        icon={Plus}
        disabled={multiplier == null}
        onPress={() => {
          if (multiplier == null) return
          onAdd(food, { amount: numericAmount, unit, multiplier })
        }}
      >
        Add to meal
      </CaptureButton>
    </ScrollView>
  )
}

function RestaurantMark({ restaurant, large = false }: { restaurant: RestaurantMenu; large?: boolean }) {
  const size = large ? sp(12) : sp(11)
  return (
    <View style={[styles.mark, { width: size, height: size }]} accessibilityElementsHidden importantForAccessibility="no">
      <T size={large ? rem(0.875) : rem(0.75)} w="semibold" c={RED} numberOfLines={1}>
        {restaurant.shortName}
      </T>
    </View>
  )
}

function NutritionCell({
  label,
  value,
  suffix = "",
  first = false,
}: {
  label: string
  value: number | null
  suffix?: string
  first?: boolean
}) {
  // A new portion runs the number to its new value.
  const shown = Math.round(useTween(value ?? 0, 300) * 10) / 10
  return (
    <View style={[styles.cell, first ? null : styles.cellDivider]}>
      <T v="hudStatSm">{value == null ? "—" : `${shown}${suffix}`}</T>
      <T size={px(11)} c={colors.mutedForeground} style={styles.mt1}>
        {label}
      </T>
    </View>
  )
}

function toCatalogFood(restaurant: RestaurantMenu, menuItem: RestaurantMenuItem): CatalogFoodResult {
  return {
    food_id: `restaurant:${restaurant.id}:${menuItem.id}`,
    food_name: menuItem.name,
    brand_name: restaurant.name,
    food_type: "Restaurant",
    serving_description: menuItem.serving,
    serving_size_g: menuItem.servingSizeG ?? null,
    calories: menuItem.calories,
    protein: menuItem.protein,
    carbs: menuItem.carbs,
    fat: menuItem.fat,
    image_url: null,
    source: "restaurant",
  }
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  topPad: { paddingTop: sp(1) },
  listContent: { paddingBottom: sp(6), flexGrow: 1 },
  // space-y-5, then the heading row with `mt-2` before the cards
  listHeader: { gap: sp(5), paddingBottom: sp(2) },
  headingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(3) },
  gap2: { height: sp(2) },
  gap4: { height: sp(4) },
  mt1: { marginTop: sp(1) },
  mt3: { marginTop: sp(3) },
  mb1: { marginBottom: sp(1) },
  pb2: { paddingBottom: sp(2) },
  rowText: { flex: 1, minWidth: 0 },
  // min-h-64 flex items-center justify-center
  loading: { minHeight: sp(64), alignItems: "center", justifyContent: "center" },
  // rounded-2xl border border-destructive/20 bg-destructive/[0.06] px-4 py-5
  error: {
    paddingHorizontal: sp(4),
    paddingVertical: sp(5),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: alpha(colors.destructive, 0.2),
    backgroundColor: alpha(colors.destructive, 0.06),
  },
  // surfaceCardInteractive flex min-h-20 items-center gap-3 p-3
  restaurant: { ...surfaceCard, minHeight: sp(20), flexDirection: "row", alignItems: "center", gap: sp(3), padding: sp(3) },
  // rounded-xl border border-[#ef4444]/20 bg-[#ef4444]/[0.08]
  mark: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(RED, 0.2),
    backgroundColor: alpha(RED, 0.08),
  },
  empty: { alignItems: "center", paddingVertical: sp(10) },
  // surfaceCard px-3 py-3, one `space-y-5` below the list
  note: { ...surfaceCard, flexDirection: "row", gap: sp(2), padding: sp(3), marginTop: sp(5) },
  noteIcon: { marginTop: sp(0.5) },
  menuHeader: { gap: sp(4), paddingBottom: sp(4) },
  menuCard: { ...surfaceCard, flexDirection: "row", alignItems: "center", gap: sp(3), padding: sp(4) },
  // Button outline, size icon: 2.75rem square, rounded-xl
  sourceLink: {
    width: sp(11),
    height: sp(11),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
    paddingBottom: sp(2),
    borderBottomWidth: 1,
    borderBottomColor: white(0.1),
  },
  hairline: { height: 1, backgroundColor: white(0.1) },
  // flex min-h-16 w-full items-center gap-3 py-2.5
  menuItem: { minHeight: sp(16), flexDirection: "row", alignItems: "center", gap: sp(3), paddingVertical: sp(2.5) },
  // FoodFallbackIcon: size-10 rounded-xl border border-white/10 bg-white/[0.025] text-lg
  foodIcon: {
    width: sp(10),
    height: sp(10),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.025),
  },
  emoji: { lineHeight: rem(1.125) * 1.3 },
  itemMeta: { flexDirection: "row", flexWrap: "wrap", columnGap: sp(2), marginTop: sp(1) },
  itemCalories: { width: sp(14), alignItems: "flex-end" },
  // .food-search-add-chip inside the dialog: 44px, 0.75rem corners, red glass
  addChip: {
    width: 44,
    height: 44,
    // The web chip overhangs the row by 0.25rem each side; the list would clip the right overhang here.
    marginVertical: -sp(2),
    marginLeft: -sp(1),
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: alpha(FOOD_PRIMARY, 0.32),
  },
  portionContent: { gap: sp(5), paddingBottom: sp(6) },
  // rounded-xl border border-white/10 bg-gradient-to-b from-white/[0.04] via-transparent to-[#ef4444]/[0.06] px-4 py-5
  portionCard: {
    alignItems: "center",
    overflow: "hidden",
    paddingHorizontal: sp(4),
    paddingVertical: sp(5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.1),
  },
  portionInput: {
    alignSelf: "stretch",
    height: sp(14),
    padding: 0,
    textAlign: "center",
    color: colors.foreground,
    fontFamily: fontFamily.semibold,
    fontSize: ui(16),
    fontVariant: ["tabular-nums"],
    outlineWidth: 0,
  },
  // grid grid-cols-4 divide-x divide-white/10 border-y border-white/10 py-3
  nutrition: {
    flexDirection: "row",
    paddingVertical: sp(3),
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: white(0.1),
  },
  cell: { flex: 1, alignItems: "center", paddingHorizontal: sp(1) },
  cellDivider: { borderLeftWidth: 1, borderLeftColor: white(0.1) },
})
