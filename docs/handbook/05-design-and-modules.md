# Design and modules

## Design goals

Learnium should be simple enough for a beginner to start a challenge and build a syllabus without instructions. Every discipline follows the same basic layout and interaction patterns, so learning to use one module teaches the user how to use the others. Specialised tools add what a discipline needs within that familiar structure.

Tools and study flows should also follow [the Book Philosophy](01-product-overview.md#the-book-philosophy).

## Future direction: separate Study and Prepare modes

**Status:** This is the owner's agreed direction for the future mobile design. It has not been implemented. It is the last stage, after the rest of the app is ready. See [Handover](16-handover.md#what-to-do-next). The current interface still combines studying and preparing on the same pages, and existing features should keep working on phones until this redesign is built. Confirm the details with the owner before starting.

### The idea

Today, learners prepare lessons and study them on the same screens. Combining both makes the interface complex, especially on a phone. The future design separates these two jobs into modes with their own pages, and lets the user switch between them:

- **Study** is for learning, practising, and revising. Phones are designed around this mode.
- **Prepare** is for creating, importing, editing, organising, and deleting challenges and their content.

"Study" and "Prepare" are working names. The owner had not chosen final names.

### Why

- Study screens can be simple and focused, which suits short sessions on a phone.
- Preparation tools no longer need to be squeezed onto a small screen.
- The switch keeps preparation available to people who only have a phone.
- Optional Google Drive synchronisation already lets a learner prepare on a computer and study on a phone.

### Design principles

- Study pages show only what helps the learner study. Authoring controls live on Prepare pages.
- Both modes use the same challenges, content, and progress.
- Keep one application. Build the modes in Core and the shared syllabus (`src/core/syllabus/`), which every module uses, and reuse the existing activities.
- When adding a feature now, keep authoring controls distinct from study controls so that they are easy to separate later.

### Suggestions to confirm with the owner

- Phones open in Study by default. Each device remembers its own choice of mode.
- Switching modes keeps the learner on the same challenge or entry.
- Study navigation is short, with a home page for continuing recent work, a clean course outline, and focused activity pages with Previous, Complete, and Next.
- A quick review session could gather flashcards or quiz questions from a challenge.
- Changes made while studying stay in Study, such as completion, pinning, writing code in a Coding Workspace, ticking Project tasks, turning a cube, and chess analysis.
- An empty Study page points to Community challenges, sign-in, and Prepare mode.

### Open questions

- Should the split also replace the combined interface on desktop?
- Which mode should tablets use by default?
- Should learners be able to write quick notes in Study?

## Future direction: the interactive book

**Status:** These are suggestions for carrying [the Book Philosophy](01-product-overview.md#the-book-philosophy) further. None is implemented or approved. Confirm them with the owner before starting.

The two directions fit together: Study could become the interactive book, and Prepare the place where it is written. A challenge corresponds to a book, an Item to a chapter, and the ordered entries inside it to the chapter's text, diagrams, and exercises.

Possible steps, keeping entries stored as they are so that existing challenges, transfers, backups, and Community sharing continue to work:

1. **Continuous flow.** Let Next continue into the following Item. Today it moves only between entries in the same Item and skips nested Items.
2. **Reading view.** Show an Item's entries one after another on a single page, with each activity as a compact card.
3. **Embedded activities.** Run activities inside that page. Some tools, especially the chess trainer in `src/modules/chess/trainer.js`, currently take over the whole page.
4. **Notes and revision.** Add notes attached to a passage, a remembered reading place, chapter recaps, and review built from earlier mistakes.

Richer lesson content, such as tables, code blocks, and tip boxes, and single quick-check questions are further possibilities. Long-running tools such as a coding project or a solve timer may still need a full page, and heavy activities should load only when needed.

## Interface structure

- On screens wider than 980 px, a persistent left rail provides the website logo and name, **Dashboard**, **My challenges**, **Modules**, **Tools**, **Community**, and **Announcements** navigation, profiles, Help & About, notifications, and Settings. On smaller screens those controls use a top bar. At 860 px and below, the six navigation links move to a fixed bottom bar with icons, and fixed notices sit above it. At 760 px and below, headings are smaller and the main controls on the home and syllabus pages are about 40 px tall. The owner can change the name, tagline, and logo in **Admin → Settings**. The rail or top bar is hidden while the administration panel is open; see [Administration tools](14-community.md#administration-tools).
- **Modules** lists the available modules below a pinned header with search, sorting, and view controls. Each module page shows its instructions on the left and, on the right, the AI template with **Import a challenge** directly below it. The template is almost as tall as the window, and the import area keeps its full height, so the page scrolls to reach it. On smaller screens, the template and import area appear below the instructions.
- **Tools** is a catalog of current tool types, not a library of saved entries. The page has three tabs, in this order: Common Tools, Quiz & Practice Tools, and Specialised Tools. Only the open tab is shown, so a learner can open one group without scrolling past the others. Specialised Tools start as a list of modules. Expanding a module shows that module's specialised tools. The pinned header has search, a filter, sorting, and the same grid, list, and table views as Modules. A search or filter can open the matching group and, when one module holds the results, that module, so one tool can be reached without scrolling past the others. Each tool starts collapsed with its name and a short description. Expanding it shows how it works and how to use it, the note that it is added or imported inside a challenge, and a link to the Modules pages. One module and one tool are open at a time. On a wide screen, the side panel overview follows the open tab, the expanded module, and the expanded tool, and its counts match what is shown. Collapsing a module or tool returns the overview to the current list. Grid, list, and table views keep the same overview. General is listed with no specialised tools. Add and Import menus keep their own order: Common Tools, Specialised Tools, then Quiz & Practice Tools.
- **Dashboard** shows the [platform-wide statistics](02-user-guide.md#track-progress), styled in `src/core/dashboard.css`. Its table becomes stacked cards when the page is narrow.
- The homepage has a short heading with **Import challenge** and **New Challenge** above one bar of controls. Tabs and search fill the first row, and every filter, grouping, and sorting fill the second. The gear for managing categories is attached to the category filter. Heading and controls stick together below any announcement banner. Below them are the current profile's challenges in the chosen [view](#views-and-the-syllabus-layout). At 760 px and below, the bar shows the tabs, search, a **Filters** button, and the view buttons. Module progress appears as circles, and as full-width bars at 620 px and below.
- The file explorer is 212 px wide with 22 px rows. On wide screens it opens beside the navigation rail, and the page and its banners move right to make room. Between 861 and 1080 px, an unlocked explorer slides over wide tools, and a locked one stays beside a smaller tool. It always stays beside a chessboard. At 860 px and below, it always slides over the page. It is unavailable in the administration panel. Its button is on every other page. Beside the rail it is a small book icon, which opens and closes with a short animation, fixed in the top-left corner of the page area. It does not move when the explorer opens, so it then sits in the explorer's own top-left corner. Elsewhere it sits below the logo. Between 861 and 980 px it moves into the explorer's header while open, and on phones it is hidden and tapping outside closes the explorer. Page roots use `home-page`, `contents-page`, or `activity-page`, which keep their content clear of the button.
- Opening a challenge shows its syllabus. The challenge root places the module dashboard below the workspace heading inside a **Challenge progress** bar. The bar starts closed each time a challenge is opened and shows the percentage from the dashboard's progress ring. The [jump shortcuts](02-user-guide.md#jump-shortcuts) are handled by Core, so modules must not use Ctrl or Option with the arrow keys.
- A location path and a back link show where the user is and allow them to return to a higher level. See [Sticky navigation and location path](#sticky-navigation-and-location-path).
- Creating and editing content usually happens in dialogs. Opening an entry shows its reading, practice, or specialised activity view.

### Page layout

Start a workspace with `section.contents-page`, which provides the standard page width and responsive padding. Use one `h1` for the page title, `h2` for sections, and `h3` for smaller groups.

Place the back link and the location path in `contents-navigation`. Use `page-heading-row` with the title on the left and `heading-actions` on the right. Give the main task one primary action. Keep specialised tools, such as a chessboard or code editor, within this overall structure; a tool that needs more space can use a wide activity layout. Size a full-height tool with `calc(100dvh - var(--page-top, 72px))` so that it fits below any banners, and size its contents from their container instead of the window.

Use `eyebrow` for a short label above a title, `page-lede` for introductory text, and `small-muted` for secondary information.

### Views and the syllabus layout

My challenges, Community, Modules, Tools, and the syllabus offer grid, list, and table views. My challenges, Community, and Modules start in the grid. Tools and the syllabus start in the list. A separate button shows an item's details. Tables drop secondary columns as space narrows.

- Grid cards on My challenges show only the discipline, title, progress, recent activity, and **Open**. The list is a single column with the title on the left and progress and actions on the right.
- Syllabus rows are about 42 px tall with normal-sized text. Nested entries are indented and joined by lines, and each level has a slim toolbar with **Add**, **Import**, and sorting.
- At 1100 px and wider, every view of these four areas has a sticky side panel for an overview, the selected item, or a summary of several. The learner can hide it. Beside the panel, the syllabus list is at most 760 px wide. Between 1100 and 1280 px the panel gives way to an open explorer. Without the panel, the syllabus uses the full width and previews open below the entry.
- Items use a slate-blue tint so that containers stand apart from content.
- Menus always appear above sticky toolbars.
- In the grid view, the contents of an open Item span the full row below its card.
- At 760 px and below, syllabus rows are taller and **Edit** and **Delete** are in the preview.

### Selection and keyboard navigation

Use `bindSelection()` from `src/core/selection.js` for collections of items that open. With a mouse, one click selects, a double click or Enter opens, and a right click shows options. Give every item a small, always visible `quickOpen()` button. Touch input and screens of 760 px or less open with one tap. Arrow keys follow the current view, and Ctrl combinations remain [jump shortcuts](02-user-guide.md#jump-shortcuts). Esc and, in lists and tables, Left share `stepBack()`. A tool that needs the arrow keys calls `preventDefault()` in its own handler. The full key rules are in [Selecting and opening](02-user-guide.md#selecting-and-opening). Down selects the first item when nothing is selected, wherever focus rests outside fields and menus. Keyboard movement leaves space at the edges and reveals expanded contents. Clearing a selection with Esc returns focus to the page. Offer multi-selection through a **Select** button, a **Select** menu item, and Ctrl and Shift clicks, starting from a single item. The file explorer opens with one click because it only navigates. Lists that keep their own controls, such as administration rows, get a context menu built from their existing actions and leave the arrow keys to the browser.

### Sticky navigation and location path

Main navigation stays in reach while a page scrolls. Sticky bars have a solid background and sit below the top bar and any announcement banner.

- **My challenges** keeps its heading and controls together.
- **Dashboard, Modules, Tools, Community, and Announcements** have a compact header that stays in place from the start. Community puts its title, tabs, and **Publish a challenge** on one row and search, every filter, and sorting below. Announcements keeps its title, search, type filter, and **Mark all as read** together. At 760 px and below, Community's tabs scroll sideways and its filters and sorting sit behind a **Filters** button. Applying a search or filter returns to the start of the results.
- **Syllabus pages** have a compact title and keep their full header at the top. Once its actions scroll away, the navigation row adds a completion icon, **Add**, and **Import**. When the row is narrow, the other actions move into a menu beside **Add**. At 760 px and below the row holds Back, the current title, **Add**, and that menu. The row with the entry count, **Expand all**, **Collapse all**, sorting, and views stays directly below the navigation. Descriptions and the progress panel scroll away.
- **Activities** keep Back, Contents, the location path, and their actions in view. Activities that fill the window on desktop already do this and keep their layout.
- **Administration** always keeps its header at the top. Overview, every list, Statistics, and announcement pages pin their own title, actions, tabs, and all filters below it. Filters are slim, with date fields keeping short **From** and **To** labels. Descriptions and summary panels, such as **Guest visits**, scroll away. Bulk actions stay below the pinned header, and applying a filter returns to the start of the results. At 760 px and below, filters sit behind a **Filters** button and tabs scroll sideways. The announcement editor keeps **Preview**, saving, and publishing at the bottom of the window.
- **Detail pages**, administration Settings, Service health, challenge pages, and the announcement editor show a slim bar after their header scrolls away. It repeats the title, back link, tabs, and main actions. Tabs become a menu when space is short, and phones show only the essential controls.

Every page inside a challenge shows the same path from **Challenges** through the challenge and its parent items to the current place. Earlier steps are links, the challenge step uses the module's icon and colour, and the current step is bold. Middle steps fold into a **…** menu when space runs out, and the **Challenges** step then gives way so the current title stays readable. When space is tight, at 860 px and below, and beside a chessboard, one line shows the parent and the current place and opens the full path. The browser tab title names the current page.

### Visual style

`src/styles.css` defines the shared appearance, and `src/studio.css` applies the current layout and surfaces. The font stack uses Segoe UI, Aptos, and Arial for controls, and Palatino, Georgia, or another available serif for titles. Use CSS variables so that components work in both light and dark themes:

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
- Grid, list, and table views, previews, and **Expand all** and **Collapse all**.
- Multi-selection, moving and copying entries between Items and challenges through dialogs or cut, copy, and paste, and duplicating entries.
- Excel templates, import previews, sorting, completion controls, attachments, and a default dashboard.
- Storage scoped to the current challenge.

### Tool groups

The **Add** and **Import** menus organise tools into groups, shown from left to right in this order:

1. **Common Tools:** Item, Note, Lesson, and Reference. Reference is the stored `material` type.
2. **Specialised Tools:** tools designed for one discipline, such as Chess Puzzles or Coding Workspaces.
3. **Quiz & Practice Tools:** Quiz, Flashcards, and Exercise.

General has no Specialised Tools, so it shows only Common Tools and Quiz & Practice Tools. On smaller screens the groups stack in the same order.

A Note is one scrollable page. A Lesson can contain several pages inside the same syllabus entry. Both use the shared Core edit mode options bar for writing and the shared reading mode options bar for highlight, comment, find, copy, and save or discard. Those options bars stay sticky above the content. Heading levels, heading numbering, page numbering, Previous and Next, and the table of contents belong to Lesson only. Page titles in the table of contents show numbering. When heading numbering is on, the headings in that table of contents keep their numbers. Those Previous and Next controls sit in the control bar, not above the lesson. A Note shows no Previous and Next, including no page count. The table of contents scrolls on its own and does not cover the control bar. Edit mode is for writing. Reading-mode changes stay until the Save or Discard icons.

General's Common Tools and Quiz & Practice Tools define the baseline functionality, appearance, and behaviour of both shared groups. Their canonical implementations live in Learnium Core under `src/core/syllabus/`, and General uses those same implementations. Every module receives both groups automatically. Modules must not copy, extend, or override a shared tool. Put any discipline-specific behaviour in a Specialised Tool. Content created with a shared tool still belongs to its own challenge and module.

Chess uses the shared syllabus for both shared groups and keeps Puzzles, Lines, Diagrams, and Games as Specialised Tools. Use the shared syllabus for new modules.

### Extending the shared syllabus

Configure additional content types, forms, activities, imports, and dashboards as described in [Module development](11-module-development.md#shared-interactive-syllabus). See [Shared utilities and components](10-shared-utilities.md) for usage examples.

## Module contract

Each module's `index.js` default-exports an object describing the module and its lifecycle. Core opens a challenge by calling `open(context)`. The [integration contract](11-module-development.md#integration-contract) defines every module property and the context that Core provides.

### Module and challenge colours

`src/core/module-colors.js` holds every module colour. Tiles, the Dashboard page, the Modules page, and explorer icons all read from it. `src/challenge-tiles.css` defines the tile styles once for all modules, so modules must not style their own tiles.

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
- Keep the module's [guide and AI template](11-module-development.md#module-guide-and-ai-template) up to date in the same change as any module or tool update. In that same change, update the Tools catalog, including the tool's how-it-works and how-to-use text, as described on that page.
- Keep discipline-specific logic out of Core unless it is genuinely shared.
- Store all persistent data through Core. Do not create separate databases, backup systems, or synchronisation for a module.
- Keep each challenge's data separate from other challenges.
- Provide restore validation for specialised data, and preserve compatibility with existing saved records.
- Clean up interactive elements, timers, and global listeners when leaving an activity or module.
