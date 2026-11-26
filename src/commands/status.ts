import { cssOutDir, readState } from "../lib/hub.ts";
import { c, table } from "../lib/ui.ts";
import {
  autoUpdate,
  chromiumVersion,
  getInstall,
  getPref,
  isRunning,
  patchState,
  PREF_CSS_DIR,
  readPreferences,
} from "../lib/vivaldi.ts";

export function status(): number {
  const install = getInstall();
  if (!install) {
    console.log(c.red("Vivaldi não encontrado.") + c.dim("  Rode `vh doctor` para detalhes."));
    return 1;
  }

  const state = readState();
  const prefs = readPreferences();
  const cssDir = prefs.ok ? getPref(prefs.data, PREF_CSS_DIR) : undefined;
  const chromium = chromiumVersion();
  const patch = patchState(install);
  const auto = autoUpdate();

  const profile = state.activeProfile
    ? `${state.activeProfile}${state.appliedVersion && state.appliedVersion !== install.version
        ? c.yellow(`  (aplicado na ${state.appliedVersion}; rode vh apply)`)
        : ""}`
    : c.dim("nenhum aplicado");

  const css = !cssDir
    ? c.dim("pasta não configurada")
    : cssDir === cssOutDir()
      ? c.green("gerenciada pelo vh")
      : c.yellow(`outra pasta: ${cssDir}`);

  console.log(c.bold("vivaldihub"));
  table([
    ["Vivaldi", `${install.version}${chromium ? c.dim(` (Chromium ${chromium})`) : ""} · ${isRunning() ? "aberto" : "fechado"}`],
    ["Perfil", profile],
    ["CSS", css],
    ["App", patch === "pristine" ? "original" : patch === "patched" ? c.red("window.html alterado (rode vh doctor)") : c.red("window.html não encontrado")],
    ["Update auto", auto === "unknown" ? c.dim("não verificado") : auto === "on" ? "ligado" : "desligado"],
  ]);
  return 0;
}
