"use client";

export default function ErrorPage() {
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="mt-2">Check the internet connection, then load the page again. Answers you already saved are safe.</p>
      <button className="btn mt-6" onClick={() => window.location.reload()}>
        Load again
      </button>
    </main>
  );
}
