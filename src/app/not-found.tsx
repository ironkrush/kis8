import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-2xl font-bold">This page does not exist</h1>
      <p className="mt-2">The link may be wrong, or it belongs to someone else.</p>
      <Link href="/" className="btn mt-6">
        Go to the start page
      </Link>
    </main>
  );
}
