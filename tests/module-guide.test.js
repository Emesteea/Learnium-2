import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { browseModules } from '../src/core/module-guide/browse.js';
import { COMMON_TYPES, PRACTICE_TYPES, isSharedType } from '../src/core/syllabus/utils/index.js';
import { createSyllabusCommunity } from '../src/core/syllabus/data/community.js';
import { challengePrompt, exampleChallenge, guideTools, SHARED_TOOLS, UNSUPPORTED_SHARED_TOOLS } from '../src/core/module-guide/template.js';
import { prepareChallengeImport } from '../src/core/module-guide/import.js';
import { chessGuide } from '../src/modules/chess/guide.js';
import { chessCommunity } from '../src/modules/chess/community.js';
import { CHESS_SPECIALISED_TYPES } from '../src/modules/chess/data.js';
import { generalGuide } from '../src/modules/general-learning/guide.js';
import { webGuide } from '../src/modules/web-development/guide.js';
import { webCommunity } from '../src/modules/web-development/data/community.js';
import { SPECIAL_TYPES } from '../src/modules/web-development/data/types.js';
import { validateWebEntry } from '../src/modules/web-development/data/syllabus-data.js';
import { cubeGuide } from '../src/modules/rubiks-cube/guide.js';
import { cubeCommunity } from '../src/modules/rubiks-cube/data/community.js';
import { CUBE_TYPES, validateCubeEntry } from '../src/modules/rubiks-cube/data/model.js';

const modules = [
  { id: 'general-learning', name: 'General', guide: generalGuide, community: createSyllabusCommunity('general-learning', { systemId: 'general' }), types: [] },
  { id: 'chess', name: 'Chess', guide: chessGuide, community: chessCommunity, types: CHESS_SPECIALISED_TYPES },
  { id: 'web-development', name: 'Web Development', guide: webGuide, community: webCommunity, types: SPECIAL_TYPES, validate: validateWebEntry },
  { id: 'rubiks-cube', name: "Rubik's Cube", guide: cubeGuide, community: cubeCommunity, types: CUBE_TYPES, validate: validateCubeEntry },
];
const byId = (id) => modules.find((module) => module.id === id);

test('every registered module provides a guide', () => {
  const registry = readFileSync(new URL('../src/modules/registry.js', import.meta.url), 'utf8');
  const folders = [...registry.matchAll(/from ['"]\.\/([^/]+)\/index\.js['"]/g)].map((match) => match[1]);
  assert.deepEqual(folders.sort(), modules.map((module) => module.id).sort(), 'Add the new module to tests/module-guide.test.js.');
  for (const folder of folders) {
    const index = readFileSync(new URL(`../src/modules/${folder}/index.js`, import.meta.url), 'utf8');
    assert.match(index, /\bguide\s*:/, `${folder} must set guide on its module definition.`);
  }
});

test('every shared tool except Reference has an AI template example', () => {
  for (const type of [...COMMON_TYPES, ...PRACTICE_TYPES]) {
    if (UNSUPPORTED_SHARED_TOOLS.includes(type.id)) continue;
    assert.ok(SHARED_TOOLS[type.id]?.example, `Missing AI template example for ${type.id}.`);
  }
});

for (const module of modules) {
  test(`${module.name} guide is complete and its examples import`, async () => {
    const { guide } = module;
    for (const key of ['summary', 'introduction', 'purpose']) assert.ok(guide[key]?.trim(), `${module.id} guide needs ${key}.`);
    assert.ok(guide.steps?.length, `${module.id} guide needs steps.`);

    const expected = module.types.filter((type) => !type.importOnly).map((type) => type.id);
    assert.deepEqual(guide.tools.map((tool) => tool.id), expected, `${module.id} guide must cover every Specialised Tool.`);
    const communityTypes = module.community.types.filter((type) => !isSharedType(type.id)).map((type) => type.id);
    assert.deepEqual(communityTypes, expected);
    for (const tool of guideTools(module)) {
      assert.ok(tool.description && tool.rules && tool.example?.title && typeof tool.normalize === 'function', `${module.id}: ${tool.id} guide is incomplete.`);
    }

    const example = exampleChallenge(module);
    const prompt = challengePrompt(module);
    assert.ok(prompt.includes(JSON.stringify(example, null, 2)));
    assert.match(prompt, /Next steps/);
    assert.match(prompt, /Write complete lessons/);
    assert.match(prompt, /Nest Items/);
    assert.ok(example.data.entries.some((entry) => entry.type === 'item' && entry.parentId));
    if (module.id === 'chess') {
      assert.match(prompt, /Add comments on moves when necessary/);
      assert.match(prompt, /\{White takes the centre\.\}/);
    }
    const pasted = prepareChallengeImport(prompt, module);
    assert.equal(pasted.data.challenges[0].moduleId, module.id);
    assert.equal(pasted.data.entries.length, example.data.entries.length);
    const { data } = prepareChallengeImport(`Here you go:\n\`\`\`json\n${JSON.stringify(example)}\n\`\`\``, module);
    assert.equal(data.challenges[0].moduleId, module.id);
    assert.notEqual(data.challenges[0].id, 'challenge-1');
    assert.equal(data.entries.length, example.data.entries.length);
    for (const tool of guideTools(module)) assert.ok(data.entries.some((entry) => entry.type === tool.id));
    for (const entry of data.entries) {
      assert.equal(entry.challengeId, data.challenges[0].id);
      assert.equal(entry.moduleId, module.id);
      if (entry.parentId) assert.equal(data.entries.find((row) => row.id === entry.parentId)?.type, 'item');
      module.validate?.(entry);
    }
    const again = prepareChallengeImport({ format: example.format, formatVersion: example.formatVersion, data: { ...data, entries: [...data.entries].reverse() } }, module);
    const order = (rows) => rows.map((row) => `${row.title}:${row.sortOrder}`).sort();
    assert.deepEqual(order(again.data.entries), order(data.entries));
  });
}

test('import fills defaults and explains problems', () => {
  const general = byId('general-learning');
  const make = (entries, challenge = {}) => ({
    format: 'chess-notebook-backup', formatVersion: 1,
    data: { challenges: [{ id: 'c', moduleId: 'general-learning', title: 'Test', ...challenge }], entries },
  });
  const { data } = prepareChallengeImport(make([
    { id: 1, type: 'item', title: 'Unit' },
    { id: 2, parentId: 1, type: 'note', title: 'Plain', content: 'Hello <world>\n\nSecond' },
    { id: 3, parentId: 1, type: 'exercise', title: 'Do it', instructions: 'Try' },
    { id: 4, parentId: 1, type: 'quiz', title: 'Q', questions: [{ kind: 'truefalse', prompt: 'Yes?', answer: true }] },
  ]), general);
  const [, note, exercise, quiz] = data.entries;
  assert.equal(note.content, '<p>Hello &lt;world&gt;</p><p>Second</p>');
  assert.equal(note.systemId, 'general');
  assert.equal(exercise.responseEnabled, true);
  assert.equal(exercise.sortOrder, 1);
  assert.equal(quiz.questions[0].answer, 'true');

  const fails = (input, pattern, module = general) => assert.throws(() => prepareChallengeImport(input, module), pattern);
  fails('', /Paste/);
  fails('{oops', /not valid JSON/);
  fails({ format: 'other' }, /format/);
  fails(make([{ id: 'a', type: 'item', title: 'A' }], { moduleId: 'chess' }), /module "chess"/);
  fails(make([{ id: 'a', type: 'item', title: 'A' }, { id: 'a', type: 'item', title: 'B' }]), /Entry 2 "B".*more than once/);
  fails(make([{ id: 'a', type: 'puzzle', title: 'A' }]), /not available in General/);
  fails(make([{ id: 'a', type: 'material', title: 'A' }]), /by hand/);
  fails(make([{ id: 'a', parentId: 'x', type: 'item', title: 'A' }]), /does not match/);
  fails(make([{ id: 'a', type: 'note', title: 'A', content: 'x' }, { id: 'b', parentId: 'a', type: 'item', title: 'B' }]), /"item" entry/);
  fails(make([{ id: 'a', parentId: 'b', type: 'item', title: 'A' }, { id: 'b', parentId: 'a', type: 'item', title: 'B' }]), /loop/);
  fails(make([{ id: 'a', type: 'quiz', title: 'Q', questions: [{ kind: 'mcq', prompt: 'P', options: ['1', '2'], answer: '3' }] }]), /Entry 1 "Q": questions\[0\]/);
  fails(make([{ id: 'a', type: 'line', title: 'Bad', pgn: '1. e5' }], { moduleId: 'chess' }), /Entry 1 "Bad".*Illegal/, byId('chess'));
  fails(make([{ id: 'a', type: 'cube-algorithm', title: 'Bad', cube: { moves: 'Q' } }], { moduleId: 'rubiks-cube' }), /Entry 1 "Bad": cube/, byId('rubiks-cube'));
  fails(make([{ id: 'a', type: 'coding-workspace', title: 'Bad', web: { code: { files: [{ path: 'run.exe', content: '' }] } } }], { moduleId: 'web-development' }), /Entry 1 "Bad"/, byId('web-development'));
});

test('modules can be searched and sorted', () => {
  const list = [
    { id: 'b', name: 'Beta', guide: { summary: 'Second', tools: [{ label: 'Timer' }] } },
    { id: 'a', name: 'Alpha', guide: { summary: 'First' } },
    { id: 'c', name: 'Gamma', guide: { tools: [{ label: 'One' }, { label: 'Two' }] } },
  ];
  const ids = (options) => browseModules(list, options).map((m) => m.id).join('');
  assert.equal(ids({}), 'bac');
  assert.equal(ids({ search: 'timer' }), 'b');
  assert.equal(ids({ sort: 'name-asc' }), 'abc');
  assert.equal(ids({ sort: 'name-desc' }), 'cba');
  assert.equal(ids({ sort: 'tools' }), 'cba');
});

test('every template preset is valid and its example imports', async () => {
  const { presetsFor, resolveChoice, SETTINGS, PRESETS } = await import('../src/core/module-guide/preferences.js');
  const { buildPrompt } = await import('../src/core/module-guide/template.js');
  const { prepareTopicImport } = await import('../src/core/module-guide/import.js');
  for (const module of modules) {
    for (const scope of ['challenge', 'topic']) {
      for (const row of presetsFor(scope)) {
        const choice = resolveChoice({ preset: row.id }, scope);
        assert.equal(choice.preset, row.id);
        const wanted = { ...row.values, ...(scope === 'topic' ? row.topic : {}) };
        for (const [id, value] of Object.entries(choice.values)) assert.equal(value, wanted[id], `${row.id} ${id}`);
        for (const workflow of ['guided', 'quick']) {
          const prompt = buildPrompt(module, { scope, choice: { preset: row.id, workflow }, details: { topic: 'Optics' }, context: { title: 'Physics', covered: ['Waves'] } });
          assert.match(prompt, /Topic: Optics/);
          if (scope === 'topic') {
            assert.match(prompt, /exactly ONE main "item"/);
            assert.match(prompt, /Waves/);
            const topic = prepareTopicImport(prompt, module, 'c1');
            assert.equal(topic.needsWrap, false);
            topic.entries.forEach((entry) => module.validate?.(entry));
          } else prepareChallengeImport(prompt, module);
        }
      }
    }
  }
  assert.ok(PRESETS.length >= 5 && SETTINGS.length === 6);
});

test('conflicting and invalid preferences are replaced', async () => {
  const { resolveChoice, resolveValues } = await import('../src/core/module-guide/preferences.js');
  assert.equal(resolveValues({ purpose: 'exam', practice: 'none' }).practice, 'moderate');
  assert.equal(resolveValues({ depth: 'comprehensive', size: 'long' }).size, 'medium');
  assert.equal(resolveValues({ depth: 'comprehensive', size: 'long' }, 'topic').size, 'long');
  assert.equal(resolveChoice({ preset: 'outline' }, 'topic').preset, 'standard');
  assert.equal(resolveChoice('junk').workflow, 'guided');
});

test('lenient challenge import and topic import', async () => {
  const { prepareTopicImport, withChallengeDetails, wrapInItem } = await import('../src/core/module-guide/import.js');
  const general = byId('general-learning');
  const source = exampleChallenge(general);
  Object.assign(source.data.challenges[0], { title: '', difficulty: 'hard', startDate: 'soon' });
  assert.throws(() => prepareChallengeImport(source, general));
  const prepared = prepareChallengeImport(source, general, { lenient: true });
  assert.deepEqual(prepared.warnings.sort(), ['difficulty', 'name', 'start date']);
  const fixed = withChallengeDetails(prepared, { title: ' Fixed ', category: '' }).data.challenges[0];
  assert.equal(fixed.title, 'Fixed');
  assert.equal('category' in fixed, false);
  const file = (entries, moduleId = 'general-learning') => ({ format: 'learnium-2-item', formatVersion: 1, kind: 'generated', moduleId, data: { entries } });
  const loose = file([{ id: 1, type: 'note', title: 'A', content: 'x' }, { id: 2, type: 'item', title: 'B' }]);
  const topic = prepareTopicImport(loose, general, 'c1');
  assert.equal(topic.needsWrap, true);
  const wrapped = wrapInItem(topic.entries, general, 'Main');
  assert.deepEqual(wrapped.filter((e) => !e.parentId).map((e) => e.title), ['Main']);
  assert.throws(() => prepareChallengeImport(loose, general), /single Item/);
  assert.throws(() => prepareTopicImport(source, general, 'c1'), /whole challenges/);
  assert.throws(() => prepareTopicImport(file([], 'chess'), general, 'c1'), /module "chess"/);
});

test('AI templates follow the Book Philosophy', async () => {
  const { buildPrompt, exampleTopic } = await import('../src/core/module-guide/template.js');
  const starter = { studyFlow: 'a lesson, then a puzzle.', tools: chessGuide.tools };
  for (const module of [...modules, { id: 'starter', name: 'Starter', guide: starter }]) {
    const { guide } = module;
    assert.ok(guide.studyFlow, `${module.id} guide needs studyFlow.`);
    const flow = exampleTopic(module).data.entries.slice(1, -1);
    assert.ok(flow.every((entry) => entry.type !== 'item'));
    const challenge = exampleChallenge(module).data.entries;
    const first = challenge.find((entry) => entry.type === 'item' && entry.parentId);
    assert.deepEqual(challenge.filter((entry) => entry.parentId === first.id).map((entry) => entry.title), flow.map((entry) => entry.title));
    if (guide.exampleFlow) assert.equal(flow.length, guide.exampleFlow.length, `${module.id} exampleFlow must place every example once.`);
    const kinds = flow.map((entry) => entry.type);
    const lastLesson = kinds.lastIndexOf('lesson');
    assert.ok(lastLesson > 0 && kinds.slice(0, lastLesson).some((type) => type !== 'lesson' && type !== 'note'), `${module.id} example must interleave lessons and activities.`);
    for (const scope of ['challenge', 'topic']) {
      const prompt = buildPrompt(module, { scope });
      assert.match(prompt, /Book Philosophy/);
      assert.match(prompt, /never group entries by tool type/);
      assert.ok(prompt.includes(guide.studyFlow));
      const reading = buildPrompt(module, { scope, choice: { preset: 'custom', values: { practice: 'none' } } });
      assert.match(reading, /Leave out quizzes/);
      assert.ok(!reading.includes(guide.studyFlow));
    }
  }
  assert.match(challengePrompt(modules[0], { choice: { preset: 'outline' } }), /Book Philosophy/);
});
