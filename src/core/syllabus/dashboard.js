import { renderModuleDashboard } from '../module-dashboard.js';
import { formatDate } from '../utils.js';
import { TYPES, duration } from './utils/index.js';

const array = (value) => (Array.isArray(value) ? value : []);

export function getLearningProgress(entries = []) {
  const rows = array(entries).filter((entry) => !entry.deletedAt);
  return { completed: rows.filter((entry) => entry.completed).length, total: rows.length };
}

export function getDashboardData(entries = [], sessions = [], title = 'This challenge at a glance') {
  const rows = array(entries).filter((entry) => !entry.deletedAt);
  const practice = array(sessions);
  const time = practice.reduce((sum, session) => sum + (Number(session.durationSeconds) || 0), 0);
  const quizzes = practice.filter((session) => session.kind === 'quiz');
  const completedQuizzes = quizzes.filter((session) => session.status === 'completed');
  const questions = completedQuizzes.reduce((sum, session) => sum + (Number(session.total) || 0), 0);
  const correct = completedQuizzes.reduce((sum, session) => sum + (Number(session.correct) || 0), 0);
  const metric = (id) => {
    const type = TYPES.find((item) => item.id === id);
    return {
      id,
      label: type.plural,
      icon: type.icon,
      ...getLearningProgress(rows.filter((entry) => entry.type === id)),
    };
  };
  const recent = [...practice]
    .sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')))
    .slice(0, 3);

  return {
    title,
    progress: {
      ...getLearningProgress(rows),
      unit: 'entries',
      emptyText: 'No entries yet',
      emptyDetail: 'Add lessons or other content to track progress',
    },
    activity: practice.length
      ? [
          { value: practice.length, label: `practice session${practice.length === 1 ? '' : 's'}` },
          { value: duration(time), label: 'spent practising' },
        ]
      : [],
    metrics: ['lesson', 'note', 'quiz', 'flashcards', 'exercise', 'link', 'task', 'milestone', 'timetable', 'drawing'].map(metric),
    insights: [
      {
        title: 'Practice results',
        items: [
          { label: 'Quiz attempts', value: quizzes.length },
          {
            label: 'Quiz accuracy',
            value: questions ? `${Math.round((correct / questions) * 100)}%` : null,
            description: questions ? 'Across completed quizzes' : 'Complete a quiz to see accuracy',
          },
          {
            label: 'Flashcard reviews',
            value: practice.filter((session) => session.kind === 'flashcards').length,
          },
          {
            label: 'Exercise sessions',
            value: practice.filter((session) => session.kind === 'exercise').length,
          },
        ],
      },
      {
        title: 'Recent activity',
        items: recent.map((session) => ({
          label: TYPES.find((type) => type.id === session.kind)?.label || (session.kind === 'coding' ? 'Coding exercise' : 'Practice'),
          value: rows.find((entry) => entry.id === session.entryId)?.title || 'Learning content',
          description: session.completedAt ? formatDate(String(session.completedAt).slice(0, 10)) : '',
        })),
        emptyMessage: 'Practise a quiz, flashcards, or an exercise to see recent activity.',
      },
    ],
    details: [metric('item'), metric('material')],
  };
}

export function dashboardPanel(entries, title, sessions = []) {
  return renderModuleDashboard(getDashboardData(entries, sessions, title));
}
