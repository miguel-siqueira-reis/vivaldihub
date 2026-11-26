// Terminal output helpers. Colors are disabled when not a TTY or when NO_COLOR is set.

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: string) => (s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);

export const c = {
  green: paint("32"),
  yellow: paint("33"),
  red: paint("31"),
  cyan: paint("36"),
  dim: paint("2"),
  bold: paint("1"),
};

export type Level = "ok" | "warn" | "fail" | "info";

const icons: Record<Level, string> = {
  ok: c.green("✓"),
  warn: c.yellow("⚠"),
  fail: c.red("✗"),
  info: c.cyan("•"),
};

export function line(level: Level, title: string, detail?: string, fix?: string): void {
  console.log(`${icons[level]} ${title}${detail ? c.dim(`  ${detail}`) : ""}`);
  if (fix) console.log(`    ${c.dim("→")} ${fix}`);
}

/** Prints aligned "label   value" rows. */
export function table(rows: Array<[string, string]>): void {
  const width = Math.max(...rows.map(([k]) => k.length));
  for (const [k, v] of rows) console.log(`  ${c.dim(k.padEnd(width))}  ${v}`);
}
