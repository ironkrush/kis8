import { LogOut } from "lucide-react";
import type { Metadata } from "next";
import { adminLogout } from "@/app/admin/actions";
import { AdminNav } from "@/components/admin/nav";
import { Logo } from "@/components/brand";
import { requireAdmin } from "@/lib/admin";

export const metadata: Metadata = { title: "Teacher" };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15rem_1fr] print:block">
      <header className="hero no-print relative px-3 py-3 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:py-6">
        <div className="px-2 lg:mb-6">
          <Logo light />
          <p className="mt-1 hidden text-sm text-white/85 lg:block">Teacher panel</p>
        </div>
        <AdminNav />
        <form action={adminLogout} className="absolute top-2 right-2 lg:static lg:mt-auto">
          <button className="flex min-h-11 items-center gap-3 rounded-xl px-5 font-bold text-white/90 hover:bg-white/15 focus-visible:outline-white lg:w-full">
            <LogOut aria-hidden className="size-5" /> Log out
          </button>
        </form>
      </header>
      <main className="mx-auto w-full max-w-6xl min-w-0 px-4 py-6 lg:px-8 lg:py-8 print:p-0">{children}</main>
    </div>
  );
}
