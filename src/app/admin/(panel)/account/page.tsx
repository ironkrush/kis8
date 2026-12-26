import { PasswordForm } from "@/components/admin/password-form";
import { requireAdmin } from "@/lib/admin";

export default async function AccountPage() {
  await requireAdmin();
  return (
    <>
      <h1 className="text-2xl font-bold">Change your password</h1>
      <p className="mt-1">Use 12 or more characters. Three or four unrelated words are strong and easy to remember.</p>
      <PasswordForm />
    </>
  );
}
