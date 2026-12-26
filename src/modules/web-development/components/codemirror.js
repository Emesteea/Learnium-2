import { basicSetup, EditorView } from 'codemirror';
import { EditorState, Prec } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { indentSelection, indentLess, indentMore } from '@codemirror/commands';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { classHighlighter, highlightCode, tags } from '@lezer/highlight';
import { escapeHtml } from '../../../core/utils.js';
import { languageOf } from '../utils/index.js';

function language(path) {
  switch (languageOf(path)) {
    case 'html':
    case 'svg': return html();
    case 'css': return css();
    case 'javascript': return javascript();
    case 'json': return json();
    default: return [];
  }
}

const highlighting = HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier, tags.controlKeyword, tags.operatorKeyword], color: 'var(--wd-code-keyword)' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: 'var(--wd-code-string)' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--wd-code-number)' },
  { tag: [tags.comment], color: 'var(--wd-code-comment)', fontStyle: 'italic' },
  { tag: [tags.tagName, tags.className, tags.typeName], color: 'var(--wd-code-tag)' },
  { tag: [tags.attributeName, tags.propertyName, tags.definition(tags.propertyName)], color: 'var(--wd-code-property)' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--wd-code-function)' },
]);

export function highlight(code, path) {
  const lang = language(path);
  if (!lang || Array.isArray(lang)) return escapeHtml(code);
  const tree = lang.language.parser.parse(code);
  let result = '';
  highlightCode(
    code,
    tree,
    classHighlighter,
    (text, classes) => { result += classes ? `<span class="${classes}">${escapeHtml(text)}</span>` : escapeHtml(text); },
    () => { result += '\n'; },
  );
  return result;
}

export function createEditor(parent, { onChange, onRun, onSave }) {
  const states = new Map();
  let currentKey = '';
  let currentFile = null;
  let releaseTab = false;

  const theme = EditorView.theme({
    '&': { height: '100%', fontSize: '13px', backgroundColor: 'var(--wd-code-bg)', color: 'var(--wd-code-ink)' },
    '.cm-scroller': { overflow: 'auto', fontFamily: 'ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace', lineHeight: '1.65' },
    '.cm-content': { caretColor: 'var(--wd-code-ink)', padding: '12px 0' },
    '.cm-gutters': { backgroundColor: 'var(--wd-code-bg)', color: 'var(--wd-code-comment)', border: 'none' },
    '.cm-activeLine': { backgroundColor: 'var(--wd-code-active)' },
    '.cm-activeLineGutter': { backgroundColor: 'var(--wd-code-active)' },
    '.cm-cursor': { borderLeftColor: 'var(--wd-code-ink)' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'var(--wd-code-selection)' },
  });

  function stateFor(file) {
    const fileId = file.id;
    return EditorState.create({
      doc: file.content,
      extensions: [
        Prec.highest(keymap.of([
          { key: 'Mod-Enter', run: () => { onRun(); return true; } },
          { key: 'Mod-s', preventDefault: true, run: () => { onSave(); return true; } },
          { key: 'Escape', run: () => { releaseTab = true; return false; } },
          {
            key: 'Tab',
            run: (view) => {
              if (releaseTab) { releaseTab = false; return false; }
              if (view.state.selection.main.empty) {
                view.dispatch(view.state.replaceSelection('  '));
                return true;
              }
              return indentMore(view);
            },
            shift: indentLess,
          },
        ])),
        basicSetup,
        language(file.path),
        indentUnit.of('  '),
        EditorState.tabSize.of(2),
        syntaxHighlighting(highlighting),
        theme,
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': `Code editor for ${file.path}` }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChange(fileId, update.state.doc.toString());
        }),
      ],
    });
  }

  const view = new EditorView({ parent });
  return {
    show(file) {
      if (currentKey) states.set(currentKey, view.state);
      const key = `${file.id}:${languageOf(file.path)}`;
      let state = states.get(key);
      if (!state || state.doc.toString() !== file.content) state = stateFor(file);
      currentKey = key;
      currentFile = file;
      view.setState(state);
      view.requestMeasure();
    },
    indent() {
      indentSelection({ state: view.state, dispatch: (transaction) => view.dispatch(transaction) });
      view.focus();
    },
    reset() {
      states.clear();
      currentKey = '';
    },
    destroy() {
      view.destroy();
      states.clear();
    },
    get file() { return currentFile; },
  };
}
