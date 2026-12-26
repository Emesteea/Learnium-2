import './styles.css';
import { getLearningProgress } from './dashboard.js';
import { validateData } from './data/storage.js';
import { close, open, renderCurrent } from './features/workspace.js';

export default {
  id: 'web-development',
  name: 'Web Development',
  cardLabel: 'Web Development challenge',
  cardDescription: 'Learn, practise, and build web applications.',
  data: {
    stores: ['settings'],
    validate: validateData,
  },
  getProgress(challenge, data) {
    return getLearningProgress(data.moduleData?.[`module:web-development:${challenge.id}`] || {});
  },
  open,
  render: renderCurrent,
  close,
};
