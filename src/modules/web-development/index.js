import '../../core/syllabus/styles.css';
import './styles.css';
import { createSyllabusData } from '../../core/syllabus/data/storage.js';
import { getLearningProgress } from '../../core/syllabus/dashboard.js';
import { convertLegacy, OUTDATED_SHARED_TOOLS, validateSyllabusDocument, validateWebEntry } from './data/syllabus-data.js';
import { validateFiles } from './utils/index.js';
import { webCommunity } from './data/community.js';
import { SPECIAL_TYPES } from './data/types.js';
import { webGuide } from './guide.js';
import { close, flush, open, renderCurrent } from './features/syllabus.js';

const shared = createSyllabusData('web-development');

function challengeEntries(challenge, data) {
  const saved = data.moduleData?.[`module:web-development:${challenge.id}`];
  if (saved?.schemaVersion === 1) {
    try {
      return convertLegacy(saved, challenge.id).entries;
    } catch {
      return [];
    }
  }
  return (data.entries || []).filter((entry) => entry.challengeId === challenge.id && !entry.deletedAt);
}

export default {
  id: 'web-development',
  name: 'Web Development',
  cardLabel: 'Web Development challenge',
  cardDescription: 'Learn, practise, and build web applications.',
  community: webCommunity,
  guide: webGuide,
  types: SPECIAL_TYPES,
  data: {
    stores: shared.stores,
    outdatedSharedTools: OUTDATED_SHARED_TOOLS,
    validate: validateSyllabusDocument,
    prepareRestore(data) {
      shared.prepareRestore(data);
      const challenges = new Set(
        data.challenges
          .filter((challenge) => challenge.moduleId === 'web-development')
          .map((challenge) => challenge.id),
      );
      for (const entry of data.entries) {
        if (challenges.has(entry.challengeId)) validateWebEntry(entry);
      }
      for (const session of data.sessions) {
        if (challenges.has(session.challengeId) && session.kind === 'coding') {
          if (session.files != null) validateFiles(session.files);
          if (session.results != null && !Array.isArray(session.results)) {
            throw new Error('The backup contains invalid Web Development practice history.');
          }
        }
      }
    },
  },
  getProgress(challenge, data) {
    return getLearningProgress(challengeEntries(challenge, data));
  },
  getCardDetails(challenge, data) {
    const children = challengeEntries(challenge, data).filter((entry) => !entry.parentId);
    const progress = getLearningProgress(children);
    return {
      progress: progress.total
        ? `${progress.completed}/${progress.total} child entries complete`
        : 'No child entries yet',
      activity: challenge.completed ? 'Completed' : 'Active',
    };
  },
  open,
  render: renderCurrent,
  close,
  flush,
};
