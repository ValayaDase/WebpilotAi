import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { GlassProvider } from "@/components/glassyui/glass-provider";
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
  title: "WebPilot AI – Autonomous Browser Agent",
  description:
    "AI-powered autonomous browser agent dashboard for natural-language web task orchestration.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-lg-theme="dark"
      data-lg-mode="tinted"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#120704] text-[#FAF5F0] flex flex-col">
        <GlassProvider defaultTheme="dark">
          {children}
        </GlassProvider>
      </body>
    </html>
  );
}
