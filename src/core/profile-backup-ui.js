import {
  availableProfileName, canCreateProfile, createProfiles, deleteProfile,
  getCurrentProfileId, getProfile, getProfileLimit, listProfiles, validateProfileName,
} from './profiles.js';
import {
  createProfilesBackup, downloadBackupPayload, downloadProfilesBackup,
  readBackupFile, scheduleAutomaticBackup,
} from './backup.js';
import { callProfile } from './profile-bridge.js';
import { openDialog, closeDialog, confirmAction, showToast } from './dom.js';
import { escapeHtml as esc } from './utils.js';

let hooks = {
  prepare: async () => {},
  restored: async () => {},
};

export function setProfileBackupHooks(value) {
  hooks = { ...hooks, ...value };
}

export async function startProfileExport() {
  await hooks.prepare();
  const profiles = listProfiles();
  if (profiles.length === 1) {
    await downloadProfilesBackup([profiles[0].id]);
    return;
  }
  const body = openDialog({
    title: 'Export profiles',
    body: `<form class="profile-stack">
      <p class="dialog-copy">Select the profiles you want to include in this backup.</p>
      <div class="profile-actions"><button type="button" class="text-button" data-select-all>Select all</button><button type="button" class="text-button" data-select-none>Clear selection</button></div>
      ${profiles.map((profile) => `<label class="profile-choice"><input type="checkbox" name="profile" value="${esc(profile.id)}" ${profile.id === getCurrentProfileId() ? 'checked' : ''}><span>${esc(profile.name)}${profile.id === getCurrentProfileId() ? ' <small>(current)</small>' : ''}</span></label>`).join('')}
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="submit" class="button button-primary">Download backup</button></div>
    </form>`,
  });
  const form = body.querySelector('form');
  const boxes = [...form.querySelectorAll('input[name=profile]')];
  const submit = form.querySelector('[type=submit]');
  const update = () => { submit.disabled = !boxes.some((box) => box.checked); };
  boxes.forEach((box) => box.addEventListener('change', update));
  body.querySelector('[data-select-all]').addEventListener('click', () => { boxes.forEach((box) => { box.checked = true; }); update(); });
  body.querySelector('[data-select-none]').addEventListener('click', () => { boxes.forEach((box) => { box.checked = false; }); update(); });
  body.querySelector('[data-cancel]').addEventListener('click', closeDialog);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    try {
      await hooks.prepare();
      await downloadProfilesBackup(boxes.filter((box) => box.checked).map((box) => box.value));
      closeDialog();
    } catch (error) {
      body.querySelector('[data-error]').textContent = error.message;
      update();
    }
  });
}

async function performRestore(plan) {
  // Validate every selected backup before changing any profile.
  for (const item of plan) {
    if (item.target !== 'new') {
      const target = getProfile(item.target);
      if (!target || target.deleted) throw new Error('A destination profile no longer exists.');
      item.data = await callProfile(item.target, 'validate', item.data);
    }
  }

  const existing = plan.filter((item) => item.target !== 'new');
  if (existing.length) {
    const recovery = await createProfilesBackup(existing.map((item) => item.target));
    downloadBackupPayload(recovery, `learnium-2-before-restore-${new Date().toISOString().slice(0, 10)}.json`);
  }

  const newItems = plan.filter((item) => item.target === 'new');
  const created = newItems.length ? await createProfiles(newItems.map((item) => item.name)) : [];
  newItems.forEach((item, index) => { item.target = created[index].id; });

  const completed = [];
  for (const item of plan) {
    try {
      const isNew = created.some((profile) => profile.id === item.target);
      await callProfile(item.target, 'restore', item.data, { remember: !isNew });
      completed.push(item.target);
    } catch (error) {
      // Remove newly created profiles that did not receive their data.
      for (const profile of created) {
        if (!completed.includes(profile.id) && listProfiles().length > 1) {
          await deleteProfile(profile.id).catch(() => {});
        }
      }
      if (completed.length) {
        await hooks.restored(completed);
        throw new Error(`Some profiles were restored before an error occurred. ${error.message}`);
      }
      throw error;
    }
  }
  scheduleAutomaticBackup();
  await hooks.restored(completed);
}

export async function startProfileRestore(file) {
  const backup = await readBackupFile(file);
  const profiles = listProfiles();

  if (profiles.length === 1 && backup.profiles.length === 1) {
    const ok = await confirmAction({
      title: 'Restore this backup?',
      message: 'Restoring replaces the current challenges and content. A download of the current data is created first. If Google Drive is connected, the restored data will also synchronise to your other devices.',
      confirmText: 'Restore',
      danger: false,
    });
    if (!ok) return;
    await hooks.prepare();
    await performRestore([{ target: profiles[0].id, data: backup.profiles[0].data }]);
    closeDialog();
    showToast('Backup restored.');
    return;
  }

  let mode = 'one';
  let selected = 0;
  const body = openDialog({
    title: 'Restore backup',
    wide: backup.profiles.length > 1,
    body: `<form class="profile-stack">
      <p class="dialog-copy">This backup contains ${backup.profiles.length} profile${backup.profiles.length === 1 ? '' : 's'}. Choose what to restore and where to put it. Profiles you do not select remain unchanged.</p>
      <div class="profile-restore-modes" role="radiogroup" aria-label="Restore options">
        <label class="profile-choice"><input type="radio" name="restoreMode" value="one" checked><span>Restore one profile</span></label>
        <label class="profile-choice"><input type="radio" name="restoreMode" value="all"><span>Restore all profiles (${backup.profiles.length})</span></label>
      </div>
      <label class="field" data-source-field><span>Profile in this backup</span><select data-source>${backup.profiles.map((profile, index) => `<option value="${index}">${esc(profile.name)} — ${profile.data.challenges.length} challenge${profile.data.challenges.length === 1 ? '' : 's'}</option>`).join('')}</select></label>
      <div class="profile-stack" data-destinations></div>
      <p class="small-muted">Restoring into an existing profile replaces its data after downloading a recovery copy. Restoring as a new profile creates an independent copy.</p>
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="submit" class="button button-primary">Restore selected data</button></div>
    </form>`,
  });

  const form = body.querySelector('form');
  const destinations = body.querySelector('[data-destinations]');
  const errorBox = body.querySelector('[data-error]');
  const submit = form.querySelector('[type=submit]');

  function initialDestination(index, used) {
    const source = backup.profiles[index];
    const currentProfiles = listProfiles();
    if (mode === 'one') return getCurrentProfileId();
    const matching = currentProfiles.find((profile) => !used.has(profile.id) &&
      (profile.id === source.id || profile.name.toLocaleLowerCase() === source.name.toLocaleLowerCase()));
    // Prefer an exact identifier, then matching names.
    const exact = currentProfiles.find((profile) => !used.has(profile.id) && profile.id === source.id);
    if (exact) return exact.id;
    if (matching) return matching.id;
    const newCount = [...used].filter((value) => value.startsWith('new:')).length;
    if (canCreateProfile(newCount + 1)) return 'new';
    return currentProfiles.find((profile) => !used.has(profile.id))?.id || 'new';
  }

  function renderDestinations() {
    errorBox.textContent = '';
    const indices = mode === 'all' ? backup.profiles.map((_, index) => index) : [selected];
    const currentProfiles = listProfiles();
    const used = new Set();
    const suggested = currentProfiles.map((profile) => ({ ...profile }));
    destinations.innerHTML = indices.map((index) => {
      const source = backup.profiles[index];
      const target = initialDestination(index, used);
      used.add(target === 'new' ? `new:${index}` : target);
      const name = availableProfileName(source.name, suggested);
      suggested.push({ id: `suggested-${index}`, name });
      return `<section class="profile-restore-row" data-restore-index="${index}">
        <div><strong>${esc(source.name)}</strong><small>${source.data.challenges.length} challenge${source.data.challenges.length === 1 ? '' : 's'} · ${source.data.entries.length} content entr${source.data.entries.length === 1 ? 'y' : 'ies'}</small></div>
        <label class="field"><span>Restore into</span><select data-target>
          ${currentProfiles.map((profile) => `<option value="${esc(profile.id)}" ${target === profile.id ? 'selected' : ''}>${esc(profile.name)}${profile.id === getCurrentProfileId() ? ' (current)' : ''}</option>`).join('')}
          <option value="new" ${target === 'new' ? 'selected' : ''} ${canCreateProfile() ? '' : 'disabled'}>Create a new profile${canCreateProfile() ? '' : ` (limit of ${getProfileLimit()} reached)`}</option>
        </select></label>
        <label class="field" data-new-name ${target === 'new' ? '' : 'hidden'}><span>New profile name *</span><input data-name maxlength="40" value="${esc(name)}" ${target === 'new' ? 'required' : ''}></label>
      </section>`;
    }).join('');
    destinations.querySelectorAll('[data-restore-index]').forEach((row) => {
      const select = row.querySelector('[data-target]');
      select.addEventListener('change', () => {
        const isNew = select.value === 'new';
        row.querySelector('[data-new-name]').hidden = !isNew;
        row.querySelector('[data-name]').required = isNew;
      });
    });
    body.querySelector('[data-source-field]').hidden = mode !== 'one';
  }

  form.querySelectorAll('[name=restoreMode]').forEach((radio) => radio.addEventListener('change', () => {
    mode = radio.value;
    renderDestinations();
  }));
  body.querySelector('[data-source]').addEventListener('change', (event) => {
    selected = Number(event.target.value);
    renderDestinations();
  });
  body.querySelector('[data-cancel]').addEventListener('click', closeDialog);
  renderDestinations();

  let busy = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    errorBox.textContent = '';
    try {
      const currentProfiles = listProfiles();
      const names = currentProfiles.map((profile) => ({ ...profile }));
      const targets = new Set();
      const plan = [...destinations.querySelectorAll('[data-restore-index]')].map((row) => {
        const index = Number(row.dataset.restoreIndex);
        const target = row.querySelector('[data-target]').value;
        if (target !== 'new') {
          if (targets.has(target)) throw new Error('Choose a different destination for each restored profile.');
          targets.add(target);
          return { target, data: backup.profiles[index].data };
        }
        const name = validateProfileName(row.querySelector('[data-name]').value, null, names);
        names.push({ id: `new-${index}`, name });
        return { target: 'new', name, data: backup.profiles[index].data };
      });
      const newCount = plan.filter((item) => item.target === 'new').length;
      if (newCount && !canCreateProfile(newCount)) {
        throw new Error(`This restore would exceed the limit of ${getProfileLimit()} profiles. Choose existing profiles as destinations.`);
      }

      // Confirm within the same dialog so the user's selections remain available.
      const replacements = plan.filter((item) => item.target !== 'new').map((item) => getProfile(item.target)?.name);
      if (replacements.length && !form.dataset.confirmed) {
        form.dataset.confirmed = 'yes';
        const notice = document.createElement('p');
        notice.className = 'profile-restore-notice';
        notice.setAttribute('role', 'status');
        notice.textContent = `This will replace the data in ${replacements.map((name) => `“${name}”`).join(', ')}. Select “Replace and restore” to continue.`;
        form.insertBefore(notice, errorBox);
        submit.textContent = 'Replace and restore';
        return;
      }

      busy = true;
      const controls = [...form.querySelectorAll('button, input, select')];
      controls.forEach((control) => { control.disabled = true; });
      await hooks.prepare();
      await performRestore(plan);
      closeDialog();
      showToast(plan.length === 1 ? 'Profile restored.' : `${plan.length} profiles restored.`);
    } catch (error) {
      busy = false;
      if (body.isConnected) {
        errorBox.textContent = error.message || 'Restore failed.';
        [...form.querySelectorAll('button, input, select')].forEach((control) => { control.disabled = false; });
      } else {
        showToast(error.message || 'Restore failed.', 'error');
      }
    }
  });
  form.addEventListener('change', () => {
    delete form.dataset.confirmed;
    form.querySelector('.profile-restore-notice')?.remove();
    submit.textContent = 'Restore selected data';
  });
}
