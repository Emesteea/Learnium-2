// Full-height tools size themselves from the space left below the top bar and every banner.
export function measurePage() {
  const shell = document.querySelector('#app-shell');
  const header = shell.querySelector(':scope > header');
  const app = shell.querySelector('#app');
  const root = document.documentElement.style;

  const measure = () => {
    const announcements = document.querySelector('#app-announcements');
    const headerBox = header.getBoundingClientRect();
    const appBox = app.getBoundingClientRect();
    const sideRail = headerBox.height > 160 && headerBox.right <= appBox.left + 2;
    root.setProperty('--topbar-height', `${sideRail || header.offsetHeight === 0 ? 0 : header.offsetHeight}px`);
    root.setProperty('--announcement-height', `${announcements?.offsetHeight || 0}px`);
    root.setProperty('--page-top', `${Math.round(app.getBoundingClientRect().top + window.scrollY)}px`);
  };

  if (typeof ResizeObserver !== 'undefined') {
    const sizes = new ResizeObserver(measure);
    const watch = () => {
      sizes.disconnect();
      for (let node = app.previousElementSibling; node; node = node.previousElementSibling) sizes.observe(node);
      measure();
    };
    new MutationObserver(watch).observe(shell, { childList: true });
    watch();
  } else {
    window.addEventListener('resize', measure);
    measure();
  }
}
