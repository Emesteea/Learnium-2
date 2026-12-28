import { esc } from '../utils/index.js';

let editorPromise;
export function loadEditor() {
  editorPromise ||= import('./codemirror.js').catch((error) => {
    editorPromise = null;
    throw error;
  });
  return editorPromise;
}

export function button(label, action, id = '', kind = 'secondary', extra = '') {
  return `<button type="button" class="button button-${kind} button-small" data-action="${esc(action)}" data-id="${esc(id)}" ${extra}>${label}</button>`;
}

export function options(list, selected = '') {
  return list.map(([value, label]) => `<option value="${esc(value)}" ${String(value) === String(selected ?? '') ? 'selected' : ''}>${esc(label)}</option>`).join('');
}

export function field(def, value) {
  const { name, label, type = 'text', required = false, hint = '', full = false, rows = 4, placeholder = '' } = def;
  const cls = `field ${full || type === 'textarea' ? 'full-width' : ''}`;
  const help = hint ? `<small>${esc(hint)}</small>` : '';
  const req = required ? 'required' : '';
  if (type === 'checkbox') {
    return `<label class="checkbox-field ${full ? 'full-width' : ''}"><input type="checkbox" name="${name}" ${value ? 'checked' : ''}>${esc(label)}</label>`;
  }
  if (type === 'select') {
    return `<label class="${cls}"><span>${esc(label)}</span><select name="${name}">${options(def.options || [], value)}</select>${help}</label>`;
  }
  if (type === 'textarea') {
    return `<label class="${cls}"><span>${esc(label)}${required ? ' *' : ''}</span><textarea name="${name}" rows="${rows}" ${req} placeholder="${esc(placeholder)}" ${def.code ? 'class="wd-mono" spellcheck="false"' : ''}>${esc(value ?? '')}</textarea>${help}</label>`;
  }
  return `<label class="${cls}"><span>${esc(label)}${required ? ' *' : ''}</span><input type="${type}" name="${name}" value="${esc(value ?? '')}" ${req} placeholder="${esc(placeholder)}">${help}</label>`;
}

export function openForm(ui, { title, fields = [], values = {}, extra = '', submit = 'Save', wide = false, onSubmit, onMount }) {
  const body = ui.openDialog({
    title,
    wide,
    body: `<form class="challenge-form web-development wd-form"><div class="form-grid">
      ${fields.map((def) => field(def, values[def.name] ?? def.default ?? '')).join('')}
      ${extra}
    </div><div class="form-error" data-error role="alert"></div>
    <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="submit" class="button button-primary">${esc(submit)}</button></div></form>`,
  });
  const form = body.querySelector('form');
  body.querySelector('[data-cancel]').addEventListener('click', ui.closeDialog);

  let busy = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    const submitButton = form.querySelector('[type="submit"]');
    submitButton.disabled = true;
    form.querySelector('[data-error]').textContent = '';
    try {
      const result = {};
      for (const def of fields) {
        const input = form.elements.namedItem(def.name);
        if (!input) continue;
        result[def.name] = def.type === 'checkbox' ? input.checked : def.code ? input.value : input.value.trim();
        if (def.required && !result[def.name]) throw new Error(`${def.label} is required.`);
      }
      const keepOpen = await onSubmit(result);
      if (keepOpen !== false && form.isConnected) ui.closeDialog();
    } catch (error) {
      if (form.isConnected) form.querySelector('[data-error]').textContent = error.message || 'Could not save changes.';
    } finally {
      busy = false;
      submitButton.disabled = false;
    }
  });
  onMount?.(form);
  return form;
}
