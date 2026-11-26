// `vh apply` (reapply the active profile) and `vh switch <profile>`.
// Everything is validated before anything is touched; a backup is taken before any change.

import { createBackup } from "../lib/backup.ts";
import { planBuild, writeCss } from "../lib/build.ts";
import { desiredPrefs, PREF_ACTIONS } from "../lib/desired.ts";
import { cssOutDir, listProfiles, readProfile, readState, writeState } from "../lib/hub.ts";
import { describe, diffPrefs, loadDefinitions, writePrefs } from "../lib/prefs.ts";
import { withVivaldiClosed } from "../lib/proc.ts";
import { c } from "../lib/ui.ts";
import { getInstall, readPreferences } from "../lib/vivaldi.ts";

const flags = (args: string[]) => ({
  yes: args.includes("-y") || args.includes("--yes"),
  dryRun: args.includes("-n") || args.includes("--dry-run"),
  positional: args.filter((a) => !a.startsWith("-")),
});

export async function switchCmd(args: string[]): Promise<number> {
  const { positional } = flags(args);
  if (!positional[0]) {
    console.error(`Uso: vh switch <perfil> [-y] [--dry-run]\nPerfis: ${listProfiles().join(", ") || "nenhum"}`);
    return 2;
  }
  return applyProfile(positional[0], args);
}

export async function applyCmd(args: string[]): Promise<number> {
  const name = flags(args).positional[0] ?? readState().activeProfile;
  if (!name) {
    console.error(`Nenhum perfil ativo. Use: vh switch <perfil>\nPerfis: ${listProfiles().join(", ") || "nenhum"}`);
    return 2;
  }
  return applyProfile(name, args);
}

async function applyProfile(name: string, args: string[]): Promise<number> {
  const { yes, dryRun } = flags(args);
  const install = getInstall();
  if (!install) {
    console.error(c.red("Vivaldi não encontrado. Rode vh doctor."));
    return 1;
  }
  const profile = readProfile(name);
  if (!profile) {
    console.error(c.red(`Perfil "${name}" não encontrado.`) + ` Perfis: ${listProfiles().join(", ") || "nenhum"}`);
    return 1;
  }

  const prefs = readPreferences();
  if (!prefs.ok) {
    console.error(c.red(`Preferences ilegível: ${prefs.error}`) + "\nRode vh rollback.");
    return 1;
  }

  // --- Validate everything up front ---
  const defs = loadDefinitions(install);
  const prefCheck = desiredPrefs(profile, prefs.data, defs);
  const build = planBuild(profile);
  const errors = [...prefCheck.errors, ...build.errors];
  for (const w of [...prefCheck.warnings, ...build.warnings]) console.log(`${c.yellow("⚠")} ${w}`);
  if (errors.length) {
    for (const e of errors) console.error(`${c.red("✗")} ${e}`);
    console.error(c.red("\nNada foi alterado."));
    return 1;
  }

  const changes = diffPrefs(prefs.data, prefCheck.resolved, defs);
  console.log(`${c.bold(`Perfil ${name}`)} · Vivaldi ${install.version}`);
  console.log(`  CSS: ${build.sources.length} arquivo(s) → ${cssOutDir()}`);
  if (changes.length === 0) console.log(c.dim("  Prefs: nada a mudar"));
  for (const ch of changes) {
    if (ch.path === PREF_ACTIONS) continue; // shown per command below
    console.log(`  ${ch.path}: ${c.dim(describe(defs, ch.path, ch.from))} → ${describe(defs, ch.path, ch.to)}`);
  }
  for (const s of prefCheck.shortcutChanges) {
    console.log(`  atalho ${s.command}: ${c.dim(s.from.join(", ") || "nenhum")} → ${s.to.join(", ")}`);
  }
  if (dryRun) {
    console.log(c.dim("\n--dry-run: nada foi alterado."));
    return 0;
  }

  const apply = () => {
    const backup = createBackup(`antes de aplicar "${name}"`);
    const hashes = writeCss(profile, build, install.version);
    // Recompute from a fresh read: Vivaldi may have rewritten Preferences while closing, and
    // shortcuts must be merged into the latest vivaldi.actions, not a stale copy.
    const fresh = readPreferences();
    if (fresh.ok) {
      const pending = diffPrefs(fresh.data, desiredPrefs(profile, fresh.data, defs).resolved, defs);
      if (pending.length) writePrefs(pending);
    }
    writeState({ activeProfile: name, appliedVersion: install.version, appliedAt: new Date().toISOString(), hashes });
    console.log(c.dim(`Backup: ${backup.id}`));
  };

  if (changes.length === 0) {
    apply();
    console.log(c.green(`✓ Perfil ${name} aplicado.`) + c.dim(" Se o visual não mudar, reinicie o Vivaldi."));
    return 0;
  }
  if (!(await withVivaldiClosed(yes, apply))) {
    console.error("Cancelado. Nada foi alterado.");
    return 1;
  }
  console.log(c.green(`✓ Perfil ${name} aplicado.`));
  return 0;
}
