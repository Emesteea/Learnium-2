import { escapeHtml } from './utils.js';
import { listModules, listDisciplines, getModule, getChallengeModuleId } from './modules.js';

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
    return `<div class="type-stat"><div class="type-stat-heading"><span>${escapeHtml(discipline.name)}</span><b>${done}/${rows.length} challenges complete</b></div><div class="type-stat-track"><span style="width:${value}%"></span></div></div>`;
  }).join('');

  return `<section class="dashboard-panel global-dashboard" aria-label="Overall learning progress">
    <div class="dashboard-progress-summary"><strong>Overall learning progress</strong><div class="dashboard-progress-row"><div class="dashboard-ring" style="--progress:${percent}%"><span>${percent}%</span></div><div><b>${total ? `${completed} of ${total} challenges complete` : 'No challenges yet'}</b><small>${total ? `${total - completed} active` : 'Create a challenge to track progress'}</small></div></div></div>
    <div class="dashboard-type-stats">${stats}</div>
  </section>`;
}
