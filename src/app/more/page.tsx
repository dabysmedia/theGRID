import { redirect } from "next/navigation"
import { hubExpandHref } from "@/lib/hub-expand-deep-link"

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const url = new URL(hubExpandHref("settings"), "http://localhost")
  const params = await searchParams
  for (const key of ["google_health", "strava", "whoop", "sync", "message"]) {
    if (typeof params[key] === "string") url.searchParams.set(key, params[key])
  }
  redirect(url.pathname + url.search)
}
