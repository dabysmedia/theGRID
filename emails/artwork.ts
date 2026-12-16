import sharp from "sharp"

function verification() {
  const phase = 0
  const accent = "#e4ef31"
  const lines = Array.from({ length: 32 }, (_, row) => {
    const depth = row / 31
    const points = Array.from({ length: 151 }, (_, column) => {
      const left = column * 4
      const top = 66 + 83 * depth + 34 * Math.sin(left / 88 + depth * 2.9 + phase)
        + 19 * Math.cos(left / 50 - depth * 1.8 + phase) - 17 * Math.cos(left / 116)
      return left + "," + top.toFixed(2)
    })
    return '<polyline points="' + points.join(" ") + '" opacity="' + (.76 - depth * .6) + '"/>'
  })
  return `
    <defs>
      <linearGradient id="wave">
        <stop stop-color="${accent}" stop-opacity="0"/><stop offset=".17" stop-color="${accent}"/>
        <stop offset=".5" stop-color="${accent}" stop-opacity=".36"/><stop offset=".83" stop-color="${accent}"/>
        <stop offset="1" stop-color="${accent}" stop-opacity="0"/>
      </linearGradient>
      <radialGradient id="light"><stop stop-color="${accent}" stop-opacity=".24"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
      <linearGradient id="rim" x2=".7" y2="1">
        <stop stop-color="#fff"/><stop offset=".26" stop-color="#aec183" stop-opacity=".4"/>
        <stop offset=".57" stop-color="#ffffff" stop-opacity=".15"/><stop offset="1" stop-color="${accent}" stop-opacity=".7"/>
      </linearGradient>
      <linearGradient id="glass" x1=".2" x2=".7" y2="1">
        <stop stop-color="#ffffff" stop-opacity=".24"/><stop offset=".42" stop-color="#091012" stop-opacity=".65"/>
        <stop offset=".84" stop-color="#0e1212" stop-opacity=".8"/><stop offset="1" stop-color="${accent}" stop-opacity=".16"/>
      </linearGradient>
      <filter id="soft"><feGaussianBlur stdDeviation="5"/></filter>
      <pattern id="dots" width="13" height="13" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".7" fill="#fff" opacity=".19"/></pattern>
      <radialGradient id="fade"><stop offset=".45" stop-color="white"/><stop offset="1" stop-color="black"/></radialGradient>
      <mask id="edges"><rect width="600" height="200" fill="url(#fade)"/></mask>
      <g id="symbol" fill="none" stroke="${accent}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M0-28C8-22 16-20 23-19V-1Q22 17 0 29Q-22 17-23-1V-19Q-10-21 0-28Z"/><path d="m-10 0 7 7 14-15"/></g>
    </defs>
    <rect width="600" height="200" fill="url(#dots)" mask="url(#edges)"/>
    <ellipse cx="300" cy="100" rx="230" ry="100" fill="url(#light)"/>
    <g stroke="url(#wave)" stroke-width=".85" fill="none" mask="url(#edges)">${lines.join("")}</g>
    <g transform="translate(300 100)">
      <circle r="82" fill="none" stroke="${accent}" stroke-dasharray="1 6.16" stroke-width="4" opacity=".38"/>
      <circle r="73" fill="#0a0d0f" fill-opacity=".65" stroke="url(#rim)"/>
      <circle r="62" fill="#14191b" fill-opacity=".84" stroke="#0a0d0f" stroke-width="4"/>
      <circle r="62" fill="url(#glass)" stroke="url(#rim)" stroke-width="1.6"/>
      <path d="M-52-23A57 57 0 0 1 34-46" stroke="url(#rim)" fill="none"/>
      <ellipse cx="0" cy="51" rx="25" ry="4" fill="${accent}" opacity=".27" filter="url(#soft)"/>
      <use href="#symbol" filter="url(#soft)" opacity=".55"/><use href="#symbol"/>
    </g>
  `
}

function reset() {
  return `
    <defs>
      <linearGradient id="edge" x2=".3" y2="1">
        <stop stop-color="#fff"/><stop offset=".26" stop-color="#999e85"/><stop offset=".5" stop-color="#474e37"/>
        <stop offset=".74" stop-color="#f4ff96"/><stop offset="1" stop-color="#828b27"/>
      </linearGradient>
      <linearGradient id="metal" x2=".1" y2="1">
        <stop stop-color="#67705a"/><stop offset=".25" stop-color="#24291b"/><stop offset=".58" stop-color="#111710"/>
        <stop offset="1" stop-color="#3a411b"/>
      </linearGradient>
      <path id="key" fill-rule="evenodd" d="M-96-39h45q15 0 20 14l5 12H92l17 14-13 12h-9v13H72V13h-9v7H51v-7h-77l-5 12q-5 14-20 14h-45q-15 0-15-15v-48q0-15 15-15ZM-94-12v24q0 6 6 6h5q6 0 6-6v-24q0-6-6-6h-5q-6 0-6 6Z"/>
    </defs>
    <ellipse cx="300" cy="80" rx="214" ry="80" fill="url(#aura)"/>
    <g transform="translate(300 75) rotate(-17)">
      <g stroke="#deeb49" opacity=".36">
        <path d="M-222-16h90m12 0h25m35 48h206m-115-60h143M-192 25h54" stroke-width=".7"/>
        <path stroke-dasharray="2 8" d="M-180-24h120m42 65h110M4-37h137"/>
      </g>
      <use href="#key" y="6" fill="#181e0a" stroke="#8c952d" stroke-width="1.5"/>
      <use href="#key" y="3" fill="#303a11" stroke="#4f5819" stroke-width="2"/>
      <use href="#key" fill="url(#metal)" stroke="url(#edge)" stroke-width="2.6"/>
      <path d="M-102-33h53q9 0 13 13M-23-8H88" stroke="#ffffff" stroke-opacity=".4" fill="none"/>
      <path d="M-23 2H87" stroke="#d9fa21" stroke-width="6" filter="url(#blur)"/>
      <path d="M-23 2H87" stroke="#edff66" stroke-width="2" stroke-linecap="round"/>
      <path d="M-58-9l10 9-10 9m-7-9h15" fill="none" stroke="#e4f139" stroke-width="3"/>
    </g>
  `
}

function welcome() {
  const rays = Array.from({ length: 32 }, (_, index) => {
    const angle = (index + .5) * Math.PI / 32
    return `<path d="M${300 + Math.cos(angle) * 92} ${137 - Math.sin(angle) * 92}l${Math.cos(angle) * 11} ${-Math.sin(angle) * 11}"/>`
  })
  return `
    <defs>
      <linearGradient id="dawn" x2="0" y2="1">
        <stop stop-color="#faffaa"/><stop offset=".6" stop-color="#dfee24"/><stop offset="1" stop-color="#596409"/>
      </linearGradient>
      <linearGradient id="ridge" x2="0" y2="1">
        <stop stop-color="#535d22"/><stop offset="1" stop-color="#0b0e10"/>
      </linearGradient>
      <linearGradient id="haze" x2="0" y2="1">
        <stop stop-color="#0b0e10" stop-opacity="0"/><stop offset="1" stop-color="#0b0e10"/>
      </linearGradient>
    </defs>
    <ellipse cx="300" cy="133" rx="300" ry="131" fill="url(#aura)"/>
    <g stroke="#f4ff7a" opacity=".48">${rays.join("")}</g>
    <circle cx="300" cy="137" r="76" fill="url(#dawn)"/>
    <path d="M0 99l58-19 26 9 40-20 70 41 24-8 39 21 46-18 31 12 39-23 28-1 48-32 36 17 25-7 90 28v120H0Z" fill="url(#ridge)"/>
    <path d="M0 84l54 19 32-7 28 11 49-13 88 42 47-10 41 3 93-36 33 10 50-15 85 26v96H0Z" fill="#232b17"/>
    <path d="M0 104l53-12 89 38 26-7 45 13 86 14 96-34 26 9 62-23 33 5 36-13 48-5v125H0Z" fill="#111712" stroke="#828d35" stroke-width=".8"/>
    <path d="M0 120l111 23 96 10 100 5 68-15 83-8 142-33v112H0Z" fill="#0b0e10"/>
    <path d="M301 148q53 1 3 8t-10 20q40 15-51 37" stroke="#d4e649" stroke-width="3" fill="none"/>
    <rect y="154" width="600" height="60" fill="url(#haze)"/>
  `
}

function deleted() {
  const fragments = Array.from({ length: 48 }, (_, index) => {
    const left = 134 + index * 6.4
    const top = 45 + Math.sin(index * 23) * (24 - index * .35)
    const size = 1 + index % 4
    return `<rect x="${left}" y="${top}" width="${size}" height="${size}" opacity="${.12 + (index % 7) / 12}"/>`
  })
  return `
    <ellipse cx="102" cy="46" rx="100" ry="45" fill="url(#aura)"/>
    <g fill="#b8d4da">${fragments.join("")}</g>
    <path d="M92 46h405" stroke="#b4d1dc" opacity=".23" stroke-dasharray="3 6"/>
    <g transform="translate(89 45)">
      <rect x="-30" y="-30" width="60" height="60" rx="17" fill="#1b252a" stroke="#789499"/>
      <path d="M-14 0l9 9L15-11" stroke="#c1ebf1" stroke-width="6" filter="url(#blur)" fill="none"/>
      <path d="M-14 0l9 9L15-11" stroke="#d7f6f9" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
  `
}

function waitlist() {
  return `
    <defs>
      <linearGradient id="wing" x2="1" y2="1">
        <stop stop-color="#fafdb7"/><stop offset=".48" stop-color="#e3ef37"/><stop offset="1" stop-color="#6a7813"/>
      </linearGradient>
    </defs>
    <ellipse cx="400" cy="74" rx="195" ry="72" fill="url(#aura)"/>
    <path d="M44 100C105 36 213 136 209 78C205 27 119 99 195 119Q253 133 378 67" stroke="#c8dc48" stroke-opacity=".72" stroke-width="1.7" stroke-dasharray="4 8" stroke-linecap="round" fill="none"/>
    <g transform="translate(363 14) rotate(5 76 60)" stroke-linejoin="round">
      <path d="M0 55L161 0 101 113 63 78 43 99 40 69Z" fill="#26310b" stroke="#c6d841"/>
      <path d="M0 55L161 0 40 69Z" fill="url(#wing)"/>
      <path d="M161 0L43 99 54 73Z" fill="#97a826"/>
      <path d="M54 73L161 0 101 113Z" fill="url(#wing)" stroke="#f6ffac"/>
      <path d="M58 72L152 7" stroke="#fff" opacity=".75"/>
    </g>
  `
}

// The requester's side of the waitlist plane: a glass boarding pass, lime stub lit from behind.
function received() {
  const bars = [3, 1, 2, 1, 1, 3, 1, 2, 2, 1, 3, 1, 1, 2, 1, 3, 2, 1]
  let x = 0
  const barcode = bars.map((width, index) => {
    const bar = index % 2 ? "" : `<rect x="${x}" width="${width * 1.6}" height="46" rx=".5"/>`
    x += width * 1.6 + 1.4
    return bar
  }).join("")
  return `
    <defs>
      <linearGradient id="stub" x2="1" y2="1">
        <stop stop-color="#fafdb7"/><stop offset=".48" stop-color="#e3ef37"/><stop offset="1" stop-color="#6a7813"/>
      </linearGradient>
      <linearGradient id="pane" x1=".1" x2=".8" y2="1">
        <stop stop-color="#2a3130"/><stop offset=".45" stop-color="#141a1b"/><stop offset="1" stop-color="#1b2112"/>
      </linearGradient>
      <linearGradient id="rim" x2=".8" y2="1">
        <stop stop-color="#fff" stop-opacity=".7"/><stop offset=".35" stop-color="#9aa38a" stop-opacity=".35"/>
        <stop offset=".7" stop-color="#4c5435" stop-opacity=".5"/><stop offset="1" stop-color="#e3ef37" stop-opacity=".8"/>
      </linearGradient>
      <mask id="notch">
        <rect x="-160" y="-60" width="320" height="120" fill="#fff"/>
        <circle cx="62" cy="-50" r="9"/><circle cx="62" cy="50" r="9"/>
      </mask>
      <clipPath id="right"><rect x="62" y="-60" width="100" height="120"/></clipPath>
    </defs>
    <ellipse cx="368" cy="76" rx="232" ry="76" fill="url(#diffuse)"/>
    <g transform="translate(296 76) rotate(-6)">
      <g mask="url(#notch)">
        <rect x="-150" y="-44" width="300" height="100" rx="16" fill="#0a0d0f" opacity=".7"/>
        <rect x="-150" y="-50" width="300" height="100" rx="16" fill="url(#pane)"/>
        <rect x="-150" y="-50" width="300" height="100" rx="16" fill="url(#stub)" clip-path="url(#right)"/>
        <rect x="-149.5" y="-49.5" width="299" height="99" rx="15.5" fill="none" stroke="url(#rim)"/>
      </g>
      <path d="M62-38V38" stroke="#59615e" stroke-dasharray="3 4"/>
      <g fill="#26310b" transform="translate(80 -23)">${barcode}</g>
      <g transform="translate(-122 -16)">
        <circle r="4" fill="none" stroke="#e3ed34" stroke-width="1.6"/>
        <path d="M10 0H150" stroke="#e3ed34" stroke-opacity=".55" stroke-width="1.4" stroke-dasharray="2 5" stroke-linecap="round"/>
        <circle cx="160" r="4" fill="#e3ed34"/>
        <path d="M70-6l16 6-16 6 4-6Z" fill="#f4ff7a"/>
      </g>
      <g fill="#c6cccf">
        <rect x="-126" y="10" width="62" height="4" rx="2" opacity=".42"/>
        <rect x="-126" y="22" width="38" height="4" rx="2" opacity=".24"/>
        <rect x="-36" y="10" width="44" height="4" rx="2" opacity=".42"/>
        <rect x="-36" y="22" width="26" height="4" rx="2" opacity=".24"/>
      </g>
      <path d="M-138-49H40" stroke="#fff" stroke-opacity=".35"/>
    </g>
  `
}

// The invite: a dark glass door left ajar. Lime light pours through the frame onto the landing
// page's topographic mesh (the floor) against a dotted wall that fades out around the door.
function invite() {
  const floor = 124
  const rows = 16
  const columns: string[][] = []
  const lines = Array.from({ length: rows + 1 }, (_, row) => {
    const depth = row / rows
    const spread = .3 + .7 * depth
    const points = Array.from({ length: 101 }, (_, column) => {
      const u = column * 10 - 200
      const x = 300 + (u - 300) * spread
      const y = floor + 3 + 72 * depth ** 1.45
        + (2 + 7 * depth) * Math.sin(u / 70 + depth * 2.8)
        - (1.5 + 5 * depth) * Math.cos(u / 46 - depth * 3)
      const point = x.toFixed(1) + "," + y.toFixed(1)
      if (column % 2 === 0) (columns[column / 2] ??= []).push(point)
      return point
    })
    return `<polyline points="${points.join(" ")}" opacity="${(.22 + .78 * depth).toFixed(2)}"/>`
  })
  const net = lines.join("") + columns.map((c) => `<polyline points="${c.join(" ")}" opacity=".45"/>`).join("")
  return `
    <defs>
      <linearGradient id="inside" x2="0" y2="1">
        <stop stop-color="#fbffd2"/><stop offset=".55" stop-color="#e8f24a"/><stop offset="1" stop-color="#bccb22"/>
      </linearGradient>
      <linearGradient id="leaf" x1="1" x2="0" y2=".4">
        <stop stop-color="#2c3328"/><stop offset=".55" stop-color="#151a18"/><stop offset="1" stop-color="#0e1213"/>
      </linearGradient>
      <linearGradient id="spill" x2="0" y2="1">
        <stop stop-color="#fff"/><stop offset=".45" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="glow" x2="0" y2="1">
        <stop stop-color="#e3ef37" stop-opacity=".5"/><stop offset=".5" stop-color="#deed36" stop-opacity=".1"/><stop offset=".95" stop-color="#deed36" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="floorline" x2="1">
        <stop stop-color="#c6cccf" stop-opacity="0"/><stop offset=".5" stop-color="#c6cccf" stop-opacity=".35"/><stop offset="1" stop-color="#c6cccf" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="across">
        <stop stop-color="#000"/><stop offset=".2" stop-color="#555"/><stop offset=".5" stop-color="#fff"/><stop offset=".8" stop-color="#555"/><stop offset="1" stop-color="#000"/>
      </linearGradient>
      <linearGradient id="near" x2="0" y2="1">
        <stop offset=".6" stop-color="#fff"/><stop offset="1" stop-color="#000"/>
      </linearGradient>
      <radialGradient id="halo" cx="300" cy="70" r="190" gradientUnits="userSpaceOnUse" gradientTransform="translate(0 70) scale(1 .6) translate(0 -70)">
        <stop offset=".1" stop-color="#fff"/><stop offset=".35" stop-color="#999"/><stop offset=".6" stop-color="#444"/><stop offset=".82" stop-color="#111"/><stop offset="1" stop-color="#000"/>
      </radialGradient>
      <pattern id="wall" width="13" height="13" patternUnits="userSpaceOnUse" x="2" y="5"><circle cx="1" cy="1" r=".75" fill="#fff"/></pattern>
      <pattern id="dots" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".8" fill="#f4ff7a"/></pattern>
      <path id="pool" d="M266 124H334L462 196H236Z"/>
      <filter id="bloom" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="20"/></filter>
      <filter id="feather" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="7"/></filter>
      <filter id="edge" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="2.2"/></filter>
      <linearGradient id="beam" x1="0" y1="0" x2=".35" y2="1">
        <stop stop-color="#f4ff7a" stop-opacity=".34"/><stop offset=".5" stop-color="#e3ef37" stop-opacity=".12"/><stop offset="1" stop-color="#deed36" stop-opacity="0"/>
      </linearGradient>
      <radialGradient id="hot" cx="300" cy="78" r="70" gradientUnits="userSpaceOnUse">
        <stop stop-color="#ffffff" stop-opacity=".85"/><stop offset=".5" stop-color="#fbffd2" stop-opacity=".3"/><stop offset="1" stop-color="#fbffd2" stop-opacity="0"/>
      </radialGradient>
      <mask id="lit"><use href="#pool" fill="url(#spill)"/></mask>
      <mask id="behind"><rect y="-36" width="600" height="${floor + 36}" fill="url(#halo)"/></mask>
      <mask id="ground"><rect width="600" height="196" fill="url(#across)"/></mask>
      <mask id="fore"><rect width="600" height="196" fill="url(#near)"/></mask>
    </defs>
    <g transform="translate(0 36)">
    <ellipse cx="300" cy="80" rx="300" ry="116" fill="url(#diffuse)"/>
    <ellipse cx="300" cy="70" rx="150" ry="86" fill="url(#diffuse)"/>
    <rect y="-36" width="600" height="${floor + 36}" fill="url(#wall)" mask="url(#behind)" opacity=".2"/>
    <g mask="url(#fore)">
      <g mask="url(#ground)" fill="none" stroke="#d3e634" stroke-width=".7" opacity=".32">${net}</g>
      <use href="#pool" fill="url(#glow)" filter="url(#feather)"/>
      <g mask="url(#lit)">
        <g fill="none" stroke="#f1fa92" stroke-width=".9">${net}</g>
        <rect width="600" height="196" fill="url(#dots)" opacity=".5"/>
      </g>
    </g>
    <path d="M40 ${floor}H560" stroke="url(#floorline)"/>
    <rect x="262" y="14" width="76" height="112" fill="#e3ef37" filter="url(#bloom)" opacity=".3"/>
    <path d="M276 18L336 22L476 196H262Z" fill="url(#beam)" filter="url(#feather)"/>
    <rect x="266" y="16" width="68" height="108" fill="#e3ef37" filter="url(#blur)" opacity=".55"/>
    <rect x="266" y="16" width="68" height="108" fill="url(#inside)"/>
    <rect x="266" y="16" width="68" height="108" fill="url(#hot)"/>
    <rect x="263.5" y="13.5" width="73" height="111" fill="none" stroke="#3a4141" stroke-width="3"/>
    <rect x="266" y="16" width="68" height="108" fill="none" stroke="#f4ff7a" stroke-width="3" filter="url(#edge)" opacity=".75"/>
    <path d="M266 16V124L222 136V6Z" fill="#0a0d0f" opacity=".6" transform="translate(4 3)"/>
    <path d="M266 16V124L222 136V6Z" fill="url(#leaf)" stroke="#4c5435" stroke-linejoin="round"/>
    <path d="M259 27V113L231 120V21Z" fill="#ffffff" fill-opacity=".03" stroke="#ffffff" stroke-opacity=".12"/>
    <path d="M222 6V136" stroke="#f1fa92" stroke-width="1.4" stroke-linecap="round" opacity=".85"/>
    <path d="M265 17V123" stroke="#f6ffac" stroke-width="2" opacity=".7"/>
    <path d="M231 66v12" stroke="#c6cccf" stroke-width="3" stroke-linecap="round" opacity=".55"/>
    </g>
  `
}

const scenes = {
  verify: [200, verification],
  reset: [160, reset],
  welcome: [214, welcome],
  deleted: [90, deleted],
  waitlist: [150, waitlist],
  received: [152, received],
  invite: [232, invite],
} as const

export async function artwork(kind: keyof typeof scenes, folder: string) {
  const [height, scene] = scenes[kind]
  const accent = kind === "deleted" ? "#a1dce7" : "#deed36"
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height * 2}" viewBox="0 0 600 ${height}">
    <defs>
      <radialGradient id="aura"><stop stop-color="${accent}" stop-opacity=".29"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
      <radialGradient id="diffuse">${[[0, .3], [.15, .26], [.3, .19], [.45, .12], [.6, .065], [.75, .028], [.9, .007], [1, 0]]
        .map(([at, alpha]) => `<stop offset="${at}" stop-color="${accent}" stop-opacity="${alpha}"/>`).join("")}</radialGradient>
      <filter id="blur"><feGaussianBlur stdDeviation="5"/></filter>
    </defs>
    ${scene()}
  </svg>`
  await sharp(Buffer.from(svg)).png({ palette: true }).toFile(folder + "/" + kind + ".png")
}
