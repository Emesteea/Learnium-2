# Shared utilities and components

Core provides reusable functions and interface components for discipline modules. Import them directly from the Core files listed here. Some existing modules re-export Core functions for their own use; new modules should import from Core.

The import paths in the examples are written for a file at `src/modules/<module-id>/index.js`. From a nested file such as `src/modules/<module-id>/features/tool.js`, add another `../`. For visual styles and CSS classes, see [Design and modules](05-design-and-modules.md#interface-structure).

## Contents

- [Module context](#module-context)
- [General utilities](#general-utilities)
- [Rendering, dialogs, and notifications](#rendering-dialogs-and-notifications)
- [Form fields](#form-fields)
- [Shared syllabus](#shared-syllabus)
- [Common content forms](#common-content-forms)
- [Storage and backups](#storage-and-backups)
- [Dashboards](#dashboards)
- [Excel imports and document previews](#excel-imports-and-document-previews)
- [Community publishing](#community-publishing)
- [Profiles and module lookup](#profiles-and-module-lookup)
- [Accounts and storage management](#accounts-and-storage-management)

## Module context

Core passes a context object to the module's `open(context)`. Its complete definition is in the [integration contract](11-module-development.md#integration-contract). Use `context.ui` for rendering and dialogs, and `context.storage` for a JSON document belonging to the current module and challenge.

```js
async function open(context) {
  const saved = await context.storage.load(); // undefined if nothing has been saved
  await context.storage.save({ ...(saved || {}), lastOpened: new Date().toISOString() });
  context.ui.showToast('Challenge opened');
}
```

## General utilities

Import these named exports from [`src/core/utils.js`](../../src/core/utils.js).

| Function | Behaviour |
| --- | --- |
| `uid()` | Returns a random identifier, using `crypto.randomUUID()` when available. |
| `escapeHtml(value = "")` | Converts a value to a string and escapes `&`, `<`, `>`, double quotes, and single quotes. Pass `value ?? ""` when the value may be `null`, because `null` is converted to the text `"null"`. |
| `plainText(html = "")` | Extracts text from HTML, collapses whitespace, and trims it. The result is plain text; escape it before inserting it into HTML. |
| `sanitizeRichText(html = "")` | Returns formatted HTML containing only allowed elements. Keeps paragraphs, line breaks, emphasis, `h2`, `h3`, `h4`, lists, links, block quotes, highlights with an optional short comment, code blocks, tables, two-column blocks, text colour and font marks, paragraph alignment and open spacing, and embedded base64 PNG, JPEG, GIF, or WebP images with optional width and alignment. Copy buttons, comment icons, and comment plates are display controls and are not saved. Links are limited to HTTP, HTTPS, and mailto addresses. |
| `naturalCompare(a, b)` | Compares text numerically and without distinguishing case or accents, so `"Lesson 2"` comes before `"Lesson 10"`. |
| `sortEntries(entries, mode = "manual")` | Returns a sorted copy. Modes are `manual` (`sortOrder`), `original` (creation time), `title-asc`, `title-desc`, `modified-newest`, and `modified-oldest`. Other modes use manual order. |
| `formatDate(value)` | Formats a date string in `YYYY-MM-DD` form for the user's locale. Returns an empty string for a missing or invalid value. For an ISO timestamp, pass its first ten characters. |
| `formatDuration(seconds = 0)` | Formats seconds as, for example, `45s` or `2m 5s`. |
| `startOfDayStamp()` | Returns the current local date as `YYYYMMDD`, despite its name. |
| `safeFilename(value = "learnium-2")` | Produces a filename component of up to 60 characters using letters, numbers, hyphens, and underscores. Falls back to `learnium-2` if the result is empty. |
| `countDirect(entries)` | Returns `{ complete, total }` for the supplied entries, counting those with a truthy `completed` value. |
| `active(items)` | Returns items without `deletedAt`. |
| `dateNow()` | Returns the current time as an ISO 8601 string. |
| `nextOrder(items, field)` | Returns one more than the largest ordering value. If an item's value for `field` is not a finite number, its array index is used. Returns `0` for an empty array. |
| `autoScrollDuringDrag(event)` | Scrolls the window when a drag event is within 72 pixels of the top or bottom edge. |

```js
import { active, escapeHtml, formatDate, formatDuration, sanitizeRichText, sortEntries } from '../../core/utils.js';

function renderLessons(entries) {
  return sortEntries(active(entries), 'title-asc')
    .map((entry) => `<h2>${escapeHtml(entry.title)}</h2>
      <div class="rich-content">${sanitizeRichText(entry.content || '')}</div>`)
    .join('');
}

const date = formatDate('2026-12-27');
const time = formatDuration(125); // "2m 5s"
```

`plainText()` and `sanitizeRichText()` use browser DOM APIs.

### Syllabus utility aliases

[`src/core/syllabus/utils/index.js`](../../src/core/syllabus/utils/index.js) re-exports several of these functions: `countDirect` as `count`, `dateNow` as `now`, `escapeHtml` as `esc`, `naturalCompare` as `natural`, `plainText` as `textContent`, `sanitizeRichText` as `cleanHtml`, and `sortEntries` as `sortRows`. It also re-exports `autoScrollDuringDrag`, `nextOrder`, and `uid` under their original names.

The same file exports:

- `COMMON_TYPES` and `PRACTICE_TYPES`: the shared Common Tools and Quiz & Practice Tools. `TYPES` combines both. Each has `id`, `label`, `plural`, `icon`, and `category`.
- `syllabusTypes(moduleId, specialised)`: combines the shared groups with a module's Specialised Tools. `isSharedType(id)` and `isPracticeType(id)` identify shared tools.
- `toolsCatalog()` in `src/core/tools-catalog.js`: current tool types for the Tools page, using Core explanations for shared tools and each module's specialised types and guide descriptions. The page shows one tab at a time, in the order Common Tools, Quiz & Practice Tools, then Specialised Tools. Specialised Tools start as a list of modules; expanding a module shows that module's tools. Search, filters, sorting, and views work like the Modules page. Each tool starts collapsed with a short description and expands to the full how-it-works and how-to-use text. `toolsCatalogOverview()` builds the side-panel overview from the tab, modules, and tools currently shown.
- `duration(seconds = 0)`: formats durations, including hours, for example `1h 5m`, `5m 3s`, or `3s`.

```js
import { TYPES, duration } from '../../core/syllabus/utils/index.js';

const quizLabel = TYPES.find((type) => type.id === 'quiz').label; // "Quiz"
const practised = duration(3900); // "1h 5m"
```

## Rendering, dialogs, and notifications

Import from [`src/core/dom.js`](../../src/core/dom.js), or use the equivalent functions in `context.ui`.

| Export | Behaviour |
| --- | --- |
| `appRoot` | The main `#app` element. |
| `setAppContent(html)` | Replaces the contents of `#app` and focuses it without scrolling. |
| `openDialog({ title, body = "", wide = false, closeLabel = "Close" })` | Closes any existing dialog, opens a new one, and returns its `.dialog-content` element. Escapes `title` and `closeLabel`; inserts `body` as HTML. |
| `closeDialog()` | Removes the current dialog. |
| `confirmAction({ title, message, confirmText = "Delete", danger = true })` | Opens a confirmation dialog and returns a promise. Resolves to `true` when confirmed and `false` when **Cancel** is selected. |
| `showToast(message, tone = "success")` | Displays a plain-text notification for 4.3 seconds. Use `success`, `info`, or `error`. |

```js
import { inputField } from '../../core/form-fields.js';

export function askForTitle(context, onSave) {
  const ui = context.ui;
  const dialog = ui.openDialog({
    title: 'New lesson',
    body: `<form class="challenge-form">
      ${inputField('Title', 'title', '', { required: true })}
      <div class="form-error" data-error role="alert"></div>
      <div class="dialog-actions">
        <button type="button" class="button button-quiet" data-cancel>Cancel</button>
        <button type="submit" class="button button-primary">Save</button>
      </div>
    </form>`,
  });
  dialog.querySelector('[data-cancel]').addEventListener('click', ui.closeDialog);
  dialog.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const title = new FormData(event.currentTarget).get('title');
    try {
      await onSave(title);
      ui.closeDialog();
      ui.showToast('Lesson saved');
    } catch (error) {
      dialog.querySelector('[data-error]').textContent = error.message;
    }
  });
}

export async function confirmRemoval(context) {
  return context.ui.confirmAction({
    title: 'Remove lesson',
    message: 'Remove this lesson from the syllabus?',
  });
}
```

[`src/core/syllabus/components/ui.js`](../../src/core/syllabus/components/ui.js) re-exports `appRoot`, `closeDialog`, `confirmAction`, and `showToast`. Its `openDialog()` also adds the `general-learning` class to the dialog content, applying shared syllabus styles. Its `setAppContent()` behaves like the Core function.

```js
import { openDialog } from '../../core/syllabus/components/ui.js';

const dialog = openDialog({ title: 'Practice', body: '<p>Ready to practise?</p>', wide: true });
```

## Form fields

Import from [`src/core/form-fields.js`](../../src/core/form-fields.js). Each function returns an HTML string for a labelled field.

| Function | Behaviour |
| --- | --- |
| `inputField(label, name, value = "", options = {})` | Creates an input. Options are `type` (default `"text"`), `required`, `hint`, and `placeholder`. |
| `textArea(label, name, value = "", options = {})` | Creates a text area. Options are `required`, `rows` (default `5`), `hint`, and `placeholder`. |
| `selectField(label, name, value = "white", options = [...], hint = "")` | Creates a select field. `options` is an array of `[value, label]` pairs. The default options are White and Black, so always supply the options for other fields. |

```js
import { inputField, selectField, textArea } from '../../core/form-fields.js';

const fields = `
  <div class="form-grid">
    ${inputField('Song title', 'title', '', { required: true, placeholder: 'First song' })}
    ${selectField('Level', 'level', 'beginner', [
      ['beginner', 'Beginner'],
      ['advanced', 'Advanced'],
    ])}
    ${textArea('Notes', 'notes', '', { rows: 3, hint: 'Optional' })}
  </div>`;
```

Use fixed, trusted field names and input types, because these helpers insert those attributes directly. They escape labels, values, hints, and placeholders. Select option values are also inserted directly; use trusted option values.

## Shared syllabus

Import `createSyllabus(config)` from [`src/core/syllabus/features/workspace.js`](../../src/core/syllabus/features/workspace.js), and import the shared syllabus stylesheet in the module. The [module development guide](11-module-development.md#shared-interactive-syllabus) lists all configuration options.

```js
import '../../core/syllabus/styles.css';
import { createSyllabus } from '../../core/syllabus/features/workspace.js';
import { createSyllabusData } from '../../core/syllabus/data/storage.js';

const syllabus = createSyllabus({
  moduleId: 'music',
  systemId: 'music',
  name: 'Music',
  challengeLabel: 'Music Challenge',
});

export default {
  id: 'music',
  name: 'Music',
  data: createSyllabusData('music'),
  open: syllabus.open,
  render: syllabus.renderCurrent,
  close: syllabus.close,
  flush: syllabus.flush,
};
```

### Syllabus extension API

The shared syllabus passes an `api` object to its extension functions.

| Member | Behaviour |
| --- | --- |
| `api.context` | The current module context. |
| `api.storage` | The challenge-scoped storage object created by `createStorage()`. |
| `api.active` | Whether the syllabus is open. |
| `api.parentId` | The current Item's identifier, or `null` at the challenge root. |
| `api.entries` | Entries in the current challenge that are not marked deleted. |
| `api.sessions` | Loaded practice sessions. |
| `api.entryId` | The current entry's identifier. |
| `api.entry(id)` | Finds an entry that is not marked deleted. |
| `api.makeEntry(type, parentId, payload = {})` | Builds an entry with identifiers, timestamps, ordering, and module information. Does not save it. Use `null` as `parentId` for the challenge root. |
| `api.save(writes = {}, deletes = {})` | Saves through challenge-scoped storage and updates the syllabus's in-memory entries and sessions. |
| `api.openEntry(id)` | Opens an entry. |
| `api.locationPath(id)` | Returns the location path markup for an entry. Use it only when a tool replaces the whole page. |
| `api.watchLocationPath()` | Fits that path to its width. Call it after inserting the markup. |
| `api.editEntry(id)` | Opens the editor for an entry. |
| `api.refresh()` | Re-renders the current view if the syllabus is active. |
| `api.showList()` | Returns to the syllabus list. |
| `api.reload()` | Saves pending extension changes, reloads data from storage, and renders again. |
| `api.setCompletionButton(completed)` | Updates the appearance and text of the current completion button. It does not save the completion state. |

```js
import { escapeHtml } from '../../core/utils.js';

async function addLesson(api) {
  const lesson = api.makeEntry('lesson', api.parentId, {
    title: 'Reading music',
    content: `<p>${escapeHtml('Start with the treble clef.')}</p>`,
  });
  await api.save({ entries: [lesson] });
  await api.openEntry(lesson.id);
}
```

## Common content forms

Import `openEntryForm(type, existing, parentTitle, onSave)` from [`src/core/syllabus/components/forms.js`](../../src/core/syllabus/components/forms.js) to open the editor for a common content type. Pass `null` as `existing` to create an entry. The form awaits `onSave(payload)` and displays errors inside the dialog. The form does not close itself after saving; the shared syllabus closes it in its save handler.

The shared syllabus opens these forms for shared tools. Modules provide their own forms for Specialised Tools with `openForm`.

## Storage and backups

### Challenge-scoped syllabus storage

Import from [`src/core/syllabus/data/storage.js`](../../src/core/syllabus/data/storage.js). Prefer `api.storage` or `api.save()` inside the shared syllabus.

- `createSyllabusData(moduleId = 'general-learning')` returns the module's `data` object. It declares the stores used, validates the module document, sanitises lessons and notes during restore, and checks attachments.
- `createStorage(context, moduleId = 'general-learning')` returns storage for `context.challenge`. Always pass the module identifier.
  - `load()` returns `{ challenges, entries, sessions, imports, assets, settings }`. Loaded attachments include a `blob`. The `settings` result contains only the General module document for that challenge; use `context.storage.load()` to read another module's document.
  - `save(writes = {}, deletes = {})` writes and deletes records in one transaction, updates Core's in-memory data, and schedules an automatic backup. Writes map store names to arrays of records; deletes map store names to arrays of identifiers. Both also accept `assets`. It rejects entries, sessions, imports, and attachments belonging to another challenge.
  - `put(name, value)` saves one record. `putMany(map)` saves several. `remove(name, id)` deletes a record.
  - `getSetting(key)` reads a sorting preference from the module document. `put('settings', { key, value })` saves a sorting preference there.
  - `sync(writes, deletes = {})` updates Core's in-memory data without writing to the database.

```js
import { createStorage } from '../../core/syllabus/data/storage.js';
import { dateNow, uid } from '../../core/utils.js';

async function saveAttachment(context, entry, file) {
  const storage = createStorage(context, 'music');
  const asset = {
    id: uid(),
    entryId: entry.id,
    challengeId: context.challenge.id,
    fileName: file.name,
    mimeType: file.type,
    size: file.size,
    blob: file,
    createdAt: dateNow(),
  };
  await storage.save({
    entries: [{ ...entry, assetId: asset.id }],
    assets: [asset],
  });
}
```

The same file provides attachment conversion and validation functions:

| Function | Behaviour |
| --- | --- |
| `bytesToBase64(bytes)` | Converts a `Uint8Array` to a base64 string. |
| `base64ToBlob(value, type)` | Converts base64 to a `Blob`; uses `application/octet-stream` if no type is given. |
| `serializeAsset(asset)` | Asynchronously returns a copy of an attachment with `blob` replaced by `base64`. |
| `validateAsset(asset)` | Throws if an attachment lacks required fields or contains invalid base64. |
| `validateDocument(value)` | Throws if a module document is not an object or its `sorts` field is present and is not an object. |
| `commit(writes = {}, deletes = {})` | Writes and deletes database records in one transaction. It does not scope records to a challenge, update in-memory data, or schedule backups. |

```js
import { base64ToBlob, bytesToBase64 } from '../../core/syllabus/data/storage.js';

const encoded = bytesToBase64(new TextEncoder().encode('Hello'));
const blob = base64ToBlob(encoded, 'text/plain');
```

`MODULE_ID`, `ASSET_PREFIX`, `documentKey()`, `assetKey()`, and `generalData` in this file are specific to the default General module. Other modules should use the functions that accept a module identifier.

### Direct Core database access

Import from [`src/core/db.js`](../../src/core/db.js) only when the module context and syllabus storage do not provide the required operation. These functions operate on the current profile's database across all challenges.

| Export | Behaviour |
| --- | --- |
| `STORE_NAMES` | Array of store names: `challenges`, `entries`, `sessions`, `annotations`, `settings`, and `imports`. |
| `openDatabase()` | Opens and returns the current profile's IndexedDB database. |
| `getAll(storeName)` | Returns all records in a store, excluding internal synchronisation settings. |
| `getById(storeName, id)` | Returns one record, or `undefined` if it does not exist. |
| `put(storeName, value)` | Inserts or replaces a record and returns its key. |
| `putMany(storeMap)` | Writes a map of store names to record arrays in one transaction. |
| `deleteRecord(storeName, id)` | Permanently deletes a record. |
| `getSetting(key)` | Returns the `value` of a settings record. |
| `setSetting(key, value)` | Saves `{ key, value }` in the settings store. |

`replaceAllData()` and `closeDatabase()` are also exported for Core's restore and database lifecycle operations.

```js
import { getAll } from '../../core/db.js';
import { scheduleAutomaticBackup } from '../../core/backup.js';
import { put } from '../../core/db.js';

async function readChallengeSessions(context) {
  const sessions = await getAll('sessions');
  return sessions.filter((session) => session.challengeId === context.challenge.id);
}

async function saveDirect(context, session) {
  await put('sessions', { ...session, challengeId: context.challenge.id });
  scheduleAutomaticBackup();
}
```

Direct database writes do not update Core's in-memory records. Follow the [data storage rules](04-data-and-synchronisation.md#module-data).

### Module documents and backups

`createModuleStorage(moduleId, challengeId, onSave = () => {})` from [`src/core/module-data.js`](../../src/core/module-data.js) creates the `{ load, save }` interface that Core supplies as `context.storage`. Modules should use `context.storage`, because Core also passes a callback that updates its in-memory data. `save()` throws if the value cannot be serialised to JSON.

[`src/core/backup.js`](../../src/core/backup.js) exports:

- `scheduleAutomaticBackup()`: schedules an automatic folder backup after 900 milliseconds. It does nothing in a background profile frame.
- `flushAutomaticBackup()` and `flushPendingAutomaticBackup()`: write automatic backups; the latter writes a pending backup or waits for one already running.
- `createBackupPayload()`: creates a backup payload for the current profile.
- `downloadFullBackup()`: downloads the current profile's backup.

```js
import { scheduleAutomaticBackup } from '../../core/backup.js';
```

## Dashboards

Import `renderModuleDashboard(data = {})` and `renderDashboardMetric(metric)` from [`src/core/module-dashboard.js`](../../src/core/module-dashboard.js). Both return HTML strings and escape supplied values. The [module dashboard contract](11-module-development.md#module-dashboard-contract) defines the fields and includes a complete example.

```js
import { renderDashboardMetric } from '../../core/module-dashboard.js';

const metric = renderDashboardMetric({ id: 'songs', label: 'Songs practised', value: 4 });
```

[`src/core/syllabus/dashboard.js`](../../src/core/syllabus/dashboard.js) provides the default syllabus dashboard:

| Function | Behaviour |
| --- | --- |
| `getLearningProgress(entries = [])` | Returns `{ completed, total }`, excluding deleted entries. |
| `getDashboardData(entries = [], sessions = [], title = 'This challenge at a glance')` | Returns dashboard data with progress, practice activity, content metrics, insights, and details. |
| `dashboardPanel(entries, title, sessions = [])` | Returns the rendered default dashboard. Note that its second argument is the title. |

```js
import { getDashboardData, getLearningProgress } from '../../core/syllabus/dashboard.js';
import { renderModuleDashboard } from '../../core/module-dashboard.js';

function dashboard(entries, title, sessions) {
  const data = getDashboardData(entries, sessions, title);
  data.metrics.push({ id: 'songs', label: 'Songs', ...getLearningProgress(entries.filter((e) => e.type === 'song')) });
  return renderModuleDashboard(data);
}

function getProgress(challenge, data) {
  return getLearningProgress((data.entries || []).filter((entry) => entry.challengeId === challenge.id));
}
```

Core's [`src/core/dashboard.js`](../../src/core/dashboard.js) exports `getChallengeProgress(challenge, data)`, which returns a number from 0 to 1, `dashboardSummary(challenges, data)`, which returns totals, activity, per-challenge rows, challenges needing attention, and the modules in use, and `globalDashboard(challenges, data, { showAll, showAllChallenges })`, which renders the Dashboard page.

[`src/core/module-colors.js`](../../src/core/module-colors.js) exports `moduleColor(id)`, `moduleIcon(id)`, and `challengeOrigin(challenge)`, which returns `own`, `community`, or `official`. See [Module and challenge colours](05-design-and-modules.md#module-and-challenge-colours).

## Excel imports and document previews

The shared syllabus already provides Excel imports through its configuration. For a custom import, load [`src/core/syllabus/features/importer.js`](../../src/core/syllabus/features/importer.js) dynamically so that the spreadsheet library loads only when needed.

| Export | Behaviour |
| --- | --- |
| `HEADERS` | Maps each common content type to its Excel column names. |
| `downloadTemplate(type, customHeaders, prefix = 'general')` | Downloads an Excel template named `<prefix>-<type>-import-template.xlsx`. |
| `readWorkbook(file)` | Reads the `Import` sheet, or the first sheet, and returns rows as objects with string values. Trims column names and most values; preserves whitespace in code columns. |
| `renderImportPreview(rows, type)` | Returns an HTML table showing the first 30 rows, using `title` or `groupTitle`, `parentPath`, and `detail`. The current implementation does not use `type`. |

```js
async function previewWorkbook(context, file) {
  const { readWorkbook, renderImportPreview } = await import('../../core/syllabus/features/importer.js');
  const rows = await readWorkbook(file);
  const preview = rows.map((row) => ({
    title: row.Title,
    parentPath: row['Parent Path'],
    detail: row.Content || '',
  }));
  context.ui.openDialog({ title: 'Import preview', body: renderImportPreview(preview, 'lesson'), wide: true });
}
```

`renderDocxPreview(blob)` from [`src/core/syllabus/features/material-viewer.js`](../../src/core/syllabus/features/material-viewer.js) returns a promise for an HTML preview of a Word document's text. It throws if the file cannot be read as a Word document.

```js
import { renderDocxPreview } from '../../core/syllabus/features/material-viewer.js';

async function showDocument(element, file) {
  element.innerHTML = await renderDocxPreview(file);
}
```

## Community publishing

Import `createSyllabusCommunity(moduleId, options = {})` from [`src/core/syllabus/data/community.js`](../../src/core/syllabus/data/community.js) and assign the result to the module's `community` property. Follow the rules in [Community publishing](11-module-development.md#community-publishing).

| Option | Behaviour |
| --- | --- |
| `types` | The module's Specialised Tools, each with `id` and `label`. Both shared groups are included automatically. |
| `fields` | Additional top-level fields to copy from Specialised Tool entries, using the schema format accepted by `pick()`. |
| `extend(entry, context)` | Returns additional fields for a Specialised Tool entry. `context.entries` and `context.assets` are maps from source identifiers to identifiers in the resulting package. The context also provides `exporting` and `options`. |
| `options` | Additional publishing choices shown to the creator. |
| `prepare(data, challenge)` | Prepares or converts challenge data before publishing. |
| `document()` | Returns the module document to publish. |
| `systemId` | Overrides the system identifier; defaults to `moduleId`. |

[`src/core/community/content.js`](../../src/core/community/content.js) provides validation helpers for these adapters:

| Export | Behaviour |
| --- | --- |
| `isObject(value)` | Returns whether the value is a non-null object and not an array. |
| `invalid(message = ...)` | Throws an error describing invalid Community content. |
| `text(value, name = 'text')` | Returns a string, returns `""` for `null` or `undefined`, and throws for other types. |
| `list(value, name = 'list')` | Returns an array or throws. |
| `strings(value, name = 'list')` | Returns an array of strings or throws. |
| `richText(value)` | Returns sanitised rich text. |
| `pick(source, schema)` | Copies declared fields and checks their types. Schema values are `'string'`, `'rich'`, `'strings'`, `'boolean'`, `'number'`, or a function that transforms and validates the value. Missing, `undefined`, and `null` fields are skipped. |
| `checkJson(value, depth = 0)` | Throws for nesting deeper than 60 levels or for `__proto__`, `constructor`, or `prototype` keys. |
| `MATERIAL_TYPES`, `materialType(fileName)` | Supported material extensions and their MIME types; `materialType()` returns `null` for an unsupported extension. |

```js
import { createSyllabusCommunity } from '../../core/syllabus/data/community.js';
import { pick } from '../../core/community/content.js';

export const community = createSyllabusCommunity('music', {
  types: [{ id: 'song', label: 'Song' }],
  fields: { composer: 'string' },
  extend(entry) {
    if (entry.type !== 'song' || entry.music == null) return {};
    return { music: pick(entry.music, { tempo: 'number', key: 'string' }) };
  },
});
```

## Profiles and module lookup

Import read-only profile information from [`src/core/profiles.js`](../../src/core/profiles.js):

- `getCurrentProfile()` returns the current profile.
- `getCurrentProfileId()` and `getWorkspaceId()` return the identifiers of the current profile and workspace.
- `listProfiles({ includeDeleted = false } = {})` returns copies of the current workspace's profiles.
- `getProfile(id)` returns a profile by identifier, including a deleted one, or `null`.

```js
import { getCurrentProfile } from '../../core/profiles.js';
import { escapeHtml } from '../../core/utils.js';

const greeting = `<p>Welcome, ${escapeHtml(getCurrentProfile().name)}</p>`;
```

Profile creation, deletion, and capacity changes are managed by Core; see [Accounts and profiles](04-data-and-synchronisation.md#accounts-and-profiles).

[`src/core/modules.js`](../../src/core/modules.js) exports `listModules()`, `getModule(id)`, `listDisciplines()`, and `getChallengeModuleId(challenge)`. `listDisciplines()` returns General first, then every other discipline in alphabetical order by display name. The last function returns `'chess'` for older challenges without a `moduleId`. These functions look up registered modules without importing another module directly.

```js
import { getChallengeModuleId, getModule } from '../../core/modules.js';

const moduleName = getModule(getChallengeModuleId(challenge))?.name;
```

## Accounts and storage management

Synchronisation, account management, and administration services are operated by Core. Their files are listed in [Architecture](03-architecture.md#core-files). Core features can reuse the following functions. Discipline modules should continue to save learning data through the module context.

| File | Export | Behaviour |
| --- | --- | --- |
| [`src/core/session.js`](../../src/core/session.js) | `accountUser()` | Returns a copy of the signed-in Learnium user for the current workspace, or `null`. |
| `src/core/session.js` | `getSession()` | Returns the browser's saved session, including guest and signed-out sessions, or `null`. |
| `src/core/session.js` | `currentAccountSession()` | Returns the signed-in session when it belongs to the current workspace, or `null`. This object contains the session token; keep it out of module data and backups. |
| `src/core/session.js` | `accountRequest(path = "", options = {})` | Sends an authenticated request to the account service under `/account`. Options include `method`, `body`, `session`, and `keepalive`. Returns the parsed response and throws an error with a `code` on failure. |
| `src/core/session.js` | `getCommunityConnection()` | Returns the credentials used for Community requests, based on the Learnium session. |
| [`src/core/cloud-account.js`](../../src/core/cloud-account.js) | `syncCloudAccount(extra = {})` | Sends local profile changes to Cloudflare D1 and applies the account's profiles and Drive connection state locally. |
| [`src/core/account-ui.js`](../../src/core/account-ui.js) | `showAccountDialog()` | Opens the Learnium account dialog, or the sign-in dialog for a guest. |
| `src/core/account-ui.js` | `prepareAccountLeave()` | Saves pending work through the handler registered by the controller before leaving the current workspace. |
| [`src/core/account-status.js`](../../src/core/account-status.js) | `showAccountSetup({ drive = false, message = "" } = {})` | Opens account setup. Pass `drive: true` to open the Google Drive connection step directly. |
| `src/core/account-status.js` | `readDriveQuota({ force = false } = {})` | Returns the connected Drive's storage usage and limit, or `null` when disconnected. Caches the result for five minutes unless `force` is true. |
| `src/core/account-status.js` | `quotaLevel(value = quota)` | Returns `ok`, `warning`, or `full` for a storage quota. |
| `src/core/account-status.js` | `formatBytes(bytes)` | Formats a byte count as B, KB, MB, GB, or TB. |
| [`src/core/storage-manager.js`](../../src/core/storage-manager.js) | `showStorageManager()` | Opens the dialog for exporting, permanently deleting, and restoring selected challenges. |
| `src/core/storage-manager.js` | `restoreExportedFile(file)` | Reads a backup file and adds its challenges to existing data. Returns `{ restored, copied, skipped }`. |
| [`src/core/challenge-data.js`](../../src/core/challenge-data.js) | `selectChallenges(data, challengeIds)` | Returns the selected challenges and their related records from a set of database stores. |
| `src/core/challenge-data.js` | `challengeRecordKeys(data, challengeIds, historical = [])` | Returns the synchronisation keys of records belonging to the selected challenges. |
| `src/core/challenge-data.js` | `copyChallengeData(data, challengeId)` | Creates an independent copy of a challenge with new identifiers. |
| `src/core/challenge-data.js` | `dataSize(data)` | Returns the approximate size of data as UTF-8 JSON bytes. |
| [`src/core/challenge-restore.js`](../../src/core/challenge-restore.js) | `restoreChallenges(input, profile = getCurrentProfileId())` | Adds challenges to a profile, skipping identical ones and saving differing ones as copies. Validate imported files before calling it. |
| [`src/core/workspace-data.js`](../../src/core/workspace-data.js) | `readWorkspaceData(workspace, profile)` | Reads the learning data of a profile in a specified workspace. |
| `src/core/workspace-data.js` | `appendWorkspaceData(workspace, profile, incoming, transferId)` | Adds records without replacing existing content. A repeated `transferId` for the same destination does nothing. |
| `src/core/workspace-data.js` | `hasLearningData(data)` | Returns whether the data contains learning records, module documents, or attachments. |
| [`src/core/sync/profiles.js`](../../src/core/sync/profiles.js) | `withAccountSyncLock(callback)` | Runs an account-wide storage operation while holding the workspace's synchronisation lock, when the browser supports Web Locks. |
| [`src/core/google-icon.js`](../../src/core/google-icon.js) | `GOOGLE_ICON` | SVG markup for the Google sign-in button. |

From a file in `src/core/`, load the storage manager only when the user opens it:

```js
export async function openStorageManager() {
  const { showStorageManager } = await import('./storage-manager.js');
  await showStorageManager();
}
```
