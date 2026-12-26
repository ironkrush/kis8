"use client";
import { unstable_isUnrecognizedActionError as isOldPage } from "next/navigation";

export default function ErrorPage({ error }: { error: Error }) {
  const updated = isOldPage(error);
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="card max-w-xl p-8">
      <h1 className="page-title">{updated ? "The website was just updated" : "Something went wrong"}</h1>
      <p className="mt-2">
        {updated
          ? "Load the page again to carry on."
          : "Check the internet connection, then load the page again. Answers you already saved are safe."}
      </p>
      <button className="btn btn-main mt-6" onClick={() => window.location.reload()}>
        Load again
      </button>
      </div>
    </main>
  );
}
