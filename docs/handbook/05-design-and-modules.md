# Design and modules

## Design goals

Learnium should be simple enough for a beginner to start a challenge and build a syllabus without instructions. Every discipline follows the same basic layout and interaction patterns, so learning to use one module teaches the user how to use the others. Specialised tools add what a discipline needs within that familiar structure.

## Interface structure

- The persistent top bar provides **My challenges** and **Community** navigation, profiles, Help & About, and Settings. On smaller screens, the two navigation links appear on a second row.
- The homepage shows overall progress and the current profile's challenges.
- Opening a challenge shows its syllabus. The challenge root displays the module dashboard below the workspace heading.
- Breadcrumbs and a back link show where the user is and allow them to return to a higher level.
- Creating and editing content usually happens in dialogs. Opening an entry shows its reading, practice, or specialised activity view.

### Page layout

Start a workspace with `section.contents-page`, which provides the standard centred width and responsive padding. Use one `h1` for the page title, `h2` for sections, and `h3` for smaller groups.

Place the back link and breadcrumbs in `contents-navigation`. Use `page-heading-row` with the title on the left and `heading-actions` on the right. Give the main task one primary action. Keep specialised tools, such as a chessboard or code editor, within this overall structure; a tool that needs more space can use a wide activity layout.

Use `eyebrow` for a short label above a title, `page-lede` for introductory text, and `small-muted` for secondary information.

### Visual style

`src/styles.css` defines the shared appearance. The font stack uses Segoe UI, Aptos, and Arial. Use CSS variables so that components work in both light and dark themes:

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

The theme is applied as `data-theme` on the root HTML element. Users can choose light, dark, or the device setting.

Put module-specific styles in that module's `styles.css` and scope them to a class named after the module, such as `.web-development` or `.rubiks-cube`. The shared syllabus uses `.general-learning` for historical reasons; keep this class on shared syllabus elements that rely on its styles.

### Components

| Component | Shared implementation |
| --- | --- |
| Buttons | `button` with `button-primary`, `button-secondary`, `button-quiet`, `button-danger`, or `button-complete`; optional `button-small` and `button-large` |
| Cards and lists | `challenge-card`, `entry-list`, `entry-tile`, `progress-pill` |
| Tabs | `challenge-tabs` and `challenge-tab`, with `is-active`, `role="tablist"`, `role="tab"`, and `aria-selected` |
| Modes | `mode-switcher` and `mode-button`, with `active` on the selected mode |
| Forms | `challenge-form`, `form-grid`, `full-width`, `field`, `checkbox-field`, `form-error`, and helpers in `src/core/form-fields.js` |
| Dialogs | `ui.openDialog({ title, body, wide })`, with `dialog-actions` for buttons |
| Notifications | `ui.showToast(message, tone)`, where tone is `success`, `info`, or `error` |
| Loading and empty states | `loading-state` with `role="status"`; `empty-state` |

### Interaction and accessibility

- Use native buttons and labelled form fields so that controls work with a keyboard. Give icon-only buttons an accessible label.
- Show validation errors beside the relevant form, and keep the dialog open until saving succeeds.
- Show a short notification after saving and a clear error if saving fails.
- Use `ui.confirmAction()` before destructive actions.
- Give empty lists a short explanation and, where appropriate, an action to add content.
- Escape user-provided text with `escapeHtml()` before inserting it into HTML. Use `sanitizeRichText()` for formatted content.
- Keep completion under the learner's control. Core manages challenge-level actions.
- Check desktop and narrow screens. The main responsive breakpoints are 860 px and 620 px, where columns and headings stack. Respect the existing reduced-motion styles.

## The shared interactive syllabus

Every current discipline module is an interactive syllabus. New modules should use `createSyllabus(config)` from `src/core/syllabus/features/workspace.js`.

The shared syllabus provides:

- Unlimited nesting through Items.
- **Add** and **Import** at the challenge root and inside every Item.
- Common Item, Lesson, Note, Quiz, Flashcards, Exercise, and Material content.
- Excel templates, import previews, sorting, completion controls, attachments, and a default dashboard.
- Storage scoped to the current challenge.

Add specialised tools as additional content types with `specialised: true`. They then appear in a separate group in the same **Add** and **Import** menus at every level. Optional starter content can help beginners, but the learner decides how to organise the challenge.

Chess is the exception in implementation: it retains its original syllabus because Learnium 2 was built from Chess Notebook. It still follows the same user-facing pattern of nested Items with Add and Import. Use the shared syllabus for new modules.

### Extending the shared syllabus

| Configuration | Purpose |
| --- | --- |
| `moduleId`, `systemId` | Stable module identifier; set both to the same value |
| `name`, `challengeLabel` | Display names |
| `types`, `specialisedLabel` | Additional content types and the heading of their menu group |
| `openForm(type, existing, parentTitle, save, api, openCommon)` | Opens a specialised editor and calls `save(payload)`; return `false` to use the common form |
| `formExtension` | Adds fields to common forms |
| `activity(entry, api)` | Returns specialised content, or `append` to add to a common view; may provide `mount(root, api)` and return a cleanup function from `mount` |
| `preview(entry)` | Short description shown in the syllabus |
| `importHeaders`, `importPrefix`, `importRow`, `importEntries` | Excel columns, template naming, row conversion, and custom imports |
| `dashboard(entries, title, sessions)` | Custom dashboard |
| `initialize`, `flush`, `close` | Setup, saving pending changes, and cleanup |
| `listExtra`, `bindList`, `emptyText` | Additional list content and empty-state text |

Extension functions receive an `api` object with the current context, entries, and sessions, plus methods such as `makeEntry()`, `save()`, `openEntry()`, `editEntry()`, `refresh()`, `showList()`, and `reload()`. See `src/core/syllabus/features/workspace.js` for the complete API.

`createSyllabus()` returns `{ open, renderCurrent, close, flush }`. Map these to the module's lifecycle methods, including `flush`, so that pending edits are saved before the user switches profiles or creates a backup.

## Module contract

Each module's `index.js` default-exports an object:

| Property | Requirement | Purpose |
| --- | --- | --- |
| `id` | Required | Stable lowercase identifier, starting with a letter and containing letters, numbers, and hyphens |
| `name` | Required | Display name |
| `open(context)` | Required | Opens the workspace for a challenge; may be asynchronous |
| `render()` | Optional | Re-renders the current view; if absent, Core calls `open(context)` again |
| `flush()` | Optional, needed for delayed saves | Saves pending changes; returning `false` prevents the pending transition |
| `close()` | Optional | Cleans up timers, listeners, and other resources |
| `data` | Recommended | Declares `stores` used by the module and optional `validate()` and `prepareRestore()` functions |
| `community` | Optional | Defines publishable content for Community. Use `createSyllabusCommunity()` for modules based on the shared syllabus |
| `getProgress(challenge, data)` | Recommended | Synchronous function returning `{ completed, total }` or `{ percent }` |
| `cardLabel`, `cardDescription`, `getCardDetails()` | Optional | Text and progress details for homepage challenge cards |

Core passes this context to `open()`:

- `challenge`: the current challenge record.
- `root`: the main application element.
- `goHome()`: returns to the homepage.
- `showChallengeSettings()` and `toggleChallengeComplete()`: Core-managed challenge actions.
- `storage.load()` and `storage.save(value)`: the module's JSON document for this challenge.
- `ui`: shared `setAppContent`, `openDialog`, `closeDialog`, `confirmAction`, and `showToast`.
- `shared`: Core's in-memory state and helpers, retained primarily for Chess and used internally by the shared syllabus.

## Dashboards and progress

Each module decides what its progress means and supplies plain data. Core renders that data with `renderModuleDashboard()` from `src/core/module-dashboard.js`, giving every module the same appearance.

A dashboard can contain progress, activity, metrics, insights, and expandable details. All sections are optional. Aim for three to five main metrics and put secondary statistics in details. A discipline based on ongoing practice can show activity without a completion percentage.

Calculate dashboard values from saved data whenever the workspace renders. Use `0` for a real zero, `null` for a supported value that is unavailable, and omit unsupported metrics. Pass plain text because Core escapes all dashboard values.

The homepage's global dashboard averages progress across challenges. A challenge marked complete counts as 100%. If a module does not implement `getProgress()`, its active challenges contribute 0%. Use the same definition of progress for `getProgress()` and the module dashboard.

See [Dashboard design](../module-dashboard-design.md) for the reasoning and the [module template guide](../../templates/module/README.md#module-dashboard-contract) for every dashboard field.

## Create a new module

1. Copy `templates/module/` to `src/modules/<module-id>/`.
2. Replace `example-discipline` and `Example Discipline` with the new ID and name. Keep the ID unchanged after users create challenges with it.
3. Replace the example specialised tool with the discipline's tools. Keep the common content types and the Add and Import menus at every level.
4. Add Excel import support for specialised content.
5. Use `createSyllabusData(moduleId)` for `data`, and add validation for specialised fields.
6. Define progress and dashboard data. Export `flush` if the module saves asynchronously or after a delay.
7. Import the module in `src/modules/registry.js` and add it to the exported list. For Mathematics or Music, reuse the existing planned ID, `mathematics` or `music`.
8. Add a short `README.md` to the module describing its tools and any specific data or import behaviour.
9. Run the app and test creating a challenge, adding and importing content at nested levels, saving, reloading, backing up, and restoring. Check desktop and mobile layouts in both themes.
10. Run the tests and production build.

```text
src/modules/<module-id>/
├── index.js          Required default export
├── dashboard.js      Dashboard data and progress
├── styles.css        Optional module-specific styles
├── components/       Reusable interface elements
├── features/         Discipline-specific workflows
├── data/             Data structures and validation
└── utils/            Discipline-specific helpers
```

Create optional folders only when they help organise the module. General is the simplest reference for using the shared syllabus. Web Development and Rubik's Cube show more extensive specialised tools.

## Module rules

- Modules must not import other modules. Move functionality needed by several modules into Core.
- Keep discipline-specific logic out of Core unless it is genuinely shared.
- Store all persistent data through Core. Do not create separate databases, backup systems, or synchronisation for a module.
- Keep each challenge's data separate from other challenges.
- Provide restore validation for specialised data, and preserve compatibility with existing saved records.
- Clean up interactive elements, timers, and global listeners when leaving an activity or module.
