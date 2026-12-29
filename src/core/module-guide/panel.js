import './panel.css';
import { getSetting, setSetting } from '../db.js';
import { scheduleAutomaticBackup } from '../backup.js';
import { showToast } from '../dom.js';
import { escapeHtml as esc } from '../utils.js';
import { blockedReason, choiceSummary, isOutline, optionsFor, presetsFor, resolveChoice, resolveValues, SETTINGS, WORKFLOWS } from './preferences.js';
import { buildPrompt, repairPrompt } from './template.js';

// The AI template panel shared by the Modules page and the Import item dialog.

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    return copied;
  }
}

function download(text, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const settingKey = (scope) => `ai-template:${scope}`;
export const loadChoice = (module, scope) => getSetting(settingKey(scope)).catch(() => null).then((value) => resolveChoice(value, scope, module.guide));

export const repairButton = '<button type="button" class="button button-secondary button-small repair-button" data-repair>Copy fix request for AI</button>';
export function bindRepair(root, message) {
  const button = root.querySelector('[data-repair]');
  if (button) button.onclick = async () => {
    if (await copyText(repairPrompt(message))) showToast('Fix request copied. Paste it into your AI chat.');
    else showToast('Could not copy the request.', 'error');
  };
}

// A compact tree of entries for import previews.
export function outlineMarkup(entries, label = (type) => type) {
  const children = new Map();
  for (const entry of entries) {
    const key = entry.parentId || '';
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(entry);
  }
  let shown = 0;
  const level = (key) => `<ul>${(children.get(key) || []).sort((a, b) => a.sortOrder - b.sortOrder).map((entry) => {
    if (++shown > 200) return '';
    return `<li><span class="${entry.type === 'item' ? 'is-item' : ''}">${esc(entry.title)}</span>${entry.type === 'item' ? '' : ` <small>${esc(label(entry.type))}</small>`}${children.has(entry.id) ? level(entry.id) : ''}</li>`;
  }).join('')}</ul>`;
  return `<div class="import-outline" tabindex="0" aria-label="Contents">${level('')}${shown > 200 ? '<small>More entries are not shown.</small>' : ''}</div>`;
}

const LEVELS = ['beginner', 'intermediate', 'advanced'];

export function templatePanel(module, { scope = 'challenge', context = null, details: initial = {} } = {}) {
  const guide = module.guide || {};
  const topic = scope === 'topic';
  const presets = presetsFor(scope, guide);
  const panel = document.createElement('aside');
  panel.className = 'module-guide-template ai-panel';
  panel.setAttribute('aria-label', 'AI template');
  const details = { topic: '', level: '', goal: '', language: '', ...initial };
  panel.innerHTML = `<div class="module-guide-template-head">
      <div class="ai-title"><h2>${esc(module.name)} · ${topic ? 'Single topic' : 'Full challenge'}</h2><span data-ai-summary></span></div>
      <div class="ai-actions">
        <div class="ai-switch" role="group" aria-label="Workflow">${WORKFLOWS.map(([id, label]) => `<button type="button" data-ai-workflow="${id}" title="${id === 'guided' ? 'Review an outline before the AI writes the JSON' : 'Get the JSON in one reply'}">${label}</button>`).join('')}</div>
        <button type="button" class="button button-secondary button-small" data-template-copy>Copy</button>
        <button type="button" class="button button-primary button-small" data-template-download>Download</button>
      </div>
    </div>
    <div class="ai-controls">
      <div class="ai-row">
        <select data-ai-preset aria-label="Template">${presets.map((row) => `<option value="${esc(row.id)}">${esc(row.label)}</option>`).join('')}<option value="custom">Customise manually…</option></select>
        <button type="button" class="button button-quiet button-small" data-ai-details aria-expanded="false">＋ Details</button>
        <span class="ai-spacer"></span>
        <span class="ai-custom-actions" hidden><button type="button" class="button button-quiet button-small" data-ai-reset>Reset</button><button type="button" class="button button-primary button-small" data-ai-generate>Generate</button></span>
      </div>
      <div class="ai-details" hidden>
        <input data-detail="topic" maxlength="200" placeholder="${topic ? 'Topic' : 'Subject or topic'}" aria-label="Topic">
        <select data-detail="level" aria-label="Level"><option value="">Any level</option>${LEVELS.map((l) => `<option value="${l}">${l[0].toUpperCase() + l.slice(1)}</option>`).join('')}</select>
        <input data-detail="goal" maxlength="200" placeholder="Goal" aria-label="Goal">
        <input data-detail="language" maxlength="40" placeholder="Language" aria-label="Language">
      </div>
      <div class="ai-settings" hidden>${SETTINGS.map(({ id, label }) => `<label><span>${label}</span><select data-ai-setting="${id}"></select></label>`).join('')}</div>
    </div>
    <pre tabindex="0" aria-label="${esc(module.name)} AI template"><code data-template></code></pre>`;

  const find = (selector) => panel.querySelector(selector);
  const presetSelect = find('[data-ai-preset]');
  const selects = [...panel.querySelectorAll('[data-ai-setting]')];
  let choice = resolveChoice(null, scope, guide);
  let draft = {};
  let custom = false;
  let dirty = false;
  let touched = false;
  let prompt = '';

  function render() {
    prompt = buildPrompt(module, { scope, choice, details, context });
    find('[data-template]').textContent = prompt;
    const summary = find('[data-ai-summary]');
    summary.textContent = `${choiceSummary(choice, guide)} · ${choice.workflow === 'quick' ? 'Quick' : 'Guided'}${dirty ? ' · Changes not applied' : ''}`;
    summary.classList.toggle('is-dirty', dirty);
    panel.querySelectorAll('[data-ai-workflow]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.aiWorkflow === choice.workflow)));
  }

  function drawSettings() {
    find('.ai-settings').hidden = !custom;
    find('.ai-custom-actions').hidden = !custom;
    presetSelect.value = custom ? 'custom' : choice.preset;
    if (!custom) return;
    const suggested = resolveValues(draft, scope);
    let open = true;
    for (const select of selects) {
      const id = select.dataset.aiSetting;
      const skipped = id !== 'purpose' && isOutline(draft);
      const active = open && !skipped;
      select.disabled = !active;
      const rows = optionsFor(id, scope).map((row) => {
        const reason = blockedReason(id, row.id, draft, scope);
        const note = reason ? ` (${reason.toLowerCase()})` : active && !draft[id] && row.id === suggested[id] ? ' (default)' : '';
        return `<option value="${row.id}" ${reason ? `disabled title="${esc(reason)}"` : ''} ${draft[id] === row.id ? 'selected' : ''}>${esc(row.label + note)}</option>`;
      }).join('');
      const empty = skipped ? 'Not needed' : active ? 'Choose…' : (optionsFor(id, scope).find((row) => row.id === suggested[id])?.label || '');
      select.innerHTML = (draft[id] ? '' : `<option value="" selected disabled>${esc(empty)}</option>`) + rows;
      open = open && Boolean(draft[id]);
    }
  }

  function apply(next) {
    touched = true;
    choice = resolveChoice(next, scope, guide);
    dirty = false;
    drawSettings();
    render();
    setSetting(settingKey(scope), choice).then(() => scheduleAutomaticBackup()).catch(() => {});
  }

  presetSelect.onchange = () => {
    touched = true;
    if (presetSelect.value !== 'custom') { custom = false; apply({ ...choice, preset: presetSelect.value }); return; }
    custom = true;
    draft = choice.preset === 'standard' ? {} : { ...choice.values };
    dirty = false;
    drawSettings();
    render();
    selects[0].focus();
  };
  selects.forEach((select, index) => {
    select.onchange = () => {
      const next = {};
      for (const { id } of SETTINGS.slice(0, index)) next[id] = draft[id];
      next[select.dataset.aiSetting] = select.value;
      // Later choices survive only while they still fit.
      for (const { id } of SETTINGS.slice(index + 1)) {
        if (!draft[id] || isOutline(next) || blockedReason(id, draft[id], next, scope)) break;
        next[id] = draft[id];
      }
      draft = next;
      dirty = true;
      drawSettings();
      render();
      const following = selects.find((row) => !row.disabled && !row.value);
      (following || select).focus();
    };
  });
  find('[data-ai-generate]').onclick = () => {
    draft = resolveValues(draft, scope);
    apply({ ...choice, preset: 'custom', values: draft });
  };
  find('[data-ai-reset]').onclick = () => { draft = {}; dirty = true; drawSettings(); render(); selects[0].focus(); };
  panel.querySelectorAll('[data-ai-workflow]').forEach((b) => {
    b.onclick = () => { const pending = dirty; apply({ ...choice, workflow: b.dataset.aiWorkflow }); dirty = pending; render(); };
  });

  const toggle = find('[data-ai-details]');
  const box = find('.ai-details');
  const countDetails = () => {
    const n = Object.values(details).filter((v) => String(v).trim()).length;
    toggle.textContent = n ? `Details (${n})` : '＋ Details';
  };
  toggle.onclick = () => {
    box.hidden = !box.hidden;
    toggle.setAttribute('aria-expanded', String(!box.hidden));
    if (!box.hidden) box.querySelector('input').focus();
  };
  box.querySelectorAll('[data-detail]').forEach((input) => {
    input.value = details[input.dataset.detail] || '';
    input.oninput = () => { details[input.dataset.detail] = input.value; countDetails(); render(); };
  });

  find('[data-template-copy]').onclick = async () => {
    if (await copyText(prompt)) showToast('AI template copied.');
    else showToast('Could not copy the template. Download it instead.', 'error');
  };
  find('[data-template-download]').onclick = () => {
    download(prompt, `learnium-2-${module.id}-${scope}-${choice.preset}-${choice.workflow}.txt`);
    showToast('AI template downloaded.');
  };

  countDetails();
  drawSettings();
  render();
  loadChoice(module, scope).then((saved) => {
    if (touched) return;
    choice = saved;
    custom = saved.preset === 'custom';
    draft = custom ? { ...saved.values } : {};
    drawSettings();
    render();
  });
  return panel;
}
