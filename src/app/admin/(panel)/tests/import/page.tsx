import { ImportQuestions } from "@/components/admin/import-questions";
import { requireAdmin } from "@/lib/admin";

export default async function ImportPage() {
  await requireAdmin();
  return (
    <>
      <h1 className="text-2xl font-bold">Import questions</h1>
      <p className="mt-1">Choose a chapter file, such as chapter-05.json. You can check it before anything is saved.</p>
      <ImportQuestions />
    </>
  );
}
