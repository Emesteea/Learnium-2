# Learnium 2 module template

Use this template to develop a discipline module as an interactive syllabus. The template uses Learnium Core's shared syllabus, also used by General and Web Development. Every level provides **Add** and **Import** buttons for Items, Lessons, Notes, Quizzes, Flashcards, Exercises, Materials, and the discipline's specialised tools.

## Files and integration

```text
src/modules/<module-id>/
├── index.js          # required default export
├── dashboard.js      # dashboard data and progress calculations
├── styles.css        # optional discipline-specific styles
├── components/       # reusable interface elements
├── features/         # discipline-specific workflows
├── data/             # data structures and validation
└── utils/            # discipline-specific helpers
```

Create the optional folders only when needed. Chess keeps its original files together and exposes the same `index.js` entry point.

1. Copy `templates/module/` to `src/modules/<module-id>/`.
2. Replace `example-discipline` and `Example Discipline` with the discipline's ID and name. Use a stable lowercase ID containing letters, numbers, and hyphens, starting with a letter. Do not change the ID after users have created challenges.
3. Replace the example specialised tool in `index.js` with the discipline's own tools. Keep the shared syllabus and its common content types.
4. Import the module in `src/modules/registry.js` and add it to the exported list. Registering a module makes it available in the Discipline dropdown. For a planned discipline, use its existing ID from `src/core/modules.js`: `general-learning`, `chess`, `web-development`, `mathematics`, `rubiks-cube`, or `music`. Other registered modules are added after these disciplines.
5. Run `npm run build` and test creating, opening, saving, backing up, and restoring a challenge.

Modules must not import other modules. Core discovers modules through the registry supplied by `src/start.js`.

## Shared interactive syllabus

`src/core/syllabus/` contains the nested syllabus, common content forms, Excel imports, attachments, and dashboard. Create a syllabus with `createSyllabus(config)` from `src/core/syllabus/features/workspace.js`.

| Configuration | Purpose |
| --- | --- |
| `moduleId`, `systemId` | Stable module identifier. Set `systemId` to the same identifier. |
| `name`, `challengeLabel` | Names displayed in the interface. |
| `types`, `specialisedLabel` | Additional content types. Set `specialised: true` to group them below the common types. |
| `openForm(type, existing, parentTitle, save, api, openCommon)` | Opens the form for a specialised type and calls `save(payload)`. Return `false` to use the common form. |
| `activity(entry, api)` | Returns the content of an entry, an optional `mount(root, api)` function, and optional cleanup returned by `mount`. Use `append` to add content to a common entry, or `wide: true` for a full-width tool. |
| `preview(entry)` | Short description shown in the syllabus. |
| `importHeaders`, `importRow(type, row)` | Excel columns and conversion for imported entries. |
| `dashboard(entries, title, sessions)` | Optional custom dashboard. |

Use `createSyllabusData(moduleId)` for the module's `data` property. Entries are stored in Core's `entries` store and included in central backups. `src/modules/web-development/features/syllabus.js` shows a more complete integration with autosaving.

## Integration contract

The default export contains:

| Property | Purpose |
| --- | --- |
| `id`, `name` | Required stable identifier and display name. |
| `open(context)` | Required. Renders the workspace for a challenge. May be asynchronous. |
| `render()` | Optional. Re-renders the current view after Core changes challenge data. If omitted, Core calls `open(context)` again. |
| `flush()` | Optional. Saves pending changes before switching profiles, signing in, or backing up. Return `false` if saving fails. Export the shared syllabus's `flush` method when the module has delayed saves. |
| `close()` | Optional. Removes timers and global event listeners when the user leaves the module. |
| `data` | Declares the Core data stores used by the module and optional restore validation. |
| `cardLabel`, `cardDescription` | Optional text for the homepage challenge card. |
| `getProgress(challenge, data)` | Optional synchronous function returning `{ completed, total }` or `{ percent }` (0–100) for the global dashboard. If omitted, an active challenge contributes 0% progress. Core counts every completed challenge as 100%. Module documents are available in `data.moduleData['module:<moduleId>:<challengeId>']`. |
| `getCardDetails(challenge, data)` | Optional function returning plain-text `{ progress, activity }` for the challenge card. Core provides generic details when omitted. |

`context` provides:

- `challenge`: the current challenge record.
- `root`: the main application element.
- `goHome()`: returns to the homepage.
- `showChallengeSettings()`: opens Core's challenge settings.
- `toggleChallengeComplete()`: changes the challenge's completion state through Core.
- `storage.load()` and `storage.save(value)`: load and save a JSON document belonging to this module and challenge. Saving automatically schedules a Core backup.
- `ui`: shared `setAppContent`, `openDialog`, `closeDialog`, `confirmAction`, and `showToast` functions.

Chess also receives `context.shared`, which preserves the original Chess Notebook's in-memory data and rendering. New modules should use the standard context services.

### Community publishing

The template includes an optional `community` adapter created with `createSyllabusCommunity(MODULE_ID)`. It publishes the common syllabus fields and attachments. Add specialised content types to its `types` option and use `extend(entry, context)` to validate and copy specialised fields. Copy only teaching content, and remap references between entries using `context.entries`. A module without this adapter continues to work but cannot publish challenges.

## Module dashboard contract

Core provides `renderModuleDashboard(data)` in `src/core/module-dashboard.js`. It returns HTML for a dashboard that the module places below its workspace heading. Each module calculates its own data; Core does not inspect discipline-specific content. See `src/modules/web-development/dashboard.js` for an example and `src/modules/chess/dashboard.js` for the Chess reference implementation. The [dashboard design notes](../../docs/module-dashboard-design.md) explain the design decisions.

```js
import { renderModuleDashboard } from '../../core/module-dashboard.js';

const html = renderModuleDashboard({
  title: 'This challenge at a glance',
  progress: { completed: 2, total: 5, unit: 'songs' },
  activity: [
    { value: 3, label: 'practice sessions' },
    { value: '20 min', label: 'spent practising' },
  ],
  metrics: [
    { id: 'songs', label: 'Songs', completed: 2, total: 5 },
    { id: 'techniques', label: 'Techniques practised', value: 4 },
    { id: 'best', label: 'Best accuracy', value: '92%' },
  ],
  insights: [
    {
      title: 'Recent activity',
      items: [{ label: 'Last practised', value: 'Morning exercise' }],
      emptyMessage: 'No practice recorded yet.',
    },
  ],
  details: [
    { id: 'repertoire', label: 'Songs in repertoire', value: 5 },
  ],
});
```

| Field | Meaning |
| --- | --- |
| `title` | Optional dashboard title. Defaults to "This challenge at a glance". |
| `progress` | Optional learning progress. Supply non-negative numeric `completed` and `total` values, or a `percent` from 0 to 100 for weighted progress or milestones. Core calculates remaining items and the percentage from counts. |
| `activity` | Optional array of `{ value, label }`. Values appear in bold before their labels. Supply only `label` for a plain-text message, such as an empty activity state. |
| `metrics` | Ordered array of discipline-specific metrics. Each has a `label` and either progress values (`completed` and `total`, or `percent`) or a standalone numeric or text `value`. Optional fields are `id`, a plain-text `icon`, and a short `description`. |
| `insights` | Optional array of sections, each with a `title`, an `items` array of `{ label, value, description }`, and an optional `emptyMessage`. |
| `details` | Optional array using the same format as `metrics`. Displayed in a native expandable section. `detailsTitle` can change its default title, "More progress details". |
| `emptyMessage` | Optional message for an empty metrics array or a completely empty dashboard. |

Progress also accepts optional `summary` and `detail` text to replace the generated description, and `emptyText` and `emptyDetail` for when `total` is zero. Use consistent terms such as "complete", "remaining", and "practice sessions" where they fit the discipline.

### Selecting and presenting content

- Aim for three to five meaningful metrics in the main dashboard. This is a guideline, and Core displays every metric supplied in `metrics`. Put secondary statistics in `details`.
- Show learning progress, activity, or achievement. Tools such as editors and viewers do not need their own statistics.
- Every section is optional. Omit progress when a discipline is based on ongoing practice and has no meaningful completion measure. Omitted sections leave no empty placeholders.
- Place the dashboard below the workspace heading. Core keeps progress first, followed by metrics, insights, and additional details. On narrow screens these sections stack.
- Use the shared renderer and its styles. `renderDashboardMetric(metric)` is also exported if a module needs the same metric presentation elsewhere. Keep specialised visualisations outside the main dashboard or scope any additional styles to the module.
- Core escapes all supplied text, including icons. Pass plain values rather than HTML.

### Missing and empty data

- Omit a section or metric when the module does not support it.
- Use `0` for a real zero. For a supported statistic that is temporarily unavailable, supply `null`; Core displays "Unavailable".
- A progress count with `total: 0` displays an empty-state message and 0%. Negative percentages and percentages above 100 are limited to the range 0–100%.
- An empty `metrics` array displays an empty-state message. An empty `activity` array displays "No learning activity yet". Empty insight sections and empty details are hidden unless an insight provides an `emptyMessage`.
- Existing saved records may lack newer optional fields. Calculate dashboard values with fallbacks instead of requiring a database migration.

### Refreshing and global progress

Calculate dashboard data from the module's current saved data each time the workspace renders. After adding, editing, deleting, importing, completing, or practising content, save the change and then re-render the workspace. If saving fails, keep the previous saved state. The shared syllabus does this automatically.

When the user returns to the homepage, Core calls the module's synchronous `getProgress(challenge, data)` to calculate global progress. Return `{ completed, total }` or `{ percent }`, using the same definition of progress as the module dashboard. Save module data through Core storage so that Core has the current values. Restoring a backup reloads Core data and returns to the homepage; opening the challenge again loads the restored data.

The global dashboard remains separate and aggregates challenges across disciplines. A challenge marked complete by the user contributes 100% to global progress. If a module does not report progress, its active challenges currently contribute 0% until the user marks them complete.

## Data and backups

Store all persistent module data through Core. Use JSON-compatible values so they can be exported to a backup file. Do not create a separate database or a separate backup system.

Core backs up every database store, including data belonging to modules that are currently unavailable. Before restoring, Core calls `data.validate(value, challengeId)` for each document saved by that module. Throw an error to reject invalid data. A module using existing Core stores can provide `data.prepareRestore(data)` to validate or sanitise those records, as Chess does for rich-text notes.

The simple document storage is suitable for modest amounts of content. If a future discipline needs many individual records, add a dedicated store to Core's database and include that store in Core's backup and restore operations.

Deleting a challenge hides the challenge. Module documents remain stored with it, consistent with the existing retention of Chess data in backups.

## Visual design and interactions

The application loads `src/styles.css` once. Reuse its classes so every module supports the existing light, dark, and system themes.

### Colours

| Variable | Use |
| --- | --- |
| `--bg` | Page background |
| `--panel` | Cards, panels, and dialogs |
| `--ink` | Main text |
| `--muted` | Secondary text |
| `--line` | Borders and separators |
| `--navy` | Primary actions |
| `--blue`, `--blue-light` | Links, selection, and accents |
| `--green` | Success and completion |
| `--red` | Errors and destructive actions |
| `--shadow` | Elevated surfaces |

### Typography and layout

- Use the existing font stack, based on Segoe UI, Aptos, and Arial.
- Use one `h1` for the page title, `h2` for sections, and `h3` for smaller groups. Use `eyebrow` for a short label above the title, `page-lede` for introductory text, and `small-muted` for secondary information.
- Start each workspace with `section.contents-page`, which provides the standard centred width and responsive padding.
- Place a back link and breadcrumbs in `contents-navigation`. The first breadcrumb returns to Challenges.
- Use `page-heading-row` for the title on the left and `heading-actions` for actions on the right. Use one primary action for the main task.
- Keep specialised tools, such as the chessboard or a code editor, within this overall page structure. Scope additional CSS to a class named after the module.
- Check desktop and narrow screens. The existing stylesheet adapts common layouts at 860 px and 620 px and respects reduced-motion preferences.

### Components

| Component | Existing classes or functions |
| --- | --- |
| Buttons | `button` with `button-primary`, `button-secondary`, `button-quiet`, `button-danger`, or `button-complete`; add `button-small` or `button-large` as needed. Give `icon-button` controls an accessible label. |
| Cards and lists | `challenge-card`, `entry-list`, `entry-tile`, `progress-pill`, `challenge-completed-badge` |
| Panels | `challenge-card` for a bordered panel; `renderModuleDashboard()` for module dashboards; `dashboard-panel` for progress summaries |
| Tabs | `challenge-tabs` and `challenge-tab`, with `is-active` on the selected tab; use `role="tablist"`, `role="tab"`, and `aria-selected` |
| Modes | `mode-switcher` and `mode-button`, with `active` on the selected mode |
| Forms | `challenge-form`, `form-grid`, `full-width`, `field`, `checkbox-field`, `form-error`; helpers are available in `src/core/form-fields.js` |
| Dialogs | `ui.openDialog({ title, body, wide })`, with `dialog-actions` for dialog buttons |
| Notifications | `ui.showToast(message, tone)`, where tone is `success`, `info`, or `error` |
| Loading and empty states | `loading-state` with `role="status"`; `empty-state` or `empty-state compact-empty` |

### Common interactions

- Use native buttons and labelled form fields so controls work with the keyboard.
- Show validation errors beside the relevant form and keep the dialog open until saving succeeds.
- Show a short notification after saving, and show errors when saving fails.
- Use `ui.confirmAction()` before destructive actions.
- Escape user-provided text with `escapeHtml()` before inserting it into HTML. Use `sanitizeRichText()` for rich text.
- Keep completion under the user's control and let Core manage challenge-level actions.
