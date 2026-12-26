/** Horizontal bars for percentages: one colour, one number at the end of each bar, details on hover. */
export function Bars({ title, rows }: { title: string; rows: { label: string; pct: number; n: number }[] }) {
  return (
    <section className="card p-5">
      <h2 className="text-lg font-extrabold">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-soft">Nothing to show until a test is submitted.</p>
      ) : (
        <ul className="mt-3 space-y-1">
          {rows.map((r) => (
            <li
              key={r.label}
              title={`${r.label}: ${r.pct}% average, ${r.n} ${r.n === 1 ? "student" : "students"}`}
              className="grid grid-cols-[6.5rem_1fr] items-center gap-3 rounded-lg px-1 py-1.5 hover:bg-wash"
            >
              <span>{r.label}</span>
              <span className="flex items-center gap-2 border-l border-line">
                <span className="h-4 rounded-r bg-violet" style={{ width: `calc((100% - 4rem) * ${r.pct / 100})` }} />
                <span className="font-bold tabular-nums">{r.pct}%</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
