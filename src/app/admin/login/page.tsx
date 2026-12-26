import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin/login-form";
import { getAdmin } from "@/lib/admin";

export const metadata: Metadata = { title: "Teacher login" };

export default async function AdminLoginPage() {
  if (await getAdmin()) redirect("/admin");
  return (
    <main className="mx-auto max-w-sm px-4 py-12">
      <p className="text-omr">KIS8</p>
      <h1 className="text-2xl font-bold">Teacher login</h1>
      <AdminLoginForm />
    </main>
  );
}
