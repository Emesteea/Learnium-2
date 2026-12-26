import { escapeHtml } from './utils.js';

const text = (value) => escapeHtml(value ?? '');
const list = (value) => Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : [];
const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const count = (value) => finite(value) && value >= 0;
const clamp = (value) => Math.max(0, Math.min(100, value));
const hasProgress = (value) => ['completed', 'total', 'percent'].some((key) => Object.hasOwn(value, key));

function percentage(value) {
  if (value.percent != null) return finite(value.percent) ? Math.round(clamp(value.percent)) : null;
  if (!count(value.completed) || !count(value.total)) return null;
  return value.total ? Math.round(clamp((value.completed / value.total) * 100)) : 0;
}

function displayValue(value) {
  if (finite(value)) return text(value);
  if (typeof value === 'string' && value.trim()) return text(value);
  return '<span class="module-dashboard-unavailable">Unavailable</span>';
}

export function renderDashboardMetric(metric) {
  const id = typeof metric.id === 'string' ? metric.id.replace(/[^a-zA-Z0-9_-]/g, '') : '';
  const icon = metric.icon ? `<i aria-hidden="true">${text(metric.icon)}</i>` : '';
  const progress = hasProgress(metric);
  const percent = progress ? percentage(metric) : null;
  let value;
  if (progress) {
    value = percent === null ? displayValue(null)
      : count(metric.completed) && count(metric.total) ? `${metric.completed}/${metric.total}`
      : `${percent}%`;
  } else {
    value = displayValue(metric.value);
  }
  return `<div class="type-stat${id ? ` type-stat-${id}` : ''}"><div class="type-stat-heading"><span>${icon}${text(metric.label)}</span><b>${value}</b></div>${progress ? `<div class="type-stat-track" aria-hidden="true"><span style="width:${percent ?? 0}%"></span></div>` : ''}${metric.description ? `<small class="module-dashboard-description">${text(metric.description)}</small>` : ''}</div>`;
}

function renderProgress(progress) {
  const percent = percentage(progress);
  const unit = progress.unit || 'items';
  const counts = count(progress.completed) && count(progress.total);
  let summary = progress.summary;
  let detail = progress.detail;
  if (percent === null) {
    summary ??= 'Progress unavailable';
    detail ??= '';
  } else if (counts && progress.total === 0) {
    summary ??= progress.emptyText || 'No learning content yet';
    detail ??= progress.emptyDetail || 'Add content to track progress';
  } else if (counts) {
    summary ??= `${progress.completed} of ${progress.total} ${unit} complete`;
    detail ??= `${Math.max(0, progress.total - progress.completed)} remaining`;
  } else {
    summary ??= `${percent}% complete`;
    detail ??= '';
  }
  const ring = percent === null ? '' : `<div class="dashboard-ring" style="--progress:${percent}%"><span>${percent}%</span></div>`;
  return `<div class="dashboard-progress-row">${ring}<div><b>${text(summary)}</b><small>${text(detail)}</small></div></div>`;
}

function renderActivity(activity) {
  const items = list(activity);
  const content = items.length ? items.map((item) => {
    if (!Object.hasOwn(item, 'value')) return `<span>${text(item.label)}</span>`;
    return `<span><b>${displayValue(item.value)}</b> ${text(item.label)}</span>`;
  }).join('') : '<span>No learning activity yet</span>';
  return `<div class="dashboard-practice-summary">${content}</div>`;
}

function renderInsights(insights) {
  const sections = list(insights).map((section) => {
    const items = list(section.items);
    if (!items.length && !section.emptyMessage) return '';
    const content = items.length
      ? `<dl>${items.map((item) => `<div class="module-dashboard-insight"><dt>${text(item.label)}</dt><dd>${displayValue(item.value)}${item.description ? `<small class="module-dashboard-description">${text(item.description)}</small>` : ''}</dd></div>`).join('')}</dl>`
      : `<p class="module-dashboard-empty">${text(section.emptyMessage)}</p>`;
    return `<section class="module-dashboard-insight-group"><h2>${text(section.title || 'Learning insights')}</h2>${content}</section>`;
  }).join('');
  return sections ? `<div class="module-dashboard-insights">${sections}</div>` : '';
}

// Modules supply plain data. Core owns presentation and escapes every value.
export function renderModuleDashboard(data = {}) {
  const dashboard = data || {};
  const title = dashboard.title || 'This challenge at a glance';
  const progress = dashboard.progress && typeof dashboard.progress === 'object' ? dashboard.progress : null;
  const metrics = list(dashboard.metrics);
  const details = list(dashboard.details);
  const hasActivity = Array.isArray(dashboard.activity);
  const insights = renderInsights(dashboard.insights);
  const hasSummary = Boolean(progress || hasActivity);
  const summary = hasSummary
    ? `<div class="dashboard-progress-summary"><strong>${text(title)}</strong>${progress ? renderProgress(progress) : ''}${hasActivity ? renderActivity(dashboard.activity) : ''}</div>`
    : '';
  const metricContent = metrics.length
    ? `<div class="dashboard-type-stats">${metrics.map(renderDashboardMetric).join('')}</div>`
    : Array.isArray(dashboard.metrics)
      ? `<p class="module-dashboard-empty module-dashboard-metrics-empty">${text(dashboard.emptyMessage || 'No statistics yet')}</p>`
      : '';
  const detailContent = details.length
    ? `<details class="module-dashboard-details"><summary>${text(dashboard.detailsTitle || 'More progress details')}</summary><div class="dashboard-type-stats">${details.map(renderDashboardMetric).join('')}</div></details>`
    : '';
  const body = summary + metricContent + insights + detailContent;
  const content = !hasSummary && body ? `<div class="dashboard-progress-summary module-dashboard-heading"><strong>${text(title)}</strong></div>${body}` : body;
  const single = !hasSummary || !metricContent ? ' module-dashboard-single' : '';
  return `<section class="dashboard-panel module-dashboard${single}" aria-label="${text(title)}">
    ${content || `<p class="module-dashboard-empty">${text(dashboard.emptyMessage || 'No progress information yet')}</p>`}
  </section>`;
}
