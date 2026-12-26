import { formatDate } from '../../core/utils.js';

// Replace these calculations with measurements that suit this discipline.
// Both the module dashboard and the global dashboard use this progress value.
export function getLearningProgress(saved = { items: [] }) {
  const items = saved?.items || [];
  return {
    completed: items.filter((item) => item.completed).length,
    total: items.length,
  };
}

export function getDashboardData(saved = { items: [] }) {
  const items = saved?.items || [];
  const progress = getLearningProgress(saved);
  const recent = items
    .filter((item) => item.updatedAt)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 3);

  return {
    title: 'This challenge at a glance',
    progress: { ...progress, unit: 'items' },
    activity: saved?.updatedAt
      ? [{ label: `Last updated ${formatDate(saved.updatedAt.slice(0, 10))}` }]
      : [],
    // Replace these examples with meaningful discipline-specific metrics.
    metrics: [
      { id: 'items', label: 'Learning items', ...progress },
      { id: 'completed', label: 'Completed items', value: progress.completed },
      { id: 'remaining', label: 'Remaining items', value: progress.total - progress.completed },
    ],
    insights: [
      {
        title: 'Recent activity',
        items: recent.map((item) => ({
          label: item.completed ? 'Completed' : 'Updated',
          value: item.title,
        })),
        emptyMessage: 'Add or update content to see recent activity.',
      },
    ],
    details: items.length
      ? [{ id: 'total', label: 'Total learning items', value: items.length }]
      : [],
  };
}
