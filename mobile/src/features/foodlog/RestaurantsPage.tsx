/**
 * The Restaurants tab: every restaurant FatSecret has, as a gallery to browse
 * (FatSecret's popular chains, or all of them A–Z with a letter rail), or found
 * by name from the search bar above it. Tapping one slides its menu in
 * (RestaurantMenuView): FatSecret's items for that restaurant in sections,
 * each a food row whose + adds it to the meal and whose tap opens its
 * portion. FatSecret only, by design; when FatSecret cannot be reached the tab
 * says so instead of falling back to a hand-made catalog.
 *
 * FatSecret has no logos, so a tile shows a dish its name suggests (or its
 * initials) on a disc in a colour of its own.
 */
import { Search, Sparkles, Store, UtensilsCrossed } from "lucide-react-native"
import { useEffect, useRef, useState } from "react"
import {
  FlatList,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from "react-native"
import Animated from "react-native-reanimated"

import { rankByFoodSearch } from "@/lib/calories/food-search-ranking"
import {
  brandKey,
  compareRestaurants,
  menuItemName,
  restaurantEmoji,
  restaurantLetter,
  restaurantMonogram,
  type MenuSectionKey,
} from "@/lib/fatsecret/restaurants"

import { useApi } from "~/data/query"
import { FatSecretAttribution } from "~/features/foodlog/FatSecretAttribution"
import { FoodRow, GUTTER, ShelfCard, ShelfNote, WEB_NO_OUTLINE, controlStyle } from "~/features/foodlog/parts"
import type { CatalogFoodResult } from "~/features/foodlog/types"
import { Tx, blockCardStyle } from "~/features/hub/areas/food/parts"
import { Pulse, Reveal, useHeld } from "~/features/profile/motion"
import { alpha, fg, mutedFg, px, radius, rem, sp, ui, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"
import { enter } from "~/ui/motion"

type DirectoryResponse = { available: boolean; restaurants: string[]; popular: string[] }
type MenuResponse = {
  available: boolean
  restaurant: string
  itemCount: number
  sections: Array<{ key: MenuSectionKey; title: string; foods: CatalogFoodResult[] }>
}

/** FatSecret's lists change rarely; the server keeps them 12 hours, the app an hour. */
const DIRECTORY_FRESH = 60 * 60_000
const MENU_FRESH = 60 * 60_000

/* ── A restaurant's tile ─────────────────────────────────────────────────── */

/** Quiet colours for the tiles' discs, one per restaurant, so the wall of names has some rhythm. */
const HUES = ["#f59e0b", "#38bdf8", "#f87171", "#4ade80", "#a78bfa", "#f472b6", "#fb923c", "#2dd4bf"] as const

export function restaurantHue(name: string): string {
  const key = brandKey(name)
  let hash = 0
  for (let i = 0; i < key.length; i += 1) hash = (hash * 31 + key.charCodeAt(i)) | 0
  return HUES[Math.abs(hash) % HUES.length]!
}

/** The disc: a dish the name suggests, or the restaurant's initials, in its colour. */
function RestaurantMark({ name, size }: { name: string; size: number }) {
  const hue = restaurantHue(name)
  const emoji = restaurantEmoji(name)
  return (
    <View
      style={[
        styles.mark,
        { width: size, height: size, borderColor: alpha(hue, 0.3), backgroundColor: alpha(hue, 0.12) },
      ]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {emoji ? (
        <Tx size={size * 0.46} style={{ lineHeight: size * 0.6 }}>
          {emoji}
        </Tx>
      ) : (
        <Tx size={size * 0.34} w="semibold" c={alpha(hue, 0.95)}>
          {restaurantMonogram(name)}
        </Tx>
      )}
    </View>
  )
}

/* ── The gallery ─────────────────────────────────────────────────────────── */

const COLUMNS = 3
const TILE_GAP = sp(2)
const TILE_HEIGHT = sp(27)
const ROW_HEIGHT = TILE_HEIGHT + TILE_GAP
const LETTER_HEIGHT = sp(9)
const RAIL_WIDTH = sp(6)

type GalleryRow =
  | { type: "letter"; key: string; letter: string }
  | { type: "tiles"; key: string; names: string[] }
  | { type: "attribution"; key: string }

type Scope = "popular" | "all"

/** Names in rows of three, under a letter when browsing, as one ranked run when searching. */
function galleryRows(names: string[], lettered: boolean): GalleryRow[] {
  const rows: GalleryRow[] = []
  const pushTiles = (group: string[], prefix: string) => {
    for (let i = 0; i < group.length; i += COLUMNS) {
      rows.push({ type: "tiles", key: `${prefix}-${i}`, names: group.slice(i, i + COLUMNS) })
    }
  }
  if (!lettered) {
    pushTiles(names, "match")
  } else {
    let letter: string | null = null
    let group: string[] = []
    const flush = () => {
      if (letter == null || group.length === 0) return
      rows.push({ type: "letter", key: `letter-${letter}`, letter })
      pushTiles(group, `row-${letter}`)
    }
    for (const name of names) {
      const next = restaurantLetter(name)
      if (next !== letter) {
        flush()
        letter = next
        group = []
      }
      group.push(name)
    }
    flush()
  }
  rows.push({ type: "attribution", key: "attribution" })
  return rows
}

function rowHeight(row: GalleryRow): number {
  return row.type === "letter" ? LETTER_HEIGHT : row.type === "tiles" ? ROW_HEIGHT : sp(12)
}

/** Restaurants whose name matches what was typed: names starting with it first, the big chains next. */
function findRestaurants(all: string[], popular: Set<string>, query: string): string[] {
  const needle = brandKey(query)
  if (!needle) return []
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const scored: Array<{ name: string; score: number }> = []
  for (const name of all) {
    const key = brandKey(name)
    if (!key.includes(needle)) {
      // "olive gard", "taco b": every word typed starts a word of the name.
      const nameWords = name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
      if (!words.every((word) => nameWords.some((part) => part.startsWith(word.replace(/[^a-z0-9]/g, ""))))) continue
    }
    const score = (key.startsWith(needle) ? 0 : 2) + (popular.has(name) ? 0 : 1)
    scored.push({ name, score })
  }
  return scored.sort((a, b) => a.score - b.score || compareRestaurants(a.name, b.name)).map((entry) => entry.name)
}

export function RestaurantGallery({
  query,
  active,
  accent,
  onOpen,
}: {
  /** What was typed in the bar above. */
  query: string
  /** The tab is on screen: the list is fetched the first time it is. */
  active: boolean
  /** The block being logged into: the chosen scope chip. */
  accent: string
  onOpen: (restaurant: string) => void
}) {
  const [opened, setOpened] = useState(active)
  if (active && !opened) setOpened(true)
  const directory = useApi<DirectoryResponse>(opened ? "/api/restaurants" : null, { staleTime: DIRECTORY_FRESH })
  const [scope, setScope] = useState<Scope>("popular")
  const listRef = useRef<FlatList<GalleryRow>>(null)
  const { width } = useWindowDimensions()

  const data = directory.data
  const all = data?.available ? data.restaurants : []
  const popularList = data?.available ? data.popular : []
  const popular = new Set(popularList)
  const trimmed = query.trim()
  const searching = trimmed.length > 0
  // Without FatSecret's popular list there is only everything.
  const shownScope: Scope = popularList.length > 0 ? scope : "all"
  const names = searching ? findRestaurants(all, popular, trimmed) : shownScope === "popular" ? popularList : all
  const rows = galleryRows(names, !searching)
  const showRail = !searching && names.length > 24

  // Where each letter starts, for the rail.
  const letterOffsets = new Map<string, number>()
  {
    let offset = 0
    for (const row of rows) {
      if (row.type === "letter") letterOffsets.set(row.letter, offset)
      offset += rowHeight(row)
    }
  }
  const layout = (() => {
    const offsets: number[] = []
    let offset = 0
    for (const row of rows) {
      offsets.push(offset)
      offset += rowHeight(row)
    }
    return offsets
  })()

  // A new scope or search starts at the top.
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false })
  }, [shownScope, searching])

  const listWidth = width - GUTTER - (showRail ? RAIL_WIDTH + sp(1) : GUTTER)
  const tileWidth = Math.floor((listWidth - TILE_GAP * (COLUMNS - 1)) / COLUMNS)

  if (!opened || directory.isPending) {
    return (
      <View style={styles.fill}>
        <View style={[styles.galleryList, styles.skeletonGrid]}>
          {Array.from({ length: 9 }, (_, index) => (
            <Pulse key={index} style={[styles.tile, styles.tileSkeleton, { width: tileWidth }]}>
              <View style={styles.skeletonDisc} />
              <View style={styles.skeletonLine} />
            </Pulse>
          ))}
        </View>
      </View>
    )
  }

  if (directory.isError || (data && !data.available)) {
    return (
      <Unavailable
        title="Restaurant menus are unavailable right now"
        body="They come from FatSecret, which can't be reached at the moment. Try again in a little while."
        retrying={directory.isFetching}
        onRetry={() => void directory.refetch()}
      />
    )
  }

  function renderRow({ item }: { item: GalleryRow }) {
    if (item.type === "letter") {
      return (
        <View style={styles.letterRow}>
          <Tx size={px(11)} w="semibold" c={mutedFg(0.55)} accessibilityRole="header">
            {item.letter}
          </Tx>
          <View style={styles.letterRule} />
        </View>
      )
    }
    if (item.type === "attribution") {
      return (
        <View style={styles.attribution}>
          <FatSecretAttribution />
        </View>
      )
    }
    return (
      <View style={styles.tileRow}>
        {item.names.map((name) => (
          <Press
            key={name}
            onPress={() => onOpen(name)}
            pressedScale={0.96}
            accessibilityRole="button"
            accessibilityLabel={`${name}, open the menu`}
            style={[styles.tile, controlStyle(), { width: tileWidth }]}
          >
            <RestaurantMark name={name} size={sp(12)} />
            <Tx size={px(11)} w="medium" c={fg(0.88)} numberOfLines={2} style={styles.tileName}>
              {name}
            </Tx>
          </Press>
        ))}
      </View>
    )
  }

  const header = (
    <View style={styles.galleryHead}>
      {searching ? (
        <Tx size={px(10)} w="semibold" c={mutedFg(0.55)} style={styles.headCaption}>
          {names.length === 0
            ? "NO RESTAURANT BY THAT NAME"
            : `${names.length.toLocaleString()} RESTAURANT${names.length === 1 ? "" : "S"}`}
        </Tx>
      ) : popularList.length > 0 ? (
        <View style={styles.scopes} accessibilityRole="tablist">
          <ScopeChip
            label="Popular"
            count={popularList.length}
            icon={Sparkles}
            active={shownScope === "popular"}
            accent={accent}
            onPress={() => setScope("popular")}
          />
          <ScopeChip
            label="All A–Z"
            count={all.length}
            icon={Store}
            active={shownScope === "all"}
            accent={accent}
            onPress={() => setScope("all")}
          />
        </View>
      ) : null}
    </View>
  )

  return (
    <View style={styles.fill}>
      {header}
      {searching && names.length === 0 ? (
        <View style={styles.noMatch}>
          <Tx size={px(11)} c={mutedFg(0.65)} style={styles.noMatchText}>
            FatSecret lists chains and some local places. A dish from anywhere can still be found on the Search tab.
          </Tx>
          <FatSecretAttribution />
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={rows}
          keyExtractor={(row) => row.key}
          renderItem={renderRow}
          getItemLayout={(_, index) => ({ length: rowHeight(rows[index]!), offset: layout[index]!, index })}
          style={styles.fill}
          contentContainerStyle={[styles.galleryList, showRail && styles.galleryListRail]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          initialNumToRender={12}
          windowSize={7}
        />
      )}
      {showRail ? (
        <LetterRail
          letters={[...letterOffsets.keys()]}
          onLetter={(letter) => {
            const offset = letterOffsets.get(letter)
            if (offset != null) listRef.current?.scrollToOffset({ offset, animated: false })
          }}
        />
      ) : null}
    </View>
  )
}

function ScopeChip({
  label,
  count,
  icon: Icon,
  active,
  accent,
  onPress,
}: {
  label: string
  count: number
  icon: typeof Store
  active: boolean
  accent: string
  onPress: () => void
}) {
  return (
    <Press
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`${label}, ${count} restaurants`}
      pressedOpacity={0.7}
      style={[styles.scope, active ? { borderColor: alpha(accent, 0.45), backgroundColor: alpha(accent, 0.14) } : null]}
    >
      <Icon size={sp(3.5)} color={active ? accent : mutedFg(0.55)} strokeWidth={2} />
      <Tx size={px(11)} w="medium" c={active ? fg(0.95) : mutedFg(0.75)}>
        {label}
      </Tx>
      <Tx size={px(10)} c={mutedFg(0.5)} tabular>
        {count.toLocaleString()}
      </Tx>
    </Press>
  )
}

/**
 * The A–Z rail at the right edge, as in Contacts: tap a letter, or run a
 * finger down it, and the gallery jumps there.
 */
function LetterRail({ letters, onLetter }: { letters: string[]; onLetter: (letter: string) => void }) {
  const [height, setHeight] = useState(0)
  const current = useRef<string | null>(null)
  const step = letters.length > 0 ? height / letters.length : 0

  const pick = (event: GestureResponderEvent) => {
    if (step <= 0) return
    const index = Math.max(0, Math.min(letters.length - 1, Math.floor(event.nativeEvent.locationY / step)))
    const letter = letters[index]!
    if (letter === current.current) return
    current.current = letter
    haptic("select")
    onLetter(letter)
  }

  return (
    <View
      style={styles.rail}
      onLayout={(event: LayoutChangeEvent) => setHeight(event.nativeEvent.layout.height)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={pick}
      onResponderMove={pick}
      onResponderRelease={() => {
        current.current = null
      }}
      accessibilityLabel="Jump to a letter"
    >
      {letters.map((letter) => (
        <View key={letter} style={styles.railLetter} pointerEvents="none">
          <Tx size={px(9)} w="semibold" c={mutedFg(0.6)}>
            {letter}
          </Tx>
        </View>
      ))}
    </View>
  )
}

function Unavailable({
  title,
  body,
  retrying,
  onRetry,
}: {
  title: string
  body: string
  retrying: boolean
  onRetry: () => void
}) {
  return (
    <View style={styles.unavailable}>
      <View style={styles.unavailableIcon}>
        <Store size={sp(5)} color={mutedFg(0.4)} strokeWidth={2} />
      </View>
      <T v="sm" w="semibold" style={styles.unavailableTitle}>
        {title}
      </T>
      <Tx size={px(11)} c={mutedFg(0.65)} style={styles.unavailableBody}>
        {body}
      </Tx>
      <Press onPress={onRetry} disabled={retrying} pressedOpacity={0.6} style={[styles.retry, controlStyle()]}>
        <T v="xs" w="medium" c={fg(0.85)}>
          {retrying ? "Trying…" : "Try again"}
        </T>
      </Press>
    </View>
  )
}

/* ── A restaurant's menu ─────────────────────────────────────────────────── */

type MenuRow =
  | { type: "hero"; key: string }
  | { type: "jump"; key: string }
  | { type: "section"; key: string; sectionKey: MenuSectionKey | "matches"; title: string; foods: CatalogFoodResult[] }
  | { type: "loading"; key: string }
  | { type: "note"; key: string; text: string }
  | { type: "attribution"; key: string }

/**
 * One restaurant's menu, sliding in over the tabs: its card, a search within
 * the menu, chips that jump to a section, then the sections as the Search
 * tab's shelves. + adds an item at its serving; a tap opens its portion.
 */
export function RestaurantMenuView({
  restaurant,
  slotLabel,
  accent,
  added,
  onOpenFood,
  onAdd,
}: {
  restaurant: string
  slotLabel: string
  /** The block being logged into: the + buttons. */
  accent: string
  /** The last food added from its portion view; a new id says so again here. */
  added: { name: string; id: number } | null
  onOpenFood: (food: CatalogFoodResult) => void
  onAdd: (food: CatalogFoodResult) => void
}) {
  const menu = useApi<MenuResponse>(`/api/restaurants/menu?name=${encodeURIComponent(restaurant)}`, {
    staleTime: MENU_FRESH,
  })
  const [filter, setFilter] = useState("")
  const [addedName, setAddedName] = useState<string | null>(null)
  const heldAdded = useHeld(addedName)
  const listRef = useRef<FlatList<MenuRow>>(null)
  const hue = restaurantHue(restaurant)

  useEffect(() => {
    if (!addedName) return
    const timer = setTimeout(() => setAddedName(null), 2200)
    return () => clearTimeout(timer)
  }, [addedName])
  const addedId = added?.id
  const addedFromPortion = added?.name
  useEffect(() => {
    if (addedId != null && addedFromPortion) setAddedName(addedFromPortion)
  }, [addedId, addedFromPortion])

  const data = menu.data
  const sections = data?.available ? data.sections : []
  const itemCount = data?.available ? data.itemCount : 0
  const term = filter.trim()

  const rows: MenuRow[] = [{ type: "hero", key: "hero" }]
  if (menu.isPending) {
    rows.push({ type: "loading", key: "loading" })
  } else if (menu.isError || !data?.available) {
    rows.push({
      type: "note",
      key: "unavailable",
      text: "This menu can't be loaded right now: FatSecret isn't answering. Try again in a little while.",
    })
  } else if (itemCount === 0) {
    rows.push({ type: "note", key: "empty", text: "FatSecret has no items listed for this restaurant yet." })
  } else if (term) {
    const seen = new Set<string>()
    const everything = sections.flatMap((section) => section.foods).filter((food) => {
      if (seen.has(food.food_id)) return false
      seen.add(food.food_id)
      return true
    })
    const matches = rankByFoodSearch(everything, term, (food) => ({ name: food.food_name }), 60)
    rows.push(
      matches.length
        ? { type: "section", key: "matches", sectionKey: "matches", title: "Matches", foods: matches }
        : { type: "note", key: "no-match", text: `Nothing called “${term}” on this menu.` },
    )
  } else {
    if (sections.length > 2) rows.push({ type: "jump", key: "jump" })
    for (const section of sections) {
      rows.push({ type: "section", key: section.key, sectionKey: section.key, title: section.title, foods: section.foods })
    }
  }
  if (!menu.isPending) rows.push({ type: "attribution", key: "attribution" })

  const jumpTo = (key: MenuSectionKey) => {
    const index = rows.findIndex((row) => row.type === "section" && row.sectionKey === key)
    if (index >= 0) listRef.current?.scrollToIndex({ index, animated: true, viewOffset: sp(2) })
  }

  function renderRow({ item }: { item: MenuRow }) {
    switch (item.type) {
      case "hero":
        return (
          <View style={[blockCardStyle(hue, true), styles.hero]}>
            <View style={styles.heroTop}>
              <RestaurantMark name={restaurant} size={sp(14)} />
              <View style={styles.fill}>
                <T v="areaTitle" c={fg(0.95)} numberOfLines={2}>
                  {restaurant}
                </T>
                <Tx size={px(11)} c={mutedFg(0.65)} style={styles.heroCaption}>
                  {menu.isPending
                    ? "Loading the menu…"
                    : itemCount > 0
                      ? `${itemCount} items · + adds to ${slotLabel.toLowerCase()}`
                      : "Menu"}
                </Tx>
              </View>
            </View>
            {itemCount > 0 ? (
              <View style={[styles.menuSearch, controlStyle(filter ? hue : null)]}>
                <Search size={sp(3.5)} color={filter ? hue : mutedFg(0.5)} strokeWidth={2} />
                <MenuSearchInput value={filter} onChange={setFilter} placeholder={`Search ${restaurant}`} />
              </View>
            ) : null}
          </View>
        )
      case "jump":
        return (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={styles.jumpScroll}
            contentContainerStyle={styles.jump}
            accessibilityLabel="Menu sections"
          >
            {sections.map((section) => (
              <Press
                key={section.key}
                onPress={() => jumpTo(section.key)}
                pressedOpacity={0.6}
                accessibilityLabel={`${section.title}, ${section.foods.length} items`}
                style={styles.jumpChip}
              >
                <Tx size={px(11)} w="medium" c={fg(0.8)} numberOfLines={1}>
                  {section.title}
                </Tx>
                <Tx size={px(10)} c={mutedFg(0.5)} tabular>
                  {section.foods.length}
                </Tx>
              </Press>
            ))}
          </ScrollView>
        )
      case "section":
        return (
          <ShelfCard
            icon={item.sectionKey === "popular" ? Sparkles : item.sectionKey === "matches" ? Search : UtensilsCrossed}
            title={item.title}
            caption={`${item.foods.length}`}
            accent={item.sectionKey === "popular" ? hue : null}
          >
            <View style={styles.sectionBody}>
              {item.foods.map((food) => (
                <Animated.View key={`${item.key}-${food.food_id}`} entering={enter.fade}>
                  <FoodRow
                    name={menuItemName(food.food_name, restaurant)}
                    calories={food.calories}
                    protein={food.protein}
                    fat={food.fat}
                    carbs={food.carbs}
                    portion={food.serving_description}
                    image={food.image_url}
                    accent={accent}
                    onOpen={() => onOpenFood(food)}
                    onAdd={() => {
                      setAddedName(menuItemName(food.food_name, restaurant))
                      onAdd(food)
                    }}
                  />
                </Animated.View>
              ))}
            </View>
          </ShelfCard>
        )
      case "loading":
        return (
          <ShelfCard icon={Sparkles} title="Popular" accent={hue}>
            {[0, 1, 2, 3].map((index) => (
              <Pulse key={index} style={styles.skeletonRow}>
                <View style={styles.skeletonArt} />
                <View style={styles.skeletonLines}>
                  <View style={styles.skeletonName} />
                  <View style={styles.skeletonMeta} />
                </View>
              </Pulse>
            ))}
          </ShelfCard>
        )
      case "note":
        return (
          <View style={[blockCardStyle(null), styles.noteCard]}>
            <ShelfNote>{item.text}</ShelfNote>
            {item.key === "unavailable" ? (
              <Press onPress={() => void menu.refetch()} pressedOpacity={0.6} style={[styles.retry, controlStyle()]}>
                <T v="xs" w="medium" c={fg(0.85)}>
                  {menu.isFetching ? "Trying…" : "Try again"}
                </T>
              </Press>
            ) : null}
          </View>
        )
      case "attribution":
        return <FatSecretAttribution />
    }
  }

  return (
    <View style={styles.fill}>
      <FlatList
        ref={listRef}
        data={rows}
        keyExtractor={(row) => row.key}
        renderItem={renderRow}
        ItemSeparatorComponent={MenuGap}
        ListHeaderComponent={
          <Reveal open={addedName != null}>
            <View
              style={[styles.added, { borderColor: alpha(accent, 0.3), backgroundColor: alpha(accent, 0.08) }]}
              accessibilityLiveRegion="polite"
            >
              <T v="sm" c={fg(0.9)} numberOfLines={2} style={styles.fill}>
                {heldAdded}{" "}
                <T v="sm" c={mutedFg(0.8)}>
                  added to {slotLabel.toLowerCase()}
                </T>
              </T>
            </View>
          </Reveal>
        }
        style={styles.fill}
        contentContainerStyle={styles.menuList}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        // Every section is drawn up front, so the section chips can jump to any of them.
        initialNumToRender={40}
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          listRef.current?.scrollToOffset({ offset: index * averageItemLength, animated: false })
          setTimeout(() => listRef.current?.scrollToIndex({ index, animated: true, viewOffset: sp(2) }), 60)
        }}
      />
    </View>
  )
}

/** The menu's search field: flat, inside the restaurant's card. */
function MenuSearchInput({
  value,
  onChange,
  placeholder,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={mutedFg(0.5)}
      selectionColor={fg(0.8)}
      keyboardAppearance="dark"
      returnKeyType="search"
      autoCorrect={false}
      autoCapitalize="none"
      maxFontSizeMultiplier={1.25}
      accessibilityLabel={placeholder}
      style={styles.menuSearchInput}
    />
  )
}

function MenuGap() {
  return <View style={styles.menuGap} />
}

const styles = StyleSheet.create({
  fill: { flex: 1 },

  galleryHead: { paddingHorizontal: GUTTER, paddingTop: sp(3), paddingBottom: sp(1) },
  headCaption: { letterSpacing: px(10) * 0.08, paddingVertical: sp(1.5) },
  scopes: { flexDirection: "row", gap: sp(2) },
  scope: {
    height: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.025),
    paddingHorizontal: sp(3),
  },

  galleryList: { paddingLeft: GUTTER, paddingRight: GUTTER, paddingBottom: sp(6) },
  galleryListRail: { paddingRight: RAIL_WIDTH + sp(1) },
  letterRow: { height: LETTER_HEIGHT, flexDirection: "row", alignItems: "center", gap: sp(2), paddingTop: sp(2) },
  letterRule: { flex: 1, height: 1, backgroundColor: white(0.06) },
  tileRow: { height: ROW_HEIGHT, flexDirection: "row", gap: TILE_GAP, paddingBottom: TILE_GAP },
  tile: {
    height: TILE_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: radius["2xl"],
    paddingHorizontal: sp(2),
  },
  tileName: { textAlign: "center", lineHeight: px(11) * 1.3, minHeight: px(11) * 1.3 * 2 },
  mark: { alignItems: "center", justifyContent: "center", borderRadius: radius.full, borderWidth: 1 },
  attribution: { height: sp(12), justifyContent: "center" },

  rail: {
    position: "absolute",
    right: sp(1),
    top: sp(14),
    bottom: sp(6),
    width: RAIL_WIDTH,
    justifyContent: "center",
  },
  railLetter: { flex: 1, maxHeight: sp(5), alignItems: "center", justifyContent: "center" },

  skeletonGrid: { flexDirection: "row", flexWrap: "wrap", gap: TILE_GAP, paddingTop: sp(3) },
  tileSkeleton: { backgroundColor: white(0.03), borderWidth: 1, borderColor: white(0.05) },
  skeletonDisc: { width: sp(12), height: sp(12), borderRadius: radius.full, backgroundColor: white(0.06) },
  skeletonLine: { width: "60%", height: sp(2.5), borderRadius: 4, backgroundColor: white(0.06) },

  noMatch: { paddingHorizontal: GUTTER, paddingTop: sp(2), gap: sp(4) },
  noMatchText: { lineHeight: px(11) * 1.6 },

  unavailable: { alignItems: "center", paddingHorizontal: sp(8), paddingVertical: sp(14) },
  unavailableIcon: {
    width: sp(12),
    height: sp(12),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius["2xl"],
    backgroundColor: white(0.035),
  },
  unavailableTitle: { marginTop: sp(3), textAlign: "center" },
  unavailableBody: { marginTop: sp(1), maxWidth: rem(20), textAlign: "center", lineHeight: px(11) * 1.625 },
  retry: {
    marginTop: sp(4),
    alignSelf: "center",
    height: sp(9),
    justifyContent: "center",
    borderRadius: radius.full,
    paddingHorizontal: sp(4),
  },

  menuList: { paddingHorizontal: GUTTER, paddingTop: sp(3), paddingBottom: sp(6) },
  menuGap: { height: sp(3) },
  hero: { padding: sp(4), gap: sp(3.5) },
  heroTop: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  heroCaption: { marginTop: sp(0.5) },
  menuSearch: {
    height: sp(10),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    borderRadius: radius.xl,
    paddingHorizontal: sp(3),
  },
  menuSearchInput: {
    flex: 1,
    minWidth: 0,
    alignSelf: "stretch",
    backgroundColor: "transparent",
    paddingVertical: 0,
    paddingHorizontal: 0,
    color: fg(0.95),
    fontFamily: fontFamily.regular,
    fontSize: ui(15),
    outlineWidth: 0,
    ...WEB_NO_OUTLINE,
  },
  jumpScroll: { marginHorizontal: -GUTTER },
  jump: { gap: sp(1.5), paddingHorizontal: GUTTER },
  jumpChip: {
    height: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.025),
    paddingHorizontal: sp(3),
  },
  sectionBody: { marginTop: sp(0.5) },
  noteCard: { padding: sp(3) },
  added: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    borderRadius: radius.full,
    borderWidth: 1,
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
    marginBottom: sp(3),
  },

  skeletonRow: { flexDirection: "row", alignItems: "center", gap: sp(2.5), paddingHorizontal: sp(1.5), paddingVertical: sp(2) },
  skeletonArt: { width: sp(9), height: sp(9), borderRadius: radius.xl, backgroundColor: white(0.05) },
  skeletonLines: { flex: 1, gap: sp(2) },
  skeletonName: { height: sp(3), width: "66%", borderRadius: 4, backgroundColor: white(0.07) },
  skeletonMeta: { height: sp(2), width: "33%", borderRadius: 4, backgroundColor: white(0.04) },
})
