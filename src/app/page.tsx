import { KeyRound } from "lucide-react";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { redirect } from "next/navigation";
import { Logo, RobotScene } from "@/components/brand";
import { LoginForm } from "@/components/login-form";
import { getStudent } from "@/lib/student";

const hasLogo = existsSync(join(process.cwd(), "public", "logo.png"));

export default async function LoginPage() {
  if (await getStudent()) redirect("/home");
  return (
    <main className="hero min-h-dvh">
      <div className="mx-auto grid min-h-dvh max-w-6xl items-center gap-x-14 gap-y-6 px-4 py-6 lg:grid-cols-[1.1fr_1fr]">
        <div>
          {hasLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src="/logo.png" alt="" className="h-16 w-auto" />
          ) : (
            <Logo light />
          )}
          <p className="mt-5 text-white/85">Kameshwar International School, Gandhinagar</p>
          <h1 className="mt-1 text-3xl font-black tracking-tight sm:text-5xl sm:leading-[1.1]">
            Class 8 Computer &amp; AI tests
          </h1>
          <p className="mt-3 hidden max-w-md text-lg text-white/85 sm:block">
            Short chapter tests that show you what you know and what to revise next.
          </p>
          <div className="mt-8 hidden lg:block">
            <RobotScene />
          </div>
        </div>
        <div className="rounded-3xl bg-paper p-5 text-ink shadow-lift sm:p-8">
          <h2 className="text-2xl font-extrabold">Log in to start</h2>
          <LoginForm />
          <p className="mt-5 flex items-center gap-2 text-soft">
            <KeyRound aria-hidden className="size-4 shrink-0" /> Lost your PIN? Ask your teacher for a new one.
          </p>
        </div>
      </div>
    </main>
  );
}
