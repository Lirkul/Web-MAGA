(() => {
  const preference = window.matchMedia('(prefers-color-scheme: dark)');
  let savedTheme;
  try {
    savedTheme = localStorage.getItem('library-theme');
  } catch {
    savedTheme = null;
  }

  function applyTheme() {
    const theme = savedTheme ?? (preference.matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
    document.querySelector('#theme-toggle')?.setAttribute('aria-pressed', String(theme === 'dark'));
  }

  applyTheme();
  preference.addEventListener('change', applyTheme);
  document.addEventListener('DOMContentLoaded', () => {
    applyTheme();
    document.querySelector('#theme-toggle').addEventListener('click', () => {
      savedTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('library-theme', savedTheme);
      } catch {
        // Тема действует до перезагрузки, если браузер запрещает хранение.
      }
      applyTheme();
    });
  });
})();
