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
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#EFE9DF" },
    { media: "(prefers-color-scheme: dark)", color: "#0F0F0F" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        {/* Sets light or dark before the first paint, so the page never flashes the wrong colours. */}
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
        <UiProvider>{children}</UiProvider>
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
