import { describe, expect, it } from "vitest"
import {
  COMMUNITY_NAME_MAX,
  isCommunityColor,
  normalizeCommunityName,
  normalizeSearchQuery,
  organizerAfterLeaving,
  pickActiveCommunity,
  rankNameMatches,
  wouldRemoveLastOrganizer,
} from "@/lib/communities/rules"

const day = (n: number) => new Date(Date.UTC(2026, 0, n))

describe("normalizeCommunityName", () => {
  it("trims and single-spaces", () => {
    expect(normalizeCommunityName("  Iron   Temple  ")).toBe("Iron Temple")
  })
  it("rejects empty, non-strings and names over the limit", () => {
    expect(normalizeCommunityName("   ")).toBeNull()
    expect(normalizeCommunityName(42)).toBeNull()
    expect(normalizeCommunityName("x".repeat(COMMUNITY_NAME_MAX))).toHaveLength(COMMUNITY_NAME_MAX)
    expect(normalizeCommunityName("x".repeat(COMMUNITY_NAME_MAX + 1))).toBeNull()
  })
})

describe("pickActiveCommunity", () => {
  it("keeps the picked community while still a member", () => {
    expect(pickActiveCommunity(["crew", "gym"], "gym")).toBe("gym")
  })
  it("falls back to the oldest membership after leaving the picked one", () => {
    expect(pickActiveCommunity(["crew", "family"], "gym")).toBe("crew")
    expect(pickActiveCommunity(["family"], null)).toBe("family")
  })
  it("is null when in no community", () => {
    expect(pickActiveCommunity([], "crew")).toBeNull()
  })
})

describe("organizerAfterLeaving", () => {
  const roster = [
    { userId: "ana", role: "organizer", joinedAt: day(1) },
    { userId: "ben", role: "member", joinedAt: day(3) },
    { userId: "cy", role: "member", joinedAt: day(2) },
  ]
  it("hands the last organizer's role to the longest-standing member", () => {
    expect(organizerAfterLeaving(roster, "ana")).toBe("cy")
  })
  it("needs no hand-over when a member leaves or another organizer remains", () => {
    expect(organizerAfterLeaving(roster, "ben")).toBeNull()
    const twoOrganizers = roster.map((row) => (row.userId === "ben" ? { ...row, role: "organizer" } : row))
    expect(organizerAfterLeaving(twoOrganizers, "ana")).toBeNull()
  })
  it("is null when nobody is left", () => {
    expect(organizerAfterLeaving([roster[0]], "ana")).toBeNull()
  })
})

describe("wouldRemoveLastOrganizer", () => {
  const roster = [
    { userId: "ana", role: "organizer", joinedAt: day(1) },
    { userId: "ben", role: "member", joinedAt: day(2) },
  ]
  it("stops the only organizer stepping down", () => {
    expect(wouldRemoveLastOrganizer(roster, "ana", "member")).toBe(true)
  })
  it("allows promotions and demoting one of several organizers", () => {
    expect(wouldRemoveLastOrganizer(roster, "ben", "organizer")).toBe(false)
    const two = [...roster.slice(0, 1), { ...roster[1], role: "organizer" }]
    expect(wouldRemoveLastOrganizer(two, "ana", "member")).toBe(false)
  })
})

describe("name search", () => {
  it("needs at least two letters", () => {
    expect(normalizeSearchQuery("a")).toBeNull()
    expect(normalizeSearchQuery("  al  ")).toBe("al")
  })
  it("orders name starts, then word starts, then anywhere, and drops non-matches", () => {
    const people = [
      { name: "Sal Martin" },
      { name: "Alexandria" },
      { name: "Kalani" },
      { name: "Maya" },
      { name: "Al" },
    ]
    expect(rankNameMatches(people, "al").map((p) => p.name)).toEqual([
      "Al",
      "Alexandria",
      "Kalani",
      "Sal Martin",
    ])
    expect(rankNameMatches(people, "mar").map((p) => p.name)).toEqual(["Sal Martin"])
  })
  it("caps the number of results", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ name: "Sam " + i }))
    expect(rankNameMatches(many, "sam", 10)).toHaveLength(10)
  })
})

describe("isCommunityColor", () => {
  it("accepts only the listed colours", () => {
    expect(isCommunityColor("#14b8a6")).toBe(true)
    expect(isCommunityColor("#123456")).toBe(false)
    expect(isCommunityColor("red")).toBe(false)
  })
})
