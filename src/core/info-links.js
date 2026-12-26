// Preserve the app's selected theme when opening public information pages.
function updateInfoLink(event) {
  const link = event.target.closest?.('a[href]');
  if (!link) return;
  const url = new URL(link.href, location.href);
  const base = new URL(import.meta.env.BASE_URL, location.origin);
  if (url.origin !== base.origin) return;
  if (!['about.html', 'privacy.html', 'terms.html'].some((page) => url.pathname === base.pathname + page)) return;
  const theme = document.documentElement.dataset.theme;
  if (theme === 'light' || theme === 'dark') {
    url.searchParams.set('theme', theme);
    link.href = url.pathname + url.search + url.hash;
  }
}

document.addEventListener('click', updateInfoLink, true);
document.addEventListener('auxclick', updateInfoLink, true);
document.addEventListener('contextmenu', updateInfoLink, true);
