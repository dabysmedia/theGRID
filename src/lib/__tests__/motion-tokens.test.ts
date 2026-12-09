import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { HUB_MOTION_EASING, HUB_MOTION_MS } from "@/components/hub/HubMotion"
import { DISCLOSURE_MOTION_MS } from "@/components/ui/disclosure"

// Normalise line endings: the stylesheet is checked out as CRLF on Windows.
const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8").replace(
  /\r\n/g,
  "\n",
)

/** Value of a custom property declared in the first `:root` block. */
function rootToken(name: string): string {
  const root = css.slice(css.indexOf(":root {"))
  const match = root.match(new RegExp(`${name}:\\s*([^;]+);`))
  if (!match) throw new Error(`${name} is not declared in :root`)
  return match[1].trim()
}

const ms = (value: string) => Number(value.replace("ms", ""))

/** Body of the rule whose selector list is exactly `selector` (first match). */
function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const match = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`))
  if (!match) throw new Error(`No rule for ${selector}`)
  return match[1]
}

describe("app motion tokens", () => {
  it("CSS easing is HubMotion's easing, so the app moves with one curve", () => {
    expect(rootToken("--motion-ease")).toBe(HUB_MOTION_EASING)
  })

  it("durations stay quick and ordered: press < fast < base < enter < hub morph", () => {
    const press = ms(rootToken("--motion-press"))
    const fast = ms(rootToken("--motion-fast"))
    const base = ms(rootToken("--motion-base"))
    const enter = ms(rootToken("--motion-enter"))
    expect(press).toBeLessThan(fast)
    expect(fast).toBeLessThan(base)
    expect(base).toBeLessThan(enter)
    expect(enter).toBeLessThan(HUB_MOTION_MS)
    expect(DISCLOSURE_MOTION_MS).toBeGreaterThanOrEqual(base)
    expect(DISCLOSURE_MOTION_MS).toBeLessThan(HUB_MOTION_MS)
  })

  it("entrances use the shared tokens and animate only opacity and transform", () => {
    for (const selector of [".animate-fade-up", ".animate-scale-in"]) {
      const body = ruleBody(selector)
      expect(body).toContain("var(--motion-enter)")
      expect(body).toContain("var(--motion-ease)")
      const transitioned = [...body.matchAll(/(?:transition:|,)\s*([a-z-]+)\s+var\(--motion-enter\)/g)].map(
        (m) => m[1],
      )
      expect(transitioned.sort()).toEqual(["opacity", "transform"])
    }
  })

  it("stagger steps come from one token", () => {
    for (let i = 1; i <= 7; i++) {
      expect(ruleBody(`.stagger-${i}`)).toContain(`calc(var(--motion-stagger) * ${i})`)
    }
  })

  it("press feedback does not pin a compositor layer on every pressable", () => {
    expect(ruleBody(".press-scale")).not.toContain("will-change")
    expect(ruleBody(".ui-press")).not.toContain("will-change")
  })

  it("nested glass panels do not run a live backdrop filter", () => {
    expect(ruleBody(".glass-panel .glass-panel")).toMatch(/backdrop-filter:\s*none/)
  })

  it("reduced motion switches the UI-kit motion off", () => {
    const blocks = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n {2}\}\n/g)].map(
      (m) => m[1],
    )
    const kit = blocks.find((block) => block.includes(".ui-view-enter"))
    expect(kit).toBeDefined()
    expect(kit).toContain(".ui-value-change")
    expect(kit).toContain(".ui-press")
    expect(kit).toMatch(/animation:\s*none/)
    expect(kit).toMatch(/transition:\s*none/)
  })
})
