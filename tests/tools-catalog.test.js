import test from 'node:test';
import assert from 'node:assert/strict';
import { registerModules } from '../src/core/modules.js';
import { ADDED_IN_CHALLENGE, IMPORTED_IN_CHALLENGE, toolsCatalog, toolsCatalogMarkup } from '../src/core/tools-catalog.js';
import { chessGuide } from '../src/modules/chess/guide.js';
import { CHESS_SPECIALISED_TYPES } from '../src/modules/chess/data.js';
import { generalGuide } from '../src/modules/general-learning/guide.js';
import { webGuide } from '../src/modules/web-development/guide.js';
import { SPECIAL_TYPES } from '../src/modules/web-development/data/types.js';
import { cubeGuide } from '../src/modules/rubiks-cube/guide.js';
import { CUBE_TYPES } from '../src/modules/rubiks-cube/data/model.js';

registerModules([
  { id: 'chess', name: 'Chess', guide: chessGuide, types: CHESS_SPECIALISED_TYPES, open() {} },
  { id: 'general-learning', name: 'General', guide: generalGuide, open() {} },
  { id: 'web-development', name: 'Web Development', guide: webGuide, types: SPECIAL_TYPES, open() {} },
  { id: 'rubiks-cube', name: "Rubik's Cube", guide: cubeGuide, types: CUBE_TYPES, open() {} },
]);

test('the Tools catalog lists current tool types in Add order', () => {
  const catalog = toolsCatalog();
  assert.deepEqual(catalog.common.map((tool) => tool.label), ['Item', 'Note', 'Lesson', 'Reference']);
  assert.deepEqual(catalog.practice.map((tool) => tool.label), ['Quiz', 'Flashcards', 'Exercise']);
  assert.deepEqual(catalog.specialised.map((module) => module.id), ['general-learning', 'chess', 'rubiks-cube', 'web-development']);
  assert.deepEqual(catalog.specialised.find((module) => module.id === 'general-learning').tools, []);
  assert.deepEqual(catalog.specialised.find((module) => module.id === 'chess').tools.map((tool) => tool.label), ['Puzzle', 'Line', 'Diagram', 'Game']);
  assert.deepEqual(catalog.specialised.find((module) => module.id === 'rubiks-cube').tools.map((tool) => tool.label), ['Interactive Cube', 'Algorithm', 'Cube Exercise', 'Solve Timer']);
  const web = catalog.specialised.find((module) => module.id === 'web-development').tools;
  assert.deepEqual(web.map((tool) => tool.label), ['Coding Workspace', 'Project', 'Developer Utility', 'Code files']);
  assert.equal(web.at(-1).importOnly, true);
  assert.equal(web.at(-1).note, IMPORTED_IN_CHALLENGE);
  for (const tool of [...catalog.common, ...catalog.practice, ...catalog.specialised.flatMap((module) => module.tools.filter((item) => !item.importOnly))]) {
    assert.ok(tool.description, `${tool.label} needs a short description`);
    assert.equal(tool.note, ADDED_IN_CHALLENGE);
  }
});

test('the Tools catalog markup keeps the three groups and points to Modules', () => {
  const markup = toolsCatalogMarkup();
  const groups = [...markup.matchAll(/data-group="(\w+)"/g)].map((match) => match[1]);
  assert.deepEqual(groups, ['common', 'specialised', 'practice']);
  assert.match(markup, /Added inside a challenge/);
  assert.match(markup, /Imported inside a challenge/);
  assert.match(markup, /Code files/);
  assert.match(markup, /Import only/);
  assert.match(markup, /no specialised tools/);
  assert.match(markup, /href="#\/modules\/chess"/);
  assert.match(markup, /href="#\/modules"/);
  assert.doesNotMatch(markup, /Mathematics|Music/);
});
