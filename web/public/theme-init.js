// Apply saved theme/language before first paint (avoids light/dark flash).
try {
  var pref = localStorage.getItem('sf.theme.v1');
  var dark =
    pref === 'dark' ||
    (pref !== 'light' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  var themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute('content', dark ? '#141210' : '#f5f4f0');
  var localePref = localStorage.getItem('sf.locale.v1');
  document.documentElement.lang =
    localePref === 'en' || localePref === 'pt-BR'
      ? localePref
      : navigator.language.toLowerCase().startsWith('pt')
        ? 'pt-BR'
        : 'en';
} catch (e) {
  document.documentElement.dataset.theme = 'light';
  document.documentElement.lang = 'en';
}
