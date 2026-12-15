/**
 * Sign in with Apple on the iPhone: Apple's own sheet, asked with a one-time nonce from the
 * server, so the token it hands back can only be used once, by us, now. No name or email is
 * asked for: an Apple ID only ever finds the account it was linked to (matched by Apple's id for
 * the person), so "Hide My Email" makes no difference and nothing is ever merged by email.
 */
import * as AppleAuthentication from "expo-apple-authentication"
import { useEffect, useState } from "react"
import { Platform } from "react-native"

import { appleNonce, type AppleProof } from "~/api/auth"

let available: Promise<boolean> | null = null

/** Apple's sheet can open here (an iPhone; never the web build). */
export function appleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== "ios") return Promise.resolve(false)
  available ??= AppleAuthentication.isAvailableAsync().catch(() => false)
  return available
}

export function useAppleSignInAvailable(): boolean {
  const [ok, setOk] = useState(false)
  useEffect(() => {
    let live = true
    void appleSignInAvailable().then((value) => {
      if (live) setOk(value)
    })
    return () => {
      live = false
    }
  }, [])
  return ok
}

function cancelled(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code
  return code === "ERR_REQUEST_CANCELED" || code === "ERR_CANCELED"
}

/** Apple's sheet. Null when the person closes it; throws when it fails. */
export async function appleProof(): Promise<AppleProof | null> {
  const { nonce } = await appleNonce()
  try {
    const credential = await AppleAuthentication.signInAsync({ requestedScopes: [], nonce })
    if (!credential.identityToken) throw new Error("Apple didn't send a sign-in. Try again.")
    return {
      identityToken: credential.identityToken,
      authorizationCode: credential.authorizationCode ?? undefined,
      nonce,
    }
  } catch (error) {
    if (cancelled(error)) return null
    throw error
  }
}
