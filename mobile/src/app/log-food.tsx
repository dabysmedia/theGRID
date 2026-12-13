import { Redirect, useRouter } from "expo-router"

import { LogFoodComposer } from "~/features/foodlog/LogFoodComposer"
import { useFoodLogSession } from "~/features/quicklog/QuickLog"

/**
 * Logging food: a screen of its own, pushed over the hub (the web's log-food
 * dialog). Opened with `openQuickLog("calories", …)`, which sets up the opening
 * first; reached any other way (a reload), there is nothing to log into, so it
 * goes home.
 */
export default function LogFoodRoute() {
  const router = useRouter()
  const { request, draftMealItems, setDraftMealItems, onSaved } = useFoodLogSession()
  if (!request) return <Redirect href="/" />
  return (
    <LogFoodComposer
      key={request.session}
      request={request}
      draftMealItems={draftMealItems}
      setDraftMealItems={setDraftMealItems}
      onClose={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      onSaved={onSaved}
    />
  )
}
