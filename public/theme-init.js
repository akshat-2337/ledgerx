/* Runs before first paint so the saved (or OS) theme never flashes the wrong colours. */
(function () {
  var theme = null;
  try {
    var saved = localStorage.getItem('ledgerx-theme');
    if (saved === 'light' || saved === 'dark') theme = saved;
  } catch (e) { /* storage unavailable: fall back to OS preference */ }
  if (!theme) {
    theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', theme);
})();
