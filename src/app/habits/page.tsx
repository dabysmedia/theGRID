import { redirect } from "next/navigation"
import { hubExpandHref } from "@/lib/hub-expand-deep-link"

export default function HabitsPage() {
  redirect(hubExpandHref("habits"))
}
