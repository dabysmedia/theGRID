import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { Camera, Dumbbell, Trophy } from "lucide-react"
import { SectionHeading } from "@/components/hub/SectionHeading"
import { Button } from "@/components/ui/button"
import { Disclosure } from "@/components/ui/disclosure"
import { IconChip } from "@/components/ui/icon-chip"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { OptionCard } from "@/components/ui/option-card"
import { ProgressBar, clampPercent } from "@/components/ui/progress-bar"
import { Segmented } from "@/components/ui/segmented"
import { StatTile } from "@/components/ui/stat-tile"
import { Switch, SwitchTrack } from "@/components/ui/switch"
import { fieldClass, surfaceCardClass } from "@/components/ui/styles"

const tag = (html: string, pattern: RegExp) => html.match(pattern)?.[0] ?? ""

describe("Segmented", () => {
  const options = [
    { value: "calendar", label: "Calendar", tone: "teal" },
    { value: "leaderboard", label: "Leaderboard", icon: Trophy, tone: "amber" },
  ] as const

  function render(value: "calendar" | "leaderboard", extra: object = {}) {
    return renderToStaticMarkup(
      <Segmented label="Community view" value={value} onChange={() => {}} options={options} {...extra} />,
    )
  }

  it("is a labelled group of toggle buttons with exactly one pressed", () => {
    const html = render("leaderboard")
    expect(html).toContain('role="group"')
    expect(html).toContain('aria-label="Community view"')
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1)
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(1)
    expect(tag(html, /<button[^>]*aria-pressed="true"[^>]*>/)).toContain("text-amber-200")
  })

  it("tints the selected option with its own tone, Community style", () => {
    const pressed = tag(render("calendar"), /<button[^>]*aria-pressed="true"[^>]*>/)
    expect(pressed).toContain("bg-teal-300/10")
    expect(pressed).toContain("text-teal-200")
    expect(pressed).not.toContain("text-muted-foreground")
  })

  it("stretch mode slides one thumb with transform instead of repainting each tab", () => {
    const first = render("calendar", { stretch: true })
    const second = render("leaderboard", { stretch: true })
    expect(first.match(/data-slot="segmented-thumb"/g)).toHaveLength(1)
    expect(first).toContain("translateX(calc(0 * (100% + 2px)))")
    expect(second).toContain("translateX(calc(1 * (100% + 2px)))")
    // The thumb paints the fill, so the pressed button only changes colour.
    expect(tag(second, /<button[^>]*aria-pressed="true"[^>]*>/)).not.toContain("bg-amber-300/10")
    expect(second).toContain("grid-template-columns:repeat(2, minmax(0, 1fr))")
  })

  it("renders no thumb when nothing is selected", () => {
    const html = renderToStaticMarkup(
      <Segmented label="View" value={"none" as "calendar"} onChange={() => {}} options={options} stretch />,
    )
    expect(html).not.toContain("segmented-thumb")
  })

  it("can drop icons on very narrow phones so labels never truncate", () => {
    expect(render("calendar", { hideIconsWhenNarrow: true })).toContain("hidden min-[360px]:block")
    expect(render("calendar")).not.toContain("min-[360px]:block")
  })
})

describe("Switch", () => {
  it("exposes switch semantics and its checked state", () => {
    const on = renderToStaticMarkup(
      <Switch checked onCheckedChange={() => {}} aria-label="Show Protocol tools" />,
    )
    const off = renderToStaticMarkup(
      <Switch checked={false} onCheckedChange={() => {}} aria-label="Show Protocol tools" disabled />,
    )
    expect(on).toContain('role="switch"')
    expect(on).toContain('aria-checked="true"')
    expect(on).toContain('aria-label="Show Protocol tools"')
    expect(off).toContain('aria-checked="false"')
    expect(off).toContain('disabled=""')
  })

  it("moves the thumb with transform, never a layout property", () => {
    const on = renderToStaticMarkup(<SwitchTrack checked />)
    const off = renderToStaticMarkup(<SwitchTrack checked={false} />)
    expect(on).toContain("translate-x-5")
    expect(off).toContain("translate-x-0")
    expect(on + off).not.toMatch(/transition-\[left|left-\[1/)
    expect(on).toContain('aria-hidden="true"')
  })
})

describe("Disclosure", () => {
  it("closed: collapsed, inert content that stays mounted", () => {
    const html = renderToStaticMarkup(
      <Disclosure title="Training plan" description="Bro split · Classic" icon={Dumbbell}>
        <p>Split settings</p>
      </Disclosure>,
    )
    expect(tag(html, /<button[^>]*>/)).toContain('aria-expanded="false"')
    expect(html).toContain("Training plan")
    expect(html).toContain("Bro split · Classic")
    // Still in the DOM (forms keep their state), but hidden and unfocusable.
    expect(html).toContain("Split settings")
    expect(html).toContain('inert=""')
    expect(html).toContain("grid-rows-[0fr]")
    expect(html).toContain('data-slot="icon-chip"')
  })

  it("open: expanded and interactive, with the trigger wired to its region", () => {
    const html = renderToStaticMarkup(
      <Disclosure title="Goals & targets" defaultOpen>
        <p>Targets</p>
      </Disclosure>,
    )
    const button = tag(html, /<button[^>]*>/)
    expect(button).toContain('aria-expanded="true"')
    const controls = button.match(/aria-controls="([^"]+)"/)?.[1]
    expect(controls).toBeTruthy()
    expect(html).toContain(`id="${controls}"`)
    expect(html).not.toContain('inert=""')
    expect(html).toContain("grid-rows-[1fr]")
    expect(html).toContain("rotate-180")
  })

  it("respects reduced motion on the chevron and the collapse", () => {
    const html = renderToStaticMarkup(<Disclosure title="Account">x</Disclosure>)
    expect(html.match(/motion-reduce:transition-none/g)?.length).toBeGreaterThanOrEqual(2)
  })

  it("inline variant is a quiet text row, not a section card", () => {
    const html = renderToStaticMarkup(
      <Disclosure variant="inline" title="How averages are calculated">
        details
      </Disclosure>,
    )
    expect(html).not.toContain("glass-panel")
    expect(html).toContain("How averages are calculated")
    expect(html).toContain('aria-expanded="false"')
  })
})

describe("OptionCard", () => {
  it("is a radio whose checked state drives the tint and the dot", () => {
    const on = renderToStaticMarkup(
      <OptionCard selected icon={Dumbbell} title="Push · Pull · Legs" description="Three-day rotation" />,
    )
    const off = renderToStaticMarkup(
      <OptionCard selected={false} icon={Dumbbell} title="Upper · Lower" />,
    )
    expect(on).toContain('role="radio"')
    expect(on).toContain('aria-checked="true"')
    expect(on).toContain("border-primary/35")
    expect(on).toContain("scale-100")
    expect(on).toContain("Three-day rotation")
    expect(off).toContain('aria-checked="false"')
    expect(off).not.toContain("border-primary/35")
    expect(off).toContain("scale-0")
  })
})

describe("ProgressBar", () => {
  it("clamps bad input", () => {
    expect(clampPercent(-20)).toBe(0)
    expect(clampPercent(140)).toBe(100)
    expect(clampPercent(Number.NaN)).toBe(0)
    expect(clampPercent(42.5)).toBe(42.5)
  })

  it("positions the fill with transform so value changes never reflow", () => {
    const html = renderToStaticMarkup(<ProgressBar value={25} color="#ef4444" />)
    expect(html).toContain("transform:translateX(-75%)")
    expect(html).not.toMatch(/width:\s*25%/)
    expect(html).toContain("transition-transform")
    expect(html).toContain("motion-reduce:transition-none")
    expect(renderToStaticMarkup(<ProgressBar value={250} />)).toContain("translateX(0%)")
  })

  it("is only announced as a progressbar when it has a name", () => {
    expect(renderToStaticMarkup(<ProgressBar value={40} />)).not.toContain("progressbar")
    const named = renderToStaticMarkup(<ProgressBar value={40.4} label="XP toward level 2" />)
    expect(named).toContain('role="progressbar"')
    expect(named).toContain('aria-valuenow="40"')
  })
})

describe("fields, cards and headings share one recipe", () => {
  it("Input and NativeSelect both use the shared field class", () => {
    const input = renderToStaticMarkup(<Input placeholder="Name" />)
    const select = renderToStaticMarkup(
      <NativeSelect aria-label="Filter by member" defaultValue="">
        <option value="">All members</option>
      </NativeSelect>,
    )
    for (const token of ["rounded-lg", "border-white/15", "focus-visible:border-primary/50"]) {
      expect(fieldClass).toContain(token)
      expect(input).toContain(token)
      expect(select).toContain(token)
    }
    // The old sharp-cornered field is gone.
    expect(input).not.toContain("rounded-[3px]")
    expect(select).toContain('aria-label="Filter by member"')
    expect(select).toContain("appearance-none")
  })

  it("StatTile is the Community inset card with wrapping values", () => {
    const html = renderToStaticMarkup(
      <dl>
        <StatTile label="Steps" value="1,234,567" />
      </dl>,
    )
    for (const token of surfaceCardClass.split(" ")) expect(html).toContain(token)
    expect(html).toMatch(/<dt[^>]*>Steps<\/dt>/)
    expect(html).toMatch(/<dd[^>]*break-words[^>]*>1,234,567<\/dd>/)
  })

  it("SectionHeading leads with a tinted circular icon chip and a sentence-case title", () => {
    const html = renderToStaticMarkup(
      <SectionHeading icon={Camera} title="Profile photo" description="Shown on your profile." />,
    )
    const chip = tag(html, /<span[^>]*data-slot="icon-chip"[^>]*>/)
    expect(chip).toContain("rounded-full")
    expect(chip).toContain("bg-primary/10")
    expect(tag(html, /<h2[^>]*>/)).not.toContain("uppercase")
    expect(html).toContain("Profile photo")
    expect(html).toContain("Shown on your profile.")
    expect(renderToStaticMarkup(<IconChip icon={Trophy} tone="amber" />)).toContain("bg-amber-300/10")
  })
})

describe("Button variants", () => {
  const render = (variant: "glass" | "outline" | "destructive" | "ghost") =>
    renderToStaticMarkup(<Button variant={variant}>Go</Button>)

  it("primary CTA is a flat accent tint with no backdrop blur", () => {
    const html = render("glass")
    expect(html).toContain("bg-primary/10")
    expect(html).toContain("text-primary")
    expect(html).not.toContain("backdrop-blur")
  })

  it("ghost and outline share the Community hairline surface", () => {
    expect(render("outline")).toContain("border-white/15")
    expect(render("outline")).not.toContain("backdrop-blur")
    expect(render("ghost")).toContain("hover:bg-white/5")
  })

  it("destructive is tinted, never solid", () => {
    const html = render("destructive")
    expect(html).toContain("bg-destructive/10")
    expect(html).toContain("text-destructive")
  })

  it("never transitions every property and honours reduced motion", () => {
    for (const variant of ["glass", "outline", "destructive", "ghost"] as const) {
      const html = render(variant)
      expect(html).not.toContain("transition-all")
      expect(html).toContain("motion-reduce:transition-none")
    }
  })
})
