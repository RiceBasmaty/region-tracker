// Runs before the first paint (a classic script, no module): the left bar's folded state and the
// chosen theme, so nothing jumps while the app loads. A file, not inline, so a strict
// Content-Security-Policy (MVP 4) needs no exception.
try {
  if (localStorage.getItem('utmark:nav') === 'folded') document.documentElement.dataset.nav = 'folded';
  var theme = localStorage.getItem('regions:theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch (e) { /* private browsing: defaults */ }
