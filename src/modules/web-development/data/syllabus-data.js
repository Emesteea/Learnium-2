import { openDatabase } from '../../../core/db.js';
import { scheduleAutomaticBackup } from '../../../core/backup.js';
import { clone, dateNow, esc, files, safeUrl, uid, validateFiles } from '../utils/index.js';
import { createWorkspace, validateData, validateTests } from './storage.js';

export const MODULE_ID = 'web-development';
export const documentKey = (challengeId) => `module:${MODULE_ID}:${challengeId}`;

export function starterWeb() {
  return files(
    'index.html',
    '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>My page</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <h1>Hello, web!</h1>\n  <button id="hello">Click me</button>\n  <script src="script.js"></script>\n</body>\n</html>\n',
    'style.css',
    'body {\n  font-family: Arial, sans-serif;\n  padding: 24px;\n}\n',
    'script.js',
    'document.querySelector("#hello").addEventListener("click", () => {\n  console.log("Button clicked");\n});\n',
  );
}

export function starterFor(kind = 'web') {
  if (kind === 'javascript') return files('script.js', 'console.log("Hello, web!");\n');
  if (kind === 'html')
    return files('index.html', '<h1>Hello, web!</h1>\n', 'style.css', 'h1 {\n  color: #1d3558;\n}\n');
  return starterWeb();
}

export function newCode(list, source = null) {
  const ws = createWorkspace({ mode: list.length > 1 ? 'project' : 'quick', files: list, source });
  const { id, title, topicId, createdAt, updatedAt, ...code } = ws;
  return code;
}

export function paragraphs(text = '') {
  return String(text || '')
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => `<p>${esc(part).replace(/\r?\n/g, '<br>')}</p>`)
    .join('');
}

export function isCoding(entry) {
  return entry?.type === 'exercise' && Boolean(entry.web?.coding);
}

export function convertLegacy(legacy, challengeId) {
  validateData(legacy);
  const t = dateNow();
  const ids = new Map();
  const key = (collection, id) => `${collection}:${id}`;
  for (const collection of ['topics', 'lessons', 'workspaces', 'library', 'exercises', 'projects']) {
    for (const item of legacy[collection]) {
      ids.set(key(collection, item.id), `web-development:${challengeId}:${collection}:${item.id}`);
    }
  }
  const mapped = (collection, id) => (id ? ids.get(key(collection, id)) || null : null);
  const workspaces = new Map(legacy.workspaces.map((ws) => [ws.id, ws]));
  const embedded = new Map();

  for (const collection of ['exercises', 'projects']) {
    for (const item of legacy[collection]) {
      if (item.workspaceId && workspaces.has(item.workspaceId) && !embedded.has(item.workspaceId)) {
        embedded.set(item.workspaceId, mapped(collection, item.id));
      }
    }
  }

  function codeFrom(ws) {
    const code = clone(ws);
    delete code.id;
    delete code.title;
    delete code.topicId;
    delete code.createdAt;
    delete code.updatedAt;
    if (ws.source) {
      const owner = mapped(ws.source.type, ws.source.id);
      code.source = owner ? { entryId: owner, ...(ws.source.blockId ? { blockId: ws.source.blockId } : {}) } : null;
    }
    return code;
  }

  const entries = [];
  function add(collection, item, type, fields = {}, parentId = mapped('topics', item.topicId)) {
    const entry = {
      id: mapped(collection, item.id),
      challengeId,
      moduleId: MODULE_ID,
      systemId: MODULE_ID,
      parentId,
      type,
      title: item.title || 'Untitled',
      completed: Boolean(item.completed),
      createdAt: item.createdAt || t,
      updatedAt: item.updatedAt || item.createdAt || t,
      version: 1,
      ...fields,
    };
    entries.push(entry);
    return entry;
  }

  function extraNote(owner, suffix, title, content, parentId) {
    entries.push({
      id: `${owner.id}:${suffix}`,
      challengeId,
      moduleId: MODULE_ID,
      systemId: MODULE_ID,
      parentId,
      type: 'note',
      title,
      content,
      completed: false,
      createdAt: owner.createdAt,
      updatedAt: owner.updatedAt,
      version: 1,
    });
  }

  for (const topic of legacy.topics) {
    const entry = add(
      'topics',
      topic,
      'item',
      {
        description: topic.description || '',
        web: {
          technology: topic.technology || '',
          pathway: topic.pathway || '',
          ...(topic.competency ? { competency: clone(topic.competency) } : {}),
        },
      },
      mapped('topics', topic.parentId),
    );
    if (topic.competency?.note) {
      extraNote(entry, 'competency', `${entry.title} — progress note`, paragraphs(topic.competency.note), entry.id);
    }
  }

  for (const lesson of legacy.lessons) {
    const blocks = clone(lesson.blocks);
    let content = '';
    // Keep the original order: leading explanations become the lesson's rich text.
    while (blocks.length && blocks[0].type === 'text') {
      const block = blocks.shift();
      content += (block.title ? `<h3>${esc(block.title)}</h3>` : '') + paragraphs(block.content || '');
    }
    const entry = add('lessons', lesson, 'lesson', {
      content,
      web: { blocks, prediction: lesson.prediction || '' },
    });
    if (lesson.notes) {
      extraNote(entry, 'notes', `${entry.title} — notes`, paragraphs(lesson.notes), entry.parentId);
    }
  }

  for (const exercise of legacy.exercises) {
    const ws =
      embedded.get(exercise.workspaceId) === mapped('exercises', exercise.id)
        ? workspaces.get(exercise.workspaceId)
        : null;
    add('exercises', exercise, 'exercise', {
      instructions: exercise.instructions || '',
      referenceAnswer: '',
      criteria: [],
      responseEnabled: false,
      web: {
        coding: true,
        kind: exercise.kind || 'coding',
        difficulty: exercise.difficulty || 'beginner',
        files: clone(exercise.files),
        solution: clone(exercise.solution || []),
        tests: clone(exercise.tests || []),
        hints: clone(exercise.hints || []),
        usedHints: Number(exercise.usedHints) || 0,
        usedSolution: Boolean(exercise.usedSolution),
        related: [mapped('lessons', exercise.lessonId)].filter(Boolean),
        code: ws ? codeFrom(ws) : newCode(exercise.files),
      },
    });
  }

  for (const ws of legacy.workspaces) {
    if (embedded.has(ws.id)) continue;
    add('workspaces', ws, 'coding-workspace', { web: { code: codeFrom(ws) } });
  }

  for (const project of legacy.projects) {
    const ws =
      embedded.get(project.workspaceId) === mapped('projects', project.id) ? workspaces.get(project.workspaceId) : null;
    add('projects', project, 'project', {
      description: project.description || '',
      web: {
        kind: project.kind === 'external' ? 'external' : 'internal',
        repositoryUrl: project.repositoryUrl || '',
        deploymentUrl: project.deploymentUrl || '',
        tasks: clone(project.tasks || []),
        documentation: project.documentation || '',
        code: ws ? codeFrom(ws) : project.kind === 'external' ? null : newCode(starterWeb()),
      },
    });
  }

  for (const item of legacy.library) {
    let content = paragraphs(item.description || '');
    if (item.url && safeUrl(item.url)) {
      content += `<p><a href="${esc(safeUrl(item.url))}">${esc(item.url)}</a></p>`;
    }
    if (item.expectedOutput) content += `<h3>Expected output</h3>${paragraphs(item.expectedOutput)}`;
    if (item.explanation) content += `<h3>Explanation</h3>${paragraphs(item.explanation)}`;
    const tags = [item.language, item.category, ...(item.tags || [])].filter(Boolean);
    if (tags.length) content += `<p>Tags: ${esc([...new Set(tags)].join(', '))}</p>`;
    const related = [];
    for (const link of item.links || []) {
      const index = link.indexOf(':');
      const target = mapped(link.slice(0, index), link.slice(index + 1));
      if (target) related.push(target);
    }
    if (item.source) {
      const target =
        embedded.get(item.source.type === 'workspaces' ? item.source.id : '') ||
        mapped(item.source.type, item.source.id);
      if (target && !related.includes(target)) related.push(target);
    }
    add('library', item, 'note', {
      content,
      web: {
        blocks: item.files?.length ? [{ id: uid(), type: 'code', title: 'Saved code', files: clone(item.files) }] : [],
        related,
      },
    });
  }

  // Present each lesson followed by its exercises, while retaining topic order.
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const groups = new Map();
  for (const entry of entries) {
    const parent = entry.parentId || '';
    if (!groups.has(parent)) groups.set(parent, []);
    groups.get(parent).push(entry);
  }
  for (const [parent, group] of groups) {
    let ordered = group;
    if (parent) {
      ordered = [];
      const used = new Set();
      const push = (entry) => {
        if (entry && !used.has(entry.id)) {
          used.add(entry.id);
          ordered.push(entry);
        }
      };
      for (const lesson of group.filter((entry) => entry.type === 'lesson')) {
        push(lesson);
        for (const candidate of group) {
          if (candidate.id === `${lesson.id}:notes`) push(candidate);
          if (candidate.type === 'exercise' && candidate.web?.related?.includes(lesson.id)) push(candidate);
        }
      }
      for (const entry of group) {
        if (entry.type !== 'item') push(entry);
      }
      for (const entry of group) push(entry);
    }
    ordered.forEach((entry, index) => {
      byId.get(entry.id).sortOrder = index;
      byId.get(entry.id).originalOrder = index;
    });
  }

  const sessions = [];
  const orphanAttempts = [];
  for (const attempt of legacy.attempts) {
    const entryId = mapped('exercises', attempt.exerciseId);
    if (!entryId) {
      orphanAttempts.push(clone(attempt));
      continue;
    }
    sessions.push({
      id: `web-development:${challengeId}:attempts:${attempt.id}`,
      challengeId,
      moduleId: MODULE_ID,
      systemId: MODULE_ID,
      entryId,
      kind: 'coding',
      startedAt: attempt.createdAt || t,
      completedAt: attempt.createdAt || t,
      status: 'completed',
      durationSeconds: 0,
      selfCompleted: Boolean(attempt.passed),
      files: clone(attempt.files),
      results: clone(attempt.results),
      manual: Boolean(attempt.manual),
      usedHints: Number(attempt.usedHints) || 0,
      usedSolution: Boolean(attempt.usedSolution),
    });
  }

  return {
    entries,
    sessions,
    document: {
      schemaVersion: 2,
      sorts: {},
      preferences: clone(legacy.preferences || { split: 50, codeTheme: 'dark' }),
      ...(legacy.activity?.length ? { previousActivity: clone(legacy.activity) } : {}),
      ...(orphanAttempts.length ? { previousAttempts: orphanAttempts } : {}),
    },
  };
}

// Read and convert in one transaction so two tabs cannot migrate the same challenge twice.
export async function initializeSyllabus(challengeId, starter = null) {
  const db = await openDatabase();
  const key = documentKey(challengeId);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['settings', 'entries', 'sessions'], 'readwrite');
    const settings = tx.objectStore('settings');
    let result = null;
    let failure = null;
    const request = settings.get(key);
    request.onsuccess = () => {
      try {
        const saved = request.result?.value;
        if (starter) {
          if (saved && saved.schemaVersion !== 2)
            throw new Error('Reopen this challenge to convert its saved content.');
          const converted = convertLegacy(starter, challengeId);
          for (const entry of converted.entries) tx.objectStore('entries').add(entry);
          result = { writes: { entries: converted.entries } };
          return;
        }
        if (saved?.schemaVersion === 2) return;
        if (saved && saved.schemaVersion == null && saved.version === 1) {
          const value = { schemaVersion: 2, sorts: saved.sorts || {}, preferences: { split: 50, codeTheme: 'dark' } };
          settings.put({ key, value });
          result = { writes: { settings: [{ key, value }] } };
          return;
        }
        if (!saved) {
          const value = { schemaVersion: 2, sorts: {}, preferences: { split: 50, codeTheme: 'dark' } };
          settings.put({ key, value });
          result = { writes: { settings: [{ key, value }] } };
          return;
        }
        const converted = convertLegacy(saved, challengeId);
        for (const entry of converted.entries) tx.objectStore('entries').add(entry);
        for (const session of converted.sessions) tx.objectStore('sessions').add(session);
        settings.put({ key, value: converted.document });
        result = {
          writes: {
            entries: converted.entries,
            sessions: converted.sessions,
            settings: [{ key, value: converted.document }],
          },
        };
      } catch (error) {
        failure = error;
        tx.abort();
      }
    };
    tx.oncomplete = () => {
      if (result) scheduleAutomaticBackup();
      resolve(result);
    };
    tx.onerror = tx.onabort = () => reject(failure || tx.error || new Error('Could not open Web Development content.'));
  });
}

function fail() {
  throw new Error('The backup contains invalid Web Development content.');
}

export function validateWebEntry(entry) {
  const web = entry.web;
  if (['coding-workspace', 'project', 'developer-utility', 'code-snippet'].includes(entry.type) && !web) fail();
  if (web == null) return;
  if (typeof web !== 'object' || Array.isArray(web)) fail();
  for (const name of [
    'prediction',
    'documentation',
    'repositoryUrl',
    'deploymentUrl',
    'utility',
    'input',
    'technology',
    'pathway',
  ]) {
    if (web[name] != null && typeof web[name] !== 'string') fail();
  }
  for (const name of ['repositoryUrl', 'deploymentUrl']) {
    if (web[name] && !safeUrl(web[name])) fail();
  }
  if (web.code != null) {
    validateFiles(web.code.files);
    validateFiles(web.code.original);
    validateFiles(web.code.checkpoint);
  }
  if (entry.type === 'coding-workspace' && !web.code) fail();
  if (entry.type === 'code-snippet') {
    if (!web.snippet || typeof web.snippet !== 'object' || Array.isArray(web.snippet)) fail();
    for (const name of ['html', 'css', 'javascript', 'mode', 'expectedOutput', 'explanation', 'theme']) {
      if (web.snippet[name] != null && typeof web.snippet[name] !== 'string') fail();
    }
    if (web.snippet.tags != null && (!Array.isArray(web.snippet.tags) || web.snippet.tags.some((tag) => typeof tag !== 'string'))) fail();
  }
  if (web.blocks != null) {
    if (!Array.isArray(web.blocks)) fail();
    for (const block of web.blocks) {
      if (!block || typeof block.id !== 'string' || !['text', 'code', 'link'].includes(block.type)) fail();
      for (const name of ['content', 'title', 'url']) {
        if (block[name] != null && typeof block[name] !== 'string') fail();
      }
      if (block.type === 'code') validateFiles(block.files);
      if (block.type === 'link' && !safeUrl(block.url)) fail();
    }
  }
  if (web.coding) {
    validateFiles(web.files);
    validateFiles(web.solution || [], { allowEmpty: true });
    validateTests(web.tests || []);
    if (web.hints != null && (!Array.isArray(web.hints) || web.hints.some((hint) => typeof hint !== 'string'))) fail();
  }
  if (entry.type === 'project') {
    if (!Array.isArray(web.tasks)) fail();
    for (const task of web.tasks) {
      if (!task || typeof task.id !== 'string' || typeof task.title !== 'string') fail();
      if (task.milestone != null && typeof task.milestone !== 'string') fail();
    }
  }
  if (web.related != null && (!Array.isArray(web.related) || web.related.some((id) => typeof id !== 'string'))) fail();
}

export function validateSyllabusDocument(value) {
  if (value?.schemaVersion === 2) {
    if (value.sorts !== undefined && (!value.sorts || typeof value.sorts !== 'object' || Array.isArray(value.sorts)))
      fail();
    if (value.preferences != null && (typeof value.preferences !== 'object' || Array.isArray(value.preferences)))
      fail();
    return value;
  }
  return validateData(value);
}
