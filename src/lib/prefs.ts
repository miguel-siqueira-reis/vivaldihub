// Validated editing of Vivaldi's Preferences against the app's own prefs_definitions.json.
// Only vivaldi.* prefs are allowed: they are listed (with types) by Vivaldi and are not
// covered by Chromium's tamper protection ("Secure Preferences").

import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getPref, preferencesFile, type Install } from "./vivaldi.ts";

export interface PrefDef {
  type: string;
  default?: unknown;
  enum_values?: Record<string, number>;
  description?: string;
}

export type PrefDefs = Map<string, PrefDef>;

export function loadDefinitions(install: Install): PrefDefs {
  const raw = JSON.parse(readFileSync(join(install.resourcesDir, "prefs_definitions.json"), "utf8"));
  const defs = new Map<string, PrefDef>();
  (function walk(node: unknown, path: string) {
    if (!node || typeof node !== "object") return;
    const o = node as Record<string, unknown>;
    if ("type" in o && ("default" in o || "syncable" in o)) {
      defs.set(path, o as unknown as PrefDef);
      return;
    }
    for (const k of Object.keys(o)) walk(o[k], path ? `${path}.${k}` : k);
  })(raw, "");
  return defs;
}

export interface Resolved {
  path: string;
  /** Value as stored in Preferences (enum names become integers). */
  value: unknown;
  /** Value as written in the profile, for display. */
  display: unknown;
}

export interface Validation {
  resolved: Resolved[];
  errors: string[];
  warnings: string[];
}

const typeChecks: Record<string, (v: unknown) => boolean> = {
  boolean: (v) => typeof v === "boolean",
  integer: (v) => Number.isInteger(v),
  double: (v) => typeof v === "number",
  string: (v) => typeof v === "string",
  file_path: (v) => typeof v === "string",
  list: (v) => Array.isArray(v),
  dictionary: (v) => !!v && typeof v === "object" && !Array.isArray(v),
};

export function validatePrefs(defs: Map<string, PrefDef>, wanted: Record<string, unknown>): Validation {
  const out: Validation = { resolved: [], errors: [], warnings: [] };
  for (const [path, display] of Object.entries(wanted)) {
    const def = defs.get(path);
    if (!def) {
      out.errors.push(`${path}: não existe nesta versão do Vivaldi`);
      continue;
    }
    if (def.description?.startsWith("[DEPRECATED")) {
      out.warnings.push(`${path}: marcada como obsoleta pelo Vivaldi`);
    }
    if (def.type === "enum") {
      const values = def.enum_values ?? {};
      if (typeof display === "string" && display in values) {
        out.resolved.push({ path, value: values[display], display });
      } else {
        out.errors.push(`${path}: "${String(display)}" inválido; opções: ${Object.keys(values).join(", ")}`);
      }
      continue;
    }
    const check = typeChecks[def.type];
    if (check && !check(display)) {
      out.errors.push(`${path}: esperado ${def.type}, recebido ${JSON.stringify(display)}`);
      continue;
    }
    out.resolved.push({ path, value: display, display });
  }
  return out;
}

export interface Change {
  path: string;
  from: unknown;
  to: unknown;
}

/** Changes needed to bring `prefs` to the resolved values. An unset pref counts as its default. */
export function diffPrefs(prefs: Record<string, unknown>, resolved: Resolved[], defs: Map<string, PrefDef>): Change[] {
  const changes: Change[] = [];
  for (const r of resolved) {
    const current = getPref(prefs, r.path) ?? storedDefault(defs.get(r.path));
    if (JSON.stringify(current) !== JSON.stringify(r.value)) changes.push({ path: r.path, from: current, to: r.value });
  }
  return changes;
}

/** Some prefs have per-platform defaults (e.g. close_button_left is true only on macOS). */
const platformKey = ({ darwin: "default_mac", win32: "default_win", linux: "default_linux" } as Record<string, string>)[
  process.platform
];

export function storedDefault(def: PrefDef | undefined): unknown {
  if (!def) return undefined;
  const raw = platformKey && platformKey in def ? (def as Record<string, unknown>)[platformKey] : def.default;
  if (def.type === "enum" && typeof raw === "string") return def.enum_values?.[raw];
  return raw;
}

/** Turns a stored enum integer back into its name, for messages. */
export function describe(defs: Map<string, PrefDef>, path: string, value: unknown): string {
  const def = defs.get(path);
  if (def?.type === "enum") {
    const name = Object.entries(def.enum_values ?? {}).find(([, n]) => n === value)?.[0];
    if (name) return name;
  }
  return JSON.stringify(value);
}

function setPref(prefs: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split(".");
  let cur = prefs;
  for (const key of keys.slice(0, -1)) {
    const next = cur[key];
    if (!next || typeof next !== "object" || Array.isArray(next)) cur[key] = {};
    cur = cur[key] as Record<string, unknown>;
  }
  cur[keys[keys.length - 1]] = value;
}

/**
 * Applies changes to the Preferences file on disk. Re-reads the file first (Vivaldi may have
 * just rewritten it on exit) and writes atomically. Vivaldi must be closed.
 */
export function writePrefs(changes: Change[]): void {
  const file = preferencesFile();
  const prefs = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  for (const ch of changes) setPref(prefs, ch.path, ch.to);
  const tmp = `${file}.vh-tmp`;
  writeFileSync(tmp, JSON.stringify(prefs), { mode: 0o600 });
  renameSync(tmp, file);
}
