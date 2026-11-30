import type { Metadata } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import "./globals.css";
import "./fonts/fonts.css";
import { AnimationPreferencesProvider } from "@/components/layout/animation-preferences";
import { LocaleProvider } from "@/components/layout/locale-provider";
import {
  NavigationProgress,
  NavigationProgressFallback,
} from "@/components/layout/navigation-progress";
import { ProductExperience } from "@/components/layout/product-experience";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

// The exact previously served variable-font bytes are retained locally. Each
// subset keeps its original unicode range; only the Latin faces are preloaded.
const titleLatin = localFont({
  src: "./fonts/dynapuff-latin.woff2",
  weight: "400 700",
  style: "normal",
  display: "swap",
  variable: "--font-title-latin",
  adjustFontFallback: false,
  preload: true,
  declarations: [
    { prop: "font-stretch", value: "100%" },
    {
      prop: "unicode-range",
      value:
        "U+??,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+304,U+308,U+329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
    },
  ],
});
const titleLatinExt = localFont({
  src: "./fonts/dynapuff-latin-ext.woff2",
  weight: "400 700",
  style: "normal",
  display: "swap",
  variable: "--font-title-latin-ext",
  adjustFontFallback: false,
  preload: false,
  declarations: [
    { prop: "font-stretch", value: "100%" },
    {
      prop: "unicode-range",
      value:
        "U+100-2BA,U+2BD-2C5,U+2C7-2CC,U+2CE-2D7,U+2DD-2FF,U+304,U+308,U+329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF",
    },
  ],
});
const titleCyrillicExt = localFont({
  src: "./fonts/dynapuff-cyrillic-ext.woff2",
  weight: "400 700",
  style: "normal",
  display: "swap",
  variable: "--font-title-cyrillic-ext",
  adjustFontFallback: false,
  preload: false,
  declarations: [
    { prop: "font-stretch", value: "100%" },
    {
      prop: "unicode-range",
      value: "U+460-52F,U+1C80-1C8A,U+20B4,U+2DE0-2DFF,U+A640-A69F,U+FE2E-FE2F",
    },
  ],
});
const bodyLatin = localFont({
  src: "./fonts/schibsted-grotesk-latin.woff2",
  weight: "400 900",
  style: "normal",
  display: "swap",
  variable: "--font-body-latin",
  adjustFontFallback: false,
  preload: true,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+??,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+304,U+308,U+329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
    },
  ],
});
const bodyLatinExt = localFont({
  src: "./fonts/schibsted-grotesk-latin-ext.woff2",
  weight: "400 900",
  style: "normal",
  display: "swap",
  variable: "--font-body-latin-ext",
  adjustFontFallback: false,
  preload: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+100-2BA,U+2BD-2C5,U+2C7-2CC,U+2CE-2D7,U+2DD-2FF,U+304,U+308,U+329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF",
    },
  ],
});

export const metadata: Metadata = {
  title: "MoonPie Launchpad",
  description: "Explore tokens and prepare token launches on MoonPie.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      className={cn(
        "h-full",
        "antialiased",
        "moonpie-fonts",
        titleLatin.variable,
        titleLatinExt.variable,
        titleCyrillicExt.variable,
        "font-sans",
        bodyLatin.variable,
        bodyLatinExt.variable,
      )}
      lang="en"
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col">
        <script>{`try{var t=localStorage.getItem('moonpie-theme')||'dark';var d=t==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):t;if(d==='light'||d==='dark'){document.documentElement.dataset.theme=d;document.documentElement.classList.toggle('dark',d==='dark')}}catch(e){}`}</script>
        <script>{`try{if(sessionStorage.getItem('MoonPie-announcement-dismissed')==='1')document.documentElement.dataset.launchpadAnnouncementDismissed='true'}catch(e){}`}</script>
        <div className="bg-background" vaul-drawer-wrapper="">
          <LocaleProvider>
            <AnimationPreferencesProvider>
              <TooltipProvider>
                <ProductExperience>
                  <Suspense fallback={<NavigationProgressFallback />}>
                    <NavigationProgress />
                  </Suspense>
                  {children}
                </ProductExperience>
              </TooltipProvider>
            </AnimationPreferencesProvider>
          </LocaleProvider>
        </div>
      </body>
    </html>
  );
}
