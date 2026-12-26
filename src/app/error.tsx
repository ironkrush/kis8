"use client";
import { unstable_isUnrecognizedActionError as isOldPage } from "next/navigation";

export default function ErrorPage({ error }: { error: Error }) {
  const updated = isOldPage(error);
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-2xl font-bold">{updated ? "The website was just updated" : "Something went wrong"}</h1>
      <p className="mt-2">
        {updated
          ? "Load the page again to carry on."
          : "Check the internet connection, then load the page again. Answers you already saved are safe."}
      </p>
      <button className="btn mt-6" onClick={() => window.location.reload()}>
        Load again
      </button>
    </main>
  );
}
