# Design and modules

## Design goals

Learnium should be simple enough for a beginner to start a challenge and build a syllabus without instructions. Every discipline follows the same basic layout and interaction patterns, so learning to use one module teaches the user how to use the others. Specialised tools add what a discipline needs within that familiar structure.

## Interface structure

- The persistent top bar provides the website logo and name, **My challenges**, **Modules**, **Community**, and **Announcements** navigation, profiles, Help & About, and Settings. The owner can change the name, tagline, and logo in **Admin → Settings**. On smaller screens, the navigation links appear on a second row. The top bar is hidden while the administration panel is open; see [Administration tools](14-community.md#administration-tools).
- **Modules** lists the available modules as tiles. Each module page shows its instructions on the left and, on the right, the AI template with **Import a challenge** directly below it. The template is almost as tall as the window, and the import area keeps its full height, so the page scrolls to reach it. On smaller screens, the template and import area appear below the instructions.
- The homepage shows **Import challenge**, a dashboard limited to the [disciplines in use](02-user-guide.md#track-progress), and the current profile's challenges. Module progress appears as circles, and as full-width bars at 620 px and below.
- The file explorer slides in from the left, 212 px wide with 22 px rows. The page and its banners move right to make room. Between 861 and 1080 px, an unlocked explorer slides over wide tools, and a locked one stays beside a smaller tool. It always stays beside a chessboard. At 860 px and below, it always slides over the page. It is unavailable in the administration panel. While it is closed, its button sits below the logo on every other page. Page roots use `home-page`, `contents-page`, or `activity-page`, which keep their content clear of the button.
- Opening a challenge shows its syllabus. The challenge root displays the module dashboard below the workspace heading. The [jump shortcuts](02-user-guide.md#jump-shortcuts) are handled by Core, so modules must not use Ctrl or Option with the arrow keys.
- Breadcrumbs and a back link show where the user is and allow them to return to a higher level.
- Creating and editing content usually happens in dialogs. Opening an entry shows its reading, practice, or specialised activity view.

### Compact layout experiment

The local `layout/new-layout-2` branch previews a compact, mobile-first presentation without changing learning, storage, or navigation destinations. Its narrow-screen header places the existing main links in a dismissible menu instead of reserving a second permanent navigation row. The homepage and challenge-root progress dashboards can be expanded on demand. Challenge cards, syllabus entries, module tiles, Community cards, and settings sections use less vertical padding. Module guides include section shortcuts for Overview, AI template, and Import challenge. Tool workspaces retain their specialised layouts. This is an experiment for local review, not a replacement for the established layout until the owner approves it.

The local `layout/new-layout-3` branch explores a different workspace model. Desktop navigation moves to a persistent left rail; phone navigation becomes a bottom bar, leaving Settings and profile controls in the top bar. The branch also applies a new colour system and shared card, form, syllabus, and dialog styling. It keeps existing routes, actions, module workspaces, Core services, and data formats; it does not change storage, synchronisation, or backup behaviour. This is an independent preview, not a replacement for the established layout until the owner approves it.

### Page layout

Start a workspace with `section.contents-page`, which provides the standard centred width and responsive padding. Use one `h1` for the page title, `h2` for sections, and `h3` for smaller groups.

Place the back link and breadcrumbs in `contents-navigation`; the first breadcrumb returns to Challenges. Use `page-heading-row` with the title on the left and `heading-actions` on the right. Give the main task one primary action. Keep specialised tools, such as a chessboard or code editor, within this overall structure; a tool that needs more space can use a wide activity layout. Size a full-height tool with `calc(100dvh - var(--page-top, 72px))` so that it fits below any banners, and size its contents from their container instead of the window.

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
- **Add** and **Import** at the challenge root and inside every Item.
- Common Tools and Quiz & Practice Tools, described below.
- Excel templates, import previews, sorting, completion controls, attachments, and a default dashboard.
- Storage scoped to the current challenge.

### Tool groups

The **Add** and **Import** menus organise tools into groups, shown from left to right in this order:

1. **Common Tools:** Item, Note, Lesson, and Reference. Reference is the stored `material` type.
2. **Specialised Tools:** tools designed for one discipline, such as Chess Puzzles or Coding Workspaces.
3. **Quiz & Practice Tools:** Quiz, Flashcards, and Exercise.

General has no Specialised Tools, so it shows only Common Tools and Quiz & Practice Tools. On smaller screens the groups stack in the same order.

General's Common Tools and Quiz & Practice Tools define the baseline functionality, appearance, and behaviour of both shared groups. Their canonical implementations live in Learnium Core under `src/core/syllabus/`, and General uses those same implementations. Every module receives both groups automatically. Modules must not copy, extend, or override a shared tool. Put any discipline-specific behaviour in a Specialised Tool. Content created with a shared tool still belongs to its own challenge and module.

Chess uses the shared syllabus for both shared groups and keeps Puzzles, Lines, Diagrams, and Games as Specialised Tools. Use the shared syllabus for new modules.

### Extending the shared syllabus

Configure additional content types, forms, activities, imports, and dashboards as described in [Module development](11-module-development.md#shared-interactive-syllabus). See [Shared utilities and components](10-shared-utilities.md) for usage examples.

## Module contract

Each module's `index.js` default-exports an object describing the module and its lifecycle. Core opens a challenge by calling `open(context)`. The [integration contract](11-module-development.md#integration-contract) defines every module property and the context that Core provides.

### Module and challenge colours

`src/core/module-colors.js` holds every module colour. Tiles, the homepage dashboard, the Modules page, and explorer icons all read from it. `src/challenge-tiles.css` defines the tile styles once for all modules, so modules must not style their own tiles.

Three colours and their close shades are reserved, and no current or future module may use them:

| Colour | Meaning |
| --- | --- |
| Purple | Official challenges |
| Green | Completed challenges and overall progress |
| Red | Errors and deletion |

An official tile shows its module by icon and name only. `tests/module-colors.test.js` fails when a module has no colour, shares one, or uses a colour within 25 degrees of a reserved hue.

## Dashboards and progress

Each module decides what its progress means and supplies plain data. Core renders that data with `renderModuleDashboard()` from `src/core/module-dashboard.js`, giving every module the same appearance.

See the [module dashboard contract](11-module-development.md#module-dashboard-contract) for every dashboard field and the rules for presenting and calculating progress, and [Dashboard design](12-module-dashboard-design.md) for the reasoning.

## Create a new module

Copy [`templates/module/`](../../templates/module/) and follow the steps in [Module development](11-module-development.md#files-and-integration).

## Module rules

- Modules must not import other modules. Move functionality needed by several modules into Core.
- Follow the [tool group](#tool-groups) rules and the [module consistency checklist](11-module-development.md#consistency-checklist).
- Keep the module's [guide and AI template](11-module-development.md#module-guide-and-ai-template) up to date in the same change as any module or tool update.
- Keep discipline-specific logic out of Core unless it is genuinely shared.
- Store all persistent data through Core. Do not create separate databases, backup systems, or synchronisation for a module.
- Keep each challenge's data separate from other challenges.
- Provide restore validation for specialised data, and preserve compatibility with existing saved records.
- Clean up interactive elements, timers, and global listeners when leaving an activity or module.
