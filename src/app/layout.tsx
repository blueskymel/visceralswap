
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { SiteNavigation } from "@/components/SiteNavigation";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "VisceralSwap — Food Impact & Health Tracker",
    template: "%s | VisceralSwap",
  },
  description:
    "Analyse meals with AI-assisted food scanning, understand waist-to-height ratio and explore food choices.",
  applicationName: "VisceralSwap",
  appleWebApp: {
    capable: true,
    title: "VisceralSwap",
    statusBarStyle: "default",
  },
  openGraph: {
    title: "VisceralSwap",
    description:
      "Understand food choices and track useful health measurements with VisceralSwap.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#059669",
};

type RootLayoutProps = {
  children: ReactNode;
};

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900 font-sans">
        <SiteNavigation />
        {children}
        <footer className="mt-auto border-t border-slate-200 bg-white px-4 py-6 pb-24 text-center text-xs text-slate-500 md:pb-6">
          VisceralSwap · Food insights, not medical diagnosis.
        </footer>
      </body>
    </html>
  );
}
