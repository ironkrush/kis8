import { existsSync } from "node:fs";
import { join } from "node:path";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { getStudent } from "@/lib/student";

const hasLogo = existsSync(join(process.cwd(), "public", "logo.png"));

export default async function LoginPage() {
  if (await getStudent()) redirect("/home");
  return (
    <main className="mx-auto max-w-md px-4 py-8">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {hasLogo && <img src="/logo.png" alt="" className="mb-4 h-16 w-auto" />}
      <p className="text-omr">Kameshwar International School, Gandhinagar</p>
      <h1 className="mt-1 text-3xl font-bold">Class 8 Computer &amp; AI tests</h1>
      <LoginForm />
      <p className="mt-6 text-soft">Lost your PIN? Ask your teacher for a new one.</p>
    </main>
  );
}
