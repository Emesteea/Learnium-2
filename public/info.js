(() => {
  const theme = new URLSearchParams(location.search).get('theme');
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme;
    document.addEventListener('DOMContentLoaded', () => {
      document.querySelectorAll('a[data-info-page]').forEach((link) => {
        const url = new URL(link.getAttribute('href'), location.href);
        url.searchParams.set('theme', theme);
        link.setAttribute('href', url.pathname.split('/').pop() + url.search + url.hash);
      });
    });
  }
})();
