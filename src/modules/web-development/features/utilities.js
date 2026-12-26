import { copyText, esc } from '../utils/index.js';

export function encodeBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function decodeBase64(text) {
  const binary = atob(text.trim());
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

export function convertTimestamp(value) {
  const input = value.trim();
  if (!input) throw new Error('Enter a Unix timestamp or a date.');
  let date;
  if (/^-?\d+(\.\d+)?$/.test(input)) {
    const number = Number(input);
    date = new Date(Math.abs(number) < 100000000000 ? number * 1000 : number);
  } else {
    date = new Date(input);
  }
  if (Number.isNaN(date.getTime())) throw new Error('Enter a valid timestamp or date.');
  return [
    `ISO 8601: ${date.toISOString()}`,
    `Local: ${date.toLocaleString()}`,
    `Unix seconds: ${Math.floor(date.getTime() / 1000)}`,
    `Unix milliseconds: ${date.getTime()}`,
  ].join('\n');
}

const tools = {
  json: {
    title: 'JSON',
    hint: 'Format, minify, or validate JSON.',
    actions: [
      ['format', 'Format', (value) => JSON.stringify(JSON.parse(value), null, 2)],
      ['minify', 'Minify', (value) => JSON.stringify(JSON.parse(value))],
      ['validate', 'Validate', (value) => { JSON.parse(value); return 'Valid JSON.'; }],
    ],
  },
  url: {
    title: 'URL encoding',
    hint: 'Encode or decode a URL component.',
    actions: [
      ['encode', 'Encode', encodeURIComponent],
      ['decode', 'Decode', decodeURIComponent],
    ],
  },
  base64: {
    title: 'Base64',
    hint: 'Encode or decode Unicode text as Base64.',
    actions: [
      ['encode', 'Encode', encodeBase64],
      ['decode', 'Decode', decodeBase64],
    ],
  },
  timestamp: {
    title: 'Timestamp',
    hint: 'Enter Unix seconds, Unix milliseconds, or a date such as 2026-12-26T12:00:00Z.',
    actions: [
      ['convert', 'Convert', convertTimestamp],
      ['now', 'Use current time', () => convertTimestamp(String(Date.now()))],
    ],
  },
};

export const UTILITY_OPTIONS = Object.entries(tools).map(([key, tool]) => [key, tool.title]);

export function utilityHtml(selected = 'json', input = '') {
  return `<div class="wd-panel wd-utility">
      <label class="field"><span>Utility</span><select data-tool>${Object.entries(tools).map(([key, tool]) => `<option value="${key}" ${key === selected ? 'selected' : ''}>${tool.title}</option>`).join('')}</select></label>
      <p class="small-muted" data-tool-hint></p>
      <label class="field"><span>Input</span><textarea class="wd-mono" rows="7" data-tool-input spellcheck="false">${esc(input)}</textarea></label>
      <div class="wd-row" data-tool-actions></div>
      <label class="field wd-section-small"><span>Output</span><textarea class="wd-mono" rows="7" data-tool-output readonly></textarea></label>
      <div class="form-error" data-tool-error role="alert"></div>
      <div class="wd-row"><button type="button" class="button button-secondary button-small" data-tool-copy>Copy output</button></div>
    </div>`;
}

export function mountUtilities(body, ui, onChange = () => {}) {
  const select = body.querySelector('[data-tool]');
  const input = body.querySelector('[data-tool-input]');
  const output = body.querySelector('[data-tool-output]');
  const error = body.querySelector('[data-tool-error]');

  function render() {
    const tool = tools[select.value] || tools.json;
    body.querySelector('[data-tool-hint]').textContent = tool.hint;
    const actions = body.querySelector('[data-tool-actions]');
    actions.replaceChildren();
    error.textContent = '';
    output.value = '';
    for (const [, label, transform] of tool.actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'button button-secondary button-small';
      btn.textContent = label;
      btn.addEventListener('click', () => {
        try {
          output.value = transform(input.value);
          error.textContent = '';
        } catch (err) {
          output.value = '';
          error.textContent = err.message || 'Could not convert this input.';
        }
      });
      actions.append(btn);
    }
  }
  const changed = () => onChange({ utility: select.value, input: input.value });
  select.addEventListener('change', () => { render(); changed(); });
  input.addEventListener('input', changed);
  body.querySelector('[data-tool-copy]').addEventListener('click', async () => {
    try {
      await copyText(output.value);
      ui.showToast('Output copied.');
    } catch (err) { ui.showToast(err.message, 'error'); }
  });
  render();
}
