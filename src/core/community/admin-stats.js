import { showToast } from '../dom.js';
import { esc, adminLink as link, discipline, size, statusLabel } from './shared.js';
import {
  arr, obj, num, fmt, utcToday, offsetDay, validDay, utc, query, adminApi,
  heading, badge, field, cards, table, downloadCSV, exportButton, runExport, collectPages,
} from './admin-utils.js';

export const statsState = { preset: '30', from: '', to: '', chart: 'visits' };

const SUMMARY = [
  ['visits', 'Visits'], ['uniqueVisitors', 'Unique visitors'], ['pageViews', 'Page views'],
  ['newVisitors', 'New visitors'], ['returningVisits', 'Returning visits'],
  ['totalUsers', 'Total Google users'], ['newUsers', 'New Google users'],
  ['activeUsers', 'Active Google users'], ['signIns', 'Google sign-ins'],
  ['dailyActive', 'Active Google users today'], ['weeklyActive', 'Active Google users, last 7 days'],
  ['monthlyActive', 'Active Google users, last 30 days'],
  ['disciplineOpens', 'Discipline opens'], ['challengesCreated', 'Challenges created'],
  ['publications', 'Community publications'], ['previews', 'Community previews'],
  ['additions', 'Copies added'], ['likes', 'Likes'], ['favourites', 'Favourites'],
  ['comments', 'Comments'], ['feedback', 'Feedback messages'], ['errors', 'Total errors'], ['unavailableFiles', 'Unavailable Drive file events'],
];

const DAILY = [
  ['visits', 'Visits'], ['visitors', 'Unique visitors'], ['pageViews', 'Page views'],
  ['signIns', 'Google sign-ins'], ['activeUsers', 'Active Google users'], ['newUsers', 'New Google users'],
  ['publications', 'Publications'], ['additions', 'Copies added'], ['comments', 'Comments'], ['feedback', 'Feedback'],
];

const BREAKDOWNS = [
  ['country', 'Countries'], ['language', 'Languages'], ['device', 'Devices'],
  ['browser', 'Browsers'], ['referrer', 'Referrers'],
];

const TABLES = {
  community_users: 'Users', community_listings: 'Challenges', community_comments: 'Comments',
  community_feedback: 'Feedback', community_reports: 'Reports', community_audit: 'Activity log',
  app_visitors: 'Visitors', app_daily_visitors: 'Daily visitor records', app_daily_users: 'Daily user records',
  app_metrics: 'Statistics records',
};

export function statsRange() {
  const end = utcToday();
  if (statsState.preset === 'custom' && statsState.from && statsState.to) return { from: statsState.from, to: statsState.to };
  const days = statsState.preset === 'today' ? 1 : statsState.preset === '7' ? 7 : 30;
  return { from: offsetDay(end, 1 - days), to: end };
}

export const loadHealth = () => adminApi('/admin/health', undefined, (d) => Boolean(d && d.database && Array.isArray(d.tables)));

export async function loadProblemFiles(maxPages = 10) {
  return collectPages('/admin/files', { problems: '1' }, { maxPages });
}

export async function loadStatistics() {
  const range = statsRange();
  const [stats, health, files] = await Promise.allSettled([
    adminApi(`/admin/statistics?${query(range)}`, undefined, (d) => Boolean(d && d.summary && typeof d.summary === 'object' && Array.isArray(d.daily))),
    loadHealth(),
    loadProblemFiles(),
  ]);
  if (stats.status === 'rejected') throw stats.reason;
  return {
    ...stats.value,
    range: { ...range, ...obj(stats.value.range) },
    health: health.status === 'fulfilled' ? health.value : null,
    healthError: health.status === 'rejected' ? health.reason?.message : '',
    files: files.status === 'fulfilled' ? files.value : null,
    filesError: files.status === 'rejected' ? files.reason?.message : '',
  };
}

function breakdown(data, key) {
  return arr(obj(data.breakdown)[key]).filter((item) => typeof item === 'object');
}

function sumBreakdown(data, key) {
  return breakdown(data, key).reduce((sum, item) => sum + num(item.count), 0);
}

function countryName(code) {
  if (!/^[A-Z]{2}$/.test(String(code))) return String(code || 'Unknown');
  try { return `${new Intl.DisplayNames(['en'], { type: 'region' }).of(code)} (${code})`; }
  catch { return String(code); }
}

function languageName(code) {
  if (!code || code === 'unknown') return 'Unknown';
  try {
    const name = new Intl.DisplayNames(['en'], { type: 'language' }).of(code);
    return name && name.toLowerCase() !== String(code).toLowerCase() ? `${name} (${code})` : String(code);
  } catch { return String(code); }
}

function dimensionName(key, name) {
  if (key === 'country') return countryName(name);
  if (key === 'language') return languageName(name);
  if (['discipline_open', 'challenge_created'].includes(key)) return name ? String(discipline(name) || name) : 'Unspecified';
  if (key === 'referrer' && name === 'direct') return 'Direct';
  return name === '' || name == null ? 'Unspecified' : String(name);
}

function bars(items, key = '') {
  if (!items.length) return '<p class="admin-no-data">No data recorded for this period.</p>';
  const max = Math.max(1, ...items.map((item) => num(item.count)));
  const total = items.reduce((sum, item) => sum + num(item.count), 0);
  return `<ul class="admin-bars">${items.map((item) => {
    const count = num(item.count);
    const width = Math.max(0, Math.min(100, (count / max) * 100));
    const label = dimensionName(key, item.name);
    return `<li><div class="admin-bar-label"><span>${esc(label)}</span><strong>${fmt(count)}<small>${total ? Math.round((count / total) * 100) : 0}%</small></strong></div>
      <svg class="admin-bar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="6" rx="3" class="admin-bar-track"/><rect width="${width.toFixed(2)}" height="6" rx="3" class="admin-bar-fill"/></svg></li>`;
  }).join('')}</ul>`;
}

function panel(title, body, note = '') {
  return `<section class="admin-panel"><h3>${esc(title)}</h3>${note ? `<p class="small-muted admin-panel-note">${esc(note)}</p>` : ''}${body}</section>`;
}

function chart(daily, key) {
  const rows = arr(daily);
  const label = DAILY.find(([id]) => id === key)?.[1] || key;
  if (!rows.length || !rows.some((row) => num(row[key]) > 0)) {
    return `<div class="admin-chart-empty">No ${esc(label.toLowerCase())} recorded for this period.</div>`;
  }
  const render = (mobile) => {
    const width = mobile ? 340 : 800, height = mobile ? 220 : 260;
    const left = mobile ? 38 : 48, right = 12, top = 18, bottom = 34;
    const plotW = width - left - right, plotH = height - top - bottom;
    const maxValue = Math.max(...rows.map((row) => num(row[key])));
    const rough = Math.max(1, Math.ceil(maxValue / 4));
    const magnitude = 10 ** Math.floor(Math.log10(rough));
    const step = Math.max(1, [1, 2, 5, 10].map((m) => m * magnitude).find((m) => m >= rough) || magnitude * 10);
    const tickCount = Math.max(1, Math.ceil(maxValue / step));
    const max = step * tickCount;
    const slot = plotW / rows.length;
    const barW = Math.max(1, Math.min(56, slot * 0.68));
    const compact = (value) => value >= 10000 ? new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(value) : fmt(value);
    const ticks = Array.from({ length: tickCount + 1 }, (_, i) => {
      const y = top + plotH - (plotH * i) / tickCount;
      return `<line x1="${left}" x2="${width - right}" y1="${y}" y2="${y}" class="admin-chart-grid"/><text x="${left - 8}" y="${y + 4}" text-anchor="end">${esc(compact(step * i))}</text>`;
    }).join('');
    const labelCount = Math.min(rows.length, mobile ? 4 : 7);
    const indexes = new Set(Array.from({ length: labelCount }, (_, i) => labelCount === 1 ? 0 : Math.round((i * (rows.length - 1)) / (labelCount - 1))));
    const columns = rows.map((row, i) => {
      const value = num(row[key]);
      const h = Math.max(0, (value / max) * plotH);
      const x = left + slot * i + (slot - barW) / 2;
      return `<rect x="${x.toFixed(2)}" y="${(top + plotH - h).toFixed(2)}" width="${barW.toFixed(2)}" height="${h.toFixed(2)}" rx="${Math.min(3, barW / 2).toFixed(2)}" class="admin-chart-bar"><title>${esc(`${row.day}: ${fmt(value)} ${label.toLowerCase()}`)}</title></rect>`;
    }).join('');
    const labels = [...indexes].map((i) => {
      const x = left + slot * i + slot / 2;
      const anchor = rows.length > 1 && i === 0 ? 'start' : rows.length > 1 && i === rows.length - 1 ? 'end' : 'middle';
      return `<text x="${x.toFixed(2)}" y="${height - 12}" text-anchor="${anchor}">${esc(String(rows[i].day || '').slice(5))}</text>`;
    }).join('');
    return `<svg class="admin-chart ${mobile ? 'admin-chart-mobile' : 'admin-chart-desktop'}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(`Daily ${label.toLowerCase()}, UTC`)}"><title>${esc(`Daily ${label.toLowerCase()}`)}</title>${ticks}${columns}${labels}</svg>`;
  };
  return `<div class="admin-chart-wrap">${render(false)}${render(true)}</div>`;
}

export function databaseTable(health) {
  const tables = arr(health?.tables);
  return table(['Table', 'Records'], tables.map((t) => [
    `${esc(TABLES[t.name] || t.name)}<span class="admin-sub">${esc(t.name)}</span>`, esc(fmt(t.rows)),
  ]), 'Database records');
}

function fileCounts(files) {
  const items = arr(files?.items);
  return {
    unavailable: items.filter((f) => f.check === 'unavailable').length,
    unknown: items.filter((f) => f.check === 'unknown').length,
    suffix: files?.truncated ? '+' : '',
  };
}

export function renderStatistics(data) {
  const s = obj(data.summary);
  const range = obj(data.range);
  const daily = arr(data.daily);
  const metric = (key, label, note = '') => [label || SUMMARY.find(([id]) => id === key)?.[1] || key, num(s[key]), note];
  const preset = statsState.preset;
  const health = data.health;
  const fc = fileCounts(data.files);
  const exactTotal = (key) => {
    const totals = obj(data.totals);
    return totals[key] !== undefined ? num(totals[key]) : data.totals ? 0 : null;
  };
  const failures = (key) => {
    const exact = exactTotal(key);
    if (exact !== null) return String(exact);
    const list = breakdown(data, key);
    return sumBreakdown(data, key) + (list.length >= 15 ? '+' : '');
  };
  const failureNumber = (key) => {
    const exact = exactTotal(key);
    if (exact !== null) return exact;
    const list = breakdown(data, key);
    return list.length >= 15 ? failures(key) : sumBreakdown(data, key);
  };
  const searchTotal = (key) => {
    const exact = exactTotal(key);
    if (exact !== null) return fmt(exact);
    return `${fmt(sumBreakdown(data, key))}${breakdown(data, key).length >= 15 ? '+' : ''}`;
  };
  const totalRows = health ? arr(health.tables).reduce((sum, t) => sum + num(t.rows), 0) : 0;
  const publications = arr(data.publications);
  const popular = arr(data.popular);
  const hasActivity = daily.some((d) => DAILY.some(([key]) => num(d[key]) > 0)) ||
    Object.entries(s).some(([key, value]) => !['totalUsers', 'dailyActive', 'weeklyActive', 'monthlyActive'].includes(key) && num(value) > 0);

  return `<div class="admin-stack">
    ${heading('Statistics', 'Activity across Learnium. All dates and times are in UTC.', exportButton('Export statistics CSV'))}
    <form class="admin-panel admin-date-filter" data-stats-filter>
      <div class="admin-presets" role="group" aria-label="Date range">
        ${[['today', 'Today'], ['7', '7 days'], ['30', '30 days'], ['custom', 'Custom range']].map(([id, label]) =>
          `<button type="button" class="button ${preset === id ? 'button-primary' : 'button-secondary'} button-small" data-stats-preset="${id}" aria-pressed="${preset === id}">${label}</button>`).join('')}
      </div>
      <div class="admin-custom-dates" data-custom-dates ${preset === 'custom' ? '' : 'hidden'}>
        ${field('From (UTC)', 'from', range.from || '', { type: 'date', extra: `max="${utcToday()}"` })}
        ${field('To (UTC)', 'to', range.to || '', { type: 'date', extra: `max="${utcToday()}"` })}
        <button type="submit" class="button button-secondary">Apply dates</button>
      </div>
      <p class="small-muted admin-range">${esc(range.from === range.to ? range.from : `${range.from} to ${range.to}`)} · UTC</p>
      <div class="form-error" data-stats-error role="alert"></div>
    </form>
    ${!hasActivity ? '<div class="community-notice" role="status">No activity was recorded in this date range. Choose another range or check again after people use Learnium.</div>' : ''}

    <section class="admin-section"><h2>Visitors</h2>
      ${cards([metric('visits'), metric('uniqueVisitors'), metric('pageViews'), metric('newVisitors'), metric('returningVisits')])}
      <div class="admin-panel">
        <div class="admin-chart-header"><h3>Daily activity</h3>
          <label class="field"><span>Metric</span><select data-chart-select>${DAILY.map(([id, label]) => `<option value="${id}" ${statsState.chart === id ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label>
        </div>
        <div data-chart>${chart(daily, statsState.chart)}</div>
        ${daily.length ? `<details class="admin-details"><summary>View daily data</summary>${table(['Date (UTC)', ...DAILY.map(([, label]) => label)], daily.map((d) => [esc(d.day), ...DAILY.map(([key]) => esc(fmt(d[key])))]), 'Daily statistics')}</details>` : ''}
      </div>
    </section>

    <section class="admin-section"><h2>Google users</h2>
      ${cards([
        metric('totalUsers', 'Total Google users', 'All registered accounts'),
        metric('newUsers'), metric('activeUsers', 'Active Google users', 'In the selected period'), metric('signIns'),
      ])}
      <p class="small-muted">Current active users: <strong>${fmt(s.dailyActive)}</strong> today · <strong>${fmt(s.weeklyActive)}</strong> in the last 7 days · <strong>${fmt(s.monthlyActive)}</strong> in the last 30 days.</p>
    </section>

    <section class="admin-section"><h2>Learning activity</h2>
      ${cards([metric('disciplineOpens'), metric('challengesCreated')])}
      <div class="admin-grid">
        ${panel('Discipline usage', bars(breakdown(data, 'discipline_open'), 'discipline_open'))}
        ${panel('Challenges created by discipline', bars(breakdown(data, 'challenge_created'), 'challenge_created'))}
      </div>
    </section>

    <section class="admin-section"><h2>Community</h2>
      ${cards([metric('publications'), metric('previews'), metric('additions'), metric('likes'), metric('favourites'), metric('comments'), metric('feedback')])}
      <div class="admin-grid">
        <div class="admin-panel admin-span">${`<h3>Popular challenges</h3>`}
          ${popular.length ? table(['Challenge', 'Discipline', 'Status', 'Copies', 'Likes', 'Comments'], popular.map((p) => [
            `<a href="${link(p.id)}">${esc(p.title)}</a>`, esc(discipline(p.moduleId)), esc(statusLabel(p.status)),
            esc(fmt(p.additions)), esc(fmt(p.likes)), esc(fmt(p.comments)),
          ]), 'Popular challenges') : '<p class="admin-no-data">No challenges to show yet.</p>'}
        </div>
        ${panel('Publications by discipline', bars(publications.map((p) => ({
          name: `${discipline(p.moduleId) || 'Unspecified'} · ${p.source === 'official' ? 'Official' : 'Community'}`, count: p.count,
        }))))}
        ${panel('Visitor sign-in status', bars(breakdown(data, 'visitor_type')))}
        ${panel('Searches', `<p class="admin-panel-total">${searchTotal('search')} <span>searches</span></p>${bars(breakdown(data, 'search'))}`, 'Most frequent search terms')}
        ${panel('Searches without results', `<p class="admin-panel-total">${searchTotal('search_empty')} <span>searches</span></p>${bars(breakdown(data, 'search_empty'))}`, 'Most frequent terms that returned no results')}
      </div>
    </section>

    <section class="admin-section"><h2>Audience</h2>
      <div class="admin-grid admin-grid-three">
        ${BREAKDOWNS.map(([key, title]) => panel(title, bars(breakdown(data, key), key))).join('')}
      </div>
      <p class="small-muted">Each breakdown shows up to 15 of the most frequent values.</p>
    </section>

    <section class="admin-section"><h2>Errors and service usage</h2>
      ${cards([
        ['Total errors', num(s.errors), 'Includes failed sign-ins, publishing, synchronisation, and file access'],
        ['Failed sign-ins', failureNumber('sign_in_failed')],
        ['Failed publishing', failureNumber('publish_failed')],
        ['Failed synchronisation', failureNumber('sync_failed')],
        ['Unavailable Drive files', data.files ? (fc.suffix ? `${fmt(fc.unavailable)}${fc.suffix}` : fc.unavailable) : null, data.files ? `Current file checks${fc.unknown ? ` · ${fmt(fc.unknown)}${fc.suffix} inconclusive` : ''}` : 'Could not load file checks'],
        ...(s.unavailableFiles !== undefined ? [['Unavailable Drive file events', num(s.unavailableFiles), 'Failed file access in the selected period']] : []),
        ...(health && typeof obj(health.database).sizeBytes === 'number' ? [['Database size', size(health.database.sizeBytes), 'Current database size']] : []),
        ['Database records', health ? totalRows : null, health ? `Across ${arr(health.tables).length} main tables · current` : 'Could not load database usage'],
      ])}
      ${data.healthError ? `<div class="community-notice" role="alert">Database usage: ${esc(data.healthError)}</div>` : ''}
      ${data.filesError ? `<div class="community-notice" role="alert">Drive files: ${esc(data.filesError)}</div>` : ''}
      <div class="admin-grid">
        ${panel('Application errors', bars(breakdown(data, 'error')))}
        ${panel('Failed sign-ins', bars(breakdown(data, 'sign_in_failed')))}
        ${panel('Failed publishing', bars(breakdown(data, 'publish_failed')))}
        ${panel('Failed synchronisation', bars(breakdown(data, 'sync_failed')))}
        ${breakdown(data, 'file_unavailable').length ? panel('Unavailable Drive file events', bars(breakdown(data, 'file_unavailable'))) : ''}
        ${breakdown(data, 'service_error').length ? panel('Service errors', bars(breakdown(data, 'service_error'))) : ''}
        ${panel('Drive files needing attention', data.files
          ? (arr(data.files.items).length
            ? `<ul class="admin-simple-list">${arr(data.files.items).slice(0, 10).map((f) => `<li><a href="${link(f.id)}">${esc(f.title)}</a>${badge(f.check === 'unavailable' ? 'Unavailable' : 'Could not verify', f.check === 'unavailable' ? 'danger' : 'warning')}</li>`).join('')}</ul>`
            : '<p class="admin-no-data">No problems recorded by file checks.</p>') + '<div class="admin-panel-footer"><button type="button" class="button button-secondary button-small" data-admin-open="files">Open file checks</button></div>'
          : '<p class="admin-no-data">File check information is unavailable.</p>', 'Latest recorded checks, independent of the selected dates')}
        ${panel('Database usage', health
          ? `${databaseTable(health)}<p class="small-muted admin-panel-footer">Challenge content stored in Google Drive: ${esc(size(num(health.publishedBytes)))}. Visitor and daily user records are retained for ${esc(fmt(health.retentionDays))} days.</p>`
          : '<p class="admin-no-data">Database information is unavailable.</p>', 'Current record counts, independent of the selected dates')}
      </div>
    </section>
  </div>`;
}

export function bindStatistics(root, data, { reload, open }) {
  const form = root.querySelector('[data-stats-filter]');
  const custom = form.querySelector('[data-custom-dates]');
  const error = form.querySelector('[data-stats-error]');
  const setRequired = (required) => {
    form.elements.from.required = required;
    form.elements.to.required = required;
  };
  setRequired(statsState.preset === 'custom');

  form.querySelectorAll('[data-stats-preset]').forEach((button) => {
    button.onclick = () => {
      const preset = button.dataset.statsPreset;
      error.textContent = '';
      if (preset === 'custom') {
        custom.hidden = false;
        setRequired(true);
        form.querySelectorAll('[data-stats-preset]').forEach((b) => {
          const active = b === button;
          b.classList.toggle('button-primary', active);
          b.classList.toggle('button-secondary', !active);
          b.setAttribute('aria-pressed', String(active));
        });
        form.elements.from.focus();
        return;
      }
      statsState.preset = preset;
      reload();
    };
  });
  form.onsubmit = (event) => {
    event.preventDefault();
    const from = form.elements.from.value;
    const to = form.elements.to.value;
    if (!validDay(from) || !validDay(to) || from > to) {
      error.textContent = 'Choose a valid date range. The end date must be on or after the start date.';
      return;
    }
    if (to > utcToday()) {
      error.textContent = 'The end date cannot be later than today (UTC).';
      return;
    }
    const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
    if (days > 366) {
      error.textContent = 'Choose a date range of up to 366 days.';
      return;
    }
    Object.assign(statsState, { preset: 'custom', from, to });
    reload();
  };
  root.querySelector('[data-chart-select]').onchange = (event) => {
    statsState.chart = event.target.value;
    root.querySelector('[data-chart]').innerHTML = chart(data.daily, statsState.chart);
  };
  root.querySelectorAll('[data-admin-open]').forEach((b) => { b.onclick = () => open(b.dataset.adminOpen); });
  root.querySelector('[data-admin-export]').onclick = (event) => runExport(event.currentTarget, async () => {
    const rows = [['Section', 'Date or item', 'Metric', 'Value', 'From (UTC)', 'To (UTC)']];
    const add = (section, item, metric, value) => rows.push([section, item, metric, value, data.range.from, data.range.to]);
    const s = obj(data.summary);
    for (const [key, label] of SUMMARY) add('Summary', '', label, num(s[key]));
    for (const d of arr(data.daily)) {
      for (const [key, label] of DAILY) add('Daily', d.day, label, num(d[key]));
    }
    for (const [key, values] of Object.entries(obj(data.breakdown))) {
      for (const item of arr(values)) add('Breakdown', item.name, key, num(item.count));
    }
    for (const p of arr(data.publications)) add('Publications', p.moduleId, p.source, num(p.count));
    for (const p of arr(data.popular)) {
      add('Popular challenges', p.title, 'Copies', num(p.additions));
      add('Popular challenges', p.title, 'Likes', num(p.likes));
      add('Popular challenges', p.title, 'Comments', num(p.comments));
    }
    if (data.files) {
      const fc = fileCounts(data.files);
      add('Current file checks', '', fc.suffix ? 'Unavailable Drive files (minimum)' : 'Unavailable Drive files', fc.unavailable);
      add('Current file checks', '', 'Inconclusive file checks', fc.unknown);
    }
    if (data.health) {
      for (const t of arr(data.health.tables)) add('Current database usage', t.name, 'Records', num(t.rows));
      if (typeof obj(data.health.database).sizeBytes === 'number') add('Current database usage', '', 'Database size (bytes)', data.health.database.sizeBytes);
      add('Current storage', '', 'Published content bytes in Google Drive', num(data.health.publishedBytes));
    }
    downloadCSV('statistics', rows);
    showToast('Statistics exported.');
  });
}

export async function loadHealthPage() {
  const [health, files] = await Promise.allSettled([loadHealth(), loadProblemFiles(5)]);
  if (health.status === 'rejected') throw health.reason;
  return {
    ...health.value,
    files: files.status === 'fulfilled' ? files.value : null,
    filesError: files.status === 'rejected' ? files.reason?.message : '',
  };
}

export function renderHealth(data) {
  const db = obj(data.database);
  const auth = obj(data.authentication);
  const fc = fileCounts(data.files);
  const total = arr(data.tables).reduce((sum, t) => sum + num(t.rows), 0);
  const service = (title, status, tone, description) => `<article class="admin-panel admin-service">
    <div class="admin-service-head"><h3>${esc(title)}</h3>${badge(status, tone)}</div>
    <p class="small-muted">${esc(description)}</p></article>`;
  return `<div class="admin-stack">
    ${heading('Service health', `Last checked ${utc(data.checkedAt)}.`, '<button type="button" class="button button-secondary" data-admin-refresh>Check again</button>')}
    <div class="admin-grid admin-grid-three">
      ${service('Community service', data.ok ? 'Responding' : 'Needs attention', data.ok ? 'success' : 'danger', 'The Community Worker returned a health report.')}
      ${service('Database', db.ok ? 'Operational' : 'Needs attention', db.ok ? 'success' : 'danger', `Database test query took ${fmt(db.latencyMs)} ms.`)}
      ${service('Google authentication', auth.configured ? 'Configured' : 'Check configuration', auth.configured ? 'success' : 'warning', auth.configured ? 'The Google client secret is configured on the server.' : 'No Google client secret is reported by the server. Check the authentication configuration.')}
      ${service('Google Drive files', !data.files ? 'Unknown' : fc.unavailable || fc.unknown ? 'Needs attention' : 'No recorded problems', !data.files ? '' : fc.unavailable ? 'danger' : fc.unknown ? 'warning' : 'success',
        data.files ? `${fmt(fc.unavailable)}${fc.suffix} unavailable and ${fmt(fc.unknown)}${fc.suffix} inconclusive files in the latest recorded checks.` : data.filesError || 'File checks could not be loaded.')}
    </div>
    <section class="admin-section"><h2>Storage and retention</h2>
      ${cards([
        ...(typeof db.sizeBytes === 'number' ? [['Database size', size(db.sizeBytes), 'Current database size']] : []),
        ['Database records', total, `Across ${arr(data.tables).length} main tables`],
        ...(data.fileProblems !== undefined ? [['Files needing attention', num(data.fileProblems), 'Latest recorded file checks']] : []),
        ['Challenge content', size(num(data.publishedBytes)), 'Files stored in Google Drive'],
        ['Visitor data retention', `${fmt(data.retentionDays)} days`],
        ['Statistics collected since', data.statisticsSince || 'No statistics yet'],
      ])}
      <div class="admin-panel"><h3>Database records</h3>${arr(data.tables).length ? databaseTable(data) : '<p class="admin-no-data">No database tables were reported.</p>'}</div>
    </section>
    <div class="community-actions"><button type="button" class="button button-secondary" data-admin-open="files">Check published files</button></div>
  </div>`;
}

export function bindHealth(root, { reload, open }) {
  root.querySelector('[data-admin-refresh]').onclick = reload;
  root.querySelector('[data-admin-open]').onclick = (event) => open(event.currentTarget.dataset.adminOpen);
}
