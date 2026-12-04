import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import Navbar from "@/components/layout/Navbar";

// Inter, loaded from src/app/fonts (no Google Fonts download at compile time)
const inter = localFont({
  src: "./fonts/Inter-Variable.ttf",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
});

// Big Shoulders, loaded from src/app/fonts (used by the .font-display class)
const bigShoulders = localFont({
  src: "./fonts/BigShoulders-Variable.ttf",
  variable: "--font-display",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: "The Wheel Deal",
  description:
    "Find and rent vehicles from people near you. Or turn your unused vehicle into income.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${bigShoulders.variable}`}>
        <Navbar />
        {children}
      </body>
    </html>
  );
}