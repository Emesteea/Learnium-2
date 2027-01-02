import { escapeHtml, sanitizeRichText, sortEntries } from '../utils.js';
import { getModule, listDisciplines } from '../modules.js';
import { getCommunityConnection as getConnection } from '../session.js';
import { openDialog, closeDialog, showToast } from '../dom.js';
import { signInWithGoogle } from '../account-ui.js';
import { GOOGLE_ICON } from '../google-icon.js';
import { CATEGORIES, DIFFICULTIES } from './api.js';

const esc = (value = '') => escapeHtml(value ?? '');
export { esc };

export const enc = encodeURIComponent;
export const listingPath = (id) => `/listings/${enc(id)}`;
export const link = (id) => `#/community/challenge/${enc(id)}`;
export const adminLink = (id, comments = false) => `#/admin/challenge/${enc(id)}${comments ? '/comments' : ''}`;

export function discipline(id) {
  return getModule(id)?.name || listDisciplines().find((d) => d.id === id)?.name || id;
}

export function date(value) {
  const d = new Date(value);
  return value && !Number.isNaN(d.valueOf()) ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(d) : '';
}

export function size(bytes) {
  if (bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const difficulty = (value) => ({ beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced', all: 'All levels' })[value] || value;

export function statusLabel(status) {
  return ({ published: 'Published', pending: 'Awaiting review', unpublished: 'Unpublished', hidden: 'Hidden by moderator', rejected: 'Not approved', deleted: 'Deleted' })[status] || status;
}

export function options(values, selected = '') {
  return values.map((value) => {
    const [key, label] = Array.isArray(value) ? value : [value, value];
    return `<option value="${esc(key)}" ${String(key) === String(selected ?? '') ? 'selected' : ''}>${esc(label)}</option>`;
  }).join('');
}

export function toastError(error) {
  showToast(error?.message || 'Something went wrong. Please try again.', 'error');
}

export async function signedIn() {
  return Boolean(await getConnection().catch(() => null));
}

export function askSignIn(message = 'Sign in with Google to publish challenges, save favourites, like challenges, and leave comments.') {
  const body = openDialog({
    title: 'Sign in to Community',
    body: `<p class="dialog-copy">${esc(message)}</p><p class="small-muted">You will return to this page after signing in. Any data you created as a guest will be added to your account.</p>
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="button" class="google-signin-button" style="width:auto" data-signin>${GOOGLE_ICON}<span>Continue with Google</span></button></div>`,
  });
  body.querySelector('[data-cancel]').onclick = closeDialog;
  body.querySelector('[data-signin]').onclick = async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try { await signInWithGoogle(); }
    catch (error) {
      body.querySelector('[data-error]').textContent = error.message;
      button.disabled = false;
    }
  };
}

export async function requireSignIn(message) {
  if (await signedIn()) return true;
  askSignIn(message);
  return false;
}

export function tree(entries) {
  const children = new Map();
  for (const entry of entries) {
    const key = entry.parentId || '';
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(entry);
  }
  const result = [];
  const seen = new Set();
  const visit = (parent, depth) => {
    for (const entry of sortEntries(children.get(parent) || [], 'manual')) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      result.push({ entry, depth });
      visit(entry.id, depth + 1);
    }
  };
  visit('', 0);
  return result;
}

export function typeLabel(moduleId, type) {
  return getModule(moduleId)?.community?.types.find((t) => t.id === type)?.label || type;
}

function entryPreview(entry, pack) {
  const parts = [];
  const plain = (label, value) => {
    if (value) parts.push(`<div class="community-preview-field">${label ? `<strong>${esc(label)}</strong>` : ''}<p>${esc(value)}</p></div>`);
  };
  plain('', entry.description);
  if (Array.isArray(entry.pages) && entry.pages.length) {
    for (const page of entry.pages) {
      parts.push(`<div class="community-preview-field"><strong>${esc(page.title || 'Page')}</strong><div class="rich-content">${sanitizeRichText(page.content || '')}</div></div>`);
    }
  } else if (entry.content) parts.push(`<div class="rich-content">${sanitizeRichText(entry.content)}</div>`);
  plain('Instructions', entry.instructions);
  plain('Reference answer', entry.referenceAnswer);
  if (entry.criteria?.length) plain('Self-check criteria', entry.criteria.join('\n'));
  for (const q of entry.questions || []) {
    parts.push(`<div class="community-preview-field"><strong>${esc(q.prompt || '')}</strong>${q.options?.length ? `<ul>${q.options.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}<p>Answer: ${esc(q.answer || '')}</p>${q.explanation ? `<p>${esc(q.explanation)}</p>` : ''}</div>`);
  }
  for (const card of entry.cards || []) plain(card.prompt, card.answer);
  plain('Starting position', entry.fen || entry.startFen);
  plain('Moves', entry.solutionPgn || entry.pgn);
  plain('Theme', entry.theme);
  plain('Hint', entry.hints);
  plain('Notes', entry.notes);
  plain('Caption', entry.caption);
  plain('Source', entry.source);
  if (entry.assetId) {
    const asset = pack.assets.find((a) => a.id === entry.assetId);
    if (asset) plain('Attached file', `${asset.fileName} (${size(asset.size)})`);
  }
  if (entry.web) {
    const w = entry.web;
    plain('Question to think about', w.prediction);
    const code = (label, files) => {
      for (const file of files || []) parts.push(`<div class="community-preview-field"><strong>${esc(label)} · ${esc(file.path)}</strong><pre><code>${esc(file.content)}</code></pre></div>`);
    };
    for (const block of w.blocks || []) {
      if (block.type === 'code') code(block.title || 'Code example', block.files);
      else if (block.type === 'link') plain(block.title || 'Resource', block.url);
      else plain(block.title, block.content);
    }
    code('Code', w.code?.files || w.files);
    code('Solution', w.solution);
    if (w.hints?.length) plain('Hints', w.hints.join('\n'));
    if (w.tasks?.length) plain('Tasks', w.tasks.map((t) => `• ${t.title}${t.milestone ? ` (${t.milestone})` : ''}`).join('\n'));
    plain('Documentation', w.documentation);
    plain('Repository', w.repositoryUrl);
    plain('Deployed website', w.deploymentUrl);
    plain('Utility', w.utility);
  }
  if (entry.cube) {
    const c = entry.cube;
    plain('Starting scramble', c.setup);
    plain('Moves', c.moves);
    if (c.alternatives?.length) plain('Alternatives', c.alternatives.join('\n'));
    plain('Method', c.method);
    plain('Stage', c.stage);
    plain('Question', c.question);
    if (c.options?.length) plain('Options', c.options.join('\n'));
    plain('Answer', c.answer);
    plain('Hint', c.hint);
    for (const d of c.demonstrations || []) plain(d.title || 'Demonstration', [d.setup && `Setup: ${d.setup}`, d.moves].filter(Boolean).join('\n'));
  }
  for (const a of pack.annotations || []) {
    if (a.entryId === entry.id && a.kind === 'comment' && !a.deleted) plain('Chess analysis', a.text);
  }
  return parts.join('') || '<p class="small-muted">No additional content.</p>';
}

// Render preview content only when the reader expands an entry.
export function mountPreview(container, pack) {
  const rows = tree(pack.entries);
  container.innerHTML = rows.length ? `<div class="community-preview-list">${rows.map(({ entry, depth }) =>
    `<details class="community-preview-entry" data-preview="${esc(entry.id)}" style="--depth:${Math.min(depth, 6)}"><summary><span>${esc(entry.title)}</span><small>${esc(typeLabel(pack.moduleId, entry.type))}</small></summary><div class="community-preview-content"></div></details>`).join('')}</div>`
    : '<p class="small-muted">This challenge has no content.</p>';
  const byId = new Map(pack.entries.map((e) => [e.id, e]));
  container.querySelectorAll('[data-preview]').forEach((details) => {
    details.addEventListener('toggle', () => {
      if (!details.open) return;
      const content = details.querySelector('.community-preview-content');
      if (!content.dataset.loaded) {
        content.innerHTML = entryPreview(byId.get(details.dataset.preview), pack);
        content.dataset.loaded = '1';
      }
    });
  });
}

export function formDialog({ title, content, submit = 'Save', danger = false, wide = false, onSubmit, onCancel }) {
  const body = openDialog({
    title, wide,
    body: `<form class="community-form">${content}<div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="submit" class="button ${danger ? 'button-danger' : 'button-primary'}">${esc(submit)}</button></div></form>`,
  });
  const form = body.querySelector('form');
  body.querySelector('[data-cancel]').onclick = () => {
    closeDialog();
    onCancel?.();
  };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('[type=submit]');
    if (button.disabled) return;
    button.disabled = true;
    form.querySelector('[data-error]').textContent = '';
    try {
      await onSubmit(new FormData(form), form);
      if (body.isConnected) closeDialog();
    } catch (error) {
      if (body.isConnected) {
        form.querySelector('[data-error]').textContent = error.message || 'Something went wrong. Please try again.';
        button.disabled = false;
      } else toastError(error);
    }
  });
  return body;
}

export const LANGUAGES = ['English', 'Arabic', 'Bengali', 'Chinese', 'Dutch', 'French', 'German', 'Hindi', 'Indonesian', 'Italian', 'Japanese', 'Korean', 'Persian', 'Polish', 'Portuguese', 'Russian', 'Spanish', 'Swahili', 'Turkish', 'Ukrainian', 'Urdu', 'Vietnamese'];

export function detailFields(d = {}, { official = false, showOfficial = false } = {}) {
  return `
    <label class="field"><span>Title *</span><input name="title" required maxlength="160" value="${esc(String(d.title || '').slice(0, 160))}"></label>
    <label class="field"><span>Description</span><textarea name="description" rows="4" maxlength="3000" placeholder="What will learners learn from this challenge?">${esc(String(d.description || '').slice(0, 3000))}</textarea></label>
    <div class="community-form-grid">
      <label class="field"><span>Category</span><select name="category">${options(CATEGORIES, d.category || 'Other')}</select></label>
      <label class="field"><span>Level</span><select name="difficulty">${options(DIFFICULTIES, d.difficulty || 'beginner')}</select></label>
      <label class="field"><span>Language</span><input name="language" required maxlength="40" list="community-languages" value="${esc(d.language || 'English')}"><datalist id="community-languages">${LANGUAGES.map((l) => `<option value="${esc(l)}"></option>`).join('')}</datalist></label>
      <label class="field"><span>Tags</span><input name="tags" maxlength="260" value="${esc(Array.isArray(d.tags) ? d.tags.join(', ') : d.tags || '')}" placeholder="Separate with commas"></label>
    </div>
    <label class="community-check"><input type="checkbox" name="commentsEnabled" ${d.commentsEnabled !== false ? 'checked' : ''}><span>Allow comments</span></label>
    <label class="community-check"><input type="checkbox" name="allowRepublish" ${d.allowRepublish ? 'checked' : ''}><span>Allow other learners to republish their copies to Community, with credit to the original creator</span></label>
    ${showOfficial ? `<label class="community-check"><input type="checkbox" name="official" ${official ? 'checked' : ''}><span>Publish as an official Learnium challenge</span></label>` : ''}`;
}

export function readDetails(form) {
  const f = form.elements;
  const tags = [...new Set(f.tags.value.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))];
  if (tags.length > 8) throw new Error('Add up to 8 tags.');
  if (tags.some((t) => t.length > 30)) throw new Error('Each tag must be 30 characters or fewer.');
  const title = f.title.value.trim();
  if (!title) throw new Error('Enter a title.');
  return {
    title,
    description: f.description.value.trim(),
    category: f.category.value,
    difficulty: f.difficulty.value,
    language: f.language.value.trim() || 'English',
    tags,
    commentsEnabled: f.commentsEnabled.checked,
    allowRepublish: f.allowRepublish.checked,
  };
}
