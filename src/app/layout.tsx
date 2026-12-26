import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KIS8",
  description: "Class 8 Computer & AI chapter tests",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
