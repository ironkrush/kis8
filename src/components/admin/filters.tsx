import type { ChapterWithTests } from "@/lib/admin";

type Props = {
  chapters: ChapterWithTests[];
  section: string | null;
  chapter?: string | null;
  test?: string | null;
  show: ("chapter" | "test")[];
  allSections?: boolean;
};

/** One row of filters. A plain form, so the chosen view is in the address and can be bookmarked. */
export function Filters({ chapters, section, chapter, test, show, allSections }: Props) {
  return (
    <form className="no-print card mt-4 flex flex-wrap items-end gap-3 p-4">
      <label>
        <span className="mb-1 block text-sm font-bold">Section</span>
        <select key={section} name="section" defaultValue={section ?? ""} className="field">
          {allSections && <option value="">All sections</option>}
          {["A", "B", "C"].map((s) => (
            <option key={s} value={s}>
              8-{s}
            </option>
          ))}
        </select>
      </label>
      {show.includes("chapter") && (
        <label>
          <span className="mb-1 block text-sm font-bold">Chapter</span>
          <select key={chapter} name="chapter" defaultValue={chapter ?? ""} className="field max-w-72">
            {allSections && <option value="">All chapters</option>}
            {chapters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.number}. {c.title}
              </option>
            ))}
          </select>
        </label>
      )}
      {show.includes("test") && (
        <label>
          <span className="mb-1 block text-sm font-bold">Test</span>
          <select key={test} name="test" defaultValue={test ?? ""} className="field max-w-72">
            {show.includes("chapter") && <option value="">All tests</option>}
            {chapters.map((c) => (
              <optgroup key={c.id} label={`Chapter ${c.number}`}>
                {c.tests.map((t) => (
                  <option key={t.id} value={t.id}>
                    Ch {c.number}: {t.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      )}
      <button className="btn btn-main">Show</button>
    </form>
  );
}
