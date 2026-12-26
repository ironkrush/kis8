/** Horizontal bars for percentages: one colour, one number at the end of each bar, details on hover. */
export function Bars({ title, rows }: { title: string; rows: { label: string; pct: number; n: number }[] }) {
  return (
    <section>
      <h2 className="text-lg font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-soft">Nothing to show until a test is submitted.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {rows.map((r) => (
            <li
              key={r.label}
              title={`${r.label}: ${r.pct}% average, ${r.n} ${r.n === 1 ? "student" : "students"}`}
              className="grid grid-cols-[6.5rem_1fr] items-center gap-3 py-1 hover:bg-wash"
            >
              <span>{r.label}</span>
              <span className="flex items-center gap-2 border-l border-soft">
                <span className="h-4 rounded-r bg-omr" style={{ width: `calc((100% - 4rem) * ${r.pct / 100})` }} />
                <span className="font-semibold tabular-nums">{r.pct}%</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
