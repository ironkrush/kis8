import Link from "next/link";
import { logout } from "@/app/actions";
import { requireStudent } from "@/lib/student";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const student = await requireStudent();
  return (
    <>
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-4 px-4 py-2">
          <Link href="/home" className="link no-underline">
            KIS8
          </Link>
          <form action={logout} className="flex flex-wrap items-center gap-x-3">
            <span>
              Hi, <strong>{student.name}</strong>
            </span>
            <button className="link">Not you? Log out</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">{children}</main>
    </>
  );
}
