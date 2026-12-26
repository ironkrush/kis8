/** Reads CSV text, including quoted cells and the marker Excel puts at the start of a file. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') cell += src[++i];
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === "," || c === "\n") {
      row.push(cell);
      cell = "";
      if (c === "\n") {
        rows.push(row);
        row = [];
      }
    } else cell += c;
  }
  row.push(cell);
  rows.push(row);
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
}

/** Text starting with = + - @ gets a ' in front so Excel shows it instead of running it. */
export function csvCell(value: string | number): string {
  if (typeof value === "number") return String(value);
  const safe = /^\s*[=+\-@]/.test(value) || /^[\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export const toCsv = (rows: (string | number)[][]) =>
  "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

export type StudentRow = { section: string; roll_no: number; name: string };

/** Checks a student list. `taken` holds "A-12" style keys already in the database. */
export function checkStudents(text: string, taken: Set<string>) {
  const [header, ...body] = parseCsv(text);
  const errors: { row: number; message: string }[] = [];
  const students: StudentRow[] = [];
  if (!header || header.map((h) => h.toLowerCase()).join() !== "section,roll_no,name")
    return { students, errors: [{ row: 1, message: "The first row must be: section,roll_no,name" }] };
  if (body.length === 0) errors.push({ row: 2, message: "There are no students in this file" });
  if (body.length > 300) return { students, errors: [{ row: 1, message: "Import at most 300 students at a time" }] };

  const seen = new Set<string>();
  body.forEach((cells, i) => {
    const row = i + 2;
    const add = (message: string) => errors.push({ row, message });
    if (cells.length !== 3) return add("Needs exactly 3 columns");
    const section = cells[0].toUpperCase().replace(/^8\s*-\s*/, "");
    const roll = /^\d{1,3}$/.test(cells[1]) ? Number(cells[1]) : 0;
    const name = cells[2];
    if (!["A", "B", "C"].includes(section)) return add("Section must be A, B or C");
    if (roll < 1) return add("Roll number must be from 1 to 999");
    if (!name || name.length > 100) return add("Name is missing or too long");
    const key = `${section}-${roll}`;
    if (seen.has(key)) return add(`8-${section} roll ${roll} is in this file twice`);
    if (taken.has(key)) return add(`8-${section} roll ${roll} already exists`);
    seen.add(key);
    students.push({ section, roll_no: roll, name });
  });
  return { students, errors };
}
