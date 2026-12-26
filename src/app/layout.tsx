import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "KIS8", template: "%s | KIS8" },
  description: "Class 8 Computer & AI chapter tests",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection(); // the security header needs a new code on every request, so nothing is prebuilt
  return (
    <html lang="en">
      <body>
        {process.env.KIS8_ENV === "test" && (
          <p className="no-print bg-ink px-4 py-1 text-center text-sm text-white">
            Practice version. Marks here do not count.
          </p>
        )}
        {children}
      </body>
    </html>
  );
}
