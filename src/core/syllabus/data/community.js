import { TYPES } from '../utils/index.js';
import { invalid, isObject, list, pick } from '../../community/content.js';

const common = {
  description: 'string',
  content: 'rich',
  instructions: 'string',
  referenceAnswer: 'string',
  source: 'string',
  tags: 'strings',
  detail: 'string',
  criteria: 'strings',
  responseEnabled: 'boolean',
  objectives: 'string',
  examples: 'string',
  resources: 'string',
  related: 'string',
};

export function createSyllabusCommunity(moduleId, options = {}) {
  const types = [...TYPES, ...(options.types || [])];
  const allowed = new Set(types.map((type) => type.id));
  return {
    types,
    attachments: true,
    options: options.options || [],
    prepare: options.prepare,
    entry(entry, context) {
      if (!allowed.has(entry.type)) invalid(`This challenge contains an unsupported content type: ${entry.type}.`);
      const result = pick(entry, common);
      if (entry.questions != null) {
        result.questions = list(entry.questions, 'quiz').map((question) => {
          if (!isObject(question)) invalid();
          const source = { ...question };
          if (typeof source.answer === 'boolean' || typeof source.answer === 'number') source.answer = String(source.answer);
          const cleaned = pick(source, {
            kind: 'string', prompt: 'string', options: 'strings', answer: 'string',
            accepted: 'strings', caseSensitive: 'boolean', explanation: 'string',
          });
          if (cleaned.kind && !['mcq', 'truefalse', 'typed'].includes(cleaned.kind)) invalid('This challenge contains an unsupported quiz question.');
          return cleaned;
        });
      }
      if (entry.cards != null) {
        result.cards = list(entry.cards, 'flashcard deck').map((card) =>
          pick(card, { prompt: 'string', answer: 'string', explanation: 'string' }));
      }
      if (entry.assetId) {
        const assetId = context.assets.get(entry.assetId);
        if (!assetId) invalid(`The file for “${entry.title || 'Material'}” is missing.`);
        result.assetId = assetId;
      } else if (entry.type === 'material') {
        invalid(`The file for “${entry.title || 'Reference'}” is missing.`);
      }
      if (entry.links != null) result.links = list(entry.links, 'link').map((link) => pick(link, { title: 'string', url: 'string', description: 'string', tags: 'strings' }));
      if (entry.tasks != null) result.tasks = list(entry.tasks, 'task').map((task) => pick(task, { title: 'string', description: 'string', startDate: 'string', dueDate: 'string', done: 'boolean' }));
      if (entry.milestones != null) result.milestones = list(entry.milestones, 'milestone').map((item) => pick(item, { title: 'string', date: 'string', status: 'string', description: 'string', relatedTasks: 'strings' }));
      if (entry.slots != null) result.slots = list(entry.slots, 'timetable').map((slot) => pick(slot, { day: 'string', start: 'string', end: 'string', activity: 'string' }));
      if (entry.timelineView) result.timelineView = entry.timelineView;
      if (entry.notes) result.notes = entry.notes;
      if (entry.drawing != null) result.drawing = entry.drawing;
      if (options.fields) Object.assign(result, pick(entry, options.fields));
      if (options.extend) Object.assign(result, options.extend(entry, context));
      return result;
    },
    identify(entry) {
      return { moduleId, systemId: options.systemId || moduleId };
    },
    document(challengeId) {
      return options.document ? [{ key: `module:${moduleId}:${challengeId}`, value: options.document() }] : [];
    },
  };
}
