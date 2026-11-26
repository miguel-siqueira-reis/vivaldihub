// What a profile wants in Preferences: base prefs + profile prefs + the CSS folder + shortcuts.
// Shared by `vh apply` (to write) and `vh doctor` (to detect drift).
//
// Shortcuts live in one big pref, vivaldi.actions = [{ COMMAND_X: { shortcuts: [...] }, … }].
// Replacing it wholesale would wipe the user's other shortcuts, so the profile lists only the
// commands it cares about and they are merged into the current value.

import { cssOutDir, readBase, type Profile } from "./hub.ts";
import { platform } from "./platform/index.ts";
import { storedDefault, validatePrefs, type PrefDefs, type Validation } from "./prefs.ts";
import { getPref, PREF_CSS_DIR } from "./vivaldi.ts";

export const PREF_ACTIONS = "vivaldi.actions";

type Actions = Record<string, { shortcuts?: string[]; [k: string]: unknown }>;

export interface ShortcutChange {
  command: string;
  from: string[];
  to: string[];
}

export interface Desired extends Validation {
  shortcutChanges: ShortcutChange[];
}

export function desiredPrefs(profile: Profile, prefs: Record<string, unknown>, defs: PrefDefs): Desired {
  const wanted: Record<string, unknown> = { ...readBase().prefs, ...profile.prefs, [PREF_CSS_DIR]: cssOutDir() };
  const shortcutErrors: string[] = [];
  const shortcutChanges: ShortcutChange[] = [];

  if (profile.shortcuts && Object.keys(profile.shortcuts).length) {
    const current = (getPref(prefs, PREF_ACTIONS) ?? storedDefault(defs.get(PREF_ACTIONS))) as Actions[] | undefined;
    const actions: Actions = { ...(current?.[0] ?? {}) };
    const owners = new Map<string, string>(); // shortcut → command, for conflicts
    for (const [cmd, entry] of Object.entries(actions)) {
      const spec = profile.shortcuts[cmd];
      if (spec && (Array.isArray(spec) || spec[platform.id])) continue; // will be replaced
      for (const key of entry.shortcuts ?? []) owners.set(key.toLowerCase(), cmd);
    }

    for (const [cmd, spec] of Object.entries(profile.shortcuts)) {
      // Either the same keys everywhere, or per platform: { "mac": [...], "win": [...] }.
      const keys = Array.isArray(spec) ? spec : spec?.[platform.id];
      if (keys === undefined) continue; // nothing for this platform: keep Vivaldi's shortcut
      if (!(cmd in actions)) {
        shortcutErrors.push(`atalho: comando ${cmd} não existe nesta versão do Vivaldi`);
        continue;
      }
      if (!Array.isArray(keys) || keys.some((k) => typeof k !== "string" || !k)) {
        shortcutErrors.push(`atalho: ${cmd} precisa ser uma lista de teclas, ex. ["ctrl+1"] ou { "mac": [...], "win": [...] }`);
        continue;
      }
      for (const key of keys) {
        const owner = owners.get(key.toLowerCase());
        if (owner) shortcutErrors.push(`atalho: ${key} já é usado por ${owner} (remova de lá primeiro)`);
      }
      const from = actions[cmd].shortcuts ?? [];
      if (JSON.stringify(from) !== JSON.stringify(keys)) shortcutChanges.push({ command: cmd, from, to: keys });
      actions[cmd] = { ...actions[cmd], shortcuts: keys };
    }

    if (!shortcutErrors.length) wanted[PREF_ACTIONS] = [actions];
  }

  const v = validatePrefs(defs, wanted);
  return { ...v, errors: [...v.errors, ...shortcutErrors], shortcutChanges };
}
