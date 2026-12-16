---
updated: 2026-12-14
---

# theGRID landing page and transactional email design

Start with the [hero](design-references/hero-1440.png), [focused invite form](design-references/invite-focus.png) and [five emails together](design-references/mail-overview.png). Give the reader one thing to notice first. On the site, that’s “Earn your day.” In a security email, it’s the six digits. Put the strongest light behind that object or along its edge. Leave the reading area dark. Change the illustration and silhouette with the message.

This is a snapshot of the website working tree and V3 email previews on December 14, 2026. The email designs are previews awaiting approval. The reference images below travel with this file. All measurements are CSS pixels unless a unit is shown. Eight-digit hex uses trailing alpha. CSS blocks are excerpts from the site.

## Start from the right files

| Tree | Files to open |
| --- | --- |
| `theGRID-site/landing/` on branch `website` | `site/index.html` for composition, `site/style.css` for styles, `site/preview.js` for canvas and playback, `site/support/index.html` and `site/beta.js` for form states. Read `README.md` for capture instructions. Only `site/` is the static output. |
| `theGRID/` app checkout | `public/icons/thegrid.png` is the icon source. `emails/transactional.tsx` owns layout, copy and text fallback. `emails/artwork.ts` owns the vector scenes. `emails/preview.ts` builds review files. |
| `theGRID-mobile/` | Capture the Expo React Native Hub. The separate Next.js dashboard has different UI. |

## Color by role

| Role | Site | Email |
| --- | --- | --- |
| Page | `#080a0b` | `#0b0e10` |
| Wordmark and headline | `#f7f8f6` | `#f6f7f5` |
| Accent | `#e3ed19` for emphasis, links, caret, arrow | `#e3ed34` for emphasis, numbers and ticket labels |
| Reading text | `#aeb3b6` | `#c6cccf` intro, `#f0f3f5` details, `#cdd2cb` expiry |
| Secondary | `#a9acae` footer, `#8b9093` metadata | `#afb6b9` category, `#abb4b6` note, `#959fa2` domain |
| Divider | 1px solid `#ffffff21` | 1px solid `#303638` |
| Light source | `#d3e634` mesh, `#caff42aa` status glow | `#deed36` art, `#a1dce7` deletion art |
| Form | `#d9dddf` label, `#949b9f` placeholder, white input, `#f5ffa5` action, lime success, `#ffada4` error | Keep codes live text. See the two card palettes below. |

Use the lighter email lime on its own darker panels. Keep body copy neutral. Reserve pure black for hardware, shadows and masks. Avoid full-page green washes, glowing body type and extra accent colors.

## Landing hierarchy

Use `'Helvetica Neue', Arial, sans-serif`, normal 400, headings and strong text browser bold (normally 700). Use border-box throughout. The scale below lists size / line height, then tracking. “Normal” uses the font default.

| Element | Desktop | Narrow adjustments |
| --- | --- | --- |
| Wordmark | 27 / normal, −1.6px, 500 with bold GRID | 23 at ≤760 |
| Status | bold 12 Courier New, monospace, .14em uppercase | Same |
| H1 | clamp(78px, 10vw, 142px) / .91, −.063em | min(20vw, 110px) at ≤760 |
| H2 | clamp(22px, 2.2vw, 32px) / normal, −.045em | Same |
| Paragraph | clamp(17px, 1.4vw, 20px) / 1.55, −.015em | Same |
| Header / footer | 15 / 14, normal | 13 / 13 at ≤760 |
| Article title | clamp(44px, 7vw, 82px) / 1.05, −.063em | Same size rule |
| Article body / invite body | 18 / 1.55 and 16 / 1.55 | Same |
| Invite H2 | clamp(27px, 4vw, 36px), −.055em | Same |

### Hero and navigation

- Center a column at `min(84%, 1180px)`, min-height 100svh, overflow-x clip. Header and footer space items apart. Header padding 26px vertically, nav gap 32px. Use the actual yellow flexing figure in `site/thegrid.png` (192px asset), displayed at 39 square, radius 25%, hairline, 10px right gap. Set “the” and bold “GRID” together.
- Let the hero fill spare height. Use 54% copy / 46% phone, vertically centered, padding 32px 0 38px. Left-align copy. The “iOS beta” label gets an 8px round lime dot, 10px gap and `0 0 13px #caff42aa` shadow.
- Break after white “Earn”. Render “your day.” upright lime, including the period. H1 margin `.22em 0 .29em -.05em` optically aligns its left edge. Follow with “One grade for the whole day.” then a paragraph up to 440 wide, margin 14px 0 34px.
- Actions wrap with gap 26px. The disabled store placeholder uses 14px corners, hairline, #161819 fill, #e5e6e7 ink, padding 10px 17px, Apple mark 26×31, gap 10px. Arial 11 above bold 22/1.1, −.04em. Keep “Coming soon” until launch. The active TestFlight link is bold 15 lime with an 18px ↗ offset 5px. Underline on hover. Footer has a top hairline and 25px vertical padding.
- At ≤1000 use 90% page width, copy paragraph max 95%, actions gap 16px and size 14. At ≤760 use a centered single column, hero top padding 46px, gap 48px. H1 margin .25em 0 .42em. Paragraph max 420, margin 14px auto 26px. Stack the 16px beta link above the badge with 23px gap. Header padding 18px vertically, icon 32 with 6px gap, nav gap 20, hide first header link. Reverse-stack footer with gap 20.
- Support and legal pages use a 710px maximum article width, margin 55px auto 80px. H2 top margin 1.4em. For notices use padding 18px, radius 14px, lime text on #c8ef320a with a 1px #c8ef3240 edge, line height 1.45.

[Desktop hero](design-references/hero-1440.png) · [390px hero](design-references/hero-390.png)

## Invite form and glass buttons

Keep the form directly on the page between horizontal hairlines. Give #beta margin 38px 0 44px, padding 32px 0 40px, scroll margin 24px. Paragraph margin 10px 0 26px. The label spans both columns. Sink the field into the surface with an inner black shadow. Lift the button with a bright upper rim, faint lower reflection and soft shadow below. The background lines should remain visible through it.

Use a 20×20 envelope and arrow, 24-unit viewBox, no fill, currentColor, stroke 1.7 and 1.8 respectively. Round the arrow joins and caps. Header .join shares the glass recipe with padding 12px 19px (9px 12px at ≤760). Use a 2px lime focus-visible outline offset 5px on links and buttons.

### Pasteable form styles

The radial mask controls the size of the light. Intersect it with the horizontal fade so the last visible line disappears before the right boundary. Preserve the negative insets. The texture is made from 11px elliptical repeats, independent of the animated hero.

```css
* { box-sizing: border-box }
:root { color-scheme: dark; --lime: #e3ed19; --border: 1px solid #ffffff21; font-family: 'Helvetica Neue', Arial, sans-serif; color: #f7f8f6; background: #080a0b }
#signup { position: relative }
#signup::before {
  content: ''; position: absolute; z-index: -1; inset: -34px -4vw -65px 5%; pointer-events: none;
  background: radial-gradient(ellipse 33% 42% at 79% 55%, #cadf3033, transparent),
    repeating-radial-gradient(ellipse 84% 150% at 31% 162%, transparent 0 9px, #e3ed1954 10px, transparent 11px);
  mask-image: radial-gradient(ellipse 54% 45% at 69% 53%, #000 10%, transparent 100%),
    linear-gradient(to right, #000 76%, #000d 83%, #0004 93%, transparent 100%);
  mask-composite: intersect;
}
.signup-row:not([hidden]) { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 11px 12px }
.signup-row label { grid-column: 1 / -1; font-size: 14px; font-weight: 600; color: #d9dddf }
.email-field, .signup-row button, .join {
  display: flex; align-items: center; gap: 12px; border-radius: 99px;
  -webkit-backdrop-filter: blur(13px) saturate(165%); backdrop-filter: blur(13px) saturate(165%);
  transition: box-shadow .2s, background-color .2s, transform .2s;
}
.email-field { min-height: 58px; padding: 0 21px; color: #98a0a6; background: linear-gradient(112deg,#ffffff09,#ffffff02),#0b0f13aa; border: 1px solid #ffffff30; box-shadow: inset 0 3px 8px #0008, 0 1px #ffffff19 }
.email-field svg { flex: none }
.email-field:focus-within { color: var(--lime); border-color: #e7f88ca6; box-shadow: inset 0 3px 9px #0008, 0 0 0 3px #deed1912 }
.email-field input { appearance: none; width: 100%; min-width: 0; padding: 15px 0; background: transparent; color: #fff; border: none; outline: none; font: inherit; font-size: 16px; caret-color: var(--lime) }
.email-field input::placeholder { color: #949b9f; opacity: 1 }
.email-field input:autofill { -webkit-text-fill-color: white; box-shadow: inset 0 0 0 60px #101315 }
.signup-row button, .join {
  appearance: none; position: relative; justify-content: center; color: #f5ffa5;
  background: radial-gradient(ellipse at 18% -24%, #fbffce38, transparent 55%),
    linear-gradient(165deg,#efff791e,transparent 51%,#dce95c12),#a4b62014;
  border: 1px solid #e9f48342; cursor: pointer;
  box-shadow: inset 0 1px 0 #ffffdf66, inset 0 -1px 1px #f7ff9229, inset 1px 0 5px #ffffff12, 0 6px 16px #0005;
}
.signup-row button { min-height: 58px; padding: 0 25px; font: 600 16px Arial, sans-serif; letter-spacing: -.025em }
.signup-row button svg { color: var(--lime); transition: transform .2s }
.signup-row button:hover, .join:hover { background-color: #d5ee2829; color: white }
.signup-row button:hover svg { transform: translateX(3px) }
.signup-row button:active, .join:active { transform: scale(.98) }
@media (max-width: 560px) {
  .signup-row:not([hidden]) { grid-template-columns: minmax(0, 1fr) }
  .signup-row button { margin-top: 3px }
  #signup::before { inset: 15% -4vw -32% -4vw }
  .join { gap: 2px }
}
.signup-row button:disabled { opacity: .65; cursor: wait }
.trap { position: absolute; width: 1px; height: 1px; clip-path: inset(100%); pointer-events: none }
#feedback:not(:empty) { margin-top: 14px; padding: 14px 16px; border-radius: 12px; background: #ffffff08; border: var(--border) }
#feedback { line-height: 1.5; color: var(--lime) }
#feedback.error { color: #ffada4 }
```

Keep a visible “Email address” label, one email input, and “Request invite”. Render progress, failure and success inline. Hide the form row on success. Keep validation and anti-spam fields out of the visual hierarchy. Check focus and autofill as well as the empty state.

[Wide invite](design-references/invite-1440.png) · [Stacked invite](design-references/invite-390.png) · [Focus ring](design-references/invite-focus.png)

## Phone, imagery and motion

Use the original Hub recording. The reference was rendered with Expo’s browser renderer at iPhone 17 Pro Max dimensions (440×956 points). Show “You (locked in)”, a calculated S, a 55-minute ARM-Aggedon workout and one 31-minute 5K. Scroll through the day including meals, training, steps, sleep, recovery and hydration. Avoid real personal data, duplicate cardio, developer overlays, a calendar-first tour or click-through slides. For actual FatSecret results place the approved linked attribution badge directly under that panel above navigation and keep it in frame. The current demo uses seeded data.

Center the phone in its column. Nest .island and #capture as siblings inside .display. Put the header controls on either side of the island in the capture. An extra blank status row creates a gap. Scale the entire frame through the parent's font size. The first three inset shadows draw the metal lip, inner edge and black bezel.

```css
.phone { font-size: clamp(9px, min(1vw, 1.12vh), 11.5px); width: 29em; padding: .98em; border-radius: 4.75em; background: linear-gradient(125deg,#aaa,#242628 12%,#676969 31%,#111 49%,#666 84%,#222); box-shadow: inset 0 0 0 .15em #92938b, inset 0 0 0 .35em #282928, inset 0 0 0 .87em #010202, 0 32px 65px #000b, 0 0 70px #cafa2614; position: relative }
.phone::before, .phone::after { content: ''; position: absolute; background: #575952; height: 4em; width: .28em; left: -.25em; top: 13em; border-radius: .3em; box-shadow: 0 5em #575952 }
.phone::after { left: 100%; height: 6em; top: 18em; box-shadow: none }
.display { position: relative; aspect-ratio: 440 / 956; border-radius: 3.8em; overflow: hidden; background: radial-gradient(ellipse 75% 20% at 50% 0, #1b1d0e, #0b0e10); padding-top: .85em }
.island { position: absolute; z-index: 1; left: 50%; transform: translateX(-50%); top: 1.42em; width: 7.25em; height: 2.15em; border-radius: 2em; background: #000; display: flex; align-items: center; justify-content: end; padding-right: .66em; pointer-events: none }
.island::after { content: ''; width: .75em; height: .75em; border-radius: 50%; background: radial-gradient(circle at 65% 35%, #222945, #070a12 55%, #10121a) }
#capture { position: relative; aspect-ratio: 660 / 1434; overflow: hidden; background: url(grade.webp) center / cover; pointer-events: none; mask-image: linear-gradient(transparent, black .55em) }
#capture video { display: block; width: 100%; height: 100% }
#capture video::-webkit-media-controls { display: none !important }
#capture video::-webkit-media-controls-start-playback-button { display: none !important }
#capture.fallback { background: #0b0e10 }
#capture.fallback video { display: none }
#capture.fallback::before { content: ''; position: absolute; inset: 0 0 auto; aspect-ratio: 660 / 7025; background: url(scroll.webp) top / 100% auto no-repeat; animation: dashboard-scroll 17s ease-in-out infinite paused }
#capture.fallback.running::before { animation-play-state: running }
#capture.fallback::after { content: ''; position: absolute; inset: 0 0 auto; height: 6%; background: url(grade.webp) top / 100% auto }
@keyframes dashboard-scroll {
  0% { transform: translateY(0); opacity: 0 }
  2%, 9% { transform: translateY(0); opacity: 1 }
  23%, 28% { transform: translateY(-20.71%) }
  41%, 46% { transform: translateY(-37.15%) }
  59%, 64% { transform: translateY(-54.23%) }
  74%, 78% { transform: translateY(-66.19%) }
  90%, 96% { transform: translateY(-79.59%); opacity: 1 }
  100% { transform: translateY(-79.59%); opacity: 0 }
}
@media (max-width: 760px) {
  .phone { font-size: min(2.6vw,11px) }
}
```

- Export silent H.264, fast start, 660×1434 at 30 fps. Use dashboard.mp4 with grade.webp as the opening poster, muted, playsinline, looping, no controls, disable picture-in-picture and remote playback. Give the wrapper an accessible description. Set both defaultPlaybackRate and playbackRate to 1.35. Call play when intersecting and visible, including on pageshow. Pause offscreen.
- On play rejection other than AbortError switch to the scroll.webp animation above. Its percentages match that specific tall image. Keep the top 6% pinned. Recalculate stops if recapturing.
- “Pause motion” / “Play motion” in the footer controls mesh and footage together. Suspend both on document hide. In this version prefers-reduced-motion freezes the mesh only. Playback has its own visibility and pause logic.

### Terrain

Isolate the hero, position it relative, and place both layers behind content. The desktop light sits behind the device. At 760px switch to two ribbons drawn at actual client dimensions. The upper one is faint. Anchor the stronger one to the phone so the effect follows the copy as it wraps.

```css
.hero::before, #terrain { position: absolute; z-index: -1; width: 100vw; left: calc(50% - 50vw); pointer-events: none }
.hero::before { content: ''; inset-block: -110px 0; background: radial-gradient(ellipse 38% 55% at 76% 48%, #c8dc242e, transparent), radial-gradient(ellipse 60% 80% at 76% 48%, #6c8b251a, transparent) }
#terrain { height: 100%; top: 0; mask-image: linear-gradient(90deg,#0004, transparent 26%,#0001 35%, black 69%),linear-gradient(black 50%, transparent 100%); mask-composite: intersect }
@media (max-width: 760px) {
  #terrain { mask-image: linear-gradient(transparent, #0007 13%, #0002 24%, #0001 31%, black 46%, black 85%, transparent), linear-gradient(90deg, black, #0005 32% 68%, black) }
}
```

Use a ResizeObserver to set backing dimensions to client dimensions × min(devicePixelRatio, 2) and redraw. Start phase at 0. On requestAnimationFrame update at most 30 times per second, adding `Math.min(deltaMs, 80) * .00032` per rendered step. The following functions use the 2D context, canvas terrain, phone element and compact media query (max-width 760px) from preview.js.

```js
function drawMesh() {
  const mobile = compact.matches;
  const width = mobile ? terrain.clientWidth : 1440;
  const height = mobile ? terrain.clientHeight : 760;
  context.setTransform(terrain.width / width, 0, 0, terrain.height / height, 0, 0);
  context.clearRect(0, 0, width, height);
  context.strokeStyle = '#d3e634';
  context.lineWidth = mobile ? .7 : .85;
  if (mobile) {
    drawRibbon(width, height * .12, 95, .33);
    drawRibbon(width, phone.offsetTop - 45, 310, .75);
    return;
  }
  const columns = new Path2D();
  const previous = [];
  for (let row = 0; row <= 48; row++) {
    const depth = row / 48;
    context.beginPath();
    for (let col = 0; col <= 84; col++) {
      const left = col * 20 - 120 + depth * (col - 45) * 4;
      const height = 340 + 390 * depth
        + 100 * Math.sin(left / 165 + depth * 2.8 + phase)
        - 135 * Math.cos(left / 260 - depth * 3 - phase * .6)
        + 50 * Math.sin(left / 90 + depth * 3 + phase * 1.3);
      context.lineTo(left, height);
      if (row) {
        columns.moveTo(left - (col - 45) / 12, previous[col]);
        columns.lineTo(left, height);
      }
      previous[col] = height;
    }
    context.globalAlpha = .55 * (1 - depth) + .08;
    context.stroke();
  }
  context.globalAlpha = .2;
  context.stroke(columns);
}

function drawRibbon(width, origin, spread, opacity) {
  const rows = Math.round(spread / 9);
  const columns = new Path2D();
  const previous = [];
  for (let row = 0; row <= rows; row++) {
    const depth = row / rows;
    context.beginPath();
    for (let col = 0; col <= width / 8 + 6; col++) {
      const left = col * 8 - 32 + depth * 32;
      const angle = left / width * Math.PI * 2;
      const top = origin + spread * (depth
        + .22 * Math.sin(angle + phase * 1.45 + depth * 3)
        + .15 * Math.cos(angle * .65 - phase + depth * 2));
      context.lineTo(left, top);
      if (row && col % 2 === 0) {
        columns.moveTo(left - 32 / rows, previous[col]);
        columns.lineTo(left, top);
      }
      previous[col] = top;
    }
    context.globalAlpha = opacity * (1 - depth);
    context.stroke();
  }
  context.globalAlpha = opacity * .27;
  context.stroke(columns);
}
```

## Transactional email V3

[Compare all five compositions](design-references/mail-overview.png)

Use React Email rendering, presentation tables with zero cell padding and spacing, inline styles, Arial / Helvetica / sans-serif. Fill body and outer table with the email page color. Center a 100% table capped at 600. Outer cell padding 32px 12px. Header and body get 52px horizontal insets (496px usable). Art spans all 600, block, height auto, padding on its cell 20px 0 14px. Welcome has zero top art padding. At ≤480px use outer padding 20px 0 and inner padding 0 20px. A 390px viewport gives 350px of text width.

| Role | Size / line height, weight, tracking | ≤480px override |
| --- | --- | --- |
| Header left | 35 square icon, radius 9, gap 7, vertically centered. Wordmark 23, 400/700, −1.2px, nowrap | unchanged |
| Header right | Courier New bold uppercase 12/16, 1px | 10, .6px |
| Main title | 42/115%, bold, −2px, margin 0 0 13px | 30, −1.3px |
| Welcome title | 66/100%, bold, −3.5px, margin 30px 0 0 | 42, −2px |
| Intro | 17/25, 400, margin 0 | unchanged |
| Code | Courier New monospace 62/120%, 700, 8px | 45, 5px |
| Expiry | 14/22, 16px above | unchanged |
| Note | 15/23, margin-top 26px, top rule, padding-top 20px | unchanged |
| Domain | 13, margin-top 24px | unchanged |

### Glass without backdrop blur

Start with the opaque base below so the panel survives dropped shadows or gradients. Use it for the waitlist ticket, welcome number tiles and both code variants. Apply overrides after the base.

```css
.glass {
  background-color: #1a1f20;
  background-image: linear-gradient(148deg, rgba(255,255,255,.07), rgba(255,255,255,0) 40%, rgba(197,228,46,.035));
  border: 1px solid #3a4141;
  border-radius: 22px;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.09), 0 12px 25px rgba(0,0,0,.16);
}
.verify {
  background-color: #202512;
  background-image: linear-gradient(150deg, #ffffff12, transparent 42%, #d7ff2912);
  border-color: #596133;
  color: #f1fa92;
}
.reset {
  background-color: #171c1e;
  border-color: #434a4b;
  border-radius: 60px;
  color: #f7faef;
}
```

Center security messages. Put 24px above the code panel and 15px vertical padding inside. Render six ASCII digits as one uninterrupted string, including leading zeros. Set dir=ltr, white-space nowrap, user-select all and -webkit-user-select all. Tracking supplies the gaps. Keep the code out of subjects, preheaders, links and artwork. Follow with “Expires in 15 minutes. Never share this code.” The other three messages are left-aligned.

### Draw a different scene for each message

Build a 600-unit SVG viewBox at the heights below. Rasterize with Sharp to a transparent palette PNG at 2× (1200 wide). Use static art with empty alt. The common radial light fades from #deed36 at .29 opacity to zero, with a cool #a1dce7 exception for deletion. A blurred duplicate under a sharp path uses Gaussian standard deviation 5. Use the original paths in artwork.ts for exact silhouettes. Coordinates below are in viewBox units.

**Verification** [640](design-references/mail-verify-640.png) · [390](design-references/mail-verify-390.png)

600×200. Reserve the circular ripple for this one. Center at (300,100). Draw a #e4ef31 glow with radii 230×100 at .24 opacity. White dots r=.7 on a 13×13 grid at .19 opacity. Mask dots and waves from full at 45% to transparent at 100%. Draw 32 curves at .85 stroke, depth d=row/31, x=0…600 step 4, y=66+83d+34sin(x/88+2.9d)+19cos(x/50−1.8d)−17cos(x/116), opacity .76−.6d. Outer ring r82, dash 1 6.16, width 4, opacity .38. Stack r73 smoked glass and r62 lens with 1.6 rim. Shield and check use round 4px strokes with a .55 blurred duplicate. Follow with “Verify your email.” and the olive code panel.

**Reset** [640](design-references/mail-reset-640.png) · [390](design-references/mail-reset-390.png)

600×160. Rotate a key −17° around (300,75). Light centered (300,80), radii 214×80. Offset depth copies down 6 and 3. Metal face #67705a → #24291b at 25% → #111710 at 58% → #3a411b. Use a 2.6 edge, 6px blurred #d9fa21 shaft line and 2px sharp #edff66 core. Thin parallel streaks at .36 opacity. Pair with the cool pill code. Explain that an unrequested reset leaves the password unchanged.

**Welcome** [640](design-references/mail-welcome-640.png) · [390](design-references/mail-welcome-390.png)

600×214. Move “Earn your day.” above the landscape, with “your day.” lime and natural wrapping. Sun (300,137) r76, #faffaa → #dfee24 at 60% → #596409. Draw 32 rays from r92 to r103. Layer angular olive ridges into #0b0e10, then a 3px #d4e649 winding path and 60px bottom haze. Below the intro use two steps, 20px top gap, 48px number column, 32px glass tiles radius 10, bold lime Courier New 14/32, labels 01 and 02. Body 16/24, padding 10px 0.

**Account deleted** [640](design-references/mail-deleted-640.png) · [390](design-references/mail-deleted-390.png)

600×90. Left anchor (89,45), 60 square radius 17, #1b252a face and #789499 edge. Check #d7f6f9 width 4 over a blurred 6px #c1ebf1 stroke. Dissolve rightward into 48 pale blue squares 1–4px and a 3 6 dashed rule at .23 opacity. No detail panel. State what was deleted, whether recovery is possible and how to reach support.

**Waitlist** [640](design-references/mail-waitlist-640.png) · [390](design-references/mail-waitlist-390.png)

600×150. Place a folded plane at (363,14), rotate 5° around local (76,60). Wing #fafdb7 → #e3ef37 at 48% → #6a7813. Loop the flight path from (44,100) toward (378,67) with round #c8dc48 stroke 1.7, .72 opacity, dash 4 8. Ticket 20px below intro, padding 17px 20px per row, 1px dashed #59615e divider. Lime uppercase Courier New bold 12/20, tracking 1px, gap 5px. Address 20/24 and UTC timestamp 16/24. Allow wrapping anywhere. Send to support@thegridfit.com only, reply-to requester. No confirmation to the submitter.

### Requester emails (added 2026-12-15, awaiting copy approval)

Both are left-aligned, reuse the numbered glass tiles from welcome and add the notebook texture to the page: `radial-gradient(circle at 1px 1px, rgba(205,220,222,.07) .6px, transparent 1px)` at `13px 13px` on body and the outer table (the letter's recipe; Gmail drops it to the flat page color). Both glows use the shared `diffuse` gradient, a stepped falloff (.30, .26, .19, .12, .065, .028, .007, 0 at 0–100%) that never shows a rim. Size the ellipse so it reaches zero inside the canvas, and leave at least 36 units of headroom above any blurred bloom so nothing is clipped. The old linear `aura` reads as a hard ellipse at these sizes.

**Request received** (`received`, to the requester, reply-to support). 600×152. The other half of the waitlist plane: a glass boarding pass rotated −6° around (296,76), 300×100 radius 16, notches r9 cut at the perforation x=62. Body `pane` #2a3130 → #141a18 → #1b2112 with a white-to-lime rim. Stub uses the waitlist wing gradient with an 18-bar #26310b barcode. Route: hollow lime dot, 2 5 dashed line, small #f4ff7a arrowhead, filled dot. Placeholder bars only, never text. Glow centered (368,76), 232×76.

**Beta invite** (`invite`, sent by hand only). 600×232, scene translated down 36. A dark glass door ajar: frame 68×108 at (266,16), #3a4141 3px jamb, interior #fbffd2 → #e8f24a → #bccb22 plus a white hotspot (r70). Leaf hinged at x=266 opens to x=222, `leaf` #2c3328 → #0e1213, faint inset panel, #f1fa92 free edge, gray handle. Feather the light in four layers: σ20 bloom at .3, σ7 beam fanning from the door to the floor, σ2.2 lime stroke wrapping the jamb, σ7 pool. The floor is the hero's topographic net in perspective (17 rows, 101 points, depth^1.45 spacing, two small sine terms) at .32 and a brighter #f1fa92 copy plus 9px lime dots inside the light pool only. 13px white dots on the wall at .2 fade out radially around the door. The TestFlight link appears twice: glass pill button (the letter's recipe) and live Courier text, then “This link is just for you. Please don’t share it.”

## Writing and review

Use “theGRID” in running text. Write to “you”. Lead with the action or outcome, then give one concrete next step. Use sentence case and short verbs. Keep uppercase for the GRID letters, small category labels and short identifiers. Match the stakes of the message.

| Do | Avoid |
| --- | --- |
| “Request invite” and “Request received” | “Get instant access” or promises of an email that never goes out |
| “Check your daily grade to see what counted.” | “Unlock your full potential” and unexplained scores |
| “Account deleted.” followed by consequences and help | Confetti, congratulations or a reactivation pitch |
| Keep one focal object and one light direction | A circular emblem in every email, nested glass boxes, solid neon pills or a grid behind every paragraph |
| Use the actual icon, real footage and text that can be selected | A placeholder G, stock fitness photography, painted-in codes or fake playback controls |

### Handoff checklist

1. Compare the page at 1440 and 390 against the linked PNGs. At 390 the H1 is 78px and the phone width is about 294px. Check either side of 1000, 760 and 560. Look for clipped lines, a hard texture edge, horizontal overflow or an island covering controls.
2. Tab through links and the form. Check focus, autofill, pending, error, success and retry. Confirm that the label remains visible when typing. Test pause, resume, reduced motion and rejected autoplay.
3. From the app checkout run `npm run emails:preview` to generate `out/email-previews/{kind}.html`, matching .txt and local art. Run `npx vitest run emails/transactional.test.ts src/lib/__tests__/auth-codes.test.ts`. Compare at 640 and 390 and check 320 for overflow. Verify a leading zero survives copy and paste.
4. Keep one transactional purpose per message. Use the intro as hidden preheader. Include title, instructions, code and expiry if applicable, details, note and domain in plain text. Declare dark only, set the dark canvas and light ink inline, keep a bgcolor fallback on the wrapper table and inherit color on Apple data detectors. Read with images blocked. Every action and consequence must still be clear.
5. Browser previews do not certify Gmail or Apple Mail rendering. Before sending, review light and dark inboxes, verify hosted /thegrid.png and /email-art/{kind}.png, and get preview approval. Keep the design references outside the public output. Refresh both copies together when the design changes.
