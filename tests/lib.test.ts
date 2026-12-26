import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { adminEmail } from "../src/lib/admin-email";
import { checkStudents, csvCell, parseCsv, toCsv } from "../src/lib/csv";
import { createToken, readToken } from "../src/lib/token";
import { generatePin, isObviousPin } from "../src/lib/pin";
import { openPin, sealPin } from "../src/lib/pin-box";
import { questionFileSchema, toQuestionRow } from "../src/lib/question-file";

const sample = () => JSON.parse(readFileSync("supabase/seed/sample-test.json", "utf8"));

describe("PINs", () => {
  it.each(["0000", "1111", "1234", "4321", "1212", "1122"])("treats %s as obvious", (p) => {
    expect(isObviousPin(p)).toBe(true);
  });
  it.each(["4827", "9035", "1357"])("allows %s", (p) => expect(isObviousPin(p)).toBe(false));
  it("always makes 4 digits that are not obvious", () => {
    for (let i = 0; i < 5000; i++) {
      const p = generatePin();
      expect(p).toMatch(/^\d{4}$/);
      expect(isObviousPin(p)).toBe(false);
    }
  });
});

describe("sealed PINs", () => {
  const key = Buffer.alloc(32, 7).toString("base64url");
  it("opens again with the same key and student only", () => {
    const sealed = sealPin("4827", "student-1", key);
    expect(openPin(sealed, "student-1", key)).toBe("4827");
    expect(openPin(sealed, "student-2", key)).toBeNull();
    expect(openPin(sealed, "student-1", Buffer.alloc(32, 8).toString("base64url"))).toBeNull();
    expect(openPin("v1.broken", "student-1", key)).toBeNull();
  });
  it("looks different every time, so equal PINs cannot be spotted", () => {
    expect(sealPin("4827", "s", key)).not.toBe(sealPin("4827", "s", key));
  });
});

describe("question file", () => {
  it("accepts the sample test and keeps <table> as plain text", () => {
    const file = questionFileSchema.parse(sample());
    expect(file.tests[0].questions).toHaveLength(15);
    const row = toQuestionRow(file.tests[0].questions[1], "t", 2);
    expect(row.options[2]).toEqual({ id: "c", text: "<table>" });
    expect(row.correct_option_id).toBe("c");
  });
  it("rejects a wrong number of options, and an answer that is not an option", () => {
    const a = sample();
    a.tests[0].questions[0].options.pop();
    expect(questionFileSchema.safeParse(a).success).toBe(false);
    const b = sample();
    b.tests[0].questions[2].answer = "C"; // true/false has only A and B
    expect(questionFileSchema.safeParse(b).success).toBe(false);
  });
});

describe("CSV", () => {
  it("reads quotes, commas, Windows line ends and Excel's marker", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, ""y""",2\r\n\r\n')).toEqual([["a", "b"], ['x, "y"', "2"]]);
  });
  it.each(["=1+1", "+1", "-1", "@SUM(A1)", " =1"])("stops %s running as a formula", (v) => {
    expect(csvCell(v)).toBe(`'${v}`);
  });
  it("leaves numbers alone and survives a round trip", () => {
    expect(csvCell(-1)).toBe("-1");
    expect(parseCsv(toCsv([["A, B", 3]]))).toEqual([["A, B", "3"]]);
  });
  it("accepts a good class list and reports each bad row", () => {
    const head = "section,roll_no,name\n";
    expect(checkStudents(head + "a,1,Asha\n8-B,2,Dev", new Set())).toEqual({
      errors: [], students: [{ section: "A", roll_no: 1, name: "Asha" }, { section: "B", roll_no: 2, name: "Dev" }] });
    const bad = checkStudents(head + "D,1,X\nA,0,X\nA,5,\nA,6,X\nA,6,Y\nA,7,Z", new Set(["A-7"]));
    expect(bad.errors.map((e) => e.row)).toEqual([2, 3, 4, 6, 7]);
    expect(checkStudents("name,roll\nX,1", new Set()).errors).toHaveLength(1);
  });
});

describe("student session token", () => {
  const secret = "s".repeat(43);
  it("works for 60 minutes and no longer", () => {
    const t = createToken("id", 1, secret, 0);
    expect(readToken(t, secret, 59 * 60_000)).toMatchObject({ sid: "id", ver: 1 });
    expect(readToken(t, secret, 60 * 60_000)).toBeNull();
  });
  it("refuses changed, badly signed or broken tokens", () => {
    const [, mac] = createToken("id", 1, secret).split(".");
    const forged = Buffer.from(JSON.stringify({ sid: "other", ver: 1, exp: Date.now() + 1e6 })).toString("base64url");
    for (const t of [`${forged}.${mac}`, createToken("id", 1, "x".repeat(43)), "a.b", "a", "", undefined])
      expect(readToken(t, secret)).toBeNull();
  });
});

it("accepts a short teacher login and leaves real emails alone", () => {
  expect(adminEmail(" Name@School ")).toBe("name@school.invalid");
  expect(adminEmail("a@b.com")).toBe("a@b.com");
  expect(adminEmail("name")).toBe("name");
});
