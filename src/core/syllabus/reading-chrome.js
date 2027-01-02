import { esc } from './utils/index.js';
import { showToast } from './components/ui.js';

const COMMENT_ICON = '💬';
const LOCK_ICON = '🔒';
const UNLOCK_ICON = '🔓';

export function stripInteractiveChrome(root) {
  if (!root) return;
  root.querySelectorAll('.code-copy-button, .reading-comment-icon, .reading-comment-plate').forEach((node) => node.remove());
  root.querySelectorAll('.reading-comment-host').forEach((host) => host.replaceWith(...host.childNodes));
}

export function stripReadingChrome(root) {
  if (!root) return;
  stripInteractiveChrome(root);
  root.querySelectorAll('.heading-number').forEach((node) => node.remove());
  root.querySelectorAll('h2, h3, h4').forEach((heading) => heading.removeAttribute('id'));
  root.querySelectorAll('mark.reading-find').forEach((mark) => mark.replaceWith(...mark.childNodes));
}

export function pagePlainText(root) {
  if (!root) return '';
  const clone = root.cloneNode(true);
  stripReadingChrome(clone);
  const holder = document.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.style.cssText = 'position:fixed;left:-9999px;top:0;width:40em;white-space:normal;';
  holder.append(clone);
  document.body.append(holder);
  const text = String(clone.innerText || clone.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  holder.remove();
  return text;
}

export async function copyText(text, success = 'Copied.') {
  const value = String(text || '');
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
    else throw new Error('clipboard');
  } catch {
    const area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  showToast(success);
}

function codeText(pre) {
  const clone = pre.cloneNode(true);
  clone.querySelectorAll('.code-copy-button').forEach((node) => node.remove());
  return String(clone.innerText || clone.textContent || '').replace(/\n+$/g, '');
}

export function decorateCodeBlocks(root) {
  if (!root) return;
  root.querySelectorAll('pre.rich-code, pre').forEach((pre) => {
    if (pre.querySelector(':scope > .code-copy-button')) return;
    pre.classList.add('rich-code');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'code-copy-button';
    button.contentEditable = 'false';
    button.dataset.copyCode = '';
    button.setAttribute('aria-label', 'Copy code');
    button.title = 'Copy code';
    button.textContent = '⧉';
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      copyText(codeText(pre), 'Code copied.');
    });
    pre.append(button);
  });
}

function commentHost(mark) {
  return mark.closest('.reading-comment-host') || mark;
}

function hideUnlockedPlates(root, except) {
  root.querySelectorAll('.reading-comment-plate:not(.is-locked)').forEach((plate) => {
    if (plate !== except) plate.hidden = true;
  });
}

function ensurePlate(host, mark) {
  let plate = host.querySelector(':scope > .reading-comment-plate');
  if (plate) {
    plate.querySelector('.reading-comment-text').textContent = mark.getAttribute('data-comment') || '';
    return plate;
  }
  plate = document.createElement('div');
  plate.className = 'reading-comment-plate';
  plate.contentEditable = 'false';
  plate.hidden = true;
  plate.innerHTML = `<p class="reading-comment-text">${esc(mark.getAttribute('data-comment') || '')}</p>
    <button type="button" class="reading-comment-lock" data-comment-lock aria-label="Keep comment open" title="Keep comment open">${UNLOCK_ICON}</button>`;
  const lock = plate.querySelector('[data-comment-lock]');
  lock.addEventListener('mousedown', (event) => event.preventDefault());
  lock.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const locked = plate.classList.toggle('is-locked');
    plate.hidden = false;
    lock.textContent = locked ? LOCK_ICON : UNLOCK_ICON;
    lock.setAttribute('aria-label', locked ? 'Unlock comment' : 'Keep comment open');
    lock.title = locked ? 'Unlock comment' : 'Keep comment open';
  });
  host.append(plate);
  return plate;
}

export function decorateComments(root) {
  if (!root) return;
  root.querySelectorAll('mark[data-comment]').forEach((mark) => {
    const comment = String(mark.getAttribute('data-comment') || '').trim();
    if (!comment) return;
    let host = mark.parentElement?.classList.contains('reading-comment-host') ? mark.parentElement : null;
    if (!host) {
      host = document.createElement('span');
      host.className = 'reading-comment-host';
      mark.before(host);
      host.append(mark);
    }
    let icon = host.querySelector(':scope > .reading-comment-icon');
    if (!icon) {
      icon = document.createElement('button');
      icon.type = 'button';
      icon.className = 'reading-comment-icon';
      icon.contentEditable = 'false';
      icon.dataset.commentIcon = '';
      icon.setAttribute('aria-label', 'Show comment');
      icon.title = 'Show comment';
      icon.textContent = COMMENT_ICON;
      icon.addEventListener('mousedown', (event) => event.preventDefault());
      host.insertBefore(icon, mark);
    }
    const plate = ensurePlate(host, mark);
    icon.onclick = (event) => {
      event.preventDefault();
      event.stopPropagation();
      const open = plate.hidden;
      hideUnlockedPlates(root, plate);
      plate.hidden = !open;
    };
  });
}

export function decorateReadingSurface(root) {
  decorateCodeBlocks(root);
  decorateComments(root);
}

export function refreshReadingSurface(root) {
  stripInteractiveChrome(root);
  decorateReadingSurface(root);
}

export function bindReadingChrome(root, { scrollRoot } = {}) {
  if (!root) return () => {};
  decorateReadingSurface(root);
  const hide = (event) => {
    if (event?.target?.closest?.('.reading-comment-icon, .reading-comment-plate')) return;
    hideUnlockedPlates(root);
  };
  const onScroll = () => hideUnlockedPlates(root);
  document.addEventListener('click', hide);
  const scroller = scrollRoot || root.closest('.general-workspace') || root;
  scroller.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  return () => {
    document.removeEventListener('click', hide);
    scroller.removeEventListener('scroll', onScroll);
    window.removeEventListener('scroll', onScroll);
  };
}

export function highlightDropdownMarkup() {
  return `<label class="toolbar-select"><span class="visually-hidden">Highlight</span><select data-highlight-select aria-label="Highlight"><option value="">Highlight</option><option value="yellow">Yellow</option><option value="green">Green</option><option value="pink">Pink</option><option value="blue">Blue</option><option value="clear">Remove highlight</option></select></label>`;
}
