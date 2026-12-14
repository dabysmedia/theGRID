/**
 * The decorative layers behind the hub card: the steel-to-black wash, the faint
 * inner grid, the top hairline and the edge light. Shared so any full-height
 * surface that stands in for the hub (plan setup) is the same card, not a copy
 * that drifts. Place it first inside a `glass-panel`; content goes above it
 * with `relative z-10`.
 */
export function HubCardBackdrop() {
  return (
    <>
      {/* Full-card HUD wash — one continuous dark steel → near-black fade */}
      <div
        className="pointer-events-none absolute inset-0 rounded-[inherit]"
        aria-hidden
        style={{
          background:
            "linear-gradient(180deg, oklch(0.20 0.01 250 / 10%) 0rem, oklch(0.14 0.008 250 / 14%) 20rem, oklch(0.08 0.005 250 / 22%) 38rem, oklch(0.08 0.005 250 / 22%) 100%)",
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.10]"
        aria-hidden
        style={{
          backgroundImage:
            "linear-gradient(to right, oklch(0.30 0.01 250 / 18%) 1px, transparent 1px), linear-gradient(to bottom, oklch(0.30 0.01 250 / 12%) 1px, transparent 1px)",
          backgroundSize: "22px 22px",
          maskImage: "linear-gradient(180deg, black 0%, transparent 62%)",
        }}
      />
      <div
        className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/14 to-transparent"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-70"
        aria-hidden
        style={{
          background:
            "radial-gradient(ellipse 75% 34% at 50% -5%, oklch(0.72 0.02 250 / 10%), transparent 68%), radial-gradient(ellipse 45% 30% at 100% 100%, oklch(0.45 0.04 220 / 7%), transparent 72%)",
          boxShadow:
            "inset 0 1px 0 oklch(1 0 0 / 7%), inset 0 -1px 0 oklch(0 0 0 / 45%)",
        }}
      />
    </>
  )
}
