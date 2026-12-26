import { LogOut } from "lucide-react";
import Link from "next/link";
import { logout } from "@/app/actions";
import { Logo } from "@/components/brand";
import { requireStudent } from "@/lib/student";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const student = await requireStudent();
  return (
    <>
      <header className="border-b border-line bg-paper">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 px-4 py-2">
          <Link href="/home" aria-label="Kizbo, all chapters" className="flex min-h-11 items-center">
            <Logo />
          </Link>
          <form action={logout} className="flex flex-wrap items-center gap-x-4">
            <span>
              Hi, <strong>{student.name}</strong>
            </span>
            <button className="link">
              <LogOut aria-hidden className="size-4" /> Not you? Log out
            </button>
          </form>
        </div>
      </header>
      <main>{children}</main>
    </>
  );
}
