import { DynaPuff, Schibsted_Grotesk } from "next/font/google";

export const titleSans = DynaPuff({
  subsets: ["latin"],
  variable: "--font-title",
});

export const bodySans = Schibsted_Grotesk({
  subsets: ["latin"],
  variable: "--font-sans",
});
