import { createBackup, listBackups, restoreBackup } from "../lib/backup.ts";
import { backupsDir } from "../lib/hub.ts";
import { withVivaldiClosed } from "../lib/proc.ts";
import { c, table } from "../lib/ui.ts";

export function backupCmd(args: string[]): number {
  if (args[0] === "list" || args[0] === "ls") {
    const all = listBackups();
    if (!all.length) {
      console.log(c.dim("Nenhum backup ainda."));
      return 0;
    }
    table(all.map((b) => [b.id, `${b.reason}${b.profile ? c.dim(` · perfil ${b.profile}`) : ""}`]));
    console.log(c.dim(`\n${all.length} backup(s) em ${backupsDir()}`));
    return 0;
  }
  const meta = createBackup(args.filter((a) => !a.startsWith("-")).join(" ") || "manual");
  console.log(`${c.green("✓")} Backup ${meta.id}`);
  return 0;
}

export async function rollbackCmd(args: string[]): Promise<number> {
  const yes = args.includes("-y") || args.includes("--yes");
  const wantedId = args.find((a) => !a.startsWith("-"));
  const all = listBackups();
  const target = wantedId ? all.find((b) => b.id === wantedId) : all[0];
  if (!target) {
    console.error(wantedId ? c.red(`Backup "${wantedId}" não encontrado.`) + " Veja: vh backup list" : "Nenhum backup para restaurar.");
    return 1;
  }

  console.log(`Restaurar ${c.bold(target.id)} (${target.reason})`);
  const ok = await withVivaldiClosed(yes, () => {
    // Snapshot the current state first, so the rollback itself can be undone with `vh rollback`.
    const undo = createBackup(`antes do rollback para ${target.id}`);
    restoreBackup(target.id);
    console.log(c.dim(`Estado anterior salvo em ${undo.id} (vh rollback desfaz).`));
  });
  if (!ok) {
    console.error("Cancelado. Nada foi alterado.");
    return 1;
  }
  console.log(c.green("✓ Restaurado."));
  return 0;
}
