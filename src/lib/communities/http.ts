import "server-only"

import { NextResponse } from "next/server"
import { UserError } from "@/lib/current-user"

export const communityHeaders = { "Cache-Control": "private, no-store" }

export function communityJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: communityHeaders })
}

/** UserError → its status and message; anything else is logged and becomes a 500. */
export function communityError(err: unknown, label: string) {
  if (err instanceof UserError) return communityJson({ error: err.message }, err.status)
  console.error(`[${label}]`, err)
  return communityJson({ error: "Could not update communities. Try again." }, 500)
}

/** A JSON body as a plain object ({} when missing or not an object). */
export async function jsonBody(req: Request): Promise<Record<string, unknown>> {
  const body = await req.json().catch(() => null)
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
}
