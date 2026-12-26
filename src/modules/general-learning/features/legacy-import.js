import { closeDialog, openDialog, showToast } from '../components/ui.js';
import { esc } from '../utils/index.js';
import { importLegacyBackup, readLegacyBackup } from '../data/legacy.js';

export function showLegacyImport({ context, storage, onImported }) {
  const body = openDialog({
    title: 'Import from General Learning Notebook',
    wide: true,
    body: `<form class="challenge-form">
      <p class="dialog-copy">Choose a JSON backup downloaded from General Learning Notebook. Its lessons, notes, practice history, and attached files will be added to Learnium 2. Existing challenges and content will be kept.</p>
      <label class="field"><span>General Learning Notebook backup</span><input type="file" accept="application/json,.json" data-legacy-file required></label>
      <div data-legacy-preview></div>
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions">
        <button type="button" class="button button-quiet" data-cancel>Cancel</button>
        <button type="submit" class="button button-primary" data-submit disabled>Import challenges</button>
      </div>
    </form>`,
  });
  const form = body.querySelector('form');
  const input = body.querySelector('[data-legacy-file]');
  const preview = body.querySelector('[data-legacy-preview]');
  const error = body.querySelector('[data-error]');
  const submit = body.querySelector('[data-submit]');
  let data = null;
  let sequence = 0;
  let saving = false;

  body.querySelector('[data-cancel]').addEventListener('click', closeDialog);

  input.addEventListener('change', async () => {
    const current = ++sequence;
    data = null;
    preview.replaceChildren();
    error.textContent = '';
    submit.disabled = true;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const parsed = await readLegacyBackup(file);
      if (current !== sequence) return;
      const challenges = parsed.challenges.filter((challenge) => !challenge.deletedAt);
      if (!challenges.length) throw new Error('This backup contains no active challenges.');
      data = parsed;
      preview.innerHTML = `<fieldset class="general-legacy-list"><legend>Challenges to import</legend>
        ${challenges
          .map((challenge) => {
            const total = parsed.entries.filter(
              (entry) => entry.challengeId === challenge.id && !entry.deletedAt,
            ).length;
            return `<label class="checkbox-field"><input type="checkbox" data-legacy-challenge value="${esc(challenge.id)}" checked><span>${esc(challenge.title || 'Untitled challenge')} <small class="small-muted">(${total} ${total === 1 ? 'entry' : 'entries'})</small></span></label>`;
          })
          .join('')}
        </fieldset>
        <label class="field"><span>Import destination</span>
          <select data-destination>
            <option value="new">Create new General challenges</option>
            <option value="current">Add content to “${esc(context.challenge.title)}”</option>
          </select>
        </label>
        <p class="small-muted">To add content to the current challenge, select only one challenge from the backup.</p>`;
      submit.disabled = false;
    } catch (err) {
      if (current === sequence) error.textContent = err.message || 'Could not read this backup.';
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!data || saving) return;
    saving = true;
    submit.disabled = true;
    error.textContent = '';
    try {
      const ids = [...body.querySelectorAll('[data-legacy-challenge]:checked')].map((item) => item.value);
      const destination = body.querySelector('[data-destination]').value;
      const result = await importLegacyBackup(data, ids, {
        storage,
        targetChallenge: destination === 'current' ? context.challenge : null,
      });
      closeDialog();
      if (destination === 'new') {
        showToast(
          `Imported ${result.challenges} challenge${result.challenges === 1 ? '' : 's'} with ${result.entries} ${result.entries === 1 ? 'entry' : 'entries'}.`,
        );
        context.goHome();
      } else {
        await onImported();
        showToast(`Imported ${result.entries} ${result.entries === 1 ? 'entry' : 'entries'}.`);
      }
    } catch (err) {
      error.textContent = err.message || 'Could not import this backup.';
    } finally {
      saving = false;
      submit.disabled = false;
    }
  });
}
