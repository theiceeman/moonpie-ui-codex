import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import { AnimationPreferencesProvider } from "@/components/layout/animation-preferences";
import { LocaleProvider } from "@/components/layout/locale-provider";
import {
  NavigationProgress,
  NavigationProgressFallback,
} from "@/components/layout/navigation-progress";
import { ProductExperience } from "@/components/layout/product-experience";
import { TooltipProvider } from "@/components/ui/tooltip";
import { bodySans, titleSans } from "@/lib/fonts";

import { cn } from "@/lib/utils";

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
        titleSans.variable,
        "font-sans",
        bodySans.variable,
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
