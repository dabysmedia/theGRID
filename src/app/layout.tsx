import type { Metadata, Viewport } from "next"
import { Geist, Geist_Mono } from "next/font/google"
import { AppChrome } from "@/components/AppChrome"
import { Providers } from "@/components/Providers"
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister"
import { AppUpdateWatch } from "@/components/AppUpdateWatch"
import { serverBuildId } from "@/lib/build-id"
import { MotionOrchestrator } from "@/components/MotionOrchestrator"
import "./globals.css"

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
})

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
})

// Every page is rendered per request and sent as no-store. A prerendered page
// went out cacheable, and a phone restoring the installed app could load that
// stale copy, and with it an old build of the whole app.
export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "THEGRID",
  description: "Tactical health & fitness command system",
  manifest: "/manifest.json",
  icons: {
    icon: [{ url: "/icons/thegrid.png", sizes: "1254x1254", type: "image/png" }],
    apple: [{ url: "/apple-touch-icon.png", sizes: "1254x1254", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "THEGRID",
  },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#1e2029",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark min-app-shell-height antialiased`}
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Kelly+Slab&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="relative flex min-app-shell-height flex-col overflow-x-hidden bg-background text-foreground">
        <div className="page-bg" aria-hidden />

        {/* Subtle scan-line overlay */}
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-[100]"
          style={{
            backgroundImage:
              "repeating-linear-gradient(0deg, transparent, transparent 2px, oklch(1 0 0 / 1%) 2px, oklch(1 0 0 / 1%) 4px)",
            opacity: 0.12,
          }}
        />

        <div className="relative z-0 flex min-h-0 flex-1 flex-col">
          <Providers>
            <MotionOrchestrator>
              <AppChrome>{children}</AppChrome>
            </MotionOrchestrator>
          </Providers>
        </div>
        <ServiceWorkerRegister />
        <AppUpdateWatch build={serverBuildId()} />
      </body>
    </html>
  )
}
