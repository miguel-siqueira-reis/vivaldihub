import { readFileSync } from "node:fs";
import { join } from "node:path";
import { applyCmd, switchCmd } from "./commands/apply.ts";
import { backupCmd, rollbackCmd } from "./commands/backup.ts";
import { doctor } from "./commands/doctor.ts";
import { status } from "./commands/status.ts";
import { repoRoot } from "./lib/hub.ts";
import { c } from "./lib/ui.ts";

const commands: Record<string, { run?: (args: string[]) => number | Promise<number>; help: string }> = {
  status: { run: status, help: "Versão, perfil ativo e estado do app" },
  doctor: { run: doctor, help: "Diagnóstico somente leitura, com a correção sugerida" },
  switch: { run: switchCmd, help: "Troca de perfil: vh switch <perfil> [-y] [--dry-run]" },
  apply: { run: applyCmd, help: "Reaplica o perfil atual [-y] [--dry-run]" },
  backup: { run: backupCmd, help: "Snapshot de Preferences, CSS e estado · vh backup list" },
  rollback: { run: rollbackCmd, help: "Volta ao último backup (ou vh rollback <id>) [-y]" },
  dev: { help: "Observa os mods enquanto você edita" },
  test: { help: "Testa os mods num perfil descartável" },
};

function help(): void {
  console.log(`${c.bold("vh")} — vivaldihub\n\nUso: vh <comando>\n`);
  const width = Math.max(...Object.keys(commands).map((k) => k.length));
  for (const [name, cmd] of Object.entries(commands)) {
    const label = name.padEnd(width);
    console.log(`  ${cmd.run ? label : c.dim(label)}  ${cmd.help}${cmd.run ? "" : c.dim("  (em breve)")}`);
  }
}

const [name, ...args] = process.argv.slice(2);

if (!name || name === "help" || name === "-h" || name === "--help") {
  help();
} else if (name === "-v" || name === "--version") {
  console.log(JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8")).version);
} else {
  const cmd = commands[name];
  if (!cmd) {
    console.error(c.red(`Comando desconhecido: ${name}`) + "\n");
    help();
    process.exitCode = 2;
  } else if (!cmd.run) {
    console.error(`${name}: ainda não implementado. Veja docs/plano.md.`);
    process.exitCode = 2;
  } else {
    process.exitCode = await cmd.run(args);
  }
}
