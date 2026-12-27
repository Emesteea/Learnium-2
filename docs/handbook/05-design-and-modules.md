# Design and modules

## Design goals

Learnium should be simple enough for a beginner to start a challenge and build a syllabus without instructions. Every discipline follows the same basic layout and interaction patterns, so learning to use one module teaches the user how to use the others. Specialised tools add what a discipline needs within that familiar structure.

## Interface structure

- The top bar keeps the navigation button, logo, profile menu, and Settings. A collapsible left panel lists Dashboard, My challenges, Community, Announcements, Settings, Help and Feedback, and About. On smaller screens the panel becomes a drawer, and a bottom bar opens the main sections.
- The homepage lists the current profile's challenges. Dashboard holds overall progress.
- Opening a challenge shows its syllabus. The challenge root displays the module dashboard below the workspace heading.
- Breadcrumbs and a back link show where the user is and allow them to return to a higher level.
- Creating and editing content usually happens in dialogs. Opening an entry shows its reading, practice, or specialised activity view.

### Page layout

Start a workspace with `section.contents-page`, which provides the standard centred width and responsive padding. Use one `h1` for the page title, `h2` for sections, and `h3` for smaller groups.

Place the back link and breadcrumbs in `contents-navigation`; the first breadcrumb returns to Challenges. Use `page-heading-row` with the title on the left and `heading-actions` on the right. Give the main task one primary action. Keep specialised tools, such as a chessboard or code editor, within this overall structure; a tool that needs more space can use a wide activity layout.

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

The application loads this stylesheet once. Put module-specific styles in that module's `styles.css` and scope them to a class named after the module, such as `.web-development` or `.rubiks-cube`. The shared syllabus uses `.general-learning` for historical reasons; keep this class on shared syllabus elements that rely on its styles.

### Components

| Component | Shared implementation |
| --- | --- |
| Buttons | `button` with `button-primary`, `button-secondary`, `button-quiet`, `button-danger`, or `button-complete`; optional `button-small` and `button-large` |
| Cards and lists | `challenge-card`, `entry-list`, `entry-tile`, `progress-pill`, `challenge-completed-badge` |
| Panels | `challenge-card` for a bordered panel; `renderModuleDashboard()` for module dashboards; `dashboard-panel` for progress summaries |
| Tabs | `challenge-tabs` and `challenge-tab`, with `is-active`, `role="tablist"`, `role="tab"`, and `aria-selected` |
| Modes | `mode-switcher` and `mode-button`, with `active` on the selected mode |
| Forms | `challenge-form`, `form-grid`, `full-width`, `field`, `checkbox-field`, `form-error`, and helpers in `src/core/form-fields.js` |
| Dialogs | `ui.openDialog({ title, body, wide })`, with `dialog-actions` for buttons |
| Notifications | `ui.showToast(message, tone)`, where tone is `success`, `info`, or `error` |
| Loading and empty states | `loading-state` with `role="status"`; `empty-state` or `empty-state compact-empty` |

### Interaction and accessibility

- Use native buttons and labelled form fields so that controls work with a keyboard. Give icon-only buttons, including `icon-button` controls, an accessible label.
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
- **Add** and **Import** at the challenge root and inside every Item, with **Tools** and **Materials** columns.
- Common Tools: Items, Notes, Lessons, References, Links, Tasks, Milestones, Timetable, and Drawing. Quizzes, Flashcards, and Exercises remain available as shared practice tools.
- Notes are quick autosaving references. Lessons add objectives, examples, resources, and related activities. A Note can be converted into a Lesson without rewriting existing content.
- New images in Notes and Lessons are compressed and stored as attachments. Existing embedded images remain visible. Click an image to open the shared viewer.
- Excel templates, import previews, sorting, completion controls, attachments, and a default dashboard.
- Storage scoped to the current challenge.

The Common Tools collection is compulsory for every existing and future module. Modules must use the shared implementation in `src/core/syllabus/` and must not recreate those tools. Each module also registers its specialised Materials, such as Chess puzzles or Rubik's Cube algorithms, through `types` with `specialised: true`. Those Materials appear in the Materials column of the same **Add** and **Import** menus.

Every registered module must export `commonTools` listing the required Common Tool identifiers. Core rejects a module that omits any of them.

Chess uses the shared syllabus for Common Tools and keeps Puzzles, Lines, Diagrams, and Games as specialised Materials. Chess training history is retained when an entry is deleted. Analysis comments keep their existing records and may add a type and order. Saved analysis lines may include a starting FEN when the line does not begin from the standard position.

Web Development keeps Coding Workspaces, Code Snippets, Projects, and Developer Utilities as specialised tools. A Code Snippet shows a sandboxed preview beside the editor. Coding Workspaces and Code Snippets can expand to the full window and restore the previous layout.

### Extending the shared syllabus

Configure additional content types, forms, activities, imports, and dashboards as described in [Module development](11-module-development.md#shared-interactive-syllabus). See [Shared utilities and components](10-shared-utilities.md) for usage examples.

## Module contract

Each module's `index.js` default-exports an object describing the module and its lifecycle. Core opens a challenge by calling `open(context)`. The [integration contract](11-module-development.md#integration-contract) defines every module property and the context that Core provides.

## Dashboards and progress

Each module decides what its progress means and supplies plain data. Core renders that data with `renderModuleDashboard()` from `src/core/module-dashboard.js`, giving every module the same appearance.

See the [module dashboard contract](11-module-development.md#module-dashboard-contract) for every dashboard field and the rules for presenting and calculating progress, and [Dashboard design](12-module-dashboard-design.md) for the reasoning.

## Create a new module

Copy [`templates/module/`](../../templates/module/) and follow the steps in [Module development](11-module-development.md#files-and-integration).

## Module rules

- Modules must not import other modules. Move functionality needed by several modules into Core.
- Keep discipline-specific logic out of Core unless it is genuinely shared.
- Store all persistent data through Core. Do not create separate databases, backup systems, or synchronisation for a module.
- Keep each challenge's data separate from other challenges.
- Provide restore validation for specialised data, and preserve compatibility with existing saved records.
- Clean up interactive elements, timers, and global listeners when leaving an activity or module.
