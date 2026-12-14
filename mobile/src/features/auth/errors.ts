import { ApiError } from "~/api/client"

/**
 * The sentence to show for a failed account request: the server's own (`error`, shown as is),
 * or "can't reach the server", or the fallback when the server sent no sentence of its own.
 */
export function authMessage(error: unknown, fallback = "Something went wrong. Try again."): string {
  if (error instanceof ApiError && error.message && !error.message.startsWith("Request failed (")) {
    return error.message
  }
  return fallback
}

/** The server's stable code for a refusal, when it sent one. */
export function authCode(error: unknown): string | null {
  return error instanceof ApiError ? error.code : null
}
