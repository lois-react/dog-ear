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

export const metadata: Metadata = {
  title: "Dog-ear",
  description: "Track your books, save the lines you love, and read with friends without spoilers.",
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
        <Suspense fallback={null}>
          <NavTracker />
        </Suspense>
      </body>
    </html>
  );
}
