import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="card max-w-xl p-8">
      <h1 className="page-title">This page does not exist</h1>
      <p className="mt-2">The link may be wrong, or it belongs to someone else.</p>
      <Link href="/" className="btn btn-main mt-6">
        Go to the start page
      </Link>
      </div>
    </main>
  );
}
