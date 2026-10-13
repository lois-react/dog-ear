import { preconnect } from "react-dom";
import { SUPABASE_URL } from "@/lib/supabase/env";
import type { Metadata, Viewport } from "next";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/400-italic.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import "./globals.css";
import { themeBootScript } from "@/lib/theme";
import { UiProvider } from "@/components/ui";
import { RegisterServiceWorker } from "@/components/register-sw";
import { NavTracker } from "@/components/close-button";
import { Suspense } from "react";
import { Analytics } from "@vercel/analytics/next";

const SITE = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000";
const DESCRIPTION = "Track your books, save the lines you love, and read with friends without spoilers.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: "Dog-ear",
  description: DESCRIPTION,
  // Link previews on WhatsApp, X, Instagram and iMessage (the image is opengraph-image.tsx).
  openGraph: { type: "website", siteName: "Dog-ear", title: "Dog-ear: read with friends, without spoilers.", description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: "Dog-ear: read with friends, without spoilers.", description: DESCRIPTION },
  applicationName: "Dog-ear",
  appleWebApp: { capable: true, title: "Dog-ear", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // theme-color (status bar colour) is set by themeBootScript, see lib/theme.ts
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Open the connections early: the database, and where book covers come from.
  preconnect(SUPABASE_URL);
  preconnect("https://covers.openlibrary.org");
  preconnect("https://books.google.com");
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        {/* Sets light or dark before the first paint, so the page never flashes the wrong colours. */}
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
        <UiProvider>{children}</UiProvider>
        <RegisterServiceWorker />
        {/* Vercel Web Analytics: counts visits, no cookies. Switched on in Vercel's dashboard. */}
        <Analytics />
        <Suspense fallback={null}>
          <NavTracker />
        </Suspense>
      </body>
    </html>
  );
}
