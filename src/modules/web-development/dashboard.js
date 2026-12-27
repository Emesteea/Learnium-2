import { renderModuleDashboard } from '../../core/module-dashboard.js';
import { getDashboardData as sharedDashboard, getLearningProgress } from '../../core/syllabus/dashboard.js';

export { getLearningProgress };

export function dashboardPanel(entries, title, sessions = []) {
  const rows = entries.filter((entry) => !entry.deletedAt);
  const data = sharedDashboard(rows, sessions, title);
  const metric = (id, label, icon) => ({
    id,
    label,
    icon,
    ...getLearningProgress(rows.filter((entry) => entry.type === id)),
  });
  data.metrics = [
    metric('lesson', 'Lessons', '▤'),
    metric('exercise', 'Exercises', '✍'),
    metric('coding-workspace', 'Coding Workspaces', '⌨'),
    metric('code-snippet', 'Code Snippets', '</>'),
    metric('project', 'Projects', '◆'),
    metric('note', 'Notes', '✎'),
  ];
  data.details.push(metric('developer-utility', 'Developer Utilities', '⚙'));
  const coding = sessions.filter((session) => session.kind === 'coding');
  data.insights[0].items.push({ label: 'Coding checks', value: coding.length });
  return renderModuleDashboard(data);
}
