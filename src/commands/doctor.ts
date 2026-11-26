// `vh doctor`: read-only diagnosis. Never changes anything; prints the fix for each problem.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CSS_FILE, sha256 } from "../lib/build.ts";
import { cssOutDir, listProfiles, majorMinor, readMod, readProfile, readState, repoRoot } from "../lib/hub.ts";
import { desiredPrefs, PREF_ACTIONS } from "../lib/desired.ts";
import { diffPrefs, loadDefinitions } from "../lib/prefs.ts";
import { c, line, type Level } from "../lib/ui.ts";
import {
  autoUpdate,
  findExtensionByPath,
  getInstall,
  getPref,
  isRunning,
  paths,
  patchState,
  preferencesFile,
  PREF_CSS_DIR,
  readPreferences,
  signature,
} from "../lib/vivaldi.ts";
import { platform } from "../lib/platform/index.ts";

interface Check {
  level: Level;
  title: string;
  detail?: string;
  fix?: string;
}

export function doctor(): number {
  const checks: Check[] = [];
  const add = (level: Level, title: string, detail?: string, fix?: string) =>
    checks.push({ level, title, detail, fix });

  // --- Vivaldi install ---
  const install = getInstall();
  if (!install) {
    add("fail", "Vivaldi não encontrado", paths.app,
      platform.id === "win" ? "Instale o Vivaldi (vivaldi.com) ou defina VH_VIVALDI_APP com a pasta Application" : "Instale o Vivaldi em /Applications ou defina VH_VIVALDI_APP");
    return report(checks);
  }
  add("ok", `Vivaldi ${install.version} instalado`);

  const state = readState();
  if (state.appliedVersion && state.appliedVersion !== install.version) {
    add("warn", "Vivaldi foi atualizado desde o último apply", `${state.appliedVersion} → ${install.version}`, "vh apply");
  }

  // --- Signature / patch ---
  const patch = patchState(install);
  const sig = signature(install);
  // On macOS 26 an app whose signed resources were edited is killed at launch, so any
  // modification of the bundle is a failure (tested in docs/plano.md, "Teste do patch").
  // On Windows only vivaldi.exe is signed: a window.html patch is caught by the marker below.
  if (!sig.checked) {
    add("info", "Assinatura não verificada", sig.detail);
  } else if (!sig.trusted) {
    add("fail", "Assinatura não é mais da Vivaldi", sig.signer ?? "sem assinatura",
      "Reinstale o Vivaldi a partir de vivaldi.com");
  } else if (!sig.intact) {
    add("fail", "App do Vivaldi modificado", patch === "patched" ? "window.html alterado" : sig.detail,
      platform.id === "mac" ? "Reinstale o Vivaldi a partir de vivaldi.com (no macOS 26 o app modificado não abre)" : "Reinstale o Vivaldi a partir de vivaldi.com");
  } else {
    add("ok", "Assinatura da Vivaldi intacta", sig.signer);
  }
  if (sig.intact && patch === "patched") {
    add("warn", "window.html alterado por um patch", install.windowHtml,
      "O vh não usa patch; reinstalar ou atualizar o Vivaldi desfaz");
  }

  if (patch === "missing") {
    add("fail", "window.html não encontrado", install.windowHtml, "A estrutura do Vivaldi mudou: o vh precisa ser ajustado");
  }

  // --- Active profile and its mods ---
  const profileName = state.activeProfile;
  const profile = profileName ? readProfile(profileName) : null;
  if (!profileName) {
    const available = listProfiles();
    add("info", "Nenhum perfil aplicado ainda", available.length ? `disponíveis: ${available.join(", ")}` : undefined);
  } else if (!profile) {
    add("fail", `Perfil ativo "${profileName}" não existe mais no repositório`, undefined, "vh switch <perfil>");
  } else {
    add("ok", `Perfil ativo: ${profileName}`);
  }

  const mods = (profile?.mods ?? []).map((name) => ({ name, manifest: readMod(name) }));
  for (const { name, manifest } of mods) {
    if (!manifest) {
      add("fail", `Mod "${name}" sem mod.json`, undefined, `Crie mods/${name}/mod.json ou remova do perfil`);
    } else if (!manifest.testedOn.includes(majorMinor(install.version))) {
      add("warn", `Mod "${name}" não testado nesta versão`, `testado em: ${manifest.testedOn.join(", ") || "nenhuma"}`,
        `Confira o visual e adicione "${majorMinor(install.version)}" em testedOn de mods/${name}/mod.json`);
    }
  }

  // --- Preferences ---
  const prefs = readPreferences();
  if (!prefs.ok) {
    add("fail", "Preferences ilegível", prefs.error, `Restaure com vh rollback (${preferencesFile()})`);
  } else {
    add("ok", "Preferences é JSON válido");
    const cssDir = getPref(prefs.data, PREF_CSS_DIR);
    if (!cssDir) {
      add(profileName ? "warn" : "info", "Pasta de CSS customizado não configurada", undefined,
        profileName ? "vh apply" : "vh switch <perfil>");
    } else if (cssDir !== cssOutDir()) {
      add("warn", "Pasta de CSS aponta para fora do vh", String(cssDir), "vh apply (a pasta atual não é apagada)");
    } else if (!existsSync(cssOutDir())) {
      add("fail", "Pasta de CSS do vh não existe", cssOutDir(), "vh apply");
    } else {
      add("ok", "Pasta de CSS gerenciada pelo vh");
    }

    // Prefs the active profile wants vs. what is in Preferences (Vivaldi Sync can undo them).
    if (profile) {
      const defs = loadDefinitions(install);
      const v = desiredPrefs(profile, prefs.data, defs);
      for (const e of v.errors) add("fail", `Pref inválida no perfil: ${e}`, undefined, "Corrija o profile.json");
      for (const w of v.warnings) add("warn", w);
      const drift = diffPrefs(prefs.data, v.resolved, defs).filter((d) => d.path !== PREF_CSS_DIR);
      const label = (path: string) =>
        path === PREF_ACTIONS ? `atalhos (${v.shortcutChanges.map((s) => s.command).join(", ")})` : path;
      if (drift.length) {
        add("warn", `${drift.length} pref(s) diferente(s) do perfil`, drift.map((d) => label(d.path)).join(", "),
          "vh apply (se voltar a acontecer, verifique o Vivaldi Sync)");
      } else if (!v.errors.length) {
        add("ok", "Prefs do perfil aplicadas");
      }
    }
  }

  // Generated CSS vs. the hash recorded at apply time.
  const cssFile = join(cssOutDir(), CSS_FILE);
  const recorded = state.hashes?.[CSS_FILE];
  if (recorded && existsSync(cssFile)) {
    if (sha256(readFileSync(cssFile, "utf8")) !== recorded) {
      add("warn", "CSS gerado foi editado fora do vh", cssFile, "vh apply (edite os arquivos no repositório)");
    } else {
      add("ok", "CSS gerado igual ao aplicado");
    }
  }

  // --- Companion extension ---
  const extDir = join(repoRoot, "extension");
  const repoVersion = (JSON.parse(readFileSync(join(extDir, "manifest.json"), "utf8")) as { version: string }).version;
  const ext = findExtensionByPath(extDir);
  if (!ext) {
    add("info", "Extensão companheira não instalada", "auto-arquivar, Clear e títulos do Google",
      `vivaldi://extensions → Modo do desenvolvedor → Carregar sem compactação → ${extDir}`);
  } else if (!ext.enabled) {
    add("warn", "Extensão companheira desativada", undefined, "Ative em vivaldi://extensions");
  } else if (ext.version && ext.version !== repoVersion) {
    add("warn", "Extensão companheira desatualizada", `carregada ${ext.version}, repositório ${repoVersion}`,
      "vivaldi://extensions → recarregar (↻) a vivaldihub");
  } else {
    add("ok", `Extensão companheira ativa (v${repoVersion})`);
  }

  // --- Updates / runtime ---
  const auto = autoUpdate();
  if (auto === "unknown") {
    add("info", "Update automático não verificado nesta plataforma", undefined,
      "Confira nas Configurações do Vivaldi → Geral");
  } else if (auto === "off") {
    add("warn", "Update automático desligado", "patches de segurança podem atrasar",
      "Vivaldi → Settings → General → Updates");
  } else {
    add("ok", "Update automático ligado");
  }

  if (isRunning()) {
    add("info", "Vivaldi está aberto", "switch/apply vão fechá-lo antes de editar Preferences");
  }

  return report(checks);
}

function report(checks: Check[]): number {
  for (const ch of checks) line(ch.level, ch.title, ch.detail, ch.fix);
  const fails = checks.filter((ch) => ch.level === "fail").length;
  const warns = checks.filter((ch) => ch.level === "warn").length;
  console.log();
  console.log(
    fails ? c.red(`${fails} problema(s), ${warns} aviso(s)`)
    : warns ? c.yellow(`${warns} aviso(s)`)
    : c.green("Tudo certo"),
  );
  return fails ? 1 : 0;
}
