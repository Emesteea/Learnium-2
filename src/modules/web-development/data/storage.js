import { clone, dateNow, safeUrl, stamp, uid, validateFiles } from '../utils/index.js';

export const COLLECTIONS = ['topics', 'lessons', 'workspaces', 'library', 'exercises', 'projects', 'attempts', 'activity'];

export function emptyData() {
  return {
    schemaVersion: 1,
    revision: 0,
    topics: [],
    lessons: [],
    workspaces: [],
    library: [],
    exercises: [],
    projects: [],
    attempts: [],
    activity: [],
    lastView: null,
    preferences: { split: 50, codeTheme: 'dark' },
  };
}

export const TEST_TYPES = ['function', 'console', 'dom', 'style'];

export function validateTests(tests) {
  if (!Array.isArray(tests)) throw new Error('Exercise tests must be a list.');
  if (tests.length > 30) throw new Error('An exercise can contain up to 30 tests.');
  for (const test of tests) {
    if (!test || !TEST_TYPES.includes(test.type)) throw new Error('An exercise contains an unknown test type.');
    for (const key of ['label', 'functionName', 'args', 'expected', 'selector', 'property', 'check', 'click']) {
      if (test[key] != null && typeof test[key] !== 'string') throw new Error('Exercise test fields must be text.');
    }
    if (test.type === 'function') {
      if (!/^[A-Za-z_$][\w$]*$/.test(test.functionName || '')) throw new Error('Enter a valid function name for each function test.');
      let args;
      try { args = JSON.parse(test.args || '[]'); } catch { throw new Error('Function arguments must be a JSON array, such as [2, 3].'); }
      if (!Array.isArray(args)) throw new Error('Function arguments must be a JSON array, such as [2, 3].');
      try { JSON.parse(test.expected ?? 'null'); } catch { throw new Error('Expected function results must be JSON, such as 5, true, or "hello".'); }
    }
    if (['dom', 'style'].includes(test.type) && !String(test.selector || '').trim()) throw new Error('Enter a CSS selector for each page test.');
    if (test.type === 'style' && !String(test.property || '').trim()) throw new Error('Enter a CSS property for each style test.');
  }
}

function optionalStrings(item, keys) {
  for (const key of keys) {
    if (item[key] != null && typeof item[key] !== 'string') throw new Error(`Invalid ${key} in Web Development data.`);
  }
}

export function validateData(value) {
  const fail = (message = 'The backup contains invalid Web Development data.') => { throw new Error(message); };
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail();
  if (value.schemaVersion !== 1) fail('This Web Development data uses an unsupported version.');
  for (const name of COLLECTIONS) {
    if (!Array.isArray(value[name])) fail();
    const ids = new Set();
    for (const item of value[name]) {
      if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.id !== 'string' || !item.id || ids.has(item.id)) fail();
      ids.add(item.id);
      optionalStrings(item, ['title', 'description', 'topicId', 'parentId', 'createdAt', 'updatedAt', 'language', 'notes', 'content', 'url', 'category', 'explanation', 'expectedOutput', 'theme', 'type', 'pathway', 'technology', 'instructions', 'difficulty', 'workspaceId', 'lessonId', 'exerciseId', 'repositoryUrl', 'deploymentUrl', 'documentation', 'prediction', 'activeFileId', 'mode', 'inputs', 'message', 'label']);
      for (const key of ['url', 'repositoryUrl', 'deploymentUrl']) {
        if (item[key] && !safeUrl(item[key])) fail('Web Development links must use http or https.');
      }
      if (item.source != null && (typeof item.source !== 'object' || typeof item.source.type !== 'string' || typeof item.source.id !== 'string')) fail();
    }
  }

  const topics = new Map(value.topics.map((topic) => [topic.id, topic]));
  for (const topic of value.topics) {
    const seen = new Set([topic.id]);
    let parent = topic.parentId;
    while (parent) {
      if (!topics.has(parent) || seen.has(parent)) fail('Web Development topics contain an invalid hierarchy.');
      seen.add(parent);
      parent = topics.get(parent).parentId;
    }
    if (topic.competency != null) {
      if (typeof topic.competency !== 'object') fail();
      optionalStrings(topic.competency, ['status', 'note']);
    }
  }
  for (const lesson of value.lessons) {
    if (!Array.isArray(lesson.blocks)) fail();
    for (const block of lesson.blocks) {
      if (!block || typeof block.id !== 'string' || !['text', 'code', 'link'].includes(block.type)) fail();
      optionalStrings(block, ['content', 'title', 'url']);
      if (block.type === 'code') validateFiles(block.files);
      if (block.type === 'link' && !safeUrl(block.url)) fail('Lesson links must use http or https.');
    }
  }
  for (const workspace of value.workspaces) {
    validateFiles(workspace.files);
    validateFiles(workspace.original);
    validateFiles(workspace.checkpoint);
    // Inputs are saved as drafts; Studio validates them before running the code.
  }
  for (const item of value.library) {
    if (!['snippet', 'note', 'glossary', 'bookmark'].includes(item.type)) fail();
    if (item.files != null) validateFiles(item.files, { allowEmpty: item.type !== 'snippet' });
    else if (item.type === 'snippet') fail();
    if (item.tags != null && (!Array.isArray(item.tags) || item.tags.some((tag) => typeof tag !== 'string'))) fail();
    if (item.links != null && (!Array.isArray(item.links) || item.links.some((link) => typeof link !== 'string'))) fail();
  }
  for (const exercise of value.exercises) {
    validateFiles(exercise.files);
    if (exercise.solution != null) validateFiles(exercise.solution, { allowEmpty: true });
    validateTests(exercise.tests);
    if (exercise.hints != null && (!Array.isArray(exercise.hints) || exercise.hints.some((hint) => typeof hint !== 'string'))) fail();
  }
  for (const project of value.projects) {
    if (!Array.isArray(project.tasks)) fail();
    for (const task of project.tasks) {
      if (!task || typeof task.id !== 'string' || typeof task.title !== 'string') fail();
      optionalStrings(task, ['milestone']);
    }
  }
  for (const attempt of value.attempts) {
    validateFiles(attempt.files);
    if (!Array.isArray(attempt.results)) fail();
    for (const result of attempt.results) {
      if (!result || typeof result !== 'object') fail();
      optionalStrings(result, ['label', 'actual', 'expected', 'error']);
    }
  }
  if (value.lastView != null && (typeof value.lastView !== 'object' || typeof value.lastView.page !== 'string')) fail();
  if (value.lastView) optionalStrings(value.lastView, ['id']);
  if (value.preferences != null && (typeof value.preferences !== 'object' || Array.isArray(value.preferences))) fail();
  return value;
}

export function createWorkspace({ title = 'Untitled experiment', mode = 'quick', files, source = null, topicId = '' }) {
  const initial = clone(files);
  return stamp({
    title,
    mode,
    files: clone(initial),
    original: clone(initial),
    checkpoint: clone(initial),
    activeFileId: initial[0]?.id || '',
    source,
    topicId,
    inputs: '{}',
    network: false,
    autoRun: null,
  });
}

export function recordActivity(data, label, title) {
  data.activity.unshift({ id: uid(), label, title: String(title || ''), createdAt: dateNow() });
  data.activity = data.activity.slice(0, 100);
}

export function setCompletion(data, item, completed, kind) {
  if (Boolean(item.completed) === Boolean(completed)) return;
  item.completed = Boolean(completed);
  item.completedAt = completed ? dateNow() : null;
  item.updatedAt = dateNow();
  if (completed) recordActivity(data, `Completed ${kind}`, item.title);
}

export function removeItem(data, collection, id) {
  data[collection] = data[collection].filter((item) => item.id !== id);
  for (const name of ['lessons', 'workspaces', 'library', 'exercises', 'projects']) {
    for (const item of data[name]) {
      if (collection === 'topics' && item.topicId === id) item.topicId = '';
      if (item.source?.type === collection && item.source.id === id) item.source = null;
      if (collection === 'workspaces' && item.workspaceId === id) item.workspaceId = '';
      if (collection === 'lessons' && item.lessonId === id) item.lessonId = '';
      if (Array.isArray(item.links)) item.links = item.links.filter((link) => link !== `${collection}:${id}`);
    }
  }
  if (collection === 'exercises') data.attempts = data.attempts.filter((attempt) => attempt.exerciseId !== id);
  if (data.lastView?.id === id) data.lastView = null;
}

export function deleteTopic(data, id) {
  const topic = data.topics.find((item) => item.id === id);
  if (!topic) return;
  for (const child of data.topics) {
    if (child.parentId === id) child.parentId = topic.parentId || '';
  }
  removeItem(data, 'topics', id);
}

export function topicPath(data, id) {
  const names = [];
  const seen = new Set();
  let topic = data.topics.find((item) => item.id === id);
  while (topic && !seen.has(topic.id)) {
    seen.add(topic.id);
    names.unshift(topic.title);
    topic = data.topics.find((item) => item.id === topic.parentId);
  }
  return names.join(' › ');
}

export function topicIds(data, id) {
  const result = new Set([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const topic of data.topics) {
      if (topic.parentId && result.has(topic.parentId) && !result.has(topic.id)) {
        result.add(topic.id);
        changed = true;
      }
    }
  }
  return result;
}
