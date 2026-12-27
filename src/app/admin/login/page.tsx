import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin/login-form";
import { Logo } from "@/components/brand";
import { getAdmin } from "@/lib/admin";
import { appSince } from "@/lib/teacher-login";

export const metadata: Metadata = { title: "Teacher login" };

export default async function AdminLoginPage() {
  if (await getAdmin()) redirect("/admin");
  return (
    <main className="hero flex min-h-dvh items-center justify-center px-4 py-8">
      <div className="w-full max-w-md rounded-3xl bg-paper p-6 text-ink shadow-lift sm:p-8">
        <Logo />
        <h1 className="mt-5 text-3xl font-black tracking-tight">Teacher login</h1>
        <p className="mt-1 text-soft">Marks, tests, students and live results.</p>
        <AdminLoginForm app={Boolean(await appSince())} />
      </div>
    </main>
  );
}
