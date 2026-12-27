import { createSyllabusCommunity } from '../../../core/syllabus/data/community.js';
import { invalid, isObject, list, pick } from '../../../core/community/content.js';
import { clone, safeUrl, validateFiles } from '../utils/index.js';
import { validateTests } from './storage.js';
import { convertLegacy, validateWebEntry } from './syllabus-data.js';

const TYPES = [
  { id: 'coding-workspace', label: 'Coding Workspace' },
  { id: 'project', label: 'Project' },
  { id: 'developer-utility', label: 'Developer Utility' },
  { id: 'code-snippet', label: 'Code Snippet' },
];

function codeFiles(value, allowEmpty = false) {
  validateFiles(value, { allowEmpty });
  return value.map((file) => ({ id: file.id, path: file.path, content: file.content }));
}

function url(value) {
  if (typeof value !== 'string') invalid('This challenge contains an invalid link.');
  if (!value) return '';
  const safe = safeUrl(value);
  if (!safe) invalid('This challenge contains an invalid link.');
  return safe;
}

export const webCommunity = createSyllabusCommunity('web-development', {
  types: TYPES,
  options: [
    {
      id: 'currentCode',
      label: 'Publish the current code in coding exercises and projects',
      description: 'By default, coding exercises and projects start from their original code. Standalone Coding Workspaces publish their current code.',
    },
  ],
  prepare(data, challenge) {
    const document = data.settings.find((row) => row.key === `module:web-development:${challenge.id}`)?.value;
    if (document?.schemaVersion !== 1) return data;
    const converted = convertLegacy(document, challenge.id);
    return {
      ...data,
      entries: [...data.entries.filter((entry) => entry.challengeId !== challenge.id), ...converted.entries],
    };
  },
  extend(entry, context) {
    if (entry.web == null) {
      validateWebEntry(entry);
      return {};
    }
    if (!isObject(entry.web)) invalid();
    const source = entry.web;
    const web = pick(source, {
      prediction: 'string', documentation: 'string', repositoryUrl: url, deploymentUrl: url,
      utility: 'string', technology: 'string', pathway: 'string', coding: 'boolean',
      kind: 'string', difficulty: 'string', hints: 'strings',
    });
    if (source.files != null) web.files = codeFiles(source.files);
    if (source.solution != null) web.solution = codeFiles(source.solution, true);
    if (source.tests != null) {
      validateTests(source.tests);
      web.tests = source.tests.map((test) => pick(test, {
        id: 'string', type: 'string', label: 'string', functionName: 'string', args: 'string',
        expected: 'string', selector: 'string', property: 'string', check: 'string', click: 'string',
      }));
    }
    if (source.blocks != null) {
      web.blocks = list(source.blocks, 'lesson blocks').map((block) => {
        if (!isObject(block) || typeof block.id !== 'string' || !['text', 'code', 'link'].includes(block.type)) invalid();
        const cleaned = { id: block.id, type: block.type, ...pick(block, { content: 'string', title: 'string', url }) };
        if (block.type === 'code') cleaned.files = codeFiles(block.files);
        return cleaned;
      });
    }
    if (source.tasks != null) {
      web.tasks = list(source.tasks, 'project tasks').map((task) => {
        if (!isObject(task) || typeof task.id !== 'string' || typeof task.title !== 'string') invalid();
        return { id: task.id, title: task.title, ...pick(task, { milestone: 'string' }), completed: false };
      });
    }
    if (source.related != null) {
      web.related = list(source.related, 'related content').map((id) => context.entries.get(id)).filter(Boolean);
    }
    if (source.snippet != null) {
      if (!isObject(source.snippet)) invalid();
      web.snippet = {
        ...pick(source.snippet, {
          html: 'string', css: 'string', javascript: 'string', mode: 'string',
          expectedOutput: 'string', explanation: 'string', theme: 'string',
        }),
        tags: source.snippet.tags == null ? [] : list(source.snippet.tags, 'snippet tags').map((tag) => {
          if (typeof tag !== 'string') invalid();
          return tag;
        }),
      };
    }
    if (source.code != null) {
      if (!isObject(source.code)) invalid();
      let initial;
      if (entry.type === 'exercise' && source.coding) {
        initial = context.exporting && context.options.currentCode ? source.code.files : (source.files || source.code.original);
      } else if (entry.type === 'project') {
        initial = context.exporting && context.options.currentCode ? source.code.files : source.code.original;
      } else {
        initial = source.code.files;
      }
      const files = codeFiles(initial);
      const origin = source.code.source;
      web.code = {
        mode: source.code.mode === 'project' ? 'project' : 'quick',
        files,
        original: clone(files),
        checkpoint: clone(files),
        activeFileId: files.some((file) => file.id === source.code.activeFileId) ? source.code.activeFileId : files[0]?.id || '',
        source: isObject(origin) && context.entries.has(origin.entryId)
          ? { entryId: context.entries.get(origin.entryId), ...(typeof origin.blockId === 'string' ? { blockId: origin.blockId } : {}) }
          : null,
        inputs: '{}',
        network: false,
        autoRun: null,
      };
    } else if (Object.hasOwn(source, 'code')) {
      web.code = null;
    }
    if (source.coding) {
      web.usedHints = 0;
      web.usedSolution = false;
    }
    validateWebEntry({ ...entry, web });
    return { web };
  },
  document: () => ({ schemaVersion: 2, sorts: {}, preferences: { split: 50, codeTheme: 'dark' } }),
});
