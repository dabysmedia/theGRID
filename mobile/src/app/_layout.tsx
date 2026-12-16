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
import { DarkTheme, Stack, ThemeProvider } from "expo-router"
import * as SplashScreen from "expo-splash-screen"
import { StatusBar } from "expo-status-bar"
import * as SystemUI from "expo-system-ui"
import { useEffect } from "react"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { ReducedMotionConfig, ReduceMotion } from "react-native-reanimated"

import { QueryProvider } from "~/data/query"
import { AppleHealthAutoSync } from "~/features/health/AppleHealthAutoSync"
import { OnboardingGate } from "~/features/onboarding/OnboardingGate"
import { PushSetup } from "~/features/push/PushSetup"
import { useAppPreferences } from "~/features/settings/appPreferences"
import { ActiveWorkoutGuard } from "~/features/workouts/ActiveWorkoutGuard"
import { QuickLogProvider } from "~/features/quicklog/QuickLog"
import { LiveUpdates } from "~/realtime/LiveUpdates"
import { AuthConfigProvider, useAuthConfig } from "~/session/AuthConfig"
import { SessionProvider, useSession } from "~/session/SessionContext"
import { ActiveDateProvider } from "~/state/ActiveDate"
import { colors } from "~/theme"
import { touchEnded, touchStarted } from "~/ui/idle"

SplashScreen.preventAutoHideAsync()

// The window under every screen is the page colour, not iOS's white: it shows at
// the edges while a screen is swiped back and behind a sheet as it slides.
void SystemUI.setBackgroundColorAsync(colors.background)

/** The navigator's own colours (it falls back to a light theme otherwise, which shows through during a back swipe). */
const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.background,
    text: colors.foreground,
    border: "transparent",
  },
}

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
    // Touches are reported to the idle queue: screens built ahead are only built while nobody is touching.
    <GestureHandlerRootView
      style={{ flex: 1, backgroundColor: colors.background }}
      onTouchStart={touchStarted}
      onTouchEnd={touchEnded}
      onTouchCancel={touchEnded}
    >
      <QueryProvider>
        <AuthConfigProvider>
          <SessionProvider>
            <ActiveDateProvider>
              <QuickLogProvider>
                <ThemeProvider value={navigationTheme}>
                  <StatusBar style="light" />
                  <RootStack fontsReady={fontsLoaded || fontError != null} />
                </ThemeProvider>
              </QuickLogProvider>
            </ActiveDateProvider>
          </SessionProvider>
        </AuthConfigProvider>
      </QueryProvider>
    </GestureHandlerRootView>
  )
}

function RootStack({ fontsReady }: { fontsReady: boolean }) {
  const { state } = useSession()
  // Which way in the start screen offers (the picker, email sign-in or both): known before it shows.
  const authConfig = useAuthConfig()
  const signedIn = state.status === "signedIn"
  // Loads the profile's app preferences at sign-in, so haptics and the rest apply from the first screen.
  const { prefs } = useAppPreferences()
  const ready = fontsReady && state.status !== "loading" && (signedIn || authConfig.ready)

  // The splash screen covers the app until the fonts are in and the stored
  // session has been checked (and, signed out, the login switches read), so
  // nothing flashes by in the wrong face or state.
  useEffect(() => {
    if (ready) SplashScreen.hideAsync()
  }, [ready])

  // Nothing renders until then: a screen never sees a half-restored session.
  if (!ready) return null

  return (
    <>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          // Reduce motion swaps the sideways push for a quiet cross-fade.
          animation: prefs.reduceMotion ? "fade" : "default",
        }}
      >
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="index" />
          <Stack.Screen name="habits" />
          <Stack.Screen name="profile" />
          <Stack.Screen name="workouts" />
          <Stack.Screen name="journal" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="hub-layout" />
          {/* Its pages swipe sideways, so going back is the edge swipe only (and off while a view is slid over them). */}
          <Stack.Screen name="log-food" options={{ fullScreenGestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="unlock" />
        </Stack.Protected>
      </Stack>
      {/* Settings → Reduce motion: every animation in the app lands at once (the phone's own setting already does this). */}
      {prefs.reduceMotion && <ReducedMotionConfig mode={ReduceMotion.Always} />}
      {/* A started workout pulls every other screen back to it until it is finished or discarded. */}
      <ActiveWorkoutGuard />
      {/* Apple Health, where this iPhone sends it for the signed-in profile: at launch and on every return. */}
      <AppleHealthAutoSync />
      {/* Friend requests, invites and join requests arrive the moment they are sent: the bell refreshes and a banner drops in. */}
      <LiveUpdates />
      <PushSetup />
      {/* Plan setup: first run, the retroactive run for older profiles, and Profile → Plan setup. Covers every screen while open. */}
      <OnboardingGate />
    </>
  )
}
