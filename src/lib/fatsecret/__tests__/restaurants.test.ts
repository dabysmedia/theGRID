import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  __setFatSecretFetchForTests,
  fatSecretStatus,
  getFatSecretFood,
  getFatSecretRestaurantMenu,
  getFatSecretRestaurants,
} from "@/lib/fatsecret/client"
import type { FatSecretFood } from "@/lib/fatsecret/map"
import {
  brandKey,
  buildRestaurantMenu,
  menuItemName,
  menuSectionOf,
  restaurantDirectory,
  restaurantEmoji,
  restaurantLetter,
  restaurantMonogram,
  wantsNextMenuPage,
} from "@/lib/fatsecret/restaurants"

/** A made-up brand food with one serving (not FatSecret's real records). */
function item(id: number, name: string, brand: string, tags: string[] = [], calories = 300): FatSecretFood {
  return {
    food_id: String(id),
    food_name: name,
    food_type: "Brand",
    brand_name: brand,
    food_sub_categories: tags.length ? { food_sub_category: tags.length === 1 ? tags[0] : tags } : undefined,
    servings: {
      serving: {
        serving_id: String(id + 100000),
        serving_description: "1 serving",
        metric_serving_amount: "150.000",
        metric_serving_unit: "g",
        is_default: "1",
        calories: String(calories),
        carbohydrate: "30",
        protein: "20",
        fat: "10",
      },
    },
  } as FatSecretFood
}

describe("restaurant names", () => {
  it("compares brands without case, punctuation or '&'", () => {
    expect(brandKey("Chick-Fil-A")).toBe(brandKey("Chick-fil-A"))
    expect(brandKey("Ben & Jerry's")).toBe(brandKey("Ben and Jerrys"))
    expect(brandKey("Café Rio")).toBe(brandKey("Cafe Rio"))
  })

  it("merges FatSecret's lists into one A–Z directory, each restaurant once", () => {
    const directory = restaurantDirectory([
      ["Ben & Jerry's", "Arby's", "Ben & Jerry's", 42 as unknown as string],
      ["7-Eleven", "arby's", "Zaxby's", "Applebee's"],
    ])
    expect(directory).toEqual(["7-Eleven", "Applebee's", "Arby's", "Ben & Jerry's", "Zaxby's"])
  })

  it("files a restaurant under its letter, digits under #", () => {
    expect(restaurantLetter("Zaxby's")).toBe("Z")
    expect(restaurantLetter("b.good")).toBe("B")
    expect(restaurantLetter("7-Eleven")).toBe("#")
  })

  it("gives tiles a dish when the name suggests one, otherwise a monogram", () => {
    expect(restaurantEmoji("Marco's Pizza")).toBe("🍕")
    expect(restaurantEmoji("Starbucks")).toBe("☕")
    expect(restaurantEmoji("Chipotle Mexican Grill")).toBe("🌮")
    expect(restaurantEmoji("Applebee's")).toBeNull()
    expect(restaurantMonogram("Applebee's")).toBe("A")
    expect(restaurantMonogram("Bob Evans")).toBe("BE")
  })

  it("drops the restaurant's name from an item only when enough is left", () => {
    expect(menuItemName("Chick-Fil-A Waffle Potato Fries - Medium", "Chick-fil-A")).toBe("Waffle Potato Fries - Medium")
    expect(menuItemName("Chick-fil-A Sauce", "Chick-fil-A")).toBe("Chick-fil-A Sauce")
    expect(menuItemName("8 ct Chick-fil-A Nuggets", "Chick-fil-A")).toBe("8 ct Chick-fil-A Nuggets")
    expect(menuItemName("Panera Bread Broccoli Cheddar Soup", "Panera Bread")).toBe("Broccoli Cheddar Soup")
  })
})

describe("menu sections", () => {
  it("files items by FatSecret's sub-categories, first rule that fits", () => {
    expect(menuSectionOf(["French Fries", "Sides"], "Waffle Potato Fries")).toBe("sides")
    expect(menuSectionOf(["Sandwiches", "Chicken"], "Spicy Chicken Sandwich")).toBe("sandwiches")
    expect(menuSectionOf(["Chicken Nuggets"], "8 ct Nuggets")).toBe("chicken")
    expect(menuSectionOf(["Biscuits", "Breakfast Items"], "Sausage Biscuit")).toBe("breakfast")
    expect(menuSectionOf(["Milk Shakes"], "Cookies & Cream Milkshake")).toBe("desserts")
    expect(menuSectionOf(["Lemonade", "Beverages"], "Lemonade - Large")).toBe("drinks")
    expect(menuSectionOf(["Barbecue Sauce", "Sauces"], "Barbeque Sauce")).toBe("sauces")
    expect(menuSectionOf(["Soups", "Cheddar Cheese", "Broccoli"], "Broccoli Cheddar - Cup")).toBe("soups")
    expect(menuSectionOf(["Bagels"], "Asiago Cheese Bagel")).toBe("bakery")
    expect(menuSectionOf(["Cheese"], "Pepper Jack Cheese")).toBe("sauces")
    expect(menuSectionOf(["Mozzarella Cheese", "Cheese", "Snacks"], "Fried Mozzarella")).toBe("sides")
    expect(menuSectionOf(["White Rice", "Rice"], "Cilantro-Lime White Rice")).toBe("sides")
    expect(menuSectionOf(["Beer", "Alcohol"], "Draft Beer")).toBe("drinks")
  })

  it("falls back to the item's name, then to More", () => {
    expect(menuSectionOf([], "Iced Caramel Macchiato")).toBe("drinks")
    expect(menuSectionOf([], "Honey BBQ Wings")).toBe("chicken")
    expect(menuSectionOf([], "Chocolate Chip Cookie")).toBe("desserts")
    expect(menuSectionOf([], "Chili Lime Chips")).toBe("sides")
    expect(menuSectionOf([], "Butter Croissant")).toBe("bakery")
    expect(menuSectionOf([], "Bacon McDouble")).toBe("burgers")
    expect(menuSectionOf([], "Crispy Grilled Cheese on Sourdough")).toBe("more")
    expect(menuSectionOf(["Nuts"], "Roasted Almonds")).toBe("more")
  })

  it("builds a menu of this restaurant's items only, with Popular first and sizes kept together", () => {
    const foods: FatSecretFood[] = [
      item(1, "Chick-Fil-A Waffle Potato Fries - Medium", "Chick-Fil-A", ["French Fries", "Sides"]),
      item(2, "Chick-fil-A Chicken Sandwich", "Chick-fil-A", ["Sandwiches", "Chicken"]),
      item(3, "Spicy Chicken Sandwich", "Chick-fil-A", ["Sandwiches", "Chicken"]),
      item(4, "Chicken Biscuit", "Other Brand", ["Breakfast Items"]),
      item(5, "8 ct Nuggets", "Chick-fil-A", ["Chicken Nuggets"]),
      item(6, "Chick-Fil-A Waffle Potato Fries - Small", "Chick-fil-A", ["French Fries", "Sides"]),
      ...Array.from({ length: 14 }, (_, i) => item(10 + i, `Sauce ${i}`, "Chick-fil-A", ["Sauces"])),
      item(2, "Chick-fil-A Chicken Sandwich", "Chick-fil-A", ["Sandwiches", "Chicken"]),
      item(7, "Chick-Fil-A Waffle Potato Fries - Large", "Chick-fil-A", ["French Fries", "Sides"]),
    ]
    const menu = buildRestaurantMenu("Chick-fil-A", foods)
    expect(menu.itemCount).toBe(20)
    expect(menu.sections.map((section) => section.key)).toEqual(["popular", "sandwiches", "chicken", "sides", "sauces"])
    const popular = menu.sections[0]!.foods.map((food) => food.food_name)
    // One size of the fries, then the next dishes in FatSecret's order.
    expect(popular.slice(0, 4)).toEqual([
      "Chick-Fil-A Waffle Potato Fries - Medium",
      "Chick-fil-A Chicken Sandwich",
      "Spicy Chicken Sandwich",
      "8 ct Nuggets",
    ])
    expect(popular).toHaveLength(8)
    const sides = menu.sections.find((section) => section.key === "sides")!.foods.map((food) => food.food_name)
    expect(sides).toEqual([
      "Chick-Fil-A Waffle Potato Fries - Medium",
      "Chick-Fil-A Waffle Potato Fries - Small",
      "Chick-Fil-A Waffle Potato Fries - Large",
    ])
    const sandwich = menu.sections[1]!.foods[0]!
    expect(sandwich.source).toBe("fatsecret")
    expect(sandwich.fatsecret_food_id).toBe("2")
    expect(sandwich.fatsecret_serving_id).toBe("100002")
  })

  it("keeps a drink's sizes together, as FatSecret writes them in brackets", () => {
    const menu = buildRestaurantMenu("Cafe", [
      item(1, "Cold Brew (Grande)", "Cafe", ["Coffee"]),
      item(2, "Latte (Tall)", "Cafe", ["Coffee"]),
      item(3, "Cold Brew (Venti)", "Cafe", ["Coffee"]),
    ])
    expect(menu.sections[0]!.foods.map((food) => food.food_name)).toEqual([
      "Cold Brew (Grande)",
      "Cold Brew (Venti)",
      "Latte (Tall)",
    ])
  })

  it("leaves Popular out of a short menu", () => {
    const menu = buildRestaurantMenu("Tiny Diner", [item(1, "Pancakes", "Tiny Diner", ["Breakfast Items"])])
    expect(menu.sections.map((section) => section.key)).toEqual(["breakfast"])
  })

  it("asks for another page only while the search still returns this restaurant", () => {
    const base = { maxPages: 4, pageSize: 50 }
    expect(wantsNextMenuPage({ ...base, pagesFetched: 1, lastPageSize: 50, lastPageMatches: 50 })).toBe(true)
    expect(wantsNextMenuPage({ ...base, pagesFetched: 4, lastPageSize: 50, lastPageMatches: 50 })).toBe(false)
    expect(wantsNextMenuPage({ ...base, pagesFetched: 1, lastPageSize: 31, lastPageMatches: 31 })).toBe(false)
    expect(wantsNextMenuPage({ ...base, pagesFetched: 2, lastPageSize: 50, lastPageMatches: 3 })).toBe(false)
  })
})

type Handler = (url: URL) => unknown

function fakeFatSecret(api: Handler) {
  const calls: URL[] = []
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url)
    if (url.hostname === "oauth.fatsecret.com") {
      return Response.json({ access_token: "header.eyJzY29wZSI6WyJiYXNpYyIsInByZW1pZXIiXX0.sig", expires_in: 86400 })
    }
    calls.push(url)
    return Response.json(api(url))
  })
  __setFatSecretFetchForTests(fetchMock as unknown as typeof fetch)
  return { calls, fetchMock }
}

beforeEach(() => {
  vi.stubEnv("FATSECRET_CLIENT_ID", "test-id")
  vi.stubEnv("FATSECRET_CLIENT_SECRET", "test-secret")
  vi.stubEnv("FATSECRET_SEARCH", "")
})

afterEach(() => {
  __setFatSecretFetchForTests(null)
  vi.unstubAllEnvs()
})

describe("FatSecret restaurants (client)", () => {
  it("lists every restaurant once (popular list plus each letter) and caches the directory", async () => {
    const { calls } = fakeFatSecret((url) => {
      expect(url.pathname).toBe("/rest/brands/v2")
      expect(url.searchParams.get("brand_type")).toBe("restaurant")
      const letter = url.searchParams.get("starts_with")
      if (letter == null) return { food_brands: { food_brand: ["Arby's", "Zaxby's"] } }
      if (letter === "A") return { food_brands: { food_brand: ["Applebee's", "Arby's"] } }
      if (letter === "*") return { food_brands: { food_brand: "7-Eleven" } }
      return { food_brands: {} }
    })
    const directory = await getFatSecretRestaurants()
    expect(directory?.restaurants).toEqual(["7-Eleven", "Applebee's", "Arby's", "Zaxby's"])
    expect(directory?.popular).toEqual(["Arby's", "Zaxby's"])
    expect(directory?.complete).toBe(true)
    expect(calls).toHaveLength(28)
    await getFatSecretRestaurants()
    expect(calls).toHaveLength(28)
  })

  it("is null when FatSecret is off, without calls", async () => {
    vi.stubEnv("FATSECRET_SEARCH", "0")
    const { fetchMock } = fakeFatSecret(() => ({}))
    expect(await getFatSecretRestaurants()).toBeNull()
    expect(await getFatSecretRestaurantMenu("Arby's")).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("builds a menu from brand-search pages, stops when the brand runs out, and caches it", async () => {
    const page0 = Array.from({ length: 50 }, (_, i) => item(1000 + i, `Item ${i}`, "Chick-fil-A", ["Sandwiches"]))
    const page1 = [
      ...Array.from({ length: 5 }, (_, i) => item(2000 + i, `Late ${i}`, "Chick-Fil-A", ["Beverages"])),
      ...Array.from({ length: 45 }, (_, i) => item(3000 + i, `Elsewhere ${i}`, "Another Grill")),
    ]
    const { calls } = fakeFatSecret((url) => {
      expect(url.pathname).toBe("/rest/foods/search/v5")
      expect(url.searchParams.get("search_expression")).toBe("Chick-fil-A")
      expect(url.searchParams.get("food_type")).toBe("brand")
      expect(url.searchParams.get("include_sub_categories")).toBe("true")
      const page = Number(url.searchParams.get("page_number"))
      const foods = page === 0 ? page0 : page === 1 ? page1 : []
      return { foods_search: { total_results: "983", results: { food: foods } } }
    })
    const menu = await getFatSecretRestaurantMenu("Chick-fil-A")
    expect(menu?.itemCount).toBe(55)
    expect(menu?.sections.map((section) => section.key)).toEqual(["popular", "sandwiches", "drinks"])
    // Page 1 brought only 5 of 50: the search had moved on, so no page 2.
    expect(calls).toHaveLength(2)
    expect(await getFatSecretRestaurantMenu("chick-fil-a")).toBe(menu)
    expect(calls).toHaveLength(2)
    // A menu item opens from the menu's own payload, with no extra call.
    const { food } = await getFatSecretFood("1003")
    expect(food?.food_name).toBe("Item 3")
    expect(calls).toHaveLength(2)
    expect(fatSecretStatus().budget.used).toBe(2)
  })

  it("is null when the first page fails", async () => {
    fakeFatSecret(() => ({ error: { code: "12", message: "User is performing too many actions" } }))
    expect(await getFatSecretRestaurantMenu("Arby's")).toBeNull()
  })
})
