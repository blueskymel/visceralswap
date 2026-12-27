import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import type { ReactNode } from "react";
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
    default: "VisceralSwap — Visceral Fat Impact & Food Swap Tracker",
    template: "%s | VisceralSwap",
  },
  description:
    "Scan meals, snacks, and drinks to estimate visceral fat impact and find lower-spike swaps.",
  applicationName: "VisceralSwap",
  appleWebApp: {
    capable: true,
    title: "VisceralSwap",
    statusBarStyle: "default",
  },
  openGraph: {
    title: "VisceralSwap",
    description:
      "Track visceral fat load, check waist-to-height risk, and swap high-spike foods before you log.",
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
        {children}
      </body>
    </html>
  );
}