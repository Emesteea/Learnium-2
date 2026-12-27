import { close, flush, open, renderCurrent } from './syllabus.js';
import { chessData } from './data.js';
import { chessCommunity } from './community.js';
import { countDirect, formatDate } from '../../core/utils.js';
import { REQUIRED_COMMON_TOOL_IDS } from '../../core/syllabus/common-tools.js';

export default {
  id: 'chess',
  name: 'Chess',
  commonTools: REQUIRED_COMMON_TOOL_IDS,
  cardLabel: 'Chess challenge',
  cardDescription: 'A personal learning programme.',
  getProgress(challenge, data) {
    const count = countDirect(data.entries.filter((entry) => entry.challengeId === challenge.id && !entry.deletedAt));
    return { completed: count.complete, total: count.total };
  },
  getCardDetails(challenge, data) {
    const count = countDirect(data.entries.filter((entry) => entry.challengeId === challenge.id && !entry.parentId && !entry.deletedAt));
    const sessions = data.sessions.filter((session) => session.challengeId === challenge.id && session.status === 'completed');
    const latest = sessions.sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''))[0];
    return {
      progress: count.total ? `${count.complete}/${count.total} child entries complete` : 'No child entries yet',
      activity: `${sessions.length} training session${sessions.length === 1 ? '' : 's'}${latest ? ` · ${formatDate(latest.completedAt?.slice(0, 10))}` : ''}`,
    };
  },
  data: chessData,
  community: chessCommunity,
  open,
  render: renderCurrent,
  close,
  flush,
};
