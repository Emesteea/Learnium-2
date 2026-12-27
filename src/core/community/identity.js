import { escapeHtml } from '../utils.js';
import { getCurrentProfile, getProfile, listProfiles, renameProfile, validateProfileName } from '../profiles.js';
import { getCommunityConnection as getConnection } from '../session.js';
import { post, assertAccount } from './api.js';

const esc = (value = '') => escapeHtml(value ?? '');

export function defaultProfileName(user) {
  const profile = getCurrentProfile();
  if (profile.name.trim().toLowerCase() !== 'my profile') return profile.name;
  const legacy = user?.legacyName || '';
  return legacy && legacy === `Learner ${String(user?.id || '').slice(0, 6)}` ? '' : legacy;
}

export function identityFields(user, { anonymous = false, name = null, purpose = 'public', profileId = '' } = {}) {
  const original = profileId ? getProfile(profileId) : null;
  const profile = original && !original.deleted ? original : getCurrentProfile();
  const value = name ?? (profile.id === getCurrentProfile().id ? defaultProfileName(user) : profile.name);
  const visibility = purpose === 'feedback'
    ? 'Only the Learnium owner can read your feedback.'
    : 'Everyone can see this name.';
  return `<fieldset class="community-fieldset community-identity" data-identity data-profile-id="${esc(profile.id)}" data-role="${esc(user?.role || 'user')}" data-supported="${Array.isArray(user?.profiles) ? '1' : '0'}">
    <legend>Name</legend>
    <label class="field" data-identity-name ${anonymous ? 'hidden' : ''}><span>Profile name</span>
      <input name="identityName" maxlength="40" value="${esc(value)}" placeholder="Enter your name" ${anonymous ? '' : 'required'}>
      <small>${visibility} Changing this name also renames your profile. Your email address is not shown.</small></label>
    <label class="community-check"><input type="checkbox" name="anonymous" ${anonymous ? 'checked' : ''}>
      <span><strong>Use an anonymous name</strong><small>${purpose === 'feedback' ? 'Your feedback will be marked as anonymous. The owner can still identify the account to prevent abuse.' : 'Others will see a generated learner name. The Learnium owner can identify the account to prevent abuse.'}</small></span></label>
  </fieldset>`;
}

export function bindIdentity(root) {
  const box = root.querySelector('[data-identity]');
  if (!box) return;
  const toggle = box.querySelector('[name=anonymous]');
  const wrapper = box.querySelector('[data-identity-name]');
  const input = box.querySelector('[name=identityName]');
  const sync = () => {
    wrapper.hidden = toggle.checked;
    input.required = !toggle.checked;
  };
  toggle.addEventListener('change', sync);
  sync();
}

export function readIdentity(form) {
  const box = form.querySelector('[data-identity]');
  if (!box) return undefined;
  if (box.dataset.supported !== '1') {
    throw new Error('Sharing with profile names hasn’t been enabled yet. The Learnium service needs an update. Nothing was sent.');
  }
  if (box.querySelector('[name=anonymous]').checked) return { anonymous: true };
  const profileId = box.dataset.profileId;
  const profile = getProfile(profileId);
  if (!profile || profile.deleted) throw new Error('This profile no longer exists. Open this form again to choose a name.');
  const name = validateProfileName(box.querySelector('[name=identityName]').value, profileId, listProfiles());
  if (name.toLowerCase() === 'my profile') throw new Error('Choose a name for your profile before sharing, or use an anonymous name.');
  if (name.includes('@')) throw new Error('Choose a profile name without an email address.');
  if (/^(learnium|official|admin|administrator|moderator)$/i.test(name) && !['owner', 'administrator', 'developer', 'moderator'].includes(box.dataset.role)) {
    throw new Error('Choose a different profile name.');
  }
  return { anonymous: false, profileId, name };
}

export async function applyIdentity(identity) {
  if (!identity || identity.anonymous) return;
  const profile = getProfile(identity.profileId);
  if (profile && !profile.deleted && profile.name !== identity.name) {
    await renameProfile(profile.id, identity.name);
    const { scheduleAutomaticBackup } = await import('../backup.js');
    scheduleAutomaticBackup();
  }
}

// Only profiles already used in Community are sent to the server.
export async function syncProfileNames(user, accountId) {
  if (!user?.profiles?.length || user.suspended) return;
  const changed = [];
  for (const registered of user.profiles) {
    const local = getProfile(registered.id);
    if (local && !local.deleted && local.name !== registered.name) changed.push({ id: local.id, name: local.name });
  }
  if (!changed.length) return;
  const connection = await getConnection();
  if (!connection) return;
  await assertAccount(accountId || connection.account.id);
  for (let i = 0; i < changed.length; i += 20) {
    await post('/me/profiles', { profiles: changed.slice(i, i + 20) });
  }
}
