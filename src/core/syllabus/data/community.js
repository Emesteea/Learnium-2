import { isSharedType, syllabusTypes } from '../utils/index.js';
import { invalid, isObject, list, pick, richText, text } from '../../community/content.js';
import { headingNumberingOf, pageNumberingOf } from '../reading.js';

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
};

export function createSyllabusCommunity(moduleId, options = {}) {
  const types = syllabusTypes(moduleId, options.types || []);
  const allowed = new Set(types.map((type) => type.id));
  return {
    types,
    attachments: true,
    options: options.options || [],
    prepare: options.prepare,
    entry(entry, context) {
      if (!allowed.has(entry.type)) invalid(`This challenge contains an unsupported content type: ${entry.type}.`);
      const result = pick(entry, common);
      if (entry.type === 'lesson') {
        if (Array.isArray(entry.pages) && entry.pages.length) {
          result.pages = entry.pages.map((page, index) => {
            if (!isObject(page)) invalid('This challenge contains an invalid lesson page.');
            return {
              title: text(page.title || `Page ${index + 1}`, 'page title') || `Page ${index + 1}`,
              content: richText(page.content || ''),
            };
          });
          result.content = result.pages.map((page) => page.content).join('');
        }
        const numbering = headingNumberingOf(entry.headingNumbering);
        if (numbering !== 'none') result.headingNumbering = numbering;
        const pageNumbering = pageNumberingOf(entry.pageNumbering);
        if (pageNumbering !== '1') result.pageNumbering = pageNumbering;
      }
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
        if (!assetId) invalid(`The file for “${entry.title || 'Reference'}” is missing.`);
        result.assetId = assetId;
      } else if (entry.type === 'material') {
        invalid(`The file for “${entry.title || 'Reference'}” is missing.`);
      }
      if (!isSharedType(entry.type)) {
        if (options.fields) Object.assign(result, pick(entry, options.fields));
        if (options.extend) Object.assign(result, options.extend(entry, context));
      }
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
