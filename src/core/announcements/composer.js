import { api, post, assertAccount } from '../community/api.js';
import { esc, enc, options, size } from '../community/shared.js';
import { openDialog, showToast } from '../dom.js';
import { currentAccountSession } from '../session.js';
import { BASE, BLOCKS, KINDS, adminAnnouncementLink, blockHtml } from './content.js';
import { FORMATS, NOTE_LIMIT, formatOf, formattedHtml, noteHtml, noteText, readNote } from './format.js';

const DRAFT_KEY = 'learnium2-announcement-composer';
const LIMITS = { image: 5, video: 15, file: 15 };
const ACCEPT = {
  image: 'image/png,image/jpeg,image/gif,image/webp,.png,.jpg,.jpeg,.gif,.webp',
  video: 'video/mp4,video/webm,.mp4,.webm',
  file: 'application/pdf,.pdf,text/plain,.txt,text/markdown,.md,text/csv,.csv,application/json,.json,.pgn,application/zip,.zip,application/msword,.doc,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx,application/vnd.ms-excel,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.xlsx,application/vnd.ms-powerpoint,.ppt,application/vnd.openxmlformats-officedocument.presentationml.presentation,.pptx,image/png,.png,image/jpeg,.jpg,.jpeg,image/webp,.webp',
};

function localDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.valueOf())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function isoDate(value, original) {
  if (!value) return null;
  if (original && localDate(original) === value) return original;
  const d = new Date(value);
  if (Number.isNaN(d.valueOf())) throw new Error('Choose a valid date and time.');
  return d.toISOString();
}

function newBlock(type) {
  const b = { id: crypto.randomUUID(), type };
  if (type === 'text' || type === 'callout') Object.assign(b, { text: '', formatting: [] });
  if (['image', 'video', 'file'].includes(type)) Object.assign(b, { mediaId: '', media: null, caption: '', captionFormatting: [] });
  if (type === 'link') Object.assign(b, { url: '', label: '', description: '', descriptionFormatting: [] });
  if (type === 'poll') Object.assign(b, { question: '', options: ['', ''], closed: false });
  if (type === 'qa') Object.assign(b, { prompt: 'Questions and answers', entries: [], allowQuestions: true });
  return b;
}

function runsOf(text, formatting) {
  return Array.isArray(formatting) && formatting.length ? formatting : text ? [{ text }] : [];
}

function styledPayload(text, formatting) {
  const runs = runsOf(text, formatting);
  return runs.some((run) => run.bold || run.italic || run.underline) ? runs : undefined;
}

const FORMAT_TOOLBAR = `<div class="announcement-note-toolbar" role="toolbar" aria-label="Text formatting">
  <button type="button" data-style="bold" aria-label="Bold" title="Bold (Ctrl+B)"><strong>B</strong></button>
  <button type="button" data-style="italic" aria-label="Italic" title="Italic (Ctrl+I)"><em>I</em></button>
  <button type="button" data-style="underline" aria-label="Underline" title="Underline (Ctrl+U)"><u>U</u></button>
  <button type="button" data-style="removeFormat" aria-label="Clear formatting" title="Clear formatting">Clear</button>
</div>`;

function richField(label, key, text, formatting, { placeholder = '', rows = 'compact', required = false } = {}) {
  const id = `rich-${key}`;
  return `<div class="field"><span id="${esc(id)}">${label}${required ? ' *' : ''}</span>
    <div class="announcement-note-editor ${rows === 'single' ? 'is-single' : 'is-compact'}">
      ${FORMAT_TOOLBAR}
      <div class="announcement-note announcement-note-input" contenteditable="true" role="textbox" aria-multiline="${rows === 'single' ? 'false' : 'true'}" aria-labelledby="${esc(id)}" data-rich-editor="${esc(key)}" data-placeholder="${esc(placeholder)}">${formattedHtml(runsOf(text, formatting), text || '')}</div>
    </div></div>`;
}

function videoMetadata(file) {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = setTimeout(() => finish({}), 8000);
    video.preload = 'metadata';
    video.onloadedmetadata = () => finish({
      duration: Number.isFinite(video.duration) ? video.duration : 0,
      orientation: video.videoHeight > video.videoWidth ? 'vertical' : 'landscape',
    });
    video.onerror = () => finish({});
    video.src = url;
  });
}

function serializeBlock(b) {
  const base = { id: b.id, type: b.type };
  switch (b.type) {
    case 'text': case 'callout': return { ...base, text: b.text, ...(styledPayload(b.text, b.formatting) ? { formatting: b.formatting } : {}) };
    case 'image': case 'video': case 'file': return { ...base, mediaId: b.mediaId, caption: b.caption || '', ...(styledPayload(b.caption, b.captionFormatting) ? { captionFormatting: b.captionFormatting } : {}) };
    case 'link': return { ...base, url: normalizeLink(b.url), label: b.label || '', description: b.description || '', ...(styledPayload(b.description, b.descriptionFormatting) ? { descriptionFormatting: b.descriptionFormatting } : {}) };
    case 'poll': return { ...base, question: b.question, options: b.options, closed: Boolean(b.closed) };
    case 'qa': return { ...base, prompt: b.prompt, entries: (b.entries || []).map((e) => ({ question: e.question, answer: e.answer, ...(styledPayload(e.answer, e.formatting) ? { formatting: e.formatting } : {}) })), allowQuestions: Boolean(b.allowQuestions) };
    default: return base;
  }
}

function normalizeLink(value) {
  const url = String(value || '').trim();
  return url && !/^[a-z][a-z0-9+.-]*:/i.test(url) && /^[^\s/]+\.[^\s/]+/.test(url) ? `https://${url}` : url;
}

function blockProblem(b) {
  const empty = (value) => !String(value || '').trim();
  if (['image', 'video', 'file'].includes(b.type) && !b.mediaId) return 'Upload a file for each media element, or remove the empty element.';
  if ((b.type === 'text' || b.type === 'callout') && empty(b.text)) return `Write the ${BLOCKS[b.type].toLowerCase()} or remove the empty element.`;
  if (b.type === 'link') {
    try {
      const url = new URL(normalizeLink(b.url));
      if (!['https:', 'http:'].includes(url.protocol)) throw new Error();
    } catch { return 'Enter a valid web address for each external link.'; }
  }
  if (b.type === 'poll') {
    if (empty(b.question)) return 'Enter a question for each poll.';
    if (b.options.some(empty)) return 'Fill in every poll option or remove the empty ones.';
    if (new Set(b.options.map((o) => o.trim().toLowerCase())).size !== b.options.length) return 'Poll options must be different.';
  }
  if (b.type === 'qa' && b.entries.some((e) => empty(e.question) || empty(e.answer))) return 'Fill in each prepared question and answer, or remove the empty ones.';
  return '';
}

function takeDraft(accountId) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
    if (!saved || saved.hash !== location.hash) return null;
    sessionStorage.removeItem(DRAFT_KEY);
    if (saved.accountId !== accountId || Date.now() - saved.savedAt > 3600000) return null;
    return saved.state;
  } catch { return null; }
}

export async function renderComposer(content, ctx, existing = null) {
  const { user, accountId, alive, media } = ctx;
  const publisher = ['owner', 'administrator'].includes(user?.role);
  if (!user || !['owner', 'administrator', 'developer', 'moderator'].includes(user.role)) {
    throw new Error('Only the Learnium team can create announcements.');
  }
  if (existing && !existing.canEdit) throw new Error('You do not have permission to edit this announcement.');
  if (existing?.status === 'archived') throw new Error('Restore this archived announcement before editing it.');

  const managed = await api(`${BASE}/manage`);
  const storage = managed.storage;
  const formatsAvailable = Array.isArray(managed.formats);
  const placementsAvailable = Array.isArray(managed.bannerPlacements);
  if (!alive()) return;
  const isDraft = !existing || ['draft', 'pending'].includes(existing.status);
  const restored = takeDraft(accountId);
  let state = restored || {
    format: existing ? formatOf(existing) : formatsAvailable ? '' : 'media',
    formatting: existing?.formatting?.length ? existing.formatting : existing?.body ? [{ text: existing.body }] : [],
    dismissible: existing?.dismissible !== false,
    bannerPlacement: existing?.bannerPlacement === 'home' ? 'home' : 'all',
    title: existing?.title || '',
    body: existing?.body || '',
    kind: existing?.kind || 'info',
    audience: existing?.audience || 'all',
    banner: Boolean(existing?.banner),
    pinned: Boolean(existing?.pinned),
    commentsEnabled: existing ? existing.commentsEnabled : true,
    timing: existing?.status === 'scheduled' || (isDraft && existing?.scheduled) ? 'schedule'
      : existing && !isDraft ? 'keep' : 'now',
    startsAt: existing?.scheduled || existing?.status === 'scheduled' ? localDate(existing.startsAt) : '',
    expiration: existing?.endsAt ? 'expire' : 'permanent',
    endsAt: localDate(existing?.endsAt),
    blocks: (existing?.blocks || []).map((b) => b.type === 'poll'
      ? { ...b, options: b.options.map((o) => o.label) }
      : structuredClone(b)),
    revision: existing?.revision,
  };
  if (state.format === undefined) state.format = state.blocks?.length ? 'media' : 'message';
  state.formatting ||= state.body ? [{ text: state.body }] : [];
  state.dismissible ??= true;
  state.bannerPlacement ??= 'all';
  const attached = new Set((existing?.blocks || []).map((b) => b.mediaId).filter(Boolean));
  let dirty = Boolean(restored);
  let saving = false;
  let uploading = 0;
  let fallbackAccepted = false;

  const field = (label, key, value, { area = false, max = 500, type = 'text', placeholder = '', rows = 3 } = {}) =>
    `<label class="field"><span>${label}</span>${area
      ? `<textarea data-field="${key}" rows="${rows}" maxlength="${max}" placeholder="${esc(placeholder)}">${esc(value || '')}</textarea>`
      : `<input type="${type}" data-field="${key}" maxlength="${max}" value="${esc(value || '')}" placeholder="${esc(placeholder)}">`}</label>`;
  const check = (name, label, checked, hint = '') =>
    `<label class="community-check"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}><span>${label}${hint ? `<small>${hint}</small>` : ''}</span></label>`;

  const timingOptions = [
    ...(!isDraft ? [['keep', existing.status === 'unpublished' ? 'Keep unpublished' : 'Keep current publication time']] : []),
    ['now', publisher ? 'Publish immediately' : 'Publish when approved'],
    ['schedule', 'Schedule for a future date and time'],
  ];
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time';

  const warn = (event) => {
    if (dirty || uploading) {
      event.preventDefault();
      event.returnValue = '';
    }
  };
  window.addEventListener('beforeunload', warn);
  ctx.cleanup(() => window.removeEventListener('beforeunload', warn));

  const heading = `
    <a class="community-back" href="${existing ? adminAnnouncementLink('view', existing.id) : adminAnnouncementLink()}">← ${existing ? 'Back to announcement' : 'Manage announcements'}</a>
    <div class="page-heading-row"><div><div class="eyebrow">Learnium team</div><h1>${existing ? 'Edit announcement' : 'New announcement'}</h1>
      <p class="page-lede">${publisher ? 'Choose a format and share news with learners.' : 'Prepare a draft and submit it to the owner or an administrator for approval.'}</p></div></div>
    ${formatsAvailable ? '' : '<div class="community-notice" role="status">Short notes, optional titles, and closable banner settings will be available after the Learnium service is updated.</div>'}`;

  if (!state.format) {
    content.innerHTML = `${heading}
      <section class="announcement-panel"><h2>Choose an announcement format</h2>
        <div class="announcement-formats">${FORMATS.map((f) => `<button type="button" class="announcement-format" data-format="${f.id}"><strong>${esc(f.label)}</strong><span>${esc(f.description)}</span></button>`).join('')}</div>
      </section>`;
    content.querySelectorAll('[data-format]').forEach((button) => {
      button.onclick = () => {
        state.format = button.dataset.format;
        if (state.format === 'note') state.banner = true;
        drawComposer();
        content.querySelector('[data-note-editor], [data-composer] [name=title]')?.focus();
      };
    });
    return;
  }
  drawComposer();

  function drawComposer() {
    const format = formatsAvailable ? state.format : 'media';
    const note = format === 'note';
    const rich = format === 'media';
    const titleRequired = !formatsAvailable || format === 'message';
    const current = FORMATS.find((f) => f.id === format);
    content.innerHTML = `${heading}
      ${restored ? '<div class="community-notice" role="status">Your unsaved announcement was restored. Select any file you had not uploaded again.</div>' : ''}
      ${existing?.reviewNote ? `<div class="community-notice"><strong>Review note:</strong> ${esc(existing.reviewNote)}</div>` : ''}
      <form class="community-form announcement-composer" data-composer data-composer-format="${format}" novalidate>
        <section class="announcement-panel community-form">
          ${formatsAvailable ? `<label class="field"><span>Format</span><select data-format-select>${options(FORMATS.map((f) => [f.id, f.label]), format)}</select><small>${esc(current.description)}</small></label>` : ''}
          ${note ? `<div class="field"><span id="note-label">Short note *</span>
            <div class="announcement-note-editor">
              ${FORMAT_TOOLBAR}
              <div class="announcement-note announcement-note-input" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="note-label" data-note-editor data-rich-editor="note" data-placeholder="Write a short reminder or greeting…">${noteHtml({ formatting: state.formatting })}</div>
            </div>
            <small data-note-count></small></div>`
          : `<label class="field"><span>Title ${titleRequired ? '*' : '(optional)'}</span><input name="title" ${titleRequired ? 'required' : ''} maxlength="120" value="${esc(state.title)}" placeholder="What would you like to announce?"></label>
          ${richField(format === 'message' ? 'Message' : 'Message (optional)', 'body', state.body, state.formatting, { placeholder: 'Write your announcement…', required: format === 'message' })}`}
        </section>
        ${rich ? `<section class="announcement-panel community-form">
          <div><h2>Content</h2><p class="small-muted">Add only the elements you need, up to 12.</p></div>
          <div class="community-form" data-blocks></div>
          <div class="announcement-add" role="group" aria-label="Add content">${Object.entries(BLOCKS).map(([type, label]) =>
            `<button type="button" class="button button-secondary button-small" data-add="${type}">＋ ${label}</button>`).join('')}</div>
          <p class="small-muted">${storage.ownerDrive
            ? 'Images, videos, and attachments are stored in the owner’s Google Drive.'
            : 'The owner’s Google Drive is currently unavailable for new files. Uploads can be stored in your own Google Drive.'}
            Images: up to 5 MB. Videos: vertical or landscape, about 60 seconds, up to 15 MB. PDFs and other attachments: up to 15 MB.</p>
          ${user.role === 'owner' && !storage.ownerDrive && storage.ownerDriveEnabled ? '<div><button type="button" class="button button-secondary button-small" data-connect-owner>Connect owner’s Google Drive</button></div>' : ''}
        </section>` : ''}
        <section class="announcement-panel community-form">
          <h2>Publishing settings</h2>
          <div class="community-form-grid">
            <label class="field"><span>Type</span><select name="kind">${options(KINDS, state.kind)}</select></label>
            <label class="field"><span>Audience</span><select name="audience">${options([['all', 'Everyone'], ['signed-in', 'Signed-in users'], ['signed-out', 'Guests']], state.audience)}</select></label>
            <label class="field"><span>Publication</span><select name="timing">${options(timingOptions, state.timing)}</select></label>
            <label class="field"><span>Duration</span><select name="expiration">${options([['permanent', 'Permanent until manually removed'], ['expire', 'Remove automatically on a date']], state.expiration)}</select></label>
            <label class="field" data-start><span>Publication date and time</span><input type="datetime-local" name="startsAt" value="${esc(state.startsAt)}"><small>Time zone: ${esc(timezone)}</small></label>
            <label class="field" data-end><span>Expiration date and time</span><input type="datetime-local" name="endsAt" value="${esc(state.endsAt)}"><small>Time zone: ${esc(timezone)}</small></label>
          </div>
          ${check('pinned', 'Pin to the top of Announcements', state.pinned)}
          ${note ? `<p class="small-muted">Short notes are shown as a banner${placementsAvailable ? '' : ' across Learnium'} and in the Announcements list.</p>` : check('banner', placementsAvailable ? 'Also show as a banner' : 'Also show as a banner across Learnium', state.banner)}
          ${formatsAvailable ? `<div class="community-form" data-dismissible>${placementsAvailable ? `<label class="field"><span>Where to show the banner</span><select name="bannerPlacement">${options([['all', 'Show across all pages'], ['home', 'Show only on the home page']], state.bannerPlacement)}</select><small>The home page includes Dashboard and My challenges.</small></label>`
            : '<p class="small-muted">Choosing where to show the banner will be available after the Learnium service is updated.</p>'}${check('dismissible', 'Allow learners to close the banner', state.dismissible, 'Turn this off to keep the banner visible until it expires or you remove it.')}</div>` : ''}
          ${note ? '' : check('commentsEnabled', 'Allow comments', state.commentsEnabled)}
        </section>
        <div class="form-error" data-error role="alert"></div>
        <div class="community-actions announcement-composer-actions">
          <button type="button" class="button button-secondary" data-preview>Preview</button>
          <span class="announcement-spacer"></span>
          ${isDraft
            ? `<button type="button" class="button button-secondary" data-save="draft">Save draft</button>
               ${publisher ? '<button type="button" class="button button-primary" data-save="release">Publish now</button>'
                 : '<button type="button" class="button button-primary" data-save="submit">Submit for approval</button>'}`
            : `<button type="button" class="button ${existing.status === 'unpublished' ? 'button-secondary' : 'button-primary'}" data-save="save">Save changes</button>
               ${existing.status === 'unpublished' ? '<button type="button" class="button button-primary" data-save="release">Publish now</button>' : ''}`}
        </div>
      </form>`;

    const form = content.querySelector('[data-composer]');
    const blocksRoot = form.querySelector('[data-blocks]') || document.createElement('div');
    const errorBox = form.querySelector('[data-error]');
    const showError = (error) => {
      if (!alive()) return;
      errorBox.textContent = error?.message || String(error);
      errorBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };

    function syncSettings() {
      form.querySelector('[data-start]').hidden = state.timing !== 'schedule';
      form.querySelector('[data-end]').hidden = state.expiration !== 'expire';
      const dismissible = form.querySelector('[data-dismissible]');
      if (dismissible) dismissible.hidden = !note && !state.banner;
      const release = form.querySelector('[data-save="release"]');
      if (release) release.textContent = state.timing === 'schedule' ? 'Schedule announcement' : 'Publish now';
    }

    const formatSelect = form.querySelector('[data-format-select]');
    if (formatSelect) formatSelect.onchange = () => {
      if (saving || uploading) {
        formatSelect.value = format;
        showToast('Wait for the current upload to finish.', 'error');
        return;
      }
      const next = formatSelect.value;
      syncEditors();
      if (next === 'note') state.formatting = noteText(state.formatting) === state.body ? state.formatting : state.body ? [{ text: state.body }] : [];
      if (note) state.body = noteText(state.formatting);
      if (note && next !== 'note' && !existing) state.banner = false;
      state.format = next;
      dirty = true;
      drawComposer();
      content.querySelector('[data-format-select]')?.focus();
    };

    function syncEditors() {
      for (const editor of form.querySelectorAll('[data-rich-editor]')) applyEditor(editor);
    }

    function applyEditor(editor) {
      const runs = readNote(editor);
      const text = noteText(runs);
      const key = editor.dataset.richEditor;
      if (key === 'note' || key === 'body') {
        state.formatting = runs;
        state.body = text;
        const count = form.querySelector('[data-note-count]');
        if (count) {
          count.textContent = `${text.length} of ${NOTE_LIMIT} characters`;
          count.classList.toggle('form-error', text.length > NOTE_LIMIT);
        }
        return;
      }
      const blockNode = editor.closest('[data-editor-block]');
      const block = state.blocks.find((item) => item.id === blockNode?.dataset.editorBlock);
      if (!block) return;
      if (key === 'text') {
        block.text = text;
        block.formatting = runs;
      } else if (key === 'caption') {
        block.caption = text;
        block.captionFormatting = runs;
      } else if (key === 'description') {
        block.description = text;
        block.descriptionFormatting = runs;
      } else if (key.startsWith('answer-')) {
        const entry = block.entries[Number(key.slice(7))];
        if (entry) {
          entry.answer = text;
          entry.formatting = runs;
        }
      }
    }

    function bindEditor(editor) {
      const root = editor.closest('.announcement-note-editor');
      const styles = [...root.querySelectorAll('[data-style]')];
      const syncStyles = () => {
        const selection = getSelection();
        if (!selection?.rangeCount || !editor.contains(selection.anchorNode)) return;
        for (const b of styles) {
          if (b.dataset.style !== 'removeFormat') b.setAttribute('aria-pressed', String(document.queryCommandState(b.dataset.style)));
        }
      };
      for (const b of styles) {
        b.onmousedown = (event) => event.preventDefault();
        b.onclick = () => {
          editor.focus();
          document.execCommand('styleWithCSS', false, false);
          document.execCommand(b.dataset.style, false, null);
          dirty = true;
          applyEditor(editor);
          syncStyles();
        };
      }
      editor.addEventListener('input', () => { dirty = true; applyEditor(editor); syncStyles(); });
      editor.addEventListener('keyup', syncStyles);
      editor.addEventListener('mouseup', syncStyles);
      editor.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.isComposing) {
          event.preventDefault();
          if (editor.closest('.is-single')) return;
          document.execCommand('insertLineBreak');
        }
      });
      editor.addEventListener('paste', (event) => {
        event.preventDefault();
        document.execCommand('insertText', false, event.clipboardData?.getData('text/plain') || '');
      });
      editor.addEventListener('drop', (event) => event.preventDefault());
      applyEditor(editor);
    }

    form.querySelectorAll('[data-rich-editor="note"], [data-rich-editor="body"]').forEach(bindEditor);

    function blockEditor(b, index) {
      let inner = '';
      if (b.type === 'text') inner = richField('Text', 'text', b.text, b.formatting, { placeholder: 'Write the text…' });
      if (b.type === 'callout') inner = richField('Important note', 'text', b.text, b.formatting, { placeholder: 'Write the important note…' });
      if (['image', 'video', 'file'].includes(b.type)) {
        inner = `<label class="field"><span>${b.media ? 'Replace file' : `Choose ${b.type === 'file' ? 'attachment' : b.type}`}</span>
          <input type="file" data-upload accept="${ACCEPT[b.type]}"></label>
          <div data-upload-status role="status">${b.media ? `<p class="small-muted">${esc(b.media.name)} · ${esc(size(b.media.size))}${b.media.duration ? ` · ${Math.round(b.media.duration)} seconds` : ''}${b.media.storage ? ` · ${b.media.storage === 'owner' ? 'Owner’s Google Drive' : 'Publisher’s Google Drive'}` : ''}</p>` : ''}</div>
          ${richField(b.type === 'file' ? 'Description (optional)' : 'Caption (optional)', 'caption', b.caption, b.captionFormatting, { rows: 'single', placeholder: b.type === 'file' ? 'Describe the file…' : 'Add a caption…' })}`;
      }
      if (b.type === 'link') {
        inner = field('Web address', 'url', b.url, { type: 'url', max: 2000, placeholder: 'https://' })
          + field('Link title (optional)', 'label', b.label, { max: 160 })
          + richField('Description (optional)', 'description', b.description, b.descriptionFormatting, { rows: 'single', placeholder: 'Describe the link…' });
      }
      if (b.type === 'poll') {
        inner = field('Poll question', 'question', b.question, { max: 300 })
          + b.options.map((o, i) => `<div class="announcement-inline"><label class="field"><span>Option ${i + 1}</span><input data-option="${i}" maxlength="120" value="${esc(o)}"></label>
            ${b.options.length > 2 ? `<button type="button" class="button button-quiet button-small" data-remove-option="${i}" aria-label="Remove option ${i + 1}">Remove</button>` : ''}</div>`).join('')
          + (b.options.length < 8 ? '<div><button type="button" class="button button-secondary button-small" data-add-option>＋ Add option</button></div>' : '')
          + `<label class="community-check"><input type="checkbox" data-toggle="closed" ${b.closed ? 'checked' : ''}><span>Close this poll</span></label>`;
      }
      if (b.type === 'qa') {
        inner = field('Heading', 'prompt', b.prompt, { max: 300 })
          + b.entries.map((e, i) => `<div class="announcement-subblock community-form">
            <label class="field"><span>Question ${i + 1}</span><input data-entry="${i}" data-entry-field="question" maxlength="500" value="${esc(e.question)}"></label>
            ${richField('Answer', `answer-${i}`, e.answer, e.formatting, { placeholder: 'Write the answer…' })}
            <div><button type="button" class="button button-quiet button-small" data-remove-entry="${i}">Remove question</button></div></div>`).join('')
          + (b.entries.length < 10 ? '<div><button type="button" class="button button-secondary button-small" data-add-entry>＋ Add prepared question and answer</button></div>' : '')
          + `<label class="community-check"><input type="checkbox" data-toggle="allowQuestions" ${b.allowQuestions ? 'checked' : ''}><span>Allow learners to ask questions</span></label>`;
      }
      return `<fieldset class="community-fieldset announcement-editor-block" data-editor-block="${esc(b.id)}">
        <legend>${esc(BLOCKS[b.type])}</legend>
        <div class="community-actions announcement-block-tools">
          <button type="button" class="button button-quiet button-small" data-move="-1" ${index === 0 ? 'disabled' : ''} aria-label="Move ${esc(BLOCKS[b.type])} up">↑ Up</button>
          <button type="button" class="button button-quiet button-small" data-move="1" ${index === state.blocks.length - 1 ? 'disabled' : ''} aria-label="Move ${esc(BLOCKS[b.type])} down">↓ Down</button>
          <span class="announcement-spacer"></span>
          <button type="button" class="button button-quiet button-small community-danger" data-remove-block>Remove</button>
        </div>${inner}</fieldset>`;
    }

    async function connectDrive() {
      try {
        syncEditors();
        sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ savedAt: Date.now(), accountId, hash: location.hash, state }));
      } catch {
        throw new Error('Your browser could not save this draft. Allow browser storage and try again.');
      }
      const { getConnection, beginConnection } = await import('../sync/auth.js');
      const connection = await getConnection();
      const wasDirty = dirty;
      dirty = false;
      try { await beginConnection(connection ? { publishing: true } : { publishScope: true }); }
      catch (error) { dirty = wasDirty; throw error; }
    }

    async function discard(b) {
      if (b.mediaId && !attached.has(b.mediaId)) {
        await post(`${BASE}/media/${enc(b.mediaId)}`).catch(() => {});
      }
    }

    function confirmFallback(reason) {
      if (fallbackAccepted) return Promise.resolve(true);
      return new Promise((resolve) => {
        const managed = Boolean(currentAccountSession());
        const body = openDialog({
          title: 'Use your Google Drive',
          body: `<p class="dialog-copy">${esc(reason || 'The owner’s Google Drive is unavailable for this upload.')} Learnium can store the file in a Learnium Announcements folder in your Google Drive.</p>
            <p class="dialog-copy small-muted">${managed
              ? 'The file is shared publicly when the announcement is published.'
              : 'This file will be readable by anyone with its Google Drive link, including while the announcement is a draft.'}</p>
            <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="button" class="button button-primary" data-use>Use my Google Drive</button></div>`,
        });
        let settled = false;
        const finish = (value) => {
          if (settled) return;
          settled = true;
          observer.disconnect();
          resolve(value);
        };
        const observer = new MutationObserver(() => { if (!body.isConnected) finish(false); });
        observer.observe(document.getElementById('modal-root'), { childList: true, subtree: true });
        body.querySelector('[data-cancel]').onclick = () => { finish(false); body.closest('.dialog-backdrop')?.remove(); };
        body.querySelector('[data-use]').onclick = () => {
          fallbackAccepted = true;
          finish(true);
          body.closest('.dialog-backdrop')?.remove();
        };
      });
    }

    async function upload(b, file, input) {
      const node = input.closest('[data-editor-block]');
      const status = node.querySelector('[data-upload-status]');
      if (uploading) {
        input.value = '';
        showToast('Wait for the current upload to finish.', 'error');
        return;
      }
      uploading += 1;
      dirty = true;
      input.disabled = true;
      setBusy();
      let fallbackId = null;
      let drive = null;
      try {
        if (!file.size) throw new Error('The selected file is empty.');
        if (b.type !== 'file' && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name))) {
          throw new Error('This is a PDF. Add it with the Downloadable file element.');
        }
        if (file.size > LIMITS[b.type] * 1024 * 1024) throw new Error(`This file is ${size(file.size)}. The limit is ${LIMITS[b.type]} MB.`);
        await assertAccount(accountId);
        status.innerHTML = '<p class="small-muted">Uploading to Google Drive…</p>';
        const hints = b.type === 'video' ? await videoMetadata(file) : {};
        if (hints.duration > 61) throw new Error('Videos must be about 60 seconds or shorter.');
        const params = new URLSearchParams({ type: b.type, name: file.name });
        if (hints.duration) params.set('duration', String(hints.duration));
        if (hints.orientation) params.set('orientation', hints.orientation);
        let result;
        try {
          let bytes;
          try { bytes = new Uint8Array(await file.arrayBuffer()); }
          catch { throw new Error('Your browser could not read this file. Choose it again.'); }
          result = await api(`${BASE}/media?${params}`, { method: 'POST', body: bytes, binary: true });
        } catch (error) {
          if (error.code !== 'owner_drive_unavailable') throw error;
          if (!await confirmFallback(error.message)) throw new Error('Upload cancelled.');
          drive = await import('../community/drive.js');
          if (!await drive.hasPublishingPermission()) {
            throw Object.assign(new Error('Connect Google Drive and allow publishing to upload this file.'), { code: 'connect_drive' });
          }
          await assertAccount(accountId);
          const managed = Boolean(currentAccountSession());
          fallbackId = await drive.uploadAnnouncementFile(file, accountId, { public: !managed, mimeType: b.type === 'file' && /\.pdf$/i.test(file.name) ? 'application/pdf' : undefined });
          result = await post(`${BASE}/media?${params}`, { fileId: fallbackId, ...hints });
          fallbackId = null;
        }
        await assertAccount(accountId);
        const previous = { mediaId: b.mediaId };
        b.mediaId = result.media.id;
        b.media = result.media;
        await discard(previous);
        if (alive()) drawBlocks();
      } catch (error) {
        if (fallbackId && drive && error.status && error.status >= 400 && error.status < 500 && error.code !== 'file_in_use') {
          await drive.discardAnnouncementFile(fallbackId, accountId).catch(() => {});
        }
        if (alive() && status.isConnected) {
          status.innerHTML = `<div class="form-error" role="alert">${esc(error.message)}</div>
            ${b.media ? `<p class="small-muted">Current file: ${esc(b.media.name)}</p>` : ''}
            ${error.code === 'connect_drive' ? '<button type="button" class="button button-secondary button-small" data-connect>Connect Google Drive</button>' : ''}`;
          status.querySelector('[data-connect]')?.addEventListener('click', () => connectDrive().catch(showError));
        }
      } finally {
        uploading -= 1;
        if (input.isConnected) {
          input.disabled = false;
          input.value = '';
        }
        if (alive()) setBusy();
      }
    }

    function setBusy() {
      form.querySelectorAll('[data-save]').forEach((button) => { button.disabled = saving || uploading > 0; });
      form.querySelectorAll('[data-add]').forEach((button) => { button.disabled = saving || uploading > 0 || state.blocks.length >= 12; });
      form.querySelectorAll('[data-upload]').forEach((input) => { input.disabled = saving || uploading > 0; });
      if (formatSelect) formatSelect.disabled = saving || uploading > 0;
    }

    function drawBlocks() {
      syncEditors();
      blocksRoot.innerHTML = state.blocks.map(blockEditor).join('');
      blocksRoot.querySelectorAll('[data-editor-block]').forEach((node) => {
        const b = state.blocks.find((item) => item.id === node.dataset.editorBlock);
        node.querySelectorAll('[data-rich-editor]').forEach(bindEditor);
        node.addEventListener('input', (event) => {
          const t = event.target;
          if (t.dataset.field) b[t.dataset.field] = t.value;
          if (t.dataset.option !== undefined) b.options[Number(t.dataset.option)] = t.value;
          if (t.dataset.entry !== undefined) b.entries[Number(t.dataset.entry)][t.dataset.entryField] = t.value;
          dirty = true;
        });
        node.querySelectorAll('[data-toggle]').forEach((t) => {
          t.onchange = () => { b[t.dataset.toggle] = t.checked; dirty = true; };
        });
        node.querySelector('[data-upload]')?.addEventListener('change', (event) => {
          const file = event.target.files?.[0];
          if (file) void upload(b, file, event.target);
        });
        node.addEventListener('click', (event) => {
          const button = event.target.closest('button');
          if (!button) return;
          if (uploading) {
            showToast('Wait for the current upload to finish.', 'error');
            return;
          }
          const index = state.blocks.indexOf(b);
          if (button.dataset.move) {
            const next = index + Number(button.dataset.move);
            if (next < 0 || next >= state.blocks.length) return;
            [state.blocks[index], state.blocks[next]] = [state.blocks[next], state.blocks[index]];
          } else if (button.hasAttribute('data-remove-block')) {
            state.blocks.splice(index, 1);
            void discard(b);
          } else if (button.hasAttribute('data-add-option')) b.options.push('');
          else if (button.dataset.removeOption !== undefined) b.options.splice(Number(button.dataset.removeOption), 1);
          else if (button.hasAttribute('data-add-entry')) b.entries.push({ question: '', answer: '' });
          else if (button.dataset.removeEntry !== undefined) b.entries.splice(Number(button.dataset.removeEntry), 1);
          else return;
          dirty = true;
          drawBlocks();
        });
      });
      setBusy();
    }

    form.addEventListener('input', (event) => {
      const t = event.target;
      if (t.closest('[data-editor-block]') || !t.name || !Object.hasOwn(state, t.name)) return;
      state[t.name] = t.type === 'checkbox' ? t.checked : t.value;
      dirty = true;
      syncSettings();
    });
    form.addEventListener('change', (event) => {
      const t = event.target;
      if (t.closest('[data-editor-block]') || !t.name || !Object.hasOwn(state, t.name)) return;
      state[t.name] = t.type === 'checkbox' ? t.checked : t.value;
      syncSettings();
    });
    form.addEventListener('submit', (event) => event.preventDefault());
    form.querySelectorAll('[data-add]').forEach((button) => {
      button.onclick = () => {
        if (state.blocks.length >= 12) return;
        if (uploading) {
          showToast('Wait for the current upload to finish.', 'error');
          return;
        }
        const b = newBlock(button.dataset.add);
        state.blocks.push(b);
        dirty = true;
        drawBlocks();
        const node = blocksRoot.lastElementChild;
        node?.querySelector('input, textarea, [data-rich-editor]')?.focus();
      };
    });
    form.querySelector('[data-connect-owner]')?.addEventListener('click', () => connectDrive().catch(showError));

    form.querySelector('[data-preview]').onclick = () => {
      syncEditors();
      const blocks = rich ? state.blocks.map((b) => b.type === 'poll'
        ? { ...b, options: b.options.map((label, i) => ({ id: String(i), label, votes: 0 })), totalVotes: 0 }
        : b.type === 'link' ? { ...b, url: normalizeLink(b.url) } : b) : [];
      const title = state.title.trim() || (titleRequired ? 'Untitled announcement' : '');
      const body = openDialog({
        title: 'Announcement preview', wide: true,
        body: `<div class="community-page announcements-page announcement-preview">${note
          ? `<article class="announcement-card announcement-note-card is-${esc(state.kind)}"><div class="announcement-note">${noteHtml({ formatting: state.formatting, body: 'Write your short note to preview it.' })}</div></article>`
          : `${title ? `<h1>${esc(title)}</h1>` : ''}
          ${state.body ? `<div class="community-text">${formattedHtml(state.formatting, state.body)}</div>` : ''}
          ${blocks.map((b) => blockHtml(b, { preview: true })).join('')}`}</div>`,
      });
      media.mount(body, blocks.map((b) => b.media));
    };

    form.querySelectorAll('[data-save]').forEach((button) => {
      button.onclick = async () => {
        if (saving || uploading) return;
        errorBox.textContent = '';
        try {
          syncEditors();
          const blocks = rich ? state.blocks : [];
          if (note) {
            const editor = form.querySelector('[data-note-editor]');
            if (!state.body) { editor.focus(); throw new Error('Write the short note.'); }
            if (state.body.length > NOTE_LIMIT) { editor.focus(); throw new Error(`Short notes must be ${NOTE_LIMIT} characters or fewer.`); }
          } else {
            if (titleRequired && !state.title.trim()) {
              form.elements.title.focus();
              throw new Error('Enter a title.');
            }
            if (!rich && !state.body.trim()) {
              form.querySelector('[data-rich-editor="body"]')?.focus();
              throw new Error('Write the message.');
            }
            if (state.body.length > 5000) {
              form.querySelector('[data-rich-editor="body"]')?.focus();
              throw new Error('The message must be 5000 characters or fewer.');
            }
            if (rich && !state.body.trim() && !blocks.length) throw new Error('Add a message or at least one content element.');
          }
          for (const b of blocks) {
            const problem = blockProblem(b);
            if (problem) {
              [...blocksRoot.children].find((n) => n.dataset.editorBlock === b.id)?.querySelector('input, textarea, [data-rich-editor]')?.focus();
              throw new Error(problem);
            }
          }
          let action = button.dataset.save;
          if (action === 'release') action = state.timing === 'schedule' ? 'schedule' : 'publish';
          if (action === 'save') {
            if (state.timing === 'schedule') action = 'schedule';
            else if (state.timing === 'now') action = 'publish';
          }
          const startsAt = state.timing === 'schedule' ? isoDate(state.startsAt, existing?.startsAt) : null;
          if (state.timing === 'schedule' && !startsAt) throw new Error('Choose a publication date and time.');
          const endsAt = state.expiration === 'expire' ? isoDate(state.endsAt, existing?.endsAt) : null;
          if (state.expiration === 'expire' && !endsAt) throw new Error('Choose an expiration date and time.');
          const payload = {
            title: note ? '' : state.title, body: state.body, kind: state.kind, audience: state.audience,
            banner: note || state.banner, pinned: state.pinned, commentsEnabled: note ? false : state.commentsEnabled,
            blocks: blocks.map(serializeBlock), action, startsAt, endsAt,
            ...(formatsAvailable ? { format, dismissible: state.dismissible, formatting: state.formatting, ...(placementsAvailable ? { bannerPlacement: state.bannerPlacement } : {}) } : {}),
            ...(existing ? { revision: state.revision } : {}),
          };
          saving = true;
          setBusy();
          await assertAccount(accountId);
          const result = await post(existing ? `${BASE}/${enc(existing.id)}/edit` : BASE, payload);
          dirty = false;
          window.dispatchEvent(new Event('learnium-announcements-changed'));
          const status = result.announcement.status;
          showToast(status === 'pending' ? 'Announcement submitted for approval.'
            : status === 'draft' ? 'Draft saved.'
              : status === 'scheduled' ? 'Announcement scheduled.'
                : existing ? 'Announcement updated.' : 'Announcement published.');
          if (alive()) location.hash = adminAnnouncementLink('view', result.announcement.id);
        } catch (error) {
          showError(error);
        } finally {
          saving = false;
          if (alive()) setBusy();
        }
      };
    });

    drawBlocks();
    syncSettings();
  }
}
