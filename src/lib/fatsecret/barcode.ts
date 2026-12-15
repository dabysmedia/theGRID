/**
 * FatSecret's barcode lookup takes a GTIN-13: the code left-padded with zeros
 * to 13 digits. UPC-A (12), EAN-13 (13) and EAN-8 (8) pad as they are; UPC-E
 * (the 6-digit body of an 8-digit code starting 0 or 1) must first be expanded
 * to UPC-A. GTIN-14 codes with a leading 0 drop it.
 */

/** UPC-E (8 digits: number system, 6 body digits, check digit) → UPC-A, or null. */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null
  const system = code[0]
  const body = code.slice(1, 7)
  const check = code[7]
  const [d1, d2, d3, d4, d5, d6] = body
  let manufacturer: string
  let product: string
  switch (d6) {
    case "0":
    case "1":
    case "2":
      manufacturer = `${d1}${d2}${d6}00`
      product = `00${d3}${d4}${d5}`
      break
    case "3":
      manufacturer = `${d1}${d2}${d3}00`
      product = `000${d4}${d5}`
      break
    case "4":
      manufacturer = `${d1}${d2}${d3}${d4}0`
      product = `0000${d5}`
      break
    default:
      manufacturer = `${d1}${d2}${d3}${d4}${d5}`
      product = `0000${d6}`
  }
  return `${system}${manufacturer}${product}${check}`
}

/** GS1 check digit for the digits before it. */
function checkDigit(digits: string): number {
  let sum = 0
  for (let index = 0; index < digits.length; index += 1) {
    const fromRight = digits.length - index
    sum += Number(digits[index]) * (fromRight % 2 === 1 ? 3 : 1)
  }
  return (10 - (sum % 10)) % 10
}

export function hasValidCheckDigit(code: string): boolean {
  if (!/^\d{8,14}$/.test(code)) return false
  return checkDigit(code.slice(0, -1)) === Number(code[code.length - 1])
}

/**
 * Candidate GTIN-13s for a scanned or typed code, most likely first. An
 * 8-digit code can be EAN-8 or UPC-E, so both readings are returned when the
 * UPC-E expansion is a valid UPC-A.
 */
export function gtin13Candidates(raw: string): string[] {
  const code = raw.replace(/\D/g, "")
  const out: string[] = []
  const add = (value: string | null) => {
    if (value && value.length <= 13 && !out.includes(value.padStart(13, "0"))) out.push(value.padStart(13, "0"))
  }
  if (code.length === 14) {
    if (code.startsWith("0")) add(code.slice(1))
    return out
  }
  if (code.length === 8) {
    const upcA = expandUpcE(code)
    if (hasValidCheckDigit(code)) add(code)
    if (upcA && hasValidCheckDigit(upcA)) add(upcA)
    if (out.length === 0) add(code)
    return out
  }
  if (code.length >= 6 && code.length <= 13) add(code)
  return out
}
