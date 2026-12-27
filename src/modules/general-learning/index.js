import '../../core/syllabus/styles.css';
import { formatDate } from '../../core/utils.js';
import { generalData } from './data/storage.js';
import { createSyllabusCommunity } from '../../core/syllabus/data/community.js';
import { getLearningProgress } from './dashboard.js';
import { open, renderCurrent, close, flush } from './features/workspace.js';
import { duration } from './utils/index.js';
import { REQUIRED_COMMON_TOOL_IDS } from '../../core/syllabus/common-tools.js';

export default {
  id: 'general-learning',
  name: 'General',
  commonTools: REQUIRED_COMMON_TOOL_IDS,
  cardLabel: 'General challenge',
  cardDescription: 'A personal learning programme.',
  data: generalData,
  community: createSyllabusCommunity('general-learning', { systemId: 'general' }),

  getProgress(challenge, data) {
    return getLearningProgress((data.entries || []).filter((entry) => entry.challengeId === challenge.id));
  },

  getCardDetails(challenge, data) {
    const children = (data.entries || []).filter(
      (entry) => entry.challengeId === challenge.id && !entry.parentId && !entry.deletedAt,
    );
    const progress = getLearningProgress(children);
    const sessions = (data.sessions || []).filter((session) => session.challengeId === challenge.id);
    const time = sessions.reduce((sum, session) => sum + (Number(session.durationSeconds) || 0), 0);
    const latest = [...sessions].sort((a, b) =>
      String(b.completedAt || '').localeCompare(String(a.completedAt || '')),
    )[0];
    return {
      progress: progress.total
        ? `${progress.completed}/${progress.total} child entries complete`
        : 'No child entries yet',
      activity: `${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'} · ${duration(time)}${
        latest?.completedAt ? ` · ${formatDate(String(latest.completedAt).slice(0, 10))}` : ''
      }`,
    };
  },

  open,
  render: renderCurrent,
  close,
  flush,
};
