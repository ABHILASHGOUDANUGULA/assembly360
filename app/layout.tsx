
import type { Metadata, Viewport } from "next";
import { DM_Sans, Manrope } from "next/font/google";
import "./globals.css";

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL || "https://assembly360.vercel.app"
  ),
  title: {
    default: "Assembly360 | School Morning Assembly",
    template: "%s | Assembly360",
  },
  description:
    "A multilingual, stage-aware morning assembly platform for schools across India. Prepare daily news, thoughts, vocabulary and weather reports.",
  applicationName: "Assembly360",
  keywords: [
    "Assembly360",
    "school morning assembly",
    "daily school news",
    "school assembly India",
    "multilingual education",
    "morning assembly planner",
  ],
  openGraph: {
    title: "Assembly360 | School Morning Assembly",
    description:
      "One nation, every school morning. Prepare your school's daily assembly.",
    siteName: "Assembly360",
    type: "website",
    locale: "en_IN",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#2456d8",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${dmSans.variable} ${manrope.variable}`}>
        {children}
      </body>
    </html>
  );
}
