import { Stack } from "expo-router"
import * as SplashScreen from "expo-splash-screen"
import { StatusBar } from "expo-status-bar"
import { useEffect } from "react"

import { SessionProvider, useSession } from "~/session/SessionContext"
import { colors } from "~/theme"

SplashScreen.preventAutoHideAsync()

export default function RootLayout() {
  return (
    <SessionProvider>
      <StatusBar style="light" />
      <RootStack />
    </SessionProvider>
  )
}

function RootStack() {
  const { state } = useSession()
  const signedIn = state.status === "signedIn"

  // The splash screen covers the app until the stored session has been checked,
  // so a signed-in user never sees the unlock screen flash by.
  useEffect(() => {
    if (state.status !== "loading") SplashScreen.hideAsync()
  }, [state.status])

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="index" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="unlock" />
      </Stack.Protected>
    </Stack>
  )
}
