import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSnippet, snippetWorkspace } from '../src/modules/web-development/features/snippet.js';

test('builds a combined snippet preview workspace', () => {
  const workspace = snippetWorkspace({
    id: 'snippet-1',
    title: 'Card',
    web: { snippet: { ...defaultSnippet(), html: '<h1>Card</h1>', css: 'h1{color:red}', javascript: 'console.log(1)' } },
  });
  assert.equal(workspace.files.some((file) => file.path === 'index.html'), true);
  assert.equal(workspace.files.some((file) => file.path === 'style.css'), true);
  assert.equal(workspace.files.some((file) => file.path === 'script.js'), true);
  assert.match(workspace.files.find((file) => file.path === 'index.html').content, /Card/);
});

test('wraps CSS-only snippets for the sandboxed preview', () => {
  const workspace = snippetWorkspace({
    id: 'snippet-2',
    title: 'CSS',
    web: { snippet: { ...defaultSnippet(), mode: 'css', css: 'body{margin:0}' } },
  });
  assert.match(workspace.files.find((file) => file.path === 'index.html').content, /style\.css/);
  assert.equal(workspace.files.some((file) => file.path === 'script.js'), false);
});

test('keeps HTML-only snippets free of the JavaScript file', () => {
  const workspace = snippetWorkspace({
    id: 'snippet-3',
    title: 'HTML',
    web: { snippet: { ...defaultSnippet(), mode: 'html', html: '<p>Only HTML</p>' } },
  });
  assert.match(workspace.files.find((file) => file.path === 'index.html').content, /Only HTML/);
  assert.equal(workspace.files.some((file) => file.path === 'script.js'), false);
  assert.equal(workspace.files.some((file) => file.path === 'style.css'), false);
});
