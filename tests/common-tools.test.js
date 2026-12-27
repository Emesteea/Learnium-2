import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  COMMON_TYPES,
  REQUIRED_COMMON_TOOL_IDS,
  missingCommonTools,
} from '../src/core/syllabus/common-tools.js';

const moduleFiles = [
  'src/modules/chess/index.js',
  'src/modules/general-learning/index.js',
  'src/modules/web-development/index.js',
  'src/modules/rubiks-cube/index.js',
  'templates/module/index.js',
];

test('required Common Tools are defined in the shared registry', () => {
  const ids = COMMON_TYPES.map((type) => type.id);
  for (const id of REQUIRED_COMMON_TOOL_IDS) {
    assert.ok(ids.includes(id), `Missing shared Common Tool: ${id}`);
  }
  assert.equal(COMMON_TYPES.find((type) => type.id === 'material')?.label, 'Reference');
});

test('every registered module and the module template declare the Common Tools collection', () => {
  const registry = readFileSync(new URL('../src/modules/registry.js', import.meta.url), 'utf8');
  for (const id of ['chess', 'general-learning', 'web-development', 'rubiks-cube']) {
    assert.match(registry, new RegExp(id));
  }
  for (const file of moduleFiles) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.match(source, /commonTools:\s*REQUIRED_COMMON_TOOL_IDS/, `${file} must declare commonTools`);
  }
});

test('missing Common Tools are reported for incomplete modules', () => {
  assert.deepEqual(missingCommonTools({ id: 'example', commonTools: ['item'] }), REQUIRED_COMMON_TOOL_IDS.filter((id) => id !== 'item'));
  assert.deepEqual(missingCommonTools({ id: 'example', commonTools: REQUIRED_COMMON_TOOL_IDS }), []);
});
