import { formatDuration } from '../../core/utils.js';
import { renderModuleDashboard } from '../../core/module-dashboard.js';

export function dashboardPanel(entries, title, sessions = [], types = []) {
  const practiceTime = sessions.reduce((sum, session) => sum + (session.durationSeconds || 0), 0);
  const activity = sessions.length
    ? [
        { value: sessions.length, label: `practice session${sessions.length === 1 ? '' : 's'}` },
        { value: formatDuration(practiceTime), label: 'spent practising' },
      ]
    : [
        { label: 'No practice sessions yet' },
        { label: '0s spent practising' },
      ];

  return renderModuleDashboard({
    title,
    progress: {
      completed: entries.filter((entry) => entry.completed).length,
      total: entries.length,
      unit: 'entries',
      emptyText: 'No entries yet',
      emptyDetail: 'Add lessons to track progress',
    },
    activity: sessions.length || title.includes('challenge') ? activity : undefined,
    metrics: types.map((type) => {
      const typed = entries.filter((entry) => entry.type === type.id);
      return {
        id: type.id,
        label: type.plural || `${type.label}s`,
        icon: type.icon,
        completed: typed.filter((entry) => entry.completed).length,
        total: typed.length,
      };
    }),
  });
}
