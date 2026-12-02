// Google search tabs: "termo - Pesquisa Google" → "🔍 termo".
// Google changes the title (and the query) without reloading, so keep watching it.
//
// Three guards against fighting the page (a fight froze tabs at 100% CPU in v0.2.0):
//  1. Compare normalized text: document.title reads back with whitespace collapsed and
//     trimmed, so a query like "a  b" or "termo " would never match and loop forever.
//  2. Never write from inside the observer callback; batch to a timer, so a mistake can at
//     worst repeat slowly instead of spinning in microtasks.
//  3. At most MAX_WRITES rewrites per URL: if something keeps changing the title back, stop.

(() => {
  const MAX_WRITES = 10;
  const clean = (s) => s.replace(/\s+/g, " ").trim();

  const desired = () => {
    const q = clean(new URLSearchParams(location.search).get("q") ?? "");
    return q ? `🔍 ${q}` : null;
  };

  let writes = 0;
  let url = location.href;
  let pending = 0;

  const apply = () => {
    pending = 0;
    if (location.href !== url) {
      url = location.href;
      writes = 0;
    }
    const want = desired();
    if (!want || clean(document.title) === want || writes >= MAX_WRITES) return;
    writes++;
    document.title = want;
  };

  const schedule = () => {
    if (!pending) pending = setTimeout(apply, 100);
  };

  apply();
  new MutationObserver(schedule).observe(document.head, { childList: true, subtree: true, characterData: true });
})();
