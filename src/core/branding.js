export const DEFAULT_BRANDING = Object.freeze({
  name: 'Learnium 2',
  tagline: 'Multi-Learning Platform',
  logo: '',
});

const LOGO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
let current = { ...DEFAULT_BRANDING };

export function getBranding() {
  return current;
}

export function siteName() {
  return current.name;
}

export function pageTitle(page) {
  return page ? `${page} · ${current.name}` : current.name;
}

export function brandMark() {
  return [...current.name.trim()][0]?.toUpperCase() || 'L';
}

function cleanBranding(input = {}) {
  const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim().slice(0, 40) : DEFAULT_BRANDING.name;
  const tagline = typeof input.tagline === 'string' ? input.tagline.trim().slice(0, 80) : DEFAULT_BRANDING.tagline;
  const logo = typeof input.logo === 'string' && LOGO.test(input.logo) && input.logo.length <= 160000 ? input.logo : '';
  return { name, tagline, logo };
}

function paintMark(mark) {
  if (!mark) return;
  mark.classList.toggle('has-logo', Boolean(current.logo));
  mark.replaceChildren();
  if (current.logo) {
    const image = document.createElement('img');
    image.className = 'brand-logo';
    image.alt = '';
    image.src = current.logo;
    mark.append(image);
  } else {
    mark.textContent = brandMark();
  }
}

export function applyBranding(input = current) {
  current = cleanBranding(input);
  if (!document.title || document.title === DEFAULT_BRANDING.name || document.title.endsWith(` · ${DEFAULT_BRANDING.name}`) || document.title === current.name) {
    document.title = current.name;
  }
  document.querySelectorAll('.brand, .welcome-brand').forEach((node) => {
    paintMark(node.querySelector('.brand-mark'));
    const name = node.querySelector('strong');
    const tagline = node.querySelector('small');
    if (name) name.textContent = current.name;
    if (tagline) tagline.textContent = current.tagline;
  });
  document.querySelectorAll('.welcome-loading .brand-mark, .welcome-card-mark').forEach(paintMark);
  const welcomeTitle = document.querySelector('#welcome-title');
  if (welcomeTitle) welcomeTitle.textContent = `Welcome to ${current.name === DEFAULT_BRANDING.name ? 'Learnium' : current.name}`;
  return current;
}

export async function loadBranding() {
  try {
    const { api } = await import('./community/api.js');
    const data = await api('/branding', { anonymous: true });
    applyBranding(data?.branding || DEFAULT_BRANDING);
  } catch {
    applyBranding(DEFAULT_BRANDING);
  }
  return current;
}
