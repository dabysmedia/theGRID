import { describe, expect, it } from "vitest"
import {
  hashClaimCode,
  hashEmailCode,
  isWeakPin,
  newClaimCode,
  newEmailCode,
  normalizeClaimCode,
} from "@/lib/auth/codes"
import * as script from "../../../scripts/ops/auth-codes.mjs"
import { normalizeEmail } from "@/lib/auth/request"
import { codeEmail } from "@/lib/auth/emails"

describe("claim and email codes", () => {
  it("issues 6-digit email codes and XXXXX-XXXXX claim codes without look-alike letters", () => {
    for (let i = 0; i < 200; i++) {
      expect(newEmailCode()).toMatch(/^\d{6}$/)
      expect(newClaimCode()).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/)
    }
  })

  it("accepts a claim code however it's retyped", () => {
    const code = "7K2QM-X9P4D"
    for (const typed of ["7k2qm-x9p4d", " 7K2QM X9P4D ", "7K2QMX9P4D", "7k2qm—x9p4d"]) {
      expect(hashClaimCode(typed)).toBe(hashClaimCode(code))
    }
    expect(normalizeClaimCode("oIl-0")).toBe("0110")
    expect(hashClaimCode("7K2QM-X9P4E")).not.toBe(hashClaimCode(code))
  })

  it("salts email codes with their row", () => {
    expect(hashEmailCode("a", "123456")).not.toBe(hashEmailCode("b", "123456"))
    expect(hashEmailCode("a", " 123 456 ")).toBe(hashEmailCode("a", "123456"))
  })

  it("is the same module the admin script uses", () => {
    expect(script.hashClaimCode("abcde-12345")).toBe(hashClaimCode("ABCDE12345"))
    expect(script.isWeakPin).toBe(isWeakPin)
  })
})

describe("weak PINs", () => {
  it("flags the PINs anyone would try first", () => {
    for (const pin of ["1234", "4321", "0000", "7777", "1212", "123456", "654321", "123123", "1990", "2580", "", "12", "abcd"]) {
      expect(isWeakPin(pin), pin).toBe(true)
    }
  })

  it("lets ordinary PINs through", () => {
    for (const pin of ["4826", "9157", "30718", "583920", "7340"]) expect(isWeakPin(pin), pin).toBe(false)
  })
})

describe("emails", () => {
  it("normalizes addresses and refuses junk", () => {
    expect(normalizeEmail("  Carlos@Example.COM ")).toBe("carlos@example.com")
    expect(normalizeEmail("carlos+test@thegridfit.com")).toBe("carlos+test@thegridfit.com")
    for (const bad of ["", "carlos", "carlos@", "@x.com", "a b@x.com", "a@x", "a@.com", 42, null]) {
      expect(normalizeEmail(bad), String(bad)).toBeNull()
    }
  })

  it("keeps the code out of the subject line (lock-screen previews)", async () => {
    const mail = await codeEmail("claim-email", "a@x.com", "482913")
    expect(mail.subject).not.toContain("482913")
    expect(mail.text).toContain("482913")
    expect(mail.html).toContain("482913")
  })
})
