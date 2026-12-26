import { randomInt } from "node:crypto";

/** True for PINs a classmate would try first: 1111, 1234, 4321, 1212, 1122. */
export function isObviousPin(pin: string): boolean {
  const d = [...pin].map(Number);
  const steps = d.slice(1).map((n, i) => n - d[i]);
  return (
    steps.every((s) => s === steps[0] && Math.abs(s) <= 1) ||
    (d[0] === d[2] && d[1] === d[3]) ||
    (d[0] === d[1] && d[2] === d[3])
  );
}

export function generatePin(): string {
  for (;;) {
    const pin = String(randomInt(10_000)).padStart(4, "0");
    if (!isObviousPin(pin)) return pin;
  }
}
