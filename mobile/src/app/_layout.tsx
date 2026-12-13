import {
  Geist_200ExtraLight,
  Geist_400Regular,
  Geist_500Medium,
  Geist_600SemiBold,
  Geist_700Bold,
  Geist_800ExtraBold,
} from "@expo-google-fonts/geist"
import { KellySlab_400Regular } from "@expo-google-fonts/kelly-slab"
import { useFonts } from "expo-font"
import { Stack } from "expo-router"
import * as SplashScreen from "expo-splash-screen"
import { StatusBar } from "expo-status-bar"
import { useEffect } from "react"
import { GestureHandlerRootView } from "react-native-gesture-handler"

import { QueryProvider } from "~/data/query"
import { ActiveWorkoutGuard } from "~/features/workouts/ActiveWorkoutGuard"
import { QuickLogProvider } from "~/features/quicklog/QuickLog"
import { SessionProvider, useSession } from "~/session/SessionContext"
import { ActiveDateProvider } from "~/state/ActiveDate"
import { colors } from "~/theme"

SplashScreen.preventAutoHideAsync()

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Geist_200ExtraLight,
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    Geist_700Bold,
    Geist_800ExtraBold,
    KellySlab_400Regular,
  })

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <QueryProvider>
        <SessionProvider>
          <ActiveDateProvider>
            <QuickLogProvider>
              <StatusBar style="light" />
              <RootStack fontsReady={fontsLoaded || fontError != null} />
            </QuickLogProvider>
          </ActiveDateProvider>
        </SessionProvider>
      </QueryProvider>
    </GestureHandlerRootView>
  )
}

function RootStack({ fontsReady }: { fontsReady: boolean }) {
  const { state } = useSession()
  const signedIn = state.status === "signedIn"
  const ready = fontsReady && state.status !== "loading"

  // The splash screen covers the app until the fonts are in and the stored
  // session has been checked, so nothing flashes by in the wrong face or state.
  useEffect(() => {
    if (ready) SplashScreen.hideAsync()
  }, [ready])

  // Nothing renders until then: a screen never sees a half-restored session.
  if (!ready) return null

  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="index" />
          <Stack.Screen name="habits" />
          <Stack.Screen name="profile" />
          <Stack.Screen name="workouts" />
          <Stack.Screen name="journal" />
          <Stack.Screen name="stats" />
          <Stack.Screen name="coach" />
          <Stack.Screen name="goals" />
          <Stack.Screen name="running" />
          <Stack.Screen name="bowel" />
          <Stack.Screen name="alcohol" />
          <Stack.Screen name="fasting" />
          <Stack.Screen name="community" />
          <Stack.Screen name="settings" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="unlock" />
        </Stack.Protected>
      </Stack>
      {/* A started workout pulls every other screen back to it until it is finished or discarded. */}
      <ActiveWorkoutGuard />
    </>
  )
}
