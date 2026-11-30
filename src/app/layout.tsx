import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Drake Bowl | Yahoo Fantasy Football",
  description:
    "Current and historical Yahoo Fantasy Football standings for the Drake Bowl league.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
