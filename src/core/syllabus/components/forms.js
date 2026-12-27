import { cleanHtml, esc, TYPES } from '../utils/index.js';
import { bindCommonForm, commonFormMarkup, drawingPayload, readCommonForm } from './common-forms.js';
import { closeDialog, openDialog, showToast } from './ui.js';
import { blobToDataUrl, compressImage, isImageFile } from '../features/images.js';

function field(label, name, value = '', required = false, placeholder = '') {
  return `<label class="field"><span>${esc(label)}${required ? ' *' : ''}</span><input name="${name}" value="${esc(value)}" ${required ? 'required' : ''} placeholder="${esc(placeholder)}"></label>`;
}
function area(label, name, value = '', required = false, rows = 5) {
  return `<label class="field"><span>${esc(label)}${required ? ' *' : ''}</span><textarea name="${name}" rows="${rows}" ${required ? 'required' : ''}>${esc(value)}</textarea></label>`;
}
const text = (form, name) => String(new FormData(form).get(name) || '').trim();
function questionMarkup(q = {}, index = 0, open = false) {
  const kind = q.kind || 'mcq';
  const options = q.options || ['', '', '', ''];
  return `<article class="builder-card ${open ? 'is-open' : ''}" data-question>
    <div class="builder-card-head"><button type="button" class="builder-toggle" data-toggle-card>${index + 1}. ${esc(q.prompt || 'Question')}</button><div>
      <button class="icon-button" type="button" data-duplicate-row aria-label="Duplicate question">⧉</button>
      <button class="icon-button" type="button" data-move-row="up" aria-label="Move question up">↑</button>
      <button class="icon-button" type="button" data-move-row="down" aria-label="Move question down">↓</button>
      <button class="icon-button" type="button" data-remove-row aria-label="Remove question">×</button>
    </div></div>
    <div class="builder-card-body" ${open ? '' : 'hidden'}>
      <label class="field"><span>Question type</span><select data-kind><option value="mcq" ${kind === 'mcq' ? 'selected' : ''}>Multiple choice</option><option value="truefalse" ${kind === 'truefalse' ? 'selected' : ''}>True / False</option><option value="typed" ${kind === 'typed' ? 'selected' : ''}>Typed answer</option></select></label>
      <label class="field"><span>Prompt *</span><textarea data-prompt rows="2" required>${esc(q.prompt || '')}</textarea></label>
      <div class="question-options" ${kind === 'mcq' ? '' : 'hidden'}>${[0, 1, 2, 3].map((i) => `<label class="field"><span>Choice ${String.fromCharCode(65 + i)}</span><input data-option value="${esc(options[i] || '')}"></label>`).join('')}</div>
      <label class="field"><span>Correct answer *</span>${kind === 'truefalse' ? `<select data-answer><option value="true" ${String(q.answer) === 'true' ? 'selected' : ''}>True</option><option value="false" ${String(q.answer) === 'false' ? 'selected' : ''}>False</option></select>` : `<input data-answer value="${esc(q.answer || '')}" placeholder="${kind === 'mcq' ? 'Enter the correct choice exactly' : 'Expected answer'}" required>`}</label>
      <div data-typed-fields ${kind === 'typed' ? '' : 'hidden'}>
        <label class="field"><span>Accepted alternatives (comma separated)</span><input data-accepted value="${esc((q.accepted || []).join(', '))}"></label>
        <label class="checkbox-field"><input data-case type="checkbox" ${q.caseSensitive ? 'checked' : ''}><span>Case-sensitive typed answer</span></label>
      </div>
      <label class="field"><span>Explanation shown after answer</span><textarea data-explanation rows="2">${esc(q.explanation || '')}</textarea></label>
    </div>
  </article>`;
}
function cardMarkup(card = {}, index = 0, open = false) {
  return `<article class="builder-card ${open ? 'is-open' : ''}" data-card>
    <div class="builder-card-head"><button type="button" class="builder-toggle" data-toggle-card>${index + 1}. ${esc(card.prompt || 'Flashcard')}</button><div>
      <button class="icon-button" type="button" data-duplicate-row aria-label="Duplicate card">⧉</button>
      <button class="icon-button" type="button" data-move-row="up" aria-label="Move card up">↑</button>
      <button class="icon-button" type="button" data-move-row="down" aria-label="Move card down">↓</button>
      <button class="icon-button" type="button" data-remove-row aria-label="Remove card">×</button>
    </div></div>
    <div class="builder-card-body" ${open ? '' : 'hidden'}>${area('Prompt', 'prompt', card.prompt || '', true, 2)}${area('Answer', 'answer', card.answer || '', true, 3)}${area('Explanation (optional)', 'explanation', card.explanation || '', false, 2)}</div>
  </article>`;
}
function bindEditor(body) {
  body.querySelectorAll('[data-command]').forEach((btn) =>
    btn.addEventListener('click', () => {
      document.execCommand(btn.dataset.command, false, btn.dataset.value || null);
      body.querySelector('[contenteditable]')?.focus();
    }),
  );
  body.querySelector('[data-insert-link]')?.addEventListener('click', () => {
    const href = window.prompt('Paste a web link (https://...) or email link (mailto:...)');
    if (!href) return;
    document.execCommand('createLink', false, href);
    body.querySelector('[contenteditable]')?.focus();
  });
  const imageInput = body.querySelector('[data-editor-image]');
  let savedRange = null;
  body.querySelector('[data-insert-image]')?.addEventListener('click', () => {
    const selection = window.getSelection();
    savedRange = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    imageInput?.click();
  });
  const insertImageFile = async (file) => {
    if (!isImageFile(file)) {
      showToast('Choose a PNG, JPEG, GIF, or WebP image up to 12 MB.', 'error');
      return;
    }
    try {
      const compressed = await compressImage(file);
      const dataUrl = await blobToDataUrl(compressed.blob);
      const editor = body.querySelector('[contenteditable]');
      if (!editor) return;
      editor.focus();
      const selection = window.getSelection();
      if (savedRange && selection) {
        selection.removeAllRanges();
        selection.addRange(savedRange);
      }
      const figure = document.createElement('figure');
      const image = document.createElement('img');
      image.src = dataUrl;
      image.alt = window.prompt('Image caption', compressed.fileName) || compressed.fileName;
      image.dataset.size = body.querySelector('[data-image-size]')?.value || 'medium';
      image.dataset.align = body.querySelector('[data-image-align]')?.value || 'center';
      const caption = document.createElement('figcaption');
      caption.textContent = image.alt;
      figure.append(image, caption);
      const active = window.getSelection();
      try {
        if (active?.rangeCount && editor.contains(active.anchorNode)) {
          active.getRangeAt(0).insertNode(figure);
        } else {
          editor.append(figure);
        }
      } catch {
        editor.append(figure);
      }
      savedRange = null;
    } catch (error) {
      showToast(error.message || 'Could not add this image.', 'error');
    }
    if (imageInput) imageInput.value = '';
  };
  imageInput?.addEventListener('change', () => {
    const file = imageInput.files?.[0];
    if (file) insertImageFile(file);
  });
  const editor = body.querySelector('[contenteditable]');
  editor?.addEventListener('paste', (event) => {
    const file = [...(event.clipboardData?.files || [])].find((item) => item.type.startsWith('image/'));
    if (!file) return;
    event.preventDefault();
    insertImageFile(file);
  });
  editor?.addEventListener('dragover', (event) => event.preventDefault());
  editor?.addEventListener('drop', (event) => {
    const file = [...(event.dataTransfer?.files || [])].find((item) => item.type.startsWith('image/'));
    if (!file) return;
    event.preventDefault();
    insertImageFile(file);
  });
  const imagesToAdjust = () => {
    const editor = body.querySelector('[data-rich-editor]');
    const selected = [...(editor?.querySelectorAll('img') || [])].filter((image) => {
      const selection = window.getSelection();
      return selection?.containsNode?.(image, true);
    });
    if (selected.length) return selected;
    const images = [...(editor?.querySelectorAll('img') || [])];
    return images.length ? [images[images.length - 1]] : [];
  };
  body.querySelector('[data-image-size]')?.addEventListener('change', (event) => {
    imagesToAdjust().forEach((image) => {
      image.dataset.size = event.target.value;
    });
  });
  body.querySelector('[data-image-align]')?.addEventListener('change', (event) => {
    imagesToAdjust().forEach((image) => {
      image.dataset.align = event.target.value;
    });
  });
}
export function openEntryForm(type, existing, parentTitle, onSave, extension = null) {
  const e = existing || {};
  let extra = '';
  if (type === 'item')
    extra =
      field('Item title', 'title', e.title, true, 'For example, Parts of Speech') +
      area('Description', 'description', e.description || '', false, 2);
  if (type === 'lesson' || type === 'note') {
    const lessonFields = type === 'lesson'
      ? area('Objectives', 'objectives', e.objectives || '', false, 2) +
        area('Examples', 'examples', e.examples || '', false, 3) +
        area('Resources and links', 'resources', e.resources || '', false, 2) +
        field('Related activities', 'related', e.related || '', false, 'Quiz, flashcard, or exercise titles')
      : '';
    extra =
      field(type === 'lesson' ? 'Lesson title' : 'Note title', 'title', e.title, true) +
      lessonFields +
      `<div class="field full-width"><span>${type === 'lesson' ? 'Lesson content' : 'Note content'} *</span><div class="editor-toolbar"><button type="button" data-command="bold"><b>B</b></button><button type="button" data-command="italic"><i>I</i></button>${type === 'lesson' ? '<button type="button" data-command="formatBlock" data-value="h2">Heading</button><button type="button" data-command="insertUnorderedList">• List</button><button type="button" data-command="insertOrderedList">1. List</button>' : ''}<button type="button" data-insert-link>↗ Link</button><button type="button" data-insert-image>▧ Image</button><span class="small-muted editor-image-option">Size <select data-image-size><option value="small">Small</option><option value="medium" selected>Medium</option><option value="full">Full width</option></select></span><span class="small-muted editor-image-option">Align <select data-image-align><option value="left">Left</option><option value="center" selected>Centre</option><option value="right">Right</option></select></span></div><input type="file" accept="image/png,image/jpeg,image/gif,image/webp" data-editor-image hidden><div class="rich-editor ${type === 'note' ? 'is-quick-note' : ''}" contenteditable="true" data-rich-editor>${cleanHtml(e.content || '<p></p>')}</div><small>Paste, drop, or choose images. New images are compressed and stored as attachments. Existing embedded images stay visible.</small></div>${type === 'note' && e.id ? '<p class="small-muted" data-autosave-status>Notes save automatically while you type.</p>' : ''}`;
  }
  if (type === 'quiz')
    extra =
      field('Quiz title', 'title', e.title, true) +
      area('Instructions (optional)', 'instructions', e.instructions || '', false, 2) +
      `<div class="builder-actions full-width"><strong>Questions</strong><button type="button" class="button button-secondary" data-add-question>＋ Add question</button></div><div class="full-width builder-nav" data-builder-nav></div><div class="full-width" data-question-list>${(e.questions || [{}]).map((question, index) => questionMarkup(question, index, index === 0)).join('')}</div>`;
  if (type === 'flashcards')
    extra =
      field('Deck title', 'title', e.title, true) +
      `<div class="builder-actions full-width"><strong>Cards</strong><button type="button" class="button button-secondary" data-add-card>＋ Add card</button></div><div class="full-width builder-nav" data-builder-nav></div><div class="full-width" data-card-list>${(e.cards || [{}]).map((card, index) => cardMarkup(card, index, index === 0)).join('')}</div>`;
  if (type === 'exercise')
    extra =
      field('Exercise title', 'title', e.title, true) +
      area('Instructions', 'instructions', e.instructions || '', true, 5) +
      area('Reference answer / example (optional)', 'referenceAnswer', e.referenceAnswer || '', false, 4) +
      area('Self-check criteria (one per line)', 'criteria', (e.criteria || []).join('\n'), false, 3) +
      `<label class="checkbox-field"><input name="responseEnabled" type="checkbox" ${e.responseEnabled === false ? '' : 'checked'}><span>Include a private response area during practice</span></label>`;
  if (type === 'material')
    extra =
      field('Reference title', 'title', e.title, true) +
      area('Description', 'description', e.description || '', false, 2) +
      field('Source / citation', 'source', e.source || '', false) +
      `<label class="field"><span>File ${e.id ? '(choose a replacement only if needed)' : '*'}</span><input type="file" data-material-file accept=".txt,.pdf,.docx,.xlsx,.xls,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"></label><small class="small-muted">Supported: TXT, PDF, DOCX, XLSX. Up to 25 MB per file.</small>`;
  extra += commonFormMarkup(type, e);
  if (extension?.html) extra += extension.html(type, e);
  const typeLabel = TYPES.find((item) => item.id === type)?.label || type;
  const body = openDialog({
    title: `${e.id ? 'Edit' : 'Add'} ${typeLabel}`,
    wide: ['quiz', 'flashcards', 'lesson', 'note', 'link', 'task', 'milestone', 'timetable', 'drawing'].includes(type),
    body: `<p class="dialog-copy">Adding inside <strong>${esc(parentTitle)}</strong>.</p><form class="challenge-form entry-form"><div class="form-grid">${extra}</div><div class="form-error" data-error></div><div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="submit" class="button button-primary">${e.id ? 'Save changes' : 'Create'}</button></div></form>`,
  });
  const form = body.querySelector('form');
  body.querySelector('[data-cancel]').addEventListener('click', closeDialog);
  bindEditor(body);
  bindCommonForm(body, type);
  if (type === 'drawing') body.dataset.existingDrawing = drawingPayload(e);
  extension?.mount?.(body, type, e);
  const refreshBuilder = () => {
    const rows = [...body.querySelectorAll('[data-question], [data-card]')];
    rows.forEach((row, index) => {
      const toggle = row.querySelector('[data-toggle-card]');
      const label = row.querySelector('[data-prompt], [name="prompt"]')?.value?.trim();
      if (toggle) toggle.textContent = `${index + 1}. ${label || (row.hasAttribute('data-question') ? 'Question' : 'Flashcard')}`;
    });
    const nav = body.querySelector('[data-builder-nav]');
    if (nav) {
      nav.innerHTML = rows.map((row, index) => `<button type="button" class="button button-quiet button-small" data-jump-card="${index}">${index + 1}</button>`).join('');
    }
  };
  const openOnly = (row) => {
    row.parentElement.querySelectorAll('[data-question], [data-card]').forEach((item) => {
      const open = item === row;
      item.classList.toggle('is-open', open);
      const panel = item.querySelector('.builder-card-body');
      if (panel) panel.hidden = !open;
    });
  };
  body.querySelector('[data-add-question]')?.addEventListener('click', () => {
    const list = body.querySelector('[data-question-list]');
    list.insertAdjacentHTML('beforeend', questionMarkup({}, list.children.length, true));
    openOnly(list.lastElementChild);
    refreshBuilder();
  });
  body.querySelector('[data-add-card]')?.addEventListener('click', () => {
    const list = body.querySelector('[data-card-list]');
    list.insertAdjacentHTML('beforeend', cardMarkup({}, list.children.length, true));
    openOnly(list.lastElementChild);
    refreshBuilder();
  });
  body.addEventListener('click', (event) => {
    const jump = event.target.closest('[data-jump-card]');
    if (jump) {
      const rows = [...body.querySelectorAll('[data-question], [data-card]')];
      rows.forEach((row, index) => {
        const open = index === Number(jump.dataset.jumpCard);
        row.classList.toggle('is-open', open);
        const panel = row.querySelector('.builder-card-body');
        if (panel) panel.hidden = !open;
      });
      return;
    }
    const toggle = event.target.closest('[data-toggle-card]');
    if (toggle) {
      const row = toggle.closest('[data-question],[data-card]');
      const panel = row.querySelector('.builder-card-body');
      const open = panel.hidden;
      row.parentElement.querySelectorAll('.builder-card-body').forEach((item) => {
        item.hidden = true;
        item.closest('.builder-card')?.classList.remove('is-open');
      });
      panel.hidden = !open;
      row.classList.toggle('is-open', open);
      return;
    }
    const duplicate = event.target.closest('[data-duplicate-row]');
    if (duplicate) {
      const row = duplicate.closest('[data-question],[data-card]');
      const copy = row.cloneNode(true);
      row.insertAdjacentElement('afterend', copy);
      openOnly(copy);
      refreshBuilder();
      return;
    }
    const remove = event.target.closest('[data-remove-row]');
    if (remove) {
      remove.closest('[data-question],[data-card],[data-link-row],[data-task-row],[data-milestone-row],[data-slot-row]')?.remove();
      refreshBuilder();
      return;
    }
    const move = event.target.closest('[data-move-row]');
    if (move) {
      const row = move.closest('[data-question],[data-card],[data-link-row],[data-task-row],[data-milestone-row]'),
        direction = move.dataset.moveRow;
      if (direction === 'up' && row.previousElementSibling)
        row.parentElement.insertBefore(row, row.previousElementSibling);
      if (direction === 'down' && row.nextElementSibling)
        row.parentElement.insertBefore(row.nextElementSibling, row);
      refreshBuilder();
    }
  });
  body.addEventListener('input', refreshBuilder);
  body.addEventListener('change', (event) => {
    if (event.target.matches('[data-kind]')) {
      const row = event.target.closest('[data-question]');
      const old = readQuestion(row);
      const index = [...row.parentElement.children].indexOf(row);
      row.outerHTML = questionMarkup({ ...old, kind: event.target.value }, index, true);
      refreshBuilder();
    }
  });
  refreshBuilder();
  if (type === 'note' && e.id) {
    let timer = null;
    const status = body.querySelector('[data-autosave-status]');
    const queueSave = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          form.requestSubmit();
          if (status) status.textContent = 'Saving…';
        } catch {
          if (status) status.textContent = 'Could not autosave this note.';
        }
      }, 900);
    };
    body.querySelector('[data-rich-editor]')?.addEventListener('input', queueSave);
    form.elements.title?.addEventListener('input', queueSave);
    form.dataset.autosave = 'true';
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const error = body.querySelector('[data-error]');
    try {
      const title = text(form, 'title');
      if (!title) throw new Error('A title is required.');
      const payload = {
        id: e.id || undefined,
        title,
        type,
        completed: e.completed || false,
        createdAt: e.createdAt || new Date().toISOString(),
        parentId: e.parentId || null,
      };
      if (type === 'item') payload.description = text(form, 'description');
      if (type === 'lesson' || type === 'note') {
        const editor = body.querySelector('[data-rich-editor]');
        if (!editor.textContent.trim() && !editor.querySelector('img') && !extension?.allowEmptyContent?.(body, type, e))
          throw new Error('Add text or an image to the content.');
        payload.content = cleanHtml(editor.innerHTML);
        if (type === 'lesson') {
          payload.objectives = text(form, 'objectives');
          payload.examples = text(form, 'examples');
          payload.resources = text(form, 'resources');
          payload.related = text(form, 'related');
        }
        payload.autosave = form.dataset.autosave === 'true' && event.submitter == null;
      }
      if (type === 'quiz') {
        payload.instructions = text(form, 'instructions');
        payload.questions = [...body.querySelectorAll('[data-question]')].map(readQuestion);
        if (!payload.questions.length || payload.questions.some((q) => !q.prompt || !q.answer))
          throw new Error('Each question needs a prompt and correct answer.');
        for (const q of payload.questions)
          if (q.kind === 'mcq' && (q.options.filter(Boolean).length < 2 || !q.options.includes(q.answer)))
            throw new Error(
              'Each multiple-choice answer must exactly match one of at least two filled choices.',
            );
      }
      if (type === 'flashcards') {
        payload.cards = [...body.querySelectorAll('[data-card]')].map((row) => ({
          prompt: row.querySelector('[name="prompt"]')?.value.trim() || '',
          answer: row.querySelector('[name="answer"]')?.value.trim() || '',
          explanation: row.querySelector('[name="explanation"]')?.value.trim() || '',
        }));
        if (!payload.cards.length || payload.cards.some((c) => !c.prompt || !c.answer))
          throw new Error('Every flashcard needs a prompt and an answer.');
      }
      if (type === 'exercise') {
        payload.instructions = text(form, 'instructions');
        payload.referenceAnswer = text(form, 'referenceAnswer');
        payload.criteria = text(form, 'criteria')
          .split(/\r?\n/)
          .map((x) => x.trim())
          .filter(Boolean);
        payload.responseEnabled = form.elements.responseEnabled.checked;
      }
      Object.assign(payload, readCommonForm(body, type));
      if (type === 'material') {
        const file = body.querySelector('[data-material-file]').files[0];
        if (file && file.size > 25 * 1024 * 1024)
          throw new Error('This file is larger than the 25 MB limit.');
        if (file && !/\.(txt|pdf|docx|xlsx|xls)$/i.test(file.name))
          throw new Error('Choose a TXT, PDF, DOCX, XLSX, or XLS file.');
        if (!file && !e.assetId) throw new Error('Choose a source file.');
        payload.description = text(form, 'description');
        payload.source = text(form, 'source');
        if (file) payload.file = file;
      }
      if (extension?.read) Object.assign(payload, extension.read(body, type, e, payload) || {});
      const submit = form.querySelector('[type="submit"]');
      if (submit.disabled) return;
      submit.disabled = true;
      error.textContent = '';
      try {
        await onSave(payload);
      } finally {
        submit.disabled = false;
      }
    } catch (err) {
      error.textContent = err.message || 'Please check the form.';
    }
  });
}
function readQuestion(row) {
  const kind = row.querySelector('[data-kind]').value;
  const options = [...row.querySelectorAll('[data-option]')]
    .map((input) => input.value.trim())
    .filter(Boolean);
  return {
    kind,
    prompt: row.querySelector('[data-prompt]').value.trim(),
    options,
    answer: row.querySelector('[data-answer]').value.trim(),
    accepted: row
      .querySelector('[data-accepted]')
      .value.split(',')
      .map((x) => x.trim())
      .filter(Boolean),
    caseSensitive: row.querySelector('[data-case]').checked,
    explanation: row.querySelector('[data-explanation]').value.trim(),
  };
}
