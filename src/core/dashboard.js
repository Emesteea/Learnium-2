import { escapeHtml, formatDate, naturalCompare } from './utils.js';
import { duration } from './syllabus/utils/index.js';
import { listDisciplines, getModule, getChallengeModuleId } from './modules.js';
import { moduleColor, moduleIcon } from './module-colors.js';
import { quickOpen } from './selection-nav.js';

const MODULES_SHOWN = 6;
const ROWS_SHOWN = 8;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const CHART_DAYS = 14;
const UPCOMING_DAYS = 14;
const IDLE_DAYS = 14;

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

const time = (value) => Date.parse(value || '') || 0;
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// Calendar days in the learner's own time zone, numbered so that daylight saving cannot shift them.
function dayNumber(at) {
  const date = new Date(at);
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}
function targetDay(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  return match ? Math.round(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / DAY_MS) : null;
}
const dayKey = (day) => new Date(day * DAY_MS).toISOString().slice(0, 10);
const shortDate = (at) => (at ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(at)) : '—');

function streaks(days, today) {
  let current = 0;
  // A streak is still alive until the end of the day after the last practice.
  for (let day = days.has(today) ? today : today - 1; days.has(day); day -= 1) current += 1;
  let longest = 0;
  let run = 0;
  let previous = null;
  for (const day of [...days.keys()].sort((a, b) => a - b)) {
    run = previous !== null && day === previous + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }
  return { current, longest };
}

// Everything here has the same meaning in every module. Specialised statistics stay inside each challenge.
export function dashboardSummary(challenges, data, now = Date.now()) {
  if (!challenges.length) return null;
  const today = dayNumber(now);
  const groups = new Map();
  const owner = new Map();
  const rows = new Map();
  for (const challenge of challenges) {
    const id = getChallengeModuleId(challenge);
    if (!groups.has(id)) groups.set(id, { id, challenges: [], lastUsed: '', lastAt: 0 });
    const group = groups.get(id);
    group.challenges.push(challenge);
    owner.set(challenge.id, group);
    rows.set(challenge.id, { id: challenge.id, title: challenge.title || 'Untitled challenge', moduleId: id, completed: Boolean(challenge.completed), sessions: 0, practice: 0, lastAt: 0, targetDate: challenge.targetDate || '' });
  }
  const used = (challengeId, at) => {
    const group = owner.get(challengeId);
    if (!group) return;
    if (String(at || '') > group.lastUsed) group.lastUsed = String(at);
    const row = rows.get(challengeId);
    row.lastAt = Math.max(row.lastAt, time(at));
    group.lastAt = Math.max(group.lastAt, row.lastAt);
  };

  const entryOwners = new Map();
  for (const entry of data.entries || []) {
    entryOwners.set(entry.id, entry);
    if (!entry.deletedAt) used(entry.challengeId, entry.updatedAt);
  }
  const entries = { completed: 0, total: 0 };
  for (const challenge of challenges) {
    used(challenge.id, challenge.updatedAt || challenge.createdAt);
    const progress = getModule(getChallengeModuleId(challenge))?.getProgress?.(challenge, data);
    const row = rows.get(challenge.id);
    row.entries = { completed: Number(progress?.completed) || 0, total: Number(progress?.total) || 0 };
    row.percent = Math.round(getChallengeProgress(challenge, data) * 100);
    entries.completed += row.entries.completed;
    entries.total += row.entries.total;
  }

  const practice = { total: 0, week: 0 };
  let month = 0;
  const days = new Map();
  const sessions = [];
  for (const session of data.sessions || []) {
    const entry = entryOwners.get(session.entryId);
    const challengeId = session.challengeId || entry?.challengeId;
    if (!owner.has(challengeId)) continue;
    const at = session.completedAt || session.startedAt;
    const seconds = Math.max(0, Number(session.durationSeconds) || 0);
    const when = time(at);
    practice.total += seconds;
    if (Date.parse(at) >= now - WEEK_MS) practice.week += seconds;
    if (when >= now - 30 * DAY_MS) month += seconds;
    used(challengeId, at);
    const row = rows.get(challengeId);
    row.sessions += 1;
    row.practice += seconds;
    sessions.push({ challengeId, entryId: entry && !entry.deletedAt ? entry.id : '', title: entry && !entry.deletedAt ? entry.title : '', challenge: row.title, moduleId: row.moduleId, at: when, seconds, status: session.status || '' });
    if (when) {
      const day = dayNumber(when);
      const total = days.get(day) || { seconds: 0, sessions: 0 };
      total.seconds += seconds;
      total.sessions += 1;
      days.set(day, total);
    }
  }

  const list = [...rows.values()].sort((a, b) => Number(a.completed) - Number(b.completed) || b.lastAt - a.lastAt || naturalCompare(a.title, b.title));
  const attention = [];
  for (const row of list) {
    if (row.completed) continue;
    const target = targetDay(row.targetDate);
    const left = target === null ? null : target - today;
    const idle = row.lastAt ? today - dayNumber(row.lastAt) : 0;
    if (left !== null && left < 0) attention.push({ ...row, kind: 'overdue', order: left, reason: `Target date passed ${plural(-left, 'day')} ago` });
    else if (left !== null && left <= UPCOMING_DAYS) attention.push({ ...row, kind: 'upcoming', order: 100000 + left, reason: left === 0 ? 'Due today' : `Due in ${plural(left, 'day')}` });
    else if (idle >= IDLE_DAYS) attention.push({ ...row, kind: 'idle', order: 200000 - idle, reason: `No activity for ${plural(idle, 'day')}` });
  }
  attention.sort((a, b) => a.order - b.order);
  const streak = streaks(days, today);

  return {
    percent: averageProgress(challenges, data),
    completed: challenges.filter((challenge) => challenge.completed).length,
    total: challenges.length,
    entries,
    practice,
    activity: {
      sessions: sessions.length,
      month,
      activeDays: [...days.keys()].filter((day) => day <= today && day > today - 30).length,
      streak: streak.current,
      longestStreak: streak.longest,
      days: Array.from({ length: CHART_DAYS }, (_, index) => {
        const day = today - (CHART_DAYS - 1 - index);
        return { date: dayKey(day), ...(days.get(day) || { seconds: 0, sessions: 0 }) };
      }),
      recent: sessions.sort((a, b) => b.at - a.at).slice(0, 5),
    },
    challenges: list,
    attention,
    modules: [...groups.values()]
      .sort((a, b) => b.lastUsed.localeCompare(a.lastUsed))
      .map((group) => {
        const own = group.challenges.map((challenge) => rows.get(challenge.id));
        const sum = (pick) => own.reduce((total, row) => total + pick(row), 0);
        return {
          id: group.id,
          name: moduleName(group.id),
          percent: averageProgress(group.challenges, data),
          completed: group.challenges.filter((challenge) => challenge.completed).length,
          total: group.challenges.length,
          entries: { completed: sum((row) => row.entries.completed), total: sum((row) => row.entries.total) },
          practice: sum((row) => row.practice),
          lastAt: group.lastAt,
        };
      }),
  };
}

const entryCount = (entries) => (entries.total ? `${entries.completed}/${entries.total}` : '0');
const openAttributes = (id, entryId = '') => `type="button" data-dashboard-open="${escapeHtml(id)}"${entryId ? ` data-dashboard-entry="${escapeHtml(entryId)}"` : ''}`;

function moduleMarkup(module) {
  return `<li class="dashboard-module" data-dashboard-module="${escapeHtml(module.id)}" style="--module-color:${moduleColor(module.id)};--progress:${module.percent}%">
      <div class="dashboard-ring dashboard-ring-module"><span>${module.percent}%</span></div>
      <strong>${escapeHtml(module.name)}</strong>
      <small>${module.completed}/${module.total} complete</small>
      <b class="dashboard-module-percent">${module.percent}%</b>
      <div class="dashboard-module-bar" aria-hidden="true"></div>
      <dl class="dashboard-module-facts"><div><dt>Entries</dt><dd>${entryCount(module.entries)}</dd></div><div><dt>Practice</dt><dd>${practiceTime(module.practice)}</dd></div><div><dt>Last used</dt><dd>${shortDate(module.lastAt)}</dd></div></dl>
    </li>`;
}

function chartMarkup(days) {
  // Some practice, such as coding attempts, records no time. Fall back to counting sessions.
  const timed = days.some((day) => day.seconds > 0);
  const value = (day) => (timed ? day.seconds : day.sessions);
  const peak = Math.max(1, ...days.map(value));
  const label = (day) => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(`${day.date}T12:00:00`));
  const bars = days.map((day) => {
    const text = `${label(day)}: ${practiceTime(day.seconds)}, ${plural(day.sessions, 'session')}`;
    const height = day.sessions ? Math.max(6, Math.round((value(day) / peak) * 100)) : 0;
    return `<li title="${text}"><span class="visually-hidden">${text}</span><i style="height:${height}%" aria-hidden="true"></i></li>`;
  }).join('');
  return `<ol class="dashboard-chart" aria-label="Daily practice">${bars}</ol>
    <div class="dashboard-chart-axis" aria-hidden="true"><span>${label(days[0])}</span><span>${timed ? `Peak ${practiceTime(peak)}` : days.some((day) => day.sessions) ? 'Sessions per day' : 'No practice yet'}</span><span>Today</span></div>`;
}

function section(id, title, body, extra = '') {
  return `<section class="dashboard-section dashboard-${id}" aria-labelledby="dashboard-${id}-title"><div class="dashboard-section-head"><h2 id="dashboard-${id}-title">${title}</h2>${extra}</div>${body}</section>`;
}
const empty = (message) => `<p class="dashboard-empty">${message}</p>`;

function tableRow(row) {
  const cell = (label, value) => `<td data-label="${label}">${value}</td>`;
  return `<tr data-dashboard-row="${escapeHtml(row.id)}" style="--module-color:${moduleColor(row.moduleId)}">
    <th scope="row"><button class="dashboard-link" ${openAttributes(row.id)}>${moduleIcon(row.moduleId)} <span>${escapeHtml(row.title)}</span></button>${row.completed ? '<small class="dashboard-done">✓ Completed</small>' : ''}</th>
    ${cell('Progress', `<span class="dashboard-progress"><span class="dashboard-track" aria-hidden="true"><i style="width:${row.percent}%"></i></span>${row.percent}%</span>`)}
    ${cell('Entries', entryCount(row.entries))}
    ${cell('Sessions', row.sessions)}
    ${cell('Practice', practiceTime(row.practice))}
    ${cell('Last activity', shortDate(row.lastAt))}
    ${cell('Target date', escapeHtml(formatDate(row.targetDate)) || '—')}
    <td class="dashboard-open">${quickOpen(row.title)}</td>
  </tr>`;
}

export function globalDashboard(challenges, data, { showAll = false, showAllChallenges = false, now = Date.now() } = {}) {
  const summary = dashboardSummary(challenges, data, now);
  if (!summary) return '';
  const single = summary.modules.length === 1 ? summary.modules[0] : null;
  const active = summary.total - summary.completed;
  const { activity } = summary;
  const title = single ? `${moduleIcon(single.id)} ${escapeHtml(single.name)}` : 'Overall learning progress';
  const metrics = [
    ['Active challenges', active],
    ['Completed challenges', summary.completed],
    ['Entries complete', summary.entries.total ? `${summary.entries.completed} of ${summary.entries.total}` : '0'],
    ['Practice sessions', activity.sessions],
    ['Total practice', practiceTime(summary.practice.total)],
    ['Last 7 days', practiceTime(summary.practice.week)],
    ['Last 30 days', practiceTime(activity.month)],
  ];
  const shown = showAll ? summary.modules : summary.modules.slice(0, MODULES_SHOWN);
  const tableRows = showAllChallenges ? summary.challenges : summary.challenges.slice(0, ROWS_SHOWN);
  const toggle = (id, open, more) => `<button type="button" class="text-button dashboard-show-all" id="${id}" aria-expanded="${open}">${open ? 'Show fewer' : more}</button>`;

  const recent = activity.recent.length
    ? `<ul class="dashboard-list">${activity.recent.map((item) => `<li style="--module-color:${moduleColor(item.moduleId)}"><button class="dashboard-list-item" ${openAttributes(item.challengeId, item.entryId)}><span class="dashboard-list-main"><strong>${escapeHtml(item.title || item.challenge)}</strong><small>${item.title ? escapeHtml(item.challenge) : 'Practice session'}${item.status && item.status !== 'completed' ? ' · Unfinished' : ''}</small></span><span class="dashboard-list-side"><b>${item.seconds ? practiceTime(item.seconds) : '—'}</b><small>${shortDate(item.at)}</small></span></button></li>`).join('')}</ul>`
    : empty('Your practice sessions will appear here.');
  const attention = summary.attention.length
    ? `<ul class="dashboard-list">${summary.attention.slice(0, 6).map((item) => `<li class="is-${item.kind}" style="--module-color:${moduleColor(item.moduleId)}"><button class="dashboard-list-item" ${openAttributes(item.id)}><span class="dashboard-list-main"><strong>${escapeHtml(item.title)}</strong><small class="dashboard-reason">${item.reason}</small></span><span class="dashboard-list-side"><b>${item.percent}%</b></span></button></li>`).join('')}</ul>${summary.attention.length > 6 ? empty(`${summary.attention.length - 6} more in the table below.`) : ''}`
    : empty(`Nothing needs attention. No target dates in the next ${UPCOMING_DAYS} days and no idle challenges.`);

  return `<div class="dashboard-page">
  <section class="dashboard-panel global-dashboard${single ? ' is-single' : ''}" aria-label="Learning progress"${single ? ` style="--module-color:${moduleColor(single.id)};--progress:${summary.percent}%"` : ''}>
    <div class="dashboard-progress-summary"><strong>${title}</strong><div class="dashboard-progress-row"><div class="dashboard-ring${single ? ' dashboard-ring-module' : ''}" style="--progress:${summary.percent}%"><span>${summary.percent}%</span></div><b>${single ? `Last used ${shortDate(single.lastAt)}` : `${plural(summary.modules.length, 'module')} in use`}</b>${single ? `<b class="dashboard-module-percent">${summary.percent}%</b>` : ''}</div>${single ? '<div class="dashboard-module-bar" aria-hidden="true"></div>' : ''}</div>
    <dl class="dashboard-metrics">${metrics.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
  </section>
  <div class="dashboard-columns">
    ${section('activity', 'Practice activity', `<dl class="dashboard-metrics dashboard-activity-metrics"><div><dt>Current streak</dt><dd>${plural(activity.streak, 'day')}</dd></div><div><dt>Longest streak</dt><dd>${plural(activity.longestStreak, 'day')}</dd></div><div><dt>Active days (last 30)</dt><dd>${activity.activeDays}</dd></div></dl>${chartMarkup(activity.days)}`, `<span>Last ${CHART_DAYS} days</span>`)}
    ${section('attention', 'Needs attention', attention, summary.attention.length ? `<span>${summary.attention.length}</span>` : '')}
    ${section('recent', 'Recent sessions', recent)}
    ${single ? '' : section('by-module', 'By module', `<ul class="dashboard-modules" aria-label="Progress by module">${shown.map(moduleMarkup).join('')}</ul>${summary.modules.length > MODULES_SHOWN ? toggle('dashboard-show-all', showAll, `Show all ${summary.modules.length} modules`) : ''}`)}
  </div>
  ${section('challenges', 'Challenges', `<table class="dashboard-table"><thead><tr>${['Challenge', 'Progress', 'Entries', 'Sessions', 'Practice', 'Last activity', 'Target date'].map((name) => `<th scope="col">${name}</th>`).join('')}<th scope="col"><span class="visually-hidden">Open</span></th></tr></thead><tbody>${tableRows.map(tableRow).join('')}</tbody></table>${summary.challenges.length > ROWS_SHOWN ? toggle('dashboard-show-all-challenges', showAllChallenges, `Show all ${summary.challenges.length} challenges`) : ''}`, `<span>${summary.total}</span>`)}
  </div>`;
}
