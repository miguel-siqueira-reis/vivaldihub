import { DEFAULTS, kindOf } from "./lib/rules.js";

const $ = (id) => document.getElementById(id);
const isPopup = new URLSearchParams(location.search).has("popup");
document.body.classList.toggle("popup", isPopup);
const list = $("list");
const search = $("search");

const timeAgo = (ts) => {
  const min = Math.round((Date.now() - ts) / 60_000);
  if (min < 60) return `há ${Math.max(min, 1)} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `há ${h} h`;
  return new Date(ts).toLocaleDateString("pt-BR");
};

const hostOf = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** Favicon from the browser's local cache (no request to the site). */
const faviconFor = (url) => {
  const u = new URL(chrome.runtime.getURL("/_favicon/"));
  u.searchParams.set("pageUrl", url);
  u.searchParams.set("size", "32");
  return u.toString();
};

async function load() {
  const { archive = [], lastSweep } = await chrome.storage.local.get(["archive", "lastSweep"]);
  return { archive, lastSweep };
}

async function render() {
  const { archive, lastSweep } = await load();
  const q = search.value.trim().toLowerCase();
  const items = q ? archive.filter((e) => `${e.title} ${e.url}`.toLowerCase().includes(q)) : archive;

  list.replaceChildren(
    ...items.map((entry) => {
      const li = document.createElement("li");

      const open = document.createElement("button");
      open.type = "button";
      open.className = "entry";
      open.title = `Restaurar ${entry.url}`;
      const icon = document.createElement("img");
      icon.src = faviconFor(entry.url);
      icon.alt = "";
      const text = document.createElement("span");
      text.className = "text";
      const title = document.createElement("span");
      title.className = "title";
      title.textContent = entry.title;
      const meta = document.createElement("span");
      meta.className = "muted";
      meta.textContent = `${hostOf(entry.url)} · ${timeAgo(entry.archivedAt)}`;
      text.append(title, meta);
      open.append(icon, text);
      open.addEventListener("click", () => restore(entry));

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove";
      remove.title = "Remover do arquivo";
      remove.textContent = "×";
      remove.addEventListener("click", () => removeEntry(entry.url));

      li.append(open, remove);
      return li;
    }),
  );

  $("empty").hidden = archive.length > 0;
  const last = lastSweep ? ` · última verificação ${timeAgo(lastSweep.at)}` : "";
  $("summary").textContent = archive.length
    ? `${items.length} de ${archive.length} aba(s)${last}`
    : last.replace(/^ · /, "");
}

/** How the extension classifies the open tabs right now, so the user can check it. */
async function renderKinds() {
  const counts = { favorite: 0, saved: 0, temporary: 0 };
  for (const tab of await chrome.tabs.query({})) counts[kindOf(tab)]++;
  $("kinds").textContent =
    `Agora: ${counts.favorite} favoritas · ${counts.saved} em pastas · ${counts.temporary} temporárias`;
}

async function removeEntry(url) {
  const { archive = [] } = await chrome.storage.local.get("archive");
  await chrome.storage.local.set({ archive: archive.filter((e) => e.url !== url) });
}

async function restore(entry) {
  await chrome.tabs.create({ url: entry.url, active: true });
  await removeEntry(entry.url);
}

async function loadSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  const s = { ...DEFAULTS, ...settings };
  const form = $("settings-form");
  form.enabled.checked = s.enabled;
  form.archiveAfterHours.value = s.archiveAfterHours;
  form.hibernateAfterMinutes.value = s.hibernateAfterMinutes;
  form.archiveLimit.value = s.archiveLimit;
}

async function saveSettings() {
  const form = $("settings-form");
  const num = (input, min, max) => Math.min(max, Math.max(min, Number(input.value) || 0));
  await chrome.storage.local.set({
    settings: {
      enabled: form.enabled.checked,
      archiveAfterHours: num(form.archiveAfterHours, 1, 720),
      hibernateAfterMinutes: num(form.hibernateAfterMinutes, 0, 1440),
      archiveLimit: num(form.archiveLimit, 50, 5000),
    },
  });
  $("saved").hidden = false;
  setTimeout(() => ($("saved").hidden = true), 1500);
}

search.addEventListener("input", render);
$("settings-form").addEventListener("change", saveSettings);
$("clear").addEventListener("click", async () => {
  const n = await chrome.runtime.sendMessage({ type: "clear" });
  $("clear").textContent = `${n ?? 0} arquivada(s)`;
  setTimeout(() => ($("clear").textContent = "Clear agora"), 2000);
});
$("wipe").addEventListener("click", async () => {
  if (confirm("Apagar todas as abas do arquivo? Isso não pode ser desfeito.")) {
    await chrome.storage.local.set({ archive: [] });
  }
});
chrome.storage.onChanged.addListener((changes) => {
  if (changes.archive || changes.lastSweep) render();
});

for (const ev of [chrome.tabs.onCreated, chrome.tabs.onRemoved, chrome.tabs.onUpdated]) ev.addListener(renderKinds);

render();
renderKinds();
loadSettings();
