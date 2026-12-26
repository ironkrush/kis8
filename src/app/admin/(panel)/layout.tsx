import type { Metadata } from "next";
import Link from "next/link";
import { adminLogout } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/admin";

export const metadata: Metadata = { title: "Teacher" };

const LINKS = [
  ["/admin", "Dashboard"],
  ["/admin/marks", "Marks"],
  ["/admin/analysis", "Questions"],
  ["/admin/tests", "Tests"],
  ["/admin/students", "Students"],
  ["/admin/account", "Password"],
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <>
      <header className="no-print border-b border-line">
        <nav aria-label="Teacher pages" className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 px-4 py-1">
          {LINKS.map(([href, label]) => (
            <Link key={href} href={href} className="link no-underline hover:underline">
              {label}
            </Link>
          ))}
          <form action={adminLogout} className="ml-auto">
            <button className="link">Log out</button>
          </form>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </>
  );
}
