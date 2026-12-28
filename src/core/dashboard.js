import { escapeHtml } from './utils.js';
import { listModules, listDisciplines, getModule, getChallengeModuleId } from './modules.js';

const MODULE_COLORS = {
  'general-learning': '#3d6ea8',
  chess: '#2f6f4e',
  'web-development': '#c46b2c',
  'rubiks-cube': '#8d3d6d',
  music: '#6b4ea0',
  mathematics: '#2b6f8a',
};

export function moduleColor(id) {
  if (MODULE_COLORS[id]) return MODULE_COLORS[id];
  let hash = 0;
  for (const character of String(id || '')) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return `hsl(${hash % 360} 42% 42%)`;
}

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

export function globalDashboard(challenges, data) {
  const total = challenges.length;
  const completed = challenges.filter((challenge) => challenge.completed).length;
  const percent = total ? Math.round(challenges.reduce((sum, challenge) => sum + getChallengeProgress(challenge, data), 0) / total * 100) : 0;

  const disciplines = listModules().map((module) => ({ id: module.id, name: module.name }));
  for (const challenge of challenges) {
    const id = getChallengeModuleId(challenge);
    if (!disciplines.some((discipline) => discipline.id === id)) {
      const name = listDisciplines().find((discipline) => discipline.id === id)?.name || id;
      disciplines.push({ id, name: `${name} (unavailable)` });
    }
  }

  const stats = disciplines.map((discipline) => {
    const rows = challenges.filter((challenge) => getChallengeModuleId(challenge) === discipline.id);
    const done = rows.filter((challenge) => challenge.completed).length;
    const value = rows.length ? Math.round(rows.reduce((sum, challenge) => sum + getChallengeProgress(challenge, data), 0) / rows.length * 100) : 0;
    const color = moduleColor(discipline.id);
    return `<div class="dashboard-module-circle" style="--module-color:${color};--progress:${value}%"><div class="dashboard-ring dashboard-ring-module" aria-hidden="true"><span>${value}%</span></div><strong>${escapeHtml(discipline.name)}</strong><small>${done}/${rows.length} complete</small></div>`;
  }).join('');

  return `<section class="dashboard-panel global-dashboard" aria-label="Overall learning progress">
    <div class="dashboard-progress-summary"><strong>Overall learning progress</strong><div class="dashboard-progress-row"><div class="dashboard-ring" style="--progress:${percent}%"><span>${percent}%</span></div><div><b>${total ? `${completed} of ${total} challenges complete` : 'No challenges yet'}</b><small>${total ? `${total - completed} active` : 'Create a challenge to track progress'}</small></div></div></div>
    <div class="dashboard-module-circles">${stats}</div>
  </section>`;
}
