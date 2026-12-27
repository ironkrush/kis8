import type { Metadata } from "next";
import { Authenticator } from "@/components/admin/authenticator";
import { formatDate, requireAdmin } from "@/lib/admin";
import { appSince } from "@/lib/teacher-login";

export const metadata: Metadata = { title: "Login" };

export default async function AccountPage() {
  const since = await appSince((await requireAdmin()).id);
  return (
    <>
      <h1 className="page-title">Login with your phone</h1>
      <p className="mt-1 max-w-xl text-soft">
        {since
          ? `Your authenticator app has been connected since ${formatDate(since)}. If you change your phone or lose your backup code, connect again here. The old phone and the old backup code then stop working.`
          : "Connect Google Authenticator once. After that you log in with the 6-digit code it shows, and no longer need an email or password."}
      </p>
      <Authenticator connected={Boolean(since)} />
    </>
  );
}
