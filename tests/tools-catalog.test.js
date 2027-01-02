import test from 'node:test';
import assert from 'node:assert/strict';
import { registerModules } from '../src/core/modules.js';
import { SHARED_TOOLS } from '../src/core/module-guide/template.js';
import { ADDED_IN_CHALLENGE, IMPORTED_IN_CHALLENGE, browseTools, catalogTools, toolsCatalog, toolsCatalogGroup, toolsCatalogMarkup, toolsCatalogOverview, toolsCatalogResults } from '../src/core/tools-catalog.js';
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

test('the Tools catalog lists current tool types in the catalog order', () => {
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
    assert.ok(tool.how.length, `${tool.label} needs a how-it-works explanation`);
    assert.ok(tool.use.length, `${tool.label} needs instructions`);
    assert.equal(tool.note, ADDED_IN_CHALLENGE);
  }
  assert.equal(catalog.common.find((tool) => tool.id === 'item').how[0], SHARED_TOOLS.item.description);
  assert.equal(catalog.practice.find((tool) => tool.id === 'quiz').how[0], SHARED_TOOLS.quiz.description);
  assert.equal(catalog.specialised.find((module) => module.id === 'chess').tools[0].how[0], chessGuide.tools.find((tool) => tool.id === 'puzzle').description);
  assert.equal(web[0].how[0], webGuide.tools.find((tool) => tool.id === 'coding-workspace').description);
  assert.equal(catalog.specialised.find((module) => module.id === 'rubiks-cube').tools[0].how[0], cubeGuide.tools.find((tool) => tool.id === 'interactive-cube').description);
});

test('the Tools catalog markup keeps Common, Quiz & Practice, then Specialised on separate tabs', () => {
  const markup = toolsCatalogMarkup();
  const tabs = [...markup.matchAll(/data-tools-tab="(\w+)"/g)].map((match) => match[1]);
  const groups = [...markup.matchAll(/data-group="(\w+)"/g)].map((match) => match[1]);
  assert.deepEqual(tabs, ['common', 'practice', 'specialised']);
  assert.deepEqual(groups, ['common', 'practice', 'specialised']);
  assert.match(markup, /role="tablist"/);
  assert.match(markup, /id="tools-panel-common"[^>]*>/);
  assert.match(markup, /id="tools-panel-practice"[^>]* hidden/);
  assert.match(markup, /id="tools-panel-specialised"[^>]* hidden/);
  assert.equal(toolsCatalogGroup('#/tools'), 'common');
  assert.equal(toolsCatalogGroup('#/tools/practice'), 'practice');
  assert.equal(toolsCatalogGroup('#/tools/specialised'), 'specialised');
  const practice = toolsCatalogMarkup(undefined, 'practice');
  assert.match(practice, /id="tools-panel-practice"(?![^>]* hidden)/);
  assert.match(practice, /id="tools-panel-common"[^>]* hidden/);
  assert.match(markup, /How it works/);
  assert.match(markup, /How to use it/);
  assert.match(markup, /Added inside a challenge/);
  assert.match(markup, /Imported inside a challenge/);
  assert.match(markup, /Code files/);
  assert.match(markup, /Import only/);
  assert.match(markup, /no specialised tools/);
  assert.match(markup, /Again, Hard, or Got it/);
  assert.match(markup, /href="#\/modules\/chess"/);
  assert.match(markup, /href="#\/modules"/);
  assert.doesNotMatch(markup, /Mathematics|Music/);
  assert.doesNotMatch(markup, /<details[^>]*\sopen/);
  const summaries = [...markup.matchAll(/<summary>([\s\S]*?)<\/summary>/g)].map((match) => match[1]);
  assert.ok(summaries.length >= 7);
  assert.match(summaries[0], /tools-catalog-short/);
  assert.match(summaries[0], /Groups other content into a section/);
  assert.doesNotMatch(summaries[0], /How it works|How to use it|Added inside a challenge/);
  assert.match(markup, /<div class="tools-catalog-full">[\s\S]*How it works[\s\S]*How to use it[\s\S]*Added inside a challenge[\s\S]*Full guide on Modules/);
  assert.match(markup, /id="tools-search"/);
  assert.match(markup, /id="tools-filter"/);
  assert.match(markup, /id="tools-sort"/);
  assert.match(markup, /data-view-choice="grid"/);
  assert.match(markup, /data-view-choice="list"/);
  assert.match(markup, /data-view-choice="table"/);
  const specialised = toolsCatalogMarkup(undefined, 'specialised');
  assert.match(specialised, /class="tools-catalog-module"/);
  assert.doesNotMatch(specialised, /<details class="tools-catalog-module" open/);
  assert.match(specialised, /Expand a module to see its specialised tools/);
});

test('Tools catalog search, filters, and sorts find one tool', () => {
  const tools = catalogTools();
  assert.deepEqual(browseTools(tools, { search: 'flashcards', group: 'practice' }).map((tool) => tool.label), ['Flashcards']);
  assert.deepEqual(browseTools(tools, { search: 'flashcards' }).map((tool) => tool.label), ['Flashcards']);
  assert.deepEqual(browseTools(tools, { filter: 'import' }).map((tool) => tool.label), ['Code files']);
  assert.equal(browseTools(tools, { filter: 'added' }).some((tool) => tool.importOnly), false);
  assert.deepEqual(browseTools(tools, { group: 'common', sort: 'name-asc' }).map((tool) => tool.label), ['Item', 'Lesson', 'Note', 'Reference']);
  const searched = toolsCatalogMarkup(undefined, 'common', { search: 'puzzle' });
  assert.match(searched, /id="tools-panel-specialised"(?![^>]* hidden)/);
  assert.match(searched, /data-tool="puzzle"/);
  assert.match(searched, /data-discipline="chess"[\s\S]*<details class="tools-catalog-module" open/);
  assert.doesNotMatch(searched, /data-tool="item"/);
  const several = toolsCatalogMarkup(undefined, 'specialised', { search: 'e' });
  assert.match(several, /data-discipline="chess"/);
  assert.match(several, /data-discipline="rubiks-cube"/);
  assert.match(several, /data-discipline="web-development"/);
  assert.doesNotMatch(several, /<details class="tools-catalog-module" open/);
  const sorted = toolsCatalogResults(undefined, 'specialised', { sort: 'name-asc' });
  assert.equal(sorted.group, 'specialised');
  assert.doesNotMatch(sorted.html, /<details class="tools-catalog-module" open/);
});

test('the Tools overview follows the tab, modules, and tools shown', () => {
  const catalog = toolsCatalog();
  const common = toolsCatalogOverview({
    group: 'common',
    groupLabel: 'Common Tools',
    tools: catalog.common.map((tool) => ({ label: tool.label, importOnly: Boolean(tool.importOnly) })),
    totalTools: catalog.common.length,
  });
  assert.match(common, /<h2>Common Tools<\/h2>/);
  assert.match(common, /Tools shown<\/dt><dd>4<\/dd>/);
  assert.match(common, /Item/);
  assert.match(common, /Reference/);

  const specialised = toolsCatalogOverview({
    group: 'specialised',
    groupLabel: 'Specialised Tools',
    modules: catalog.specialised.map((module) => ({
      name: module.name,
      open: false,
      tools: module.tools.map((tool) => ({ label: tool.label, importOnly: Boolean(tool.importOnly) })),
    })),
    totalModules: catalog.specialised.length,
  });
  assert.match(specialised, /<h2>Specialised Tools<\/h2>/);
  assert.match(specialised, /Modules<\/dt><dd>4<\/dd>/);
  assert.match(specialised, /Specialised tools<\/dt><dd>12<\/dd>/);
  assert.match(specialised, /Chess/);
  assert.match(specialised, /Web Development/);

  const chess = toolsCatalogOverview({
    group: 'specialised',
    groupLabel: 'Specialised Tools',
    modules: [
      { name: 'General', open: false, tools: [] },
      { name: 'Chess', open: true, tools: catalog.specialised.find((module) => module.id === 'chess').tools.map((tool) => ({ label: tool.label })) },
      { name: "Rubik's Cube", open: false, tools: catalog.specialised.find((module) => module.id === 'rubiks-cube').tools.map((tool) => ({ label: tool.label })) },
    ],
  });
  assert.match(chess, /<h2>Chess<\/h2>/);
  assert.match(chess, /Tools shown<\/dt><dd>4<\/dd>/);
  assert.match(chess, /Modules shown<\/dt><dd>3<\/dd>/);
  assert.match(chess, /Puzzle/);
  assert.match(chess, /Game/);

  const general = toolsCatalogOverview({
    group: 'specialised',
    groupLabel: 'Specialised Tools',
    modules: [{ name: 'General', open: true, tools: [] }],
  });
  assert.match(general, /<h2>General<\/h2>/);
  assert.match(general, /no specialised tools/);
  assert.match(general, /Tools shown<\/dt><dd>0<\/dd>/);

  const empty = toolsCatalogOverview({ empty: true, groupLabel: 'Specialised Tools' });
  assert.match(empty, /No matching tools/);
  assert.match(empty, /Shown<\/dt><dd>0<\/dd>/);

  const filtered = toolsCatalogOverview({
    group: 'practice',
    groupLabel: 'Quiz & Practice Tools',
    search: 'quiz',
    tools: [{ label: 'Quiz' }],
    totalTools: 3,
  });
  assert.match(filtered, /<h2>Quiz &amp; Practice Tools<\/h2>/);
  assert.match(filtered, /Showing 1 of 3 tools/);
  assert.match(filtered, /Tools shown<\/dt><dd>1<\/dd>/);
});
