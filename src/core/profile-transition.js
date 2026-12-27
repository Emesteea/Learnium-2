import { getCurrentProfileId } from './profiles.js';

const KEY = 'learnium2-profile-switch';
let initial;
let finished = false;

export function rememberProfileSwitch(profile) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ id: profile.id, name: profile.name, at: Date.now() }));
  } catch { /* The switch itself does not depend on this message. */ }
}

export function profileSwitchTarget() {
  if (finished) return null;
  if (initial === undefined) {
    initial = null;
    try {
      const value = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      if (value && value.id === getCurrentProfileId() && Date.now() - value.at < 60000) initial = value;
      else sessionStorage.removeItem(KEY);
    } catch { /* Optional transition message. */ }
  }
  return initial;
}

export function finishProfileSwitch() {
  const target = profileSwitchTarget();
  finished = true;
  try { sessionStorage.removeItem(KEY); } catch { /* Optional transition message. */ }
  document.querySelector('#profile-switch-overlay')?.remove();
  return target;
}

export function showProfileSwitch(name, detail = 'Opening this profile…') {
  let overlay = document.querySelector('#profile-switch-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'profile-switch-overlay';
    overlay.className = 'sync-startup';
    overlay.setAttribute('role', 'status');
    const card = document.createElement('div');
    card.className = 'sync-startup-card';
    const spinner = document.createElement('div');
    spinner.className = 'sync-spinner';
    card.append(spinner, document.createElement('h2'), document.createElement('p'));
    overlay.append(card);
    document.body.append(overlay);
  }
  overlay.querySelector('h2').textContent = `Switching to ${name}`;
  overlay.querySelector('p').textContent = detail;
  return overlay;
}
