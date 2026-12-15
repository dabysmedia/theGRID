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

const scenes = {
  verify: [200, verification],
  reset: [160, reset],
  welcome: [214, welcome],
  deleted: [90, deleted],
  waitlist: [150, waitlist],
} as const

export async function artwork(kind: keyof typeof scenes, folder: string) {
  const [height, scene] = scenes[kind]
  const accent = kind === "deleted" ? "#a1dce7" : "#deed36"
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height * 2}" viewBox="0 0 600 ${height}">
    <defs>
      <radialGradient id="aura"><stop stop-color="${accent}" stop-opacity=".29"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
      <filter id="blur"><feGaussianBlur stdDeviation="5"/></filter>
    </defs>
    ${scene()}
  </svg>`
  await sharp(Buffer.from(svg)).png({ palette: true }).toFile(folder + "/" + kind + ".png")
}
