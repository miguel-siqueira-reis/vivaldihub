// Builds the single CSS file Vivaldi loads from the custom CSS folder:
// base CSS → profile variables → mods, in that order.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cssOutDir, hub, readBase, readMod, repoRoot, type Profile } from "./hub.ts";

export const CSS_FILE = "vivaldihub.css";

export interface BuildPlan {
  sources: Array<{ label: string; file: string }>;
  errors: string[];
  warnings: string[];
}

export function planBuild(profile: Profile): BuildPlan {
  const plan: BuildPlan = { sources: [], errors: [], warnings: [] };
  const add = (label: string, file: string) =>
    existsSync(file) ? plan.sources.push({ label, file }) : plan.errors.push(`${label}: arquivo não encontrado (${file})`);

  for (const f of readBase().css ?? []) add(`base/${f}`, join(hub.base, f));
  if (profile.variables) add(`profiles/${profile.name}/${profile.variables}`, join(hub.profiles, profile.name, profile.variables));

  for (const name of profile.mods) {
    const mod = readMod(name);
    if (!mod) {
      plan.errors.push(`mod "${name}": mods/${name}/mod.json não encontrado`);
    } else if (mod.type === "extension") {
      plan.warnings.push(`mod "${name}": mods de extensão ainda não são suportados (fase 2), ignorado`);
    } else {
      add(`mods/${name}`, join(hub.mods, name, mod.file ?? "mod.css"));
    }
  }
  return plan;
}

export const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** Writes the CSS file atomically and removes anything else from the folder vh owns. */
export function writeCss(profile: Profile, plan: BuildPlan, vivaldiVersion: string): Record<string, string> {
  const header = `/* Gerado por vivaldihub. Não edite: altere ${repoRoot} e rode vh apply.\n   Perfil: ${profile.name} · Vivaldi ${vivaldiVersion} */\n`;
  const body = plan.sources
    .map(({ label, file }) => `\n/* ===== ${label} ===== */\n${readFileSync(file, "utf8").trim()}\n`)
    .join("");
  const text = header + body;

  const dir = cssOutDir();
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `.${CSS_FILE}.tmp`);
  writeFileSync(tmp, text);
  renameSync(tmp, join(dir, CSS_FILE));
  for (const f of readdirSync(dir)) if (f !== CSS_FILE) rmSync(join(dir, f), { recursive: true, force: true });

  return { [CSS_FILE]: sha256(text) };
}
