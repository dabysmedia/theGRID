/**
 * Restaurants from FatSecret: the directory (their restaurant brand names) and
 * a restaurant's menu.
 *
 * FatSecret has no menu endpoint. A menu is the restaurant's branded foods,
 * found by searching its exact brand name with `food_type=brand` and keeping
 * only items whose brand is that restaurant (the search also returns other
 * brands' foods that mention the words). Their order is FatSecret's ranking,
 * which puts the best-known items first, so the first few make "Popular".
 * Each item's sub-categories ("Sandwiches", "Chicken", "Breakfast Items", …)
 * place it in one menu section.
 *
 * Pure functions only (no network), shared by the server routes, the tests
 * and the app (names, letters and tile emoji).
 */
import type { FoodSearchItem } from "@/lib/calories/open-food-facts"
import { asArray, mapFatSecretFood, type FatSecretFood } from "@/lib/fatsecret/map"

/** Accents split off their letters, where the engine can (the app's Hermes may not). */
function decompose(text: string): string {
  return typeof text.normalize === "function" ? text.normalize("NFKD") : text
}

/** A brand name compared without case, accents, spacing or punctuation ("Chick-Fil-A" = "Chick-fil-A"). */
export function brandKey(name: string): string {
  return decompose(name)
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "")
}

/** Every restaurant once, in A–Z order (FatSecret's lists repeat a few names). */
export function restaurantDirectory(lists: ReadonlyArray<ReadonlyArray<unknown>>): string[] {
  const byKey = new Map<string, string>()
  for (const list of lists) {
    for (const raw of list) {
      if (typeof raw !== "string") continue
      const name = raw.trim().replace(/\s+/g, " ")
      const key = brandKey(name)
      if (!key || byKey.has(key)) continue
      byKey.set(key, name)
    }
  }
  return [...byKey.values()].sort(compareRestaurants)
}

export function compareRestaurants(a: string, b: string): number {
  return a.localeCompare(b, "en", { sensitivity: "base", numeric: true })
}

/** The letter a restaurant is filed under in the A–Z gallery; "#" for digits and symbols. */
export function restaurantLetter(name: string): string {
  const first = decompose(name.trim()).charAt(0).toUpperCase()
  return first >= "A" && first <= "Z" ? first : "#"
}

/* ── Menu sections ──────────────────────────────────────────────────────── */

export type MenuSectionKey =
  | "popular"
  | "breakfast"
  | "burgers"
  | "sandwiches"
  | "pizza"
  | "mexican"
  | "chicken"
  | "salads"
  | "soups"
  | "bowls"
  | "sides"
  | "bakery"
  | "desserts"
  | "drinks"
  | "sauces"
  | "kids"
  | "more"

export const MENU_SECTION_TITLE: Record<MenuSectionKey, string> = {
  popular: "Popular",
  breakfast: "Breakfast",
  burgers: "Burgers",
  sandwiches: "Sandwiches & wraps",
  pizza: "Pizza",
  mexican: "Tacos & burritos",
  chicken: "Chicken",
  salads: "Salads",
  soups: "Soups",
  bowls: "Entrées & bowls",
  sides: "Sides",
  bakery: "Bakery",
  desserts: "Desserts & shakes",
  drinks: "Drinks",
  sauces: "Sauces & add-ons",
  kids: "Kids",
  more: "More",
}

/**
 * Which section an item goes in, tried in this order: an item tagged
 * "Breakfast Items" and "Sandwiches" is breakfast; "Sandwiches" and "Chicken"
 * is a sandwich; a "Chicken Salad" is a salad. Words are matched inside each
 * sub-category (FatSecret writes "Chicken Nuggets", "Soft Serve Ice Creams"),
 * and in the item's name when it has no sub-category we know.
 */
type FiledSection = Exclude<MenuSectionKey, "popular" | "more">
const SECTION_RULES: ReadonlyArray<{ key: FiledSection; words: RegExp }> = [
  { key: "kids", words: /\bkid|children|happy meal/ },
  { key: "breakfast", words: /breakfast|pancake|waffle(?!.*fries)|omelet|hash ?brown|oatmeal|biscuit|\beggs?\b|egg bites/ },
  { key: "salads", words: /salad(?! mix)/ },
  { key: "soups", words: /soup|\bchili\b(?![- ](lime|corn|cheese|dog|sauce|crisp))|chowder|\bstew\b|bisque/ },
  { key: "burgers", words: /burger|big mac|quarter pounder|mcdouble|whopper|baconator|\bmcrib\b/ },
  { key: "pizza", words: /pizza|calzone|stromboli/ },
  { key: "mexican", words: /taco|burrito|quesadilla|nacho|enchilada|fajita(?! vegetables)|tostada|chalupa|gordita|tamale|mexican/ },
  { key: "sandwiches", words: /sandwich|\bwraps?\b|\bsubs?\b|hoagie|panini|\bmelt\b|\bclub\b|hot dog|\bsliders?\b|gyro|\bpita\b|\bpocket\b/ },
  { key: "bowls", words: /\bbowls?\b|entr[eé]e|\bplates?\b|platter|dinner|pasta|noodle|spaghetti|fettuccine|ravioli|lasagna|gnocchi|parmigiana|fried rice|\bmeals?\b|combo|seafood|\bfish\b|shrimp|steak|\bbeef\b|\bpork\b|meatball|sausages?\b(?!.*(biscuit|muffin|burrito|egg))|barbacoa|carnitas|sofritas|\btofu\b/ },
  { key: "chicken", words: /chicken|nugget|tender|\bwings?\b|filet|fillet/ },
  { key: "drinks", words: /beverage|drink|coffee|espresso|latte|cappuccino|macchiato|mocha|frappuccino|cortado|cold brew|\bteas?\b|lemonade|limeade|agua fresca|soda|juice|smoothie|refresher|\bcola\b|\bcoke\b|pepsi|sprite|dr pepper|fanta|\bfloat\b|\bwater\b|\bmilk\b(?! ?shake)|hot chocolate|cocoa|energy|beer|wine|alcohol|cocktail|margarita|sangria/ },
  { key: "desserts", words: /dessert|shake|ice cream|frozen|sundae|mcflurry|blizzard|cookie|brownie|blondie|\bpies?\b|cake|donut|doughnut|pastr|danish|cinnamon roll|candy|fudge|custard|parfait|mousse|tiramisu|\btreats?\b/ },
  { key: "sides", words: /\bsides?\b|fries|french fr|potato|\bchips\b|onion ring|mac(aroni)? (and|&) cheese|slaw|fruit|\bcorn\b|\bbeans\b|\brice\b|vegetable|broccoli|lettuce|salad mix|greens|spinach|appetizer|snack|breadstick|\btots\b/ },
  { key: "bakery", words: /bread|bagel|muffin|\brolls?\b|baguette|croissant|scone|loaf|pull-apart|pretzel|bakery|\btoast\b/ },
  { key: "sauces", words: /sauce|dressing|\bdips?\b|condiment|spread|syrup|honey|jelly|\bjam\b|ketchup|mustard|mayo|salsa|gravy|\bbutter\b|cream cheese|sour cream|guacamole|queso|topping|seasoning|creamer/ },
  // Add-ons: a slice of cheese, bacon, a bun, croutons (not a grilled cheese or mac and cheese, filed above).
  { key: "sauces", words: /^(?!.*grilled)(.* )?cheese$|\bbacon\b|\bbuns?\b|\bpatty\b|croutons|pickles|\bonions?\b/ },
]

/** The order sections are shown in, a menu's own order: mains, then sides, sweets, drinks and extras. */
const DISPLAY_ORDER: ReadonlyArray<Exclude<MenuSectionKey, "popular">> = [
  "breakfast",
  "burgers",
  "sandwiches",
  "chicken",
  "pizza",
  "mexican",
  "bowls",
  "salads",
  "soups",
  "sides",
  "bakery",
  "kids",
  "desserts",
  "drinks",
  "sauces",
  "more",
]

/** A menu section key for one item; "more" when nothing fits. */
export function menuSectionOf(subCategories: ReadonlyArray<string>, name: string): Exclude<MenuSectionKey, "popular"> {
  const tags = subCategories.map((tag) => tag.toLowerCase())
  if (tags.length) {
    for (const rule of SECTION_RULES) {
      if (tags.some((tag) => rule.words.test(tag))) return rule.key
    }
  }
  // No tags (or none we know): the item's own name, which is noisier, so only
  // after the tags.
  const lower = name.toLowerCase()
  for (const rule of SECTION_RULES) {
    if (rule.words.test(lower)) return rule.key
  }
  return "more"
}

function subCategoriesOf(food: FatSecretFood): string[] {
  const raw = (food as { food_sub_categories?: { food_sub_category?: unknown } | null }).food_sub_categories
  return asArray(raw?.food_sub_category as string | string[] | undefined).filter(
    (tag): tag is string => typeof tag === "string" && tag.trim() !== "",
  )
}

/**
 * "Waffle Potato Fries - Medium" and "… - Large" are one dish in three sizes,
 * as are "Cold Brew (Grande)" and "Cold Brew (Venti)".
 */
export function dishBase(name: string): string {
  return name
    .split(/\s+-\s+/)[0]!
    .replace(/\s*\([^)]*\)\s*$/, "")
    .trim()
    .toLowerCase()
}

export interface RestaurantMenuSection {
  key: MenuSectionKey
  title: string
  foods: FoodSearchItem[]
}

export interface RestaurantMenu {
  restaurant: string
  sections: RestaurantMenuSection[]
  /** Distinct menu items (Popular repeats some of them). */
  itemCount: number
}

/** How many of FatSecret's top-ranked items lead the menu as "Popular". */
export const POPULAR_COUNT = 8

/**
 * The menu from brand-search pages, in FatSecret's order. Keeps only this
 * restaurant's items, once each, and files them in sections; sizes of one dish
 * stay together where the dish first appears.
 */
export function buildRestaurantMenu(restaurant: string, foods: ReadonlyArray<FatSecretFood>): RestaurantMenu {
  const key = brandKey(restaurant)
  const seen = new Set<string>()
  const items: Array<{ food: FoodSearchItem; section: Exclude<MenuSectionKey, "popular"> }> = []
  for (const raw of foods) {
    if (typeof raw.brand_name !== "string" || brandKey(raw.brand_name) !== key) continue
    const food = mapFatSecretFood(raw)
    if (!food || seen.has(food.food_id)) continue
    seen.add(food.food_id)
    items.push({ food, section: menuSectionOf(subCategoriesOf(raw), food.food_name) })
  }

  // One dish's sizes side by side, at the rank of its best-known size.
  const firstRank = new Map<string, number>()
  items.forEach(({ food }, index) => {
    const base = dishBase(food.food_name)
    if (!firstRank.has(base)) firstRank.set(base, index)
  })
  const ordered = items
    .map((item, index) => ({ ...item, index, rank: firstRank.get(dishBase(item.food.food_name)) ?? index }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)

  const sections: RestaurantMenuSection[] = []
  // Popular: the top-ranked dishes, one size each.
  const popular: FoodSearchItem[] = []
  const popularDishes = new Set<string>()
  for (const { food } of items) {
    if (popular.length >= POPULAR_COUNT) break
    const base = dishBase(food.food_name)
    if (popularDishes.has(base)) continue
    popularDishes.add(base)
    popular.push(food)
  }
  // A short menu is shown whole once; Popular would only repeat it.
  if (items.length > POPULAR_COUNT * 2) sections.push({ key: "popular", title: MENU_SECTION_TITLE.popular, foods: popular })

  for (const sectionKey of DISPLAY_ORDER) {
    const foodsIn = ordered.filter((item) => item.section === sectionKey).map((item) => item.food)
    if (foodsIn.length) sections.push({ key: sectionKey, title: MENU_SECTION_TITLE[sectionKey], foods: foodsIn })
  }
  return { restaurant, sections, itemCount: items.length }
}

/**
 * How many brand-search pages a menu still needs: stop at `maxPages`, at a
 * short page (the search ran out), or when a page brought almost nothing of
 * this restaurant's (the search has moved on to other brands).
 */
export function wantsNextMenuPage(input: {
  pagesFetched: number
  maxPages: number
  lastPageSize: number
  lastPageMatches: number
  pageSize: number
}): boolean {
  if (input.pagesFetched >= input.maxPages) return false
  if (input.lastPageSize < input.pageSize) return false
  return input.lastPageMatches >= Math.ceil(input.pageSize * 0.2)
}

/* ── Display helpers (the app) ──────────────────────────────────────────── */

/**
 * A menu item's name without its restaurant's name in front, which the menu
 * already says ("Chick-fil-A Waffle Potato Fries - Medium" → "Waffle Potato
 * Fries - Medium"). Kept whole when too little would remain ("Chick-fil-A
 * Sauce" stays as it is).
 */
export function menuItemName(name: string, restaurant: string): string {
  const key = brandKey(restaurant)
  if (!key) return name
  const words = name.split(/\s+/)
  for (let take = 1; take <= Math.min(words.length - 1, 6); take += 1) {
    const head = brandKey(words.slice(0, take).join(" "))
    if (head === key) {
      const rest = words.slice(take).join(" ").replace(/^[-–:·\s]+/, "")
      const restWords = rest.split(/\s+/).filter((word) => /[a-z]/i.test(word))
      return restWords.length >= 2 ? rest : name
    }
    if (!key.startsWith(head)) break
  }
  return name
}

const RESTAURANT_EMOJI: ReadonlyArray<[RegExp, string]> = [
  [/pizza|papa john|domino|little caesar|sbarro/, "🍕"],
  [/burger|five guys|whataburger|in-n-out|shake shack|mcdonald|wendy|white castle|sonic|carl's jr|hardee|culver|a&w/, "🍔"],
  [/taco|burrito|chipotle|qdoba|moe's|del taco|baja|mexican|cantina|tortilla|el pollo|salsa|cafe rio|mexi/, "🌮"],
  [/chick-fil-a|chicken|wing|popeyes|kfc|bojangles|raising cane|zaxby|church's|pollo|nando/, "🍗"],
  [/starbucks|coffee|caffe|café|espresso|dunkin|tim hortons|peet|caribou|dutch bros|bean/, "☕"],
  [/donut|doughnut|krispy|kreme/, "🍩"],
  [/bagel|einstein|bruegger/, "🥯"],
  [/bread|bakery|panera|boulangerie|baguette|au bon pain|boudin/, "🥖"],
  [/ice cream|creamery|frozen|yogurt|froyo|dairy queen|baskin|cold stone|ben & jerry|gelato|custard|maggie moo|braum/, "🍦"],
  [/sushi|japanese|teriyaki|hibachi|benihana|ramen/, "🍣"],
  [/wok|panda|china|chinese|asian|mongolian|pei wei|pho|thai|noodle|mama fu|manchu/, "🥡"],
  [/subway|sandwich|sub\b|subs\b|deli|jimmy john|jersey mike|firehouse|potbelly|quizno|blimpie|schlotzsky|which wich|hoagie/, "🥪"],
  [/bbq|bar-b-q|barbecue|smokehouse|dickey|famous dave|rib/, "🍖"],
  [/seafood|fish|shrimp|crab|lobster|red lobster|long john|captain d|oyster/, "🦞"],
  [/steak|outback|longhorn|texas roadhouse|ruth|chophouse/, "🥩"],
  [/pretzel|auntie anne/, "🥨"],
  [/smoothie|juice|jamba|tropical|robeks/, "🥤"],
  [/salad|greens|sweetgreen|chopt|mad greens|zupas/, "🥗"],
  [/pasta|italian|olive garden|maggiano|buca|carrabba|spaghetti|noodles & company/, "🍝"],
  [/boba|bubble tea|\btea\b|kung fu|teavana/, "🧋"],
  [/pancake|waffle|ihop|denny|cracker barrel|bob evans|first watch|breakfast|perkins|village inn/, "🥞"],
  [/cookie|crumbl|insomnia|mrs\. fields/, "🍪"],
  [/cake|cheesecake|cinnabon|dessert|pie\b|pies\b|sweet/, "🍰"],
  [/hot dog|wienerschnitzel|nathan/, "🌭"],
  [/mediterranean|greek|gyro|falafel|cava|zoe's|kebab|maoz/, "🥙"],
  [/7-eleven|wawa|sheetz|circle k|casey|quiktrip|speedway/, "🏪"],
]

/** A tile picture for a restaurant (FatSecret has no logos): a dish its name suggests, or null for a monogram. */
export function restaurantEmoji(name: string): string | null {
  const lower = name.toLowerCase()
  for (const [words, emoji] of RESTAURANT_EMOJI) if (words.test(lower)) return emoji
  return null
}

/** The monogram on a tile without a dish: the first letters of the first two words. */
export function restaurantMonogram(name: string): string {
  // No \p{L}: the app runs this too, and plain ranges keep the regex safe everywhere.
  const words = decompose(name)
    .replace(/[\u0300-\u036f'’]/g, "")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
  const letters = words.slice(0, 2).map((word) => word.charAt(0).toUpperCase())
  return letters.join("") || "?"
}
