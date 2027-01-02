# Module development

Use the [module template](../../templates/module/) to develop a discipline module as an interactive syllabus. The template uses Learnium Core's shared syllabus, also used by Chess, General, Web Development, and Rubik's Cube. Read [Design and modules](05-design-and-modules.md) for the design rules and [Shared utilities and components](10-shared-utilities.md) for reusable code. Design every tool with [the Book Philosophy](01-product-overview.md#the-book-philosophy) in mind, so that it fits into a continuous flow of explanation, examples, and practice.

## Files and integration

```text
src/modules/<module-id>/
├── index.js          # required default export
├── dashboard.js      # dashboard data and progress calculations
├── guide.js          # Modules page content and AI template
├── styles.css        # optional discipline-specific styles
├── components/       # reusable interface elements
├── features/         # discipline-specific workflows
├── data/             # data structures and validation
└── utils/            # discipline-specific helpers
```

Create optional folders only when they help organise the module. Chess keeps its original files together and exposes the same `index.js` entry point.

1. Copy `templates/module/` to `src/modules/<module-id>/`.
2. Replace `example-discipline` and `Example Discipline` with the discipline's ID and name. Use a stable lowercase ID containing letters, numbers, and hyphens, starting with a letter. Do not change the ID after users have created challenges.
3. Register only the discipline's own Specialised Tools in `SPECIALISED_TYPES` in `guide.js`, which supplies `types`. Core adds Common Tools and Quiz & Practice Tools automatically and places the groups in the **Add** and **Import** menus at every level. See [Tool groups](05-design-and-modules.md#tool-groups).
4. Add Excel import support for specialised content, and fill in the [module guide and AI template](#module-guide-and-ai-template).
5. Use `createSyllabusData(moduleId)` for `data`, and add validation for specialised fields.
6. Define progress and dashboard data. Export `flush` if the module saves asynchronously or after a delay.
7. Import the module in `src/modules/registry.js` and add it to the exported list. Give it a colour in `src/core/module-colors.js` that follows the [reserved colour rules](05-design-and-modules.md#module-and-challenge-colours). Add the module to `tests/module-guide.test.js` and `tests/module-guide.browser.cjs`. Registering a module makes it available in the Discipline dropdown, on the Modules page, and in the Tools catalog. The create form lists General first and selects it by default. Every other discipline, including a newly registered module, follows in alphabetical order by display name.
8. Replace the copied template README with a short `README.md` describing the module's tools and any specific data or import behaviour.
9. Run the app and test creating and opening a challenge, adding and importing content at nested levels, saving, reloading, backing up, and restoring. Check desktop and mobile layouts in both themes.
10. Run `npm test` and `npm run build`.

Follow the [module rules](05-design-and-modules.md#module-rules). Core discovers modules through the registry supplied by `src/start.js`. General is the simplest reference for using the shared syllabus. Chess, Web Development, and Rubik's Cube show more extensive Specialised Tools.

## Consistency checklist

Before registering a module, confirm that:

- [ ] The module uses `createSyllabus()` and receives Common Tools and Quiz & Practice Tools from Core.
- [ ] `types` lists only Specialised Tools, and none reuses a shared tool's identifier.
- [ ] The module does not copy, restyle, or change the forms, views, or import templates of shared tools.
- [ ] Entries the module creates for a shared tool, such as a saved Note, use only the shared fields.
- [ ] Data for an entry lives on the entry or its attachments, so that it follows the entry when moved or duplicated.
- [ ] **Add** and **Import** show Common Tools, Specialised Tools, and Quiz & Practice Tools in that order. General shows only Common Tools and Quiz & Practice Tools.
- [ ] Discipline-specific features are Specialised Tools.
- [ ] The `community` adapter lists the module's Specialised Tools.
- [ ] The module's `guide` describes the module and includes an AI template example for every Specialised Tool.
- [ ] The module's tools and AI template guidance follow [the Book Philosophy](01-product-overview.md#the-book-philosophy), and its `guide` has a `studyFlow`.

## Shared interactive syllabus

`src/core/syllabus/` contains the nested syllabus, the shared tool forms and activities, Excel imports, attachments, and dashboard. Create a syllabus with `createSyllabus(config)` from `src/core/syllabus/features/workspace.js`.

To add a new shared tool, add its definition to `COMMON_TYPES` or `PRACTICE_TYPES` in `src/core/syllabus/utils/index.js` and implement its form, activity, import, and publishing support in `src/core/syllabus/`. Add its AI template example to `SHARED_TOOLS` in `src/core/module-guide/template.js`. Note and Lesson writing and reading views live in Core, including the edit mode options bar, the reading mode options bar, and the Lesson control bar. A Lesson may store several pages and page numbering; do not copy those forms into a module. Every module then receives it, and the Tools catalog lists it from Core, including how it works and how to use it. To add a Specialised Tool, add it to that module's `types` and its `guide`. The Tools catalog reads those specialised types and the matching Modules guide text. An Import-only type that the Modules page omits still needs a `description` on the type so the catalog can show it. The guide, AI template, and Tools catalog updates required when a tool is created or changed are in [Module guide and AI template](#module-guide-and-ai-template).

The form, activity, preview, and import hooks below run only for the module's Specialised Tools.

| Configuration | Purpose |
| --- | --- |
| `moduleId`, `systemId` | Stable module identifier. Set `systemId` to the same identifier. |
| `name`, `challengeLabel` | Names displayed in the interface. |
| `types` | Specialised Tools for this module. Core rejects identifiers that belong to a shared tool and rejects any Specialised Tools for General. Use `importOnly` or `addOnly` to show a tool in only one menu. Export `types` on the module so the Tools catalog can list every current specialised type, including Import-only tools. |
| `openForm(type, existing, parentTitle, save, api, openCommon)` | Opens the form for a specialised type and calls `save(payload)`. Return `false` to fall back to the default form. |
| `activity(entry, api)` | Returns an object with `content` for the specialised entry. `wide: true` gives a full-width tool. An optional `mount(root, api)` function can return a cleanup function, which must remove any timers and document listeners. An optional `leave()` function runs before another entry opens from the file explorer or a keyboard shortcut; return `false` to stay. A tool that draws its own header must include `contentsButton()` from `src/core/explorer/index.js`. |
| `preview(entry)` | Short description shown in the syllabus. |
| `importHeaders`, `importPrefix`, `importRow(type, row)`, `importEntries(type, parentId, api)` | Excel columns by content type, template filename prefix, conversion of imported rows, and custom imports. `importEntries()` handles the import when it returns a truthy value. |
| `dashboard(entries, title, sessions)` | Optional custom dashboard. |
| `initialize(api)`, `flush()`, `close(api)` | Setup before the syllabus loads its data, saving pending changes, and cleanup. |
| `listExtra(api, parent)`, `bindList(root, api, parent)`, `emptyText` | Additional list content, event binding for the list, and empty-state text. `bindList()` can return a cleanup function. |
| `openAfterCreate`, `returnToEditedEntry` | Array of content types to open after creation; whether saving an edited entry returns to that entry. |
| `retainPracticeOnDelete` | Keeps the practice history of deleted Specialised Tool entries. |
| `isWide(entry)` | When it returns a truthy value for the current activity, toggling completion updates the completion button without re-rendering the activity. |
| `showLegacyImport({ context, storage, onImported })` | Enables the **Import from General Learning Notebook** button at the challenge root and handles the import. |

Extension functions receive an `api` object described in [Shared utilities and components](10-shared-utilities.md#syllabus-extension-api).

`createSyllabus()` returns `{ open, renderCurrent, close, flush }`. Map these to the module's lifecycle methods: `open`, `render` (from `renderCurrent`), `close`, and `flush`, so that pending edits are saved before the user switches profiles or creates a backup.

Use `createSyllabusData(moduleId)` for the module's `data` property. Entries are stored in Core's `entries` store and included in central backups. `src/modules/web-development/features/syllabus.js` shows a more complete integration with autosaving.

## Integration contract

The default export of each module's `index.js` contains:

| Property | Purpose |
| --- | --- |
| `id`, `name` | Required stable identifier and display name. The identifier is lowercase, starts with a letter, and contains letters, numbers, and hyphens. |
| `open(context)` | Required. Renders the workspace for a challenge. May be asynchronous. |
| `render()` | Optional. Re-renders the current view after Core changes challenge data. If omitted, Core calls `open(context)` again. |
| `flush()` | Optional. Saves pending changes before switching profiles, signing in, or backing up. Return `false` if saving fails to prevent the pending transition. Export the shared syllabus's `flush` method when the module has delayed saves. |
| `close()` | Optional. Removes timers and global event listeners when the user leaves the module. |
| `data` | Recommended. Declares in `stores` the Core data stores used by the module, with optional `validate()` and `prepareRestore()` functions for restoring data. |
| `community` | Optional. Defines publishable content for Community; see [Community publishing](#community-publishing). |
| `guide` | Required for registered modules. Content for the Modules page and AI template; see [Module guide and AI template](#module-guide-and-ai-template). |
| `types` | The module's Specialised Tools. The Tools catalog reads this list, including Import-only tools. |
| `cardLabel`, `cardDescription` | Optional text for the homepage challenge card. |
| `getProgress(challenge, data)` | Recommended synchronous function returning `{ completed, total }` or `{ percent }` (0–100) for the global dashboard. Module documents are available in `data.moduleData['module:<moduleId>:<challengeId>']`. See [Refreshing and global progress](#refreshing-and-global-progress). |
| `getCardDetails(challenge, data)` | Optional function returning plain-text `{ progress, activity }` for the challenge card. Core provides generic details when omitted. |

`context` provides:

- `challenge`: the current challenge record.
- `root`: the main application element.
- `goHome()`: returns to the homepage.
- `showChallengeSettings()`: opens Core's challenge settings.
- `toggleChallengeComplete()`: changes the challenge's completion state through Core.
- `storage.load()` and `storage.save(value)`: load and save a JSON document belonging to this module and challenge. Saving automatically schedules a Core backup.
- `ui`: shared `setAppContent`, `openDialog`, `closeDialog`, `confirmAction`, and `showToast` functions.
- `refreshData()`: reloads Core's records and re-renders the module. The shared syllabus uses it after moving or duplicating entries.
- `shared`: Core's in-memory state and helpers. Chess uses it to preserve the original Chess Notebook's in-memory data and rendering, and the shared syllabus uses it internally. New modules should use the standard context services.

### Community publishing

The template includes an optional `community` adapter created with `createSyllabusCommunity(MODULE_ID)`. It publishes both shared tool groups and their attachments. `fields` and `extend()` apply only to Specialised Tools. Add specialised content types to its `types` option and use `extend(entry, context)` to validate and copy specialised fields. Copy only teaching content, and remap references between entries using `context.entries`. A module without this adapter continues to work but cannot publish challenges.

### Module guide and AI template

Each module keeps its guide in `src/modules/<module-id>/guide.js`. Core renders it on the **Modules** page and combines it with the shared AI template in `src/core/module-guide/template.js`.

**Whenever a module or one of its tools is created or changed, update the module's guide in the same change.** This includes the instructions, the tool descriptions, the example data, and the import validation.

**Whenever a tool is created or changed, update the Tools catalog in the same change, including that tool's how-it-works and how-to-use text.** Shared explanations live in `src/core/tools-catalog.js`. A specialised tool also needs the matching Modules guide text, because the catalog reads that guide. A shared tool's catalog text lives in Core, because every module receives that tool.

| Property | Purpose |
| --- | --- |
| `icon`, `summary` | Icon and short description shown on the module tile. |
| `introduction`, `purpose`, `steps`, `tips` | Plain-text content for the module page. |
| `tools` | One entry for each Specialised Tool, built with `specialisedGuides(types, guides)`. |
| `exampleTitle`, `exampleCategory` | Challenge title and category in the example. |
| `promptNotes` | Extra instructions for the AI assistant. |
| `sources` | Optional. Kinds of reliable sources the assistant should prefer. |
| `presets`, `preferenceText` | Optional. Extra template presets, and replacement wording keyed as `setting.option`. See `src/core/module-guide/preferences.js`. |
| `examples` | Optional discipline-themed replacements for shared tool examples. |
| `studyFlow` | One phrase describing a typical teaching cycle in this discipline. Core adds it to the Book Philosophy instructions. |
| `exampleFlow` | Optional order of the example entries. A string uses the next example of that type, and an object with a `type` adds an extra entry. Place every example once and interleave lessons with activities. Without it, Core uses a default order. |

Each tool entry has a `description`, `rules` explaining its fields, an `example` using the fields the tool saves, and a `normalize(entry)` function that validates an imported entry and returns the fields to save. Use `moreExamples` for additional variants. `normalize()` may fill in internal defaults, such as file identifiers, so the example can stay simple. Helpers in `src/core/module-guide/fields.js` produce readable validation errors.

Core supplies the shared prompt and the examples for Common Tools and Quiz & Practice Tools. Reference is omitted because an AI assistant cannot attach files. Core builds both the full-challenge and single-topic prompts from shared instructions, the module's guide, and the preferences in `preferences.js`. The prompt asks for research, complete lessons, and a **Sources** note, and it ends with a **Next steps** entry that lists anything the learner should add by hand. Every prompt has a **Book Philosophy** section, following [the principle](01-product-overview.md#the-book-philosophy). It asks the assistant to organise Items by subject and to teach one idea at a time, with its examples and practice beside it, in one uninterrupted study order. Preferences change how each cycle starts and how much practice it has, but cannot override interleaving. Both examples show this mixed sequence inside a single Item; the example challenge nests that Item in a unit and adds a second top-level Item. Browser tests that need sample content use the fixed layout in `tests/helpers/sample-challenge.mjs`. The generated file uses the existing export format (`chess-notebook-backup`, version 1). `src/core/module-guide/import.js` checks the structure, assigns new identifiers, and adds the challenge to the current profile after the user confirms its details. Exporting an Item reuses the module's `community` adapter, so fields missing from that adapter are not exported. Chess templates also ask the assistant to add comments on moves when they explain an idea.

Each module's full AI template must be previewable in **Import a challenge**. The importer finds the challenge JSON even when the pasted text includes the surrounding instructions, including braces used in examples.

Keep `guide.js` free of CSS imports so `tests/module-guide.test.js` can load it. That test checks that every registered module has a guide, that every tool has an example, and that the examples import.

## Module dashboard contract

Core provides `renderModuleDashboard(data)` in `src/core/module-dashboard.js`. It returns HTML for a dashboard that the module places below its workspace heading. Each module calculates its own data; Core does not inspect discipline-specific content. See `src/modules/web-development/dashboard.js` for an example and `src/modules/chess/dashboard.js` for the Chess reference implementation. The [dashboard design notes](12-module-dashboard-design.md) explain the design decisions.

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
- Place the dashboard below the workspace heading. The shared syllabus folds it into a collapsible bar and reads the percentage for that bar from the rendered progress ring. Core keeps progress first, followed by metrics, insights, and additional details. On narrow screens these sections stack.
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

The global dashboard remains separate and averages progress across challenges from all disciplines. It adds up the `completed` and `total` counts for its entry totals, so modules that return only `{ percent }` are left out of that number. Practice time comes from the `durationSeconds` of saved sessions. A challenge marked complete by the user contributes 100% to global progress. If a module does not report progress, its active challenges currently contribute 0% until the user marks them complete.

## Data and backups

Store persistent module data through Core according to the [module rules](05-design-and-modules.md#module-rules), using JSON-compatible values so they can be exported to a backup file.

Core backs up every database store, including data belonging to modules that are currently unavailable. Before restoring, Core calls `data.validate(value, challengeId)` for each document saved by that module. Throw an error to reject invalid data. A module using existing Core stores can provide `data.prepareRestore(data)` to validate or sanitise those records, as Chess does for rich-text notes. `data.outdatedSharedTools` declares outdated module data on shared tools; see [Compatibility rules](04-data-and-synchronisation.md#compatibility-rules).

The simple document storage is suitable for modest amounts of content. If a future discipline needs many individual records, follow the [compatibility rules](04-data-and-synchronisation.md#compatibility-rules) for adding a dedicated store.

Deleting a challenge hides the challenge. Module documents remain stored with it, consistent with the existing retention of Chess data in backups.

## Visual design and interactions

Follow the shared [interface structure](05-design-and-modules.md#interface-structure) and [interaction and accessibility](05-design-and-modules.md#interaction-and-accessibility) rules. The application loads `src/styles.css` once; reusing its classes gives every module the existing light, dark, and system themes.
