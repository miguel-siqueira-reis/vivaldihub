// Google search tabs: "termo - Pesquisa Google" → "🔍 termo".
// Google changes the title (and the query) without reloading, so keep watching it.

(() => {
  const desired = () => {
    const q = new URLSearchParams(location.search).get("q");
    return q ? `🔍 ${q}` : null;
  };

  const apply = () => {
    const want = desired();
    if (want && document.title !== want) document.title = want;
  };

  apply();
  new MutationObserver(apply).observe(document.head, { childList: true, subtree: true, characterData: true });
})();
