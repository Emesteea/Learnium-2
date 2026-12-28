import { getCurrentProfileId, getProfile, getWorkspaceId, listProfiles } from './profiles.js';
import { readWorkspaceData } from './workspace-data.js';
import { dataSize, selectChallenges } from './challenge-data.js';
import { openDialog, closeDialog, showToast } from './dom.js';
import { escapeHtml as esc, safeFilename, startOfDayStamp } from './utils.js';
import { getConnection } from './sync/auth.js';
import { createDriveClient, profileDriveApp } from './sync/drive.js';
import { formatBytes, readDriveQuota, refreshDriveBanners } from './account-status.js';

async function prepare() {
  const { prepareAccountLeave } = await import('./account-ui.js');
  await prepareAccountLeave();
}

async function collect() {
  const workspace = getWorkspaceId();
  const profiles = listProfiles();
  const result = [];
  for (const profile of profiles) {
    const data = await readWorkspaceData(workspace, profile.id);
    for (const challenge of data.challenges) {
      const selected = selectChallenges(data, [challenge.id]);
      result.push({
        profile: profile.id,
        profileName: profile.name,
        id: challenge.id,
        title: challenge.title || 'Untitled',
        deleted: Boolean(challenge.deletedAt),
        published: Boolean(challenge.communityPublication?.listingId),
        size: dataSize(selected),
      });
    }
  }
  return result.sort((a, b) => b.size - a.size);
}

export async function exportChallenge(challenge) {
  await exportSelection([{ profile: getCurrentProfileId(), id: challenge.id, title: challenge.title || 'Untitled' }]);
}

async function exportSelection(items) {
  await prepare();
  const workspace = getWorkspaceId();
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.profile)) groups.set(item.profile, []);
    groups.get(item.profile).push(item.id);
  }
  const { MULTI_PROFILE_FORMAT, downloadBackupPayload } = await import('./backup.js');
  const profiles = [];
  for (const [id, challenges] of groups) {
    const profile = getProfile(id);
    if (!profile || profile.deleted) throw new Error('One of the selected profiles no longer exists.');
    const data = await readWorkspaceData(workspace, id);
    profiles.push({ id, name: profile.name, data: selectChallenges(data, challenges) });
  }
  const createdAt = new Date().toISOString();
  const payload = profiles.length === 1
    ? {
      format: 'chess-notebook-backup', formatVersion: 1, appVersion: '1.0.0', createdAt,
      profile: { id: profiles[0].id, name: profiles[0].name }, data: profiles[0].data,
    }
    : { format: MULTI_PROFILE_FORMAT, formatVersion: 1, appVersion: '1.0.0', createdAt, profiles };
  const label = items.length === 1 ? safeFilename(items[0].title) : 'exported-challenges';
  downloadBackupPayload(payload, `learnium-2-${label}-${startOfDayStamp()}.json`);
}

export async function restoreExportedFile(file) {
  await prepare();
  const { readBackupFile, scheduleAutomaticBackup } = await import('./backup.js');
  const backup = await readBackupFile(file);
  const { restoreChallenges } = await import('./challenge-restore.js');
  const { withAccountSyncLock } = await import('./sync/profiles.js');
  const total = { restored: 0, copied: 0, skipped: 0 };
  await withAccountSyncLock(async () => {
    for (const source of backup.profiles) {
      const target = getProfile(source.id);
      const id = target && !target.deleted ? target.id : getCurrentProfileId();
      const result = await restoreChallenges(source.data, id);
      total.restored += result.restored;
      total.copied += result.copied;
      total.skipped += result.skipped;
    }
  });
  scheduleAutomaticBackup();
  return total;
}

function refreshView() {
  window.dispatchEvent(new Event('learnium-storage-data-changed'));
}

export async function showStorageManager() {
  await prepare();
  const items = await collect();
  const connection = await getConnection();
  const deletedProfiles = listProfiles({ includeDeleted: true }).filter((profile) => profile.deleted);
  const multiple = listProfiles().length > 1;
  const body = openDialog({
    title: 'Manage storage',
    wide: true,
    body: `<div class="sync-stack">
      <section class="drive-storage"><div data-storage-summary>${connection ? 'Checking Google Drive storage…' : 'Google Drive is not connected. You can still export, delete, and restore challenges saved in this browser.'}</div></section>
      <p class="dialog-copy">Export challenges to keep a copy on your computer. You can restore exported challenges later without replacing your other data.</p>
      ${items.length ? `
        <div class="sync-actions">
          <button type="button" class="button button-quiet button-small" data-select-all>Select all</button>
          <button type="button" class="button button-quiet button-small" data-select-none>Clear selection</button>
          ${items.some((item) => item.deleted) ? '<button type="button" class="button button-quiet button-small" data-select-deleted>Select previously deleted</button>' : ''}
        </div>
        <div class="storage-challenge-list">
          ${items.map((item, index) => `<div class="storage-challenge">
            <input type="checkbox" id="storage-item-${index}" data-storage-item="${index}">
            <label for="storage-item-${index}">${esc(item.title)}<small>${[
              multiple ? esc(item.profileName) : '',
              item.deleted ? 'Previously deleted' : '',
              item.published ? 'Published to Community' : '',
            ].filter(Boolean).join(' · ')}</small></label>
            <span class="small-muted">${esc(formatBytes(item.size))}</span>
          </div>`).join('')}
        </div>
        <div class="sync-actions">
          <button type="button" class="button button-primary" data-export disabled>Export selected</button>
          <button type="button" class="button button-danger" data-delete disabled>Delete selected permanently</button>
        </div>` : '<p class="small-muted">There are no challenges to manage.</p>'}
      <section class="sync-recovery">
        <h3>Restore exported challenges</h3>
        <p class="small-muted">Choose a Learnium backup file. Its challenges will be added to your existing data. If a challenge already exists with different content, the imported version is saved as a copy.</p>
        <label class="button button-secondary file-button">Choose backup file<input type="file" accept="application/json,.json" data-restore-export></label>
      </section>
      ${connection ? `<section class="sync-recovery">
        <h3>Synchronisation history</h3>
        <p class="small-muted">Google Drive keeps previous changes and recovery snapshots. Cleaning this history keeps your current learning data in one recovery snapshot and removes older copies.</p>
        <div class="sync-actions"><button type="button" class="button button-secondary" data-compact>Clean synchronisation history</button></div>
        ${deletedProfiles.length ? `<div data-deleted-profiles hidden><p class="small-muted" data-deleted-profile-text></p><div class="sync-actions"><button type="button" class="button button-secondary" data-clean-profiles>Remove deleted profiles from Google Drive</button></div></div>` : ''}
      </section>` : ''}
      <p class="small-muted">Google Drive storage is shared with Gmail and Google Photos. <a href="https://one.google.com/storage" target="_blank" rel="noopener">Open Google storage</a></p>
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-back>Back to Google Drive</button></div>
    </div>`,
  });

  const errorBox = body.querySelector('[data-error]');
  const boxes = [...body.querySelectorAll('[data-storage-item]')];
  const selected = () => boxes.filter((box) => box.checked).map((box) => items[Number(box.dataset.storageItem)]);
  const update = () => {
    const count = selected().length;
    for (const selector of ['[data-export]', '[data-delete]']) {
      const button = body.querySelector(selector);
      if (button) button.disabled = !count;
    }
  };
  boxes.forEach((box) => box.addEventListener('change', update));
  body.querySelector('[data-select-all]')?.addEventListener('click', () => { boxes.forEach((box) => { box.checked = true; }); update(); });
  body.querySelector('[data-select-none]')?.addEventListener('click', () => { boxes.forEach((box) => { box.checked = false; }); update(); });
  body.querySelector('[data-select-deleted]')?.addEventListener('click', () => {
    boxes.forEach((box) => { box.checked = items[Number(box.dataset.storageItem)].deleted; });
    update();
  });

  const perform = async (button, callback) => {
    errorBox.textContent = '';
    button.disabled = true;
    try { await callback(); }
    catch (error) {
      if (errorBox.isConnected) errorBox.textContent = error.message || 'The action failed.';
      else showToast(error.message || 'The action failed.', 'error');
    } finally {
      if (button.isConnected) button.disabled = false;
      update();
    }
  };
  body.querySelector('[data-export]')?.addEventListener('click', (event) => perform(event.currentTarget, async () => {
    await exportSelection(selected());
    showToast('Selected challenges exported.');
  }));
  body.querySelector('[data-delete]')?.addEventListener('click', () => confirmDelete(selected()));
  body.querySelector('[data-back]').addEventListener('click', async () => {
    const { showSyncDialog } = await import('./sync/ui.js');
    await showSyncDialog();
  });
  body.querySelector('[data-restore-export]').addEventListener('change', (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    void perform(input, async () => {
      const result = await restoreExportedFile(file);
      refreshView();
      const message = result.restored
        ? `Restored ${result.restored} challenge${result.restored === 1 ? '' : 's'}.${result.skipped ? ` ${result.skipped} already present.` : ''}`
        : 'No challenges were added. The file contains no new challenges.';
      showToast(message);
      await showStorageManager();
    });
  });

  if (connection) {
    const summary = body.querySelector('[data-storage-summary]');
    readDriveQuota({ force: true }).then(async (quota) => {
      if (!summary.isConnected || !quota) return;
      let learnium = 0;
      for (const profile of listProfiles({ includeDeleted: true })) {
        const files = await createDriveClient({ app: profileDriveApp(profile.id) }).list();
        learnium += files.reduce((sum, file) => sum + Number(file.size || 0), 0);
      }
      if (!summary.isConnected) return;
      summary.innerHTML = `${quota.limit
        ? `<strong>${esc(formatBytes(quota.usage))} of ${esc(formatBytes(quota.limit))} used</strong><progress max="${quota.limit}" value="${Math.min(quota.usage, quota.limit)}" aria-label="Google Drive storage used"></progress>`
        : `<strong>${esc(formatBytes(quota.usage))} used</strong>`}
        <span class="small-muted">Learnium synchronisation data uses ${esc(formatBytes(learnium))}. Published Community challenges are stored separately.</span>`;
      void refreshDriveBanners();
    }).catch((error) => {
      if (summary.isConnected) summary.textContent = error.message || 'Could not check Google Drive storage.';
    });

    body.querySelector('[data-compact]').addEventListener('click', () => confirmCompaction());

    if (deletedProfiles.length) {
      findDeletedProfileFiles().then((files) => {
        const section = body.querySelector('[data-deleted-profiles]');
        if (!section || !files.length) return;
        section.hidden = false;
        section.querySelector('[data-deleted-profile-text]').textContent =
          `Deleted profiles still use ${formatBytes(files.reduce((sum, item) => sum + Number(item.file.size || 0), 0))} in Google Drive.`;
        section.querySelector('[data-clean-profiles]').addEventListener('click', (event) => perform(event.currentTarget, async () => {
          const { withAccountSyncLock } = await import('./sync/profiles.js');
          await withAccountSyncLock(async () => {
            for (const item of await findDeletedProfileFiles()) await item.client.removeCompacted(item.file);
          });
          showToast('Deleted profiles were removed from Google Drive.');
          await showStorageManager();
        }));
      }).catch(() => {});
    }
  }
}

async function findDeletedProfileFiles() {
  const result = [];
  for (const profile of listProfiles({ includeDeleted: true }).filter((item) => item.deleted)) {
    const client = createDriveClient({ app: profileDriveApp(profile.id) });
    for (const file of await client.list()) {
      if (['changes', 'blob', 'snapshot'].includes(file.appProperties?.kind)) result.push({ client, file });
    }
  }
  return result;
}

async function purge(groups) {
  await prepare();
  const { withAccountSyncLock } = await import('./sync/profiles.js');
  const { callProfile } = await import('./profile-bridge.js');
  await withAccountSyncLock(async () => {
    for (const [profile, ids] of groups) await callProfile(profile, 'purgeChallenges', ids);
  });
  const { scheduleAutomaticBackup } = await import('./backup.js');
  scheduleAutomaticBackup();
}

function confirmDelete(items) {
  if (!items.length) return;
  const published = items.some((item) => item.published);
  const body = openDialog({
    title: `Delete ${items.length} challenge${items.length === 1 ? '' : 's'} permanently?`,
    body: `<p class="dialog-copy">This permanently deletes the selected challenges, their content, attachments, and practice history from this device and your other synchronised devices.</p>
      <ul>${items.map((item) => `<li>${esc(item.title)}</li>`).join('')}</ul>
      <p class="small-muted">If Google Drive is connected, Learnium will also remove previous synchronisation history and recovery snapshots for the affected profiles, keeping one current recovery snapshot.</p>
      ${published ? '<p class="small-muted">Published Community versions remain available until you remove them in Community → My published.</p>' : ''}
      <div class="profile-actions"><button type="button" class="button button-secondary" data-export-first>Export selected first</button></div>
      <p class="small-muted" data-progress role="status"></p>
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="button" class="button button-danger" data-confirm-delete>Delete permanently</button></div>`,
  });
  const errorBox = body.querySelector('[data-error]');
  body.querySelector('[data-cancel]').addEventListener('click', () => showStorageManager());
  body.querySelector('[data-export-first]').addEventListener('click', async () => {
    try {
      await exportSelection(items);
      showToast('Selected challenges exported.');
    } catch (error) { errorBox.textContent = error.message; }
  });
  body.querySelector('[data-confirm-delete]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const controls = [...body.querySelectorAll('button')];
    controls.forEach((control) => { control.disabled = true; });
    errorBox.textContent = '';
    body.querySelector('[data-progress]').textContent = 'Deleting challenges and freeing space…';
    const groups = new Map();
    for (const item of items) {
      if (!groups.has(item.profile)) groups.set(item.profile, []);
      groups.get(item.profile).push(item.id);
    }
    try {
      await purge(groups);
      refreshView();
      closeDialog();
      showToast('Selected challenges deleted permanently.');
      await readDriveQuota({ force: true }).catch(() => {});
      await refreshDriveBanners();
      await showStorageManager();
    } catch (error) {
      refreshView();
      errorBox.textContent = error.message;
      body.querySelector('[data-progress]').textContent = '';
      controls.forEach((control) => { control.disabled = false; });
    }
  });
}

function confirmCompaction() {
  const body = openDialog({
    title: 'Clean synchronisation history?',
    body: `<p class="dialog-copy">Learnium will keep all current learning data and replace older synchronisation history and recovery snapshots with one current recovery snapshot for each profile.</p>
      <p class="small-muted" data-progress role="status"></p>
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions"><button type="button" class="button button-quiet" data-cancel>Cancel</button><button type="button" class="button button-primary" data-confirm-compact>Clean history</button></div>`,
  });
  body.querySelector('[data-cancel]').addEventListener('click', () => showStorageManager());
  body.querySelector('[data-confirm-compact]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    body.querySelector('[data-progress]').textContent = 'Cleaning synchronisation history…';
    try {
      await purge(new Map(listProfiles().map((profile) => [profile.id, []])));
      refreshView();
      showToast('Synchronisation history cleaned.');
      await showStorageManager();
    } catch (error) {
      body.querySelector('[data-error]').textContent = error.message;
      body.querySelector('[data-progress]').textContent = '';
      button.disabled = false;
    }
  });
}
