import type { Metadata } from "next";
import { Nunito } from "next/font/google";
import { connection } from "next/server";
import "./globals.css";

// Downloaded once when the site is built. Students' browsers never contact Google.
const nunito = Nunito({ subsets: ["latin"], variable: "--font-nunito" });

export const metadata: Metadata = {
  title: { default: "Kizbo", template: "%s | Kizbo" },
  description: "Class 8 Computer & AI chapter tests",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection(); // the security header needs a new code on every request, so nothing is prebuilt
  return (
    <html lang="en" className={nunito.variable}>
      <body>
        {process.env.KIS8_ENV === "test" && (
          <p className="no-print bg-sun px-4 py-1 text-center text-sm font-bold text-ink">
            Practice version. Marks here do not count.
          </p>
        )}
        {children}
      </body>
    </html>
  );
}
