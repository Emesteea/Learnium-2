import { escapeHtml } from './utils.js';
import { duration } from './syllabus/utils/index.js';
import { listDisciplines, getModule, getChallengeModuleId } from './modules.js';
import { moduleColor, moduleIcon } from './module-colors.js';

const MODULES_SHOWN = 6;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function getChallengeProgress(challenge, data) {
  if (challenge.completed) return 1;
  const progress = getModule(getChallengeModuleId(challenge))?.getProgress?.(challenge, data);
  if (progress?.percent != null) {
    const percent = progress.percent;
    return typeof percent === 'number' && Number.isFinite(percent) ? Math.max(0, Math.min(1, percent / 100)) : 0;
  }
  const total = Number(progress?.total) || 0;
  const completed = Number(progress?.completed) || 0;
  if (total <= 0) return 0;
  return Math.max(0, Math.min(1, completed / total));
}

const averageProgress = (challenges, data) =>
  Math.round(challenges.reduce((sum, challenge) => sum + getChallengeProgress(challenge, data), 0) / challenges.length * 100);

const practiceTime = (seconds) => (seconds > 0 ? duration(seconds) : '0m');

function moduleName(id) {
  if (getModule(id)) return getModule(id).name;
  return `${listDisciplines().find((discipline) => discipline.id === id)?.name || id} (unavailable)`;
}

// Everything here has the same meaning in every module. Specialised statistics stay inside each challenge.
export function dashboardSummary(challenges, data, now = Date.now()) {
  if (!challenges.length) return null;
  const groups = new Map();
  const owner = new Map();
  for (const challenge of challenges) {
    const id = getChallengeModuleId(challenge);
    if (!groups.has(id)) groups.set(id, { id, challenges: [], lastUsed: '' });
    const group = groups.get(id);
    group.challenges.push(challenge);
    owner.set(challenge.id, group);
  }
  const used = (challengeId, at) => {
    const group = owner.get(challengeId);
    if (group && String(at || '') > group.lastUsed) group.lastUsed = String(at);
  };

  const entryOwners = new Map();
  for (const entry of data.entries || []) {
    entryOwners.set(entry.id, entry.challengeId);
    if (!entry.deletedAt) used(entry.challengeId, entry.updatedAt);
  }
  const entries = { completed: 0, total: 0 };
  for (const challenge of challenges) {
    used(challenge.id, challenge.updatedAt || challenge.createdAt);
    const progress = getModule(getChallengeModuleId(challenge))?.getProgress?.(challenge, data);
    entries.completed += Number(progress?.completed) || 0;
    entries.total += Number(progress?.total) || 0;
  }

  const practice = { total: 0, week: 0 };
  for (const session of data.sessions || []) {
    const challengeId = session.challengeId || entryOwners.get(session.entryId);
    if (!owner.has(challengeId)) continue;
    const at = session.completedAt || session.startedAt;
    const seconds = Math.max(0, Number(session.durationSeconds) || 0);
    practice.total += seconds;
    if (Date.parse(at) >= now - WEEK_MS) practice.week += seconds;
    used(challengeId, at);
  }

  return {
    percent: averageProgress(challenges, data),
    completed: challenges.filter((challenge) => challenge.completed).length,
    total: challenges.length,
    entries,
    practice,
    modules: [...groups.values()]
      .sort((a, b) => b.lastUsed.localeCompare(a.lastUsed))
      .map((group) => ({
        id: group.id,
        name: moduleName(group.id),
        percent: averageProgress(group.challenges, data),
        completed: group.challenges.filter((challenge) => challenge.completed).length,
        total: group.challenges.length,
      })),
  };
}

function moduleMarkup(module) {
  return `<li class="dashboard-module" data-dashboard-module="${escapeHtml(module.id)}" style="--module-color:${moduleColor(module.id)};--progress:${module.percent}%">
      <div class="dashboard-ring dashboard-ring-module"><span>${module.percent}%</span></div>
      <strong>${escapeHtml(module.name)}</strong>
      <small>${module.completed}/${module.total} complete</small>
      <b class="dashboard-module-percent">${module.percent}%</b>
      <div class="dashboard-module-bar" aria-hidden="true"></div>
    </li>`;
}

export function globalDashboard(challenges, data, { showAll = false } = {}) {
  const summary = dashboardSummary(challenges, data);
  if (!summary) return '';
  const single = summary.modules.length === 1 ? summary.modules[0] : null;
  const active = summary.total - summary.completed;
  const title = single ? `${moduleIcon(single.id)} ${escapeHtml(single.name)}` : 'Overall learning progress';
  const metrics = [
    ['Challenges complete', `${summary.completed} of ${summary.total}`],
    ['Entries complete', summary.entries.total ? `${summary.entries.completed} of ${summary.entries.total}` : '0'],
    ['Practice time', practiceTime(summary.practice.total)],
    ['Practice in the last 7 days', practiceTime(summary.practice.week)],
  ];
  const shown = showAll ? summary.modules : summary.modules.slice(0, MODULES_SHOWN);

  return `<section class="dashboard-panel global-dashboard${single ? ' is-single' : ''}" aria-label="Learning progress"${single ? ` style="--module-color:${moduleColor(single.id)};--progress:${summary.percent}%"` : ''}>
    <div class="dashboard-progress-summary"><strong>${title}</strong><div class="dashboard-progress-row"><div class="dashboard-ring${single ? ' dashboard-ring-module' : ''}" style="--progress:${summary.percent}%"><span>${summary.percent}%</span></div><b>${active} active ${active === 1 ? 'challenge' : 'challenges'}</b>${single ? `<b class="dashboard-module-percent">${summary.percent}%</b>` : ''}</div>${single ? '<div class="dashboard-module-bar" aria-hidden="true"></div>' : ''}</div>
    <dl class="dashboard-metrics">${metrics.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
    ${single ? '' : `<ul class="dashboard-modules" aria-label="Progress by module">${shown.map(moduleMarkup).join('')}</ul>`}
    ${summary.modules.length > MODULES_SHOWN ? `<button type="button" class="text-button dashboard-show-all" id="dashboard-show-all" aria-expanded="${showAll}">${showAll ? 'Show fewer' : `Show all ${summary.modules.length} modules`}</button>` : ''}
  </section>`;
}
