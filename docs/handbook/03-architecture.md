# Architecture

## Overview

Learnium 2 is a **modular monolith**: one browser application, built and deployed together, containing a shared Core and separate discipline modules. It uses Vite, vanilla JavaScript ES modules, and CSS. There is no frontend framework.

The application is a static website hosted on GitHub Pages. Learning data lives in the browser's IndexedDB. An optional Cloudflare Worker handles Google sign-in, Learnium accounts, Google Drive authorisation, and Community. Its Cloudflare D1 database stores accounts, profiles, the last active profile, and encrypted Drive connections. The browser exchanges synchronised learning data directly with the user's Google Drive.

```mermaid
flowchart TD
    Entry[index.html and src/main.js] --> Start[src/start.js]
    Start --> Gate[Welcome page and session check]
    Gate --> Registry[src/modules/registry.js]
    Gate --> Controller[Core controller]
    Registry --> Controller
    Controller --> Shared[Shared syllabus in Core]
    Shared --> Chess[Chess]
    Shared --> General[General]
    Shared --> Web[Web Development]
    Shared --> Cube[Rubik's Cube]
    Controller --> Services[Core services: profiles, storage, backup, sync]
    Shared --> Services
    Services --> DB[(Browser IndexedDB)]
    Services --> Drive[User's Google Drive app data]
    Services --> Worker[Combined Cloudflare Worker]
    Worker --> D1[("Cloudflare D1: accounts, profiles, Drive links, Community")]
    Worker --> Google[Google OAuth]
```

## Responsibilities and dependencies

| Layer | Responsible for |
| --- | --- |
| **Core** (`src/core/`) | Startup, homepage, challenges, module registration and lifecycle, profiles, accounts, storage, backups, synchronisation, shared syllabus, and shared interface components |
| **Discipline modules** (`src/modules/<id>/`) | Discipline-specific content, tools, validation, and progress calculations |
| **Module registry** (`src/modules/registry.js`) | The explicit list of completed modules included in the application |
| **Authentication Worker** (`workers/google-drive-auth/`) | Exchanging and renewing Google authorisation while keeping the OAuth client secret on the server |
| **Combined Worker** (`workers/community/`) | Managing Learnium accounts, profiles, stored Drive connections, and Community in Cloudflare D1 |

Modules depend on Core and must not import other modules. Core receives modules through the registry, so most Core code works with any registered module through the common module contract.

Chess, General, Web Development, and Rubik's Cube configure the shared syllabus in `src/core/syllabus/`. Core owns both shared tool groups, and each discipline module supplies only its Specialised Tools. Chess keeps its board, trainer, and chess imports as Specialised Tools. See [Tool groups](05-design-and-modules.md#tool-groups).

A few existing details reflect this history:

- `src/start.js` passes the registry to Core. `src/core/profile-bridge.js` also loads the registry so that background profile frames can validate and restore module data.
- Challenges without a `moduleId`, created by Chess Notebook, are treated as Chess challenges.
- Chess uses the shared syllabus for Common Tools and Quiz & Practice Tools and still uses Core storage for entries, sessions, and annotations. New modules should use the shared syllabus or the standard context services.
- The shared syllabus originally came from General, so some of its CSS classes and default identifiers still use the name `general-learning`.

## Startup and navigation

1. `index.html` defines the application shell: the navigation rail or top bar, the main `#app` element, `#modal-root` for dialogs, and `#toast-region` for notifications. It loads `src/main.js`.
2. `src/core/profiles.js` determines the workspace and profile for the page. This selection remains fixed until the page reloads.
3. For a normal page, `src/main.js` loads `src/start.js`. For a hidden background profile frame, it starts only `src/core/profile-bridge.js`.
4. `src/start.js` loads global styles, applies the public website branding, and calls `openSessionGate()` in `src/core/welcome.js`. This completes any returning Google authorisation, migrates an earlier Drive connection, resumes an unfinished guest transfer, and loads account information. Without an account or guest session, it shows the welcome page; a direct Community link opens as a guest. Once a session is available, it loads the modules and calls `startApp(modules)` in `src/core/controller.js`.
5. The controller registers and validates the modules, prepares optional synchronisation, loads the profile's data, applies the theme, connects global controls, renders the homepage, and starts synchronisation and Drive status warnings.

The application shell remains hidden until the session check completes. If another tab signs out or changes the session, open tabs hide the previous data and reload.

Navigation is held in memory in the controller. The main views are `home`, `module`, `community`, and `unavailable`. Community uses shareable addresses beginning with `#/community`, including `#/community/challenge/<id>`, and is loaded only when opened. The Modules section uses `#/modules` and `#/modules/<module-id>` through the same view and is also loaded only when opened. The Tools catalog uses `#/tools`, `#/tools/practice`, and `#/tools/specialised` and is loaded only when opened. The administration panel uses `#/admin`, with `#/admin/challenge/<id>` and `#/admin/announcements` inside it. The `home` view shows either the Dashboard or My challenges, and `sessionStorage` remembers the choice for the browser tab. Reloading other views returns to that page. Each module manages navigation within its own challenge.

When the user opens a challenge, the controller finds its module by `challenge.moduleId`, closes any previous module, and calls the selected module's `open(context)`. Only one challenge workspace is open at a time. If the module is unavailable, Core displays an explanation and preserves the challenge data.

Before switching profiles, signing in, or performing backups, Core saves pending module changes through the module's `flush()` method where provided and waits for local writes. When the user leaves a module, Core calls `close()` to remove timers and event listeners.

## Rendering and state

Views are generally JavaScript functions that return HTML strings. `setAppContent()` in `src/core/dom.js` places that HTML in `#app`, and the code then attaches event listeners. Specialised tools, such as the chessboard, cube, and code editor, mount interactive elements into the rendered page.

The controller keeps an in-memory copy of the current profile's challenges, entries, sessions, annotations, and module documents. IndexedDB is the persistent source. The shared syllabus updates both when saving.

If synchronisation brings changes while the homepage is open, Core refreshes it. If a challenge is open, Core shows an update banner so the user can choose when to load the changes, reducing interruption during study.

## Repository layout

```text
Learnium-2/
├── index.html                 Application HTML shell
├── src/
│   ├── main.js                Chooses normal startup or background profile mode
│   ├── start.js               Loads styles and starts the application
│   ├── core/                  Shared platform services
│   │   ├── syllabus/          Shared interactive syllabus
│   │   └── sync/              Google authorisation and Drive synchronisation
│   ├── modules/               Discipline modules and their registry
│   ├── styles.css             Shared styles, themes, and responsive layout
│   └── profile.css            Profile interface styles
├── templates/module/          Starting files for new modules
├── public/                    Public help, privacy, terms, and verification files
├── workers/google-drive-auth/ Cloudflare authentication Worker
├── workers/community/         Combined Worker, Learnium accounts, and Community
├── tests/                     Unit and browser tests
├── docs/                      Handbook and links from previous documentation locations
├── .github/workflows/         GitHub Pages deployment
├── START_LEARNIUM_2.bat       Local launcher for Windows
├── vite.config.js             Vite configuration; base path /Learnium-2/
└── package.json               Dependencies and npm scripts
```

## Core files

| File | Responsibility |
| --- | --- |
| `controller.js` | Starts the app, renders the homepage, creates and manages challenges, opens and closes modules, applies themes, and shows settings |
| `tools-catalog.js`, `tools-catalog-view.js`, `tools-catalog.css` | Tools catalog of current tool types, with tabs for Common Tools, Quiz & Practice Tools, and Specialised Tools. Specialised Tools start as a module list; expanding a module shows that module's tools. Search, filters, sorting, and grid, list, and table views match the Modules page. Each tool starts collapsed with a short description and expands to the full guide. On a wide screen, the side panel overview follows the open tab, expanded module, and expanded tool |
| `categories.js`, `category-manager.js` | List, check, rename, and delete personal challenge categories, and show the category manager |
| `views.js` | Grid, list, and table view choices, the view switcher, the side panel toggle, and expandable card details |
| `selection.js`, `selection-nav.js`, `selection.css` | Selection, context menus, bulk action bar, side panel helpers, and global keyboard handling |
| `challenges.js` | Challenge creation form and discipline selection |
| `modules.js` | Validates registered modules, lists available and planned disciplines, and looks up a challenge's module |
| `db.js` | Opens the current profile's IndexedDB database and provides read, write, batch, and restore operations |
| `module-data.js` | Saves one JSON document per module and challenge through `context.storage` |
| `dashboard.js` | Calculates and renders the Dashboard page from existing records |
| `module-colors.js` | Holds the module and reserved colours, and identifies own, Community, and official challenges |
| `branding.js` | Loads and applies the website name, tagline, and logo |
| `challenge-import.js` | Imports a challenge from the homepage |
| `module-dashboard.js` | Renders the common dashboard layout from data supplied by a module |
| `profiles.js` | Profile and workspace registry, profile limits, database names, and merging of remote profile information |
| `profile-ui.js` | Profile menu and dialogs for creating, switching, renaming, and deleting profiles |
| `profile-bridge.js` | Runs export, validation, restore, synchronisation, and backup operations for another profile |
| `profile-cleanup.js` | Removes local databases of deleted profiles |
| `backup.js` | Creates and validates backup files, restores data, and writes automatic folder backups |
| `profile-backup-ui.js` | Dialogs for selecting profiles to export and choosing restore destinations |
| `welcome.js` | Welcome page, session check at startup, and migration of earlier Drive connections |
| `session.js` | Current account or guest session and authenticated requests to the account service |
| `cloud-account.js` | Opening an account, transferring guest data, and synchronising profiles with Cloudflare D1 |
| `workspace-data.js` | Reading, appending, and deleting data across workspace profiles |
| `account-ui.js` | Learnium account dialog, sign-in and sign-out interface, and access to feedback |
| `account-status.js` | New-account setup, Drive connection warnings, and Drive storage warnings |
| `storage-manager.js` | Exporting, permanently deleting, and restoring selected challenges, and cleaning synchronisation history |
| `challenge-data.js` | Selecting, measuring, and copying the records belonging to challenges |
| `challenge-restore.js` | Restoring exported challenges alongside existing data |
| `google-icon.js` | Google logo used by sign-in buttons |
| `app-services.js` | Startup check of the signed-in account's role, synchronisation of public profile names, notification counts, and announcements |
| `notifications.js` | Personal notifications and the panel shared with the administration bell |
| `announcements/` | Announcement feed, composer, interactions, moderation, and unread counts |
| `analytics.js` | Batched usage statistics and the browser's opt-out setting |
| `dom.js` | Shared rendering, dialogs, confirmation prompts, and notifications |
| `form-fields.js` | Helpers for form inputs, text areas, and select fields |
| `utils.js` | Identifiers, HTML escaping, rich-text sanitisation, sorting, and formatting |
| `info-links.js` | Passes the current theme to the public information pages |

### Shared syllabus

| File in `src/core/syllabus/` | Responsibility |
| --- | --- |
| `features/workspace.js` | `createSyllabus(config)`: syllabus navigation, lists, activities, practice, and module extension points |
| `components/forms.js` | Forms for common content types and rich-text editing |
| `components/reading-editor.js` | Note and Lesson edit mode options bar: formatting, tables, images, columns, colour, fonts, find and replace, code blocks, copy, lesson pages, heading numbering, and page numbering |
| `reading.js` | Lesson pages, heading numbering, page numbering, and the table of contents |
| `reading-chrome.js` | Copy controls, comment icons and plates, and the Highlight dropdown markup |
| `features/reading-view.js` | Note and Lesson reading view, reading mode options bar, highlight and comment drafts, find, copy, save and discard icons, page navigation, and the contents panel |
| `components/ui.js` | Dialog and rendering helpers for the syllabus |
| `data/storage.js` | Challenge-scoped storage, attachments, and restore validation |
| `data/transfer.js` | Plans for moving, copying, and duplicating entries, and duplicating challenges |
| `features/transfer-ui.js` | Saves those plans, holds the entry clipboard in memory, and shows the **Move to…** and **Copy to…** dialogs |
| `features/importer.js` | Excel template generation, workbook reading, and import preview |
| `features/material-viewer.js` | Preview of uploaded documents |
| `dashboard.js` | Default progress and dashboard calculations |
| `utils/index.js` | Common content type definitions and utility re-exports |
| `styles.css` | Shared syllabus styles |

### Synchronisation

| File in `src/core/sync/` | Responsibility |
| --- | --- |
| `config.js` | Google scope and authentication service address |
| `auth.js` | Starts and completes Google authorisation, renews access, and disconnects |
| `tracking.js` | Records local changes in the same transaction as the changed data |
| `drive.js` | Google Drive API requests, retries, and separation of files by profile |
| `codec.js` | Encodes records, separates large content, and compares record versions |
| `engine.js` | Coordinates synchronisation, conflicts, and recovery snapshots |
| `local.js` | Reads local data and applies synchronised changes |
| `storage.js` | Separate IndexedDB databases for synchronisation state and account connection |
| `integrity.js` | Validates synchronised data and repairs relationships between records |
| `profiles.js` | Imports profile information from earlier Drive versions and synchronises profiles through Cloudflare |
| `ui.js`, `sync.css` | Synchronisation schedule, status dialog, update banner, and conflict resolution |

### Modules section

`src/core/explorer/` contains the file explorer. `index.js` manages the panel, shortcuts, lock, link, and filters; `tree.js` builds the tree; `jump.js` decides where each jump shortcut leads; and `icons.js` supplies the entry icons, using each module's `types` for Specialised Tools. The panel sits beside `#app` in the application shell, so views can replace `#app` without removing it, and opening or closing it changes only the layout and never re-renders the current tool. The open syllabus registers itself with `attachExplorerWorkspace()` so that unsaved work is handled before another entry opens. Its `link` interface shares selection and expansion with the explorer. The lock, link, and sort order are stored in the browser under `learnium2-explorer`.

`src/core/page-measure.js` measures the navigation chrome and every banner and sets `--topbar-height`, `--announcement-height`, and `--page-top`, the distance from the top of the document to `#app`. When the navigation is a side rail, `--topbar-height` is `0` because the rail does not sit above the page. `--sticky-top` follows the lower edge of the top bar and announcement banner while scrolling.

Cards and entries keep the same markup in every view, and `src/views.css` lays them out from the `data-view` attribute on their container.

Main pages wrap their header in a `.page-sticky` element directly inside the page root. `src/core/community/admin-sticky.js` moves an administration page's own heading and controls into an `.admin-sticky` element. Community and Announcements move their search controls into it after binding them. `src/core/sticky-nav.js` measures pinned headers, adds the `is-compact` class to a syllabus `.sticky-row`, and builds the `.compact-bar` for other pages after `#app`. Controls in that bar forward their events to the original controls and copy none of their identifiers or `data-` attributes. It also sets the browser tab title, except on Announcements, which set their own. `src/core/location-path.js` renders the location path and fits it to the available width. The shared syllabus navigates through the same checks as the file explorer, so unfinished work is saved or confirmed first. Both are styled in `src/core/sticky-nav.css`.

`src/core/tools-catalog.js` builds the Tools catalog from the shared tool types in Core and each registered module's Specialised Tools. Shared explanations stay in Core and start from the Modules guide descriptions. A module supplies its own specialised types and guide descriptions. The catalog then adds how-it-works and how-to-use text drawn from that module's guide, the user guide, and the module README. Each tool card starts collapsed, showing the tool name and the short description. Expanding it shows the full how-it-works and how-to-use text, the added-or-imported note, and the Modules guide link. `src/core/tools-catalog-view.js` keeps one tool open at a time. The Specialised Tools tab starts as a list of modules. Expanding a module shows that module's tools, and one module is open at a time. The page uses the same search, filter, sort, and view controls as Modules. A search or filter can move to the matching tab and, when one module holds the results, open that module so one tool can be reached without scrolling past the others. On a wide screen, the side panel overview names the open tab and counts the modules and tools shown. Expanding a module summarises that module. Expanding a tool previews it. Collapsing the tool or module, switching tabs, and changing search or filters update the overview to match what is shown. An Import-only type, such as Web Development Code files, is listed when the module registers it, with a description on the type if the Modules page omits it. The catalog does not change the shared tools.

`src/core/module-guide/` contains the Modules pages and their search and sorting, the shared AI templates, their preferences and panel, and challenge and topic import. `src/core/syllabus/data/item-transfer.js` exports and imports single Items. Each module supplies its own content through `guide.js`. See [Module guide and AI template](11-module-development.md#module-guide-and-ai-template).

### Community

`src/core/community/` contains the Community interface, publishing dialogs, administration, API client, Google Drive publishing functions, and package conversion. `workers/community/` contains the Community service and its database schema. `workers/community/combined.js` routes `/community/` requests to Community, `/account` and `/account/` requests to the Learnium account service, and other requests to the existing authentication service. When Google sign-in completes, it creates a Learnium session. `workers/community/accounts.js` contains the account service. Owners are listed in `workers/community/admins.js`. See [Community](14-community.md).

## Module files

Each module has an `index.js` with a default export describing the module. Additional files are grouped by role when useful: `components/` for reusable interface elements, `features/` for workflows, `data/` for data structures and validation, and `utils/` for helpers.

| Module | Main files |
| --- | --- |
| **Chess** | `syllabus.js` for the syllabus; `forms.js` for editors; `board.js` for the chessboard; `trainer.js` for training and analysis; `pgn.js` for chess notation; `importer.js` for Excel imports; `data.js` for content types and restore handling; `dashboard.js` for progress |
| **General** | `features/workspace.js` configures the shared syllabus; `data/legacy.js` and `features/legacy-import.js` import General Learning Notebook backups; several small files re-export shared Core functionality |
| **Web Development** | `features/syllabus.js` connects specialised tools to the shared syllabus; `features/studio.js` and `components/codemirror.js` provide the editor; `features/runner.js` runs code and tests in a sandbox; `features/utilities.js` provides developer utilities; `data/` contains migration and validation |
| **Rubik's Cube** | `index.js` defines the module and its tools; `components/` renders and plays cube moves; `puzzles/` contains puzzle-specific logic; `features/timer.js` handles timing; `features/persistence.js` coordinates saves; `data/` contains the data model and statistics |

All registered modules are included through static imports in the registry. Some larger parts, such as the code editor and spreadsheet handling, are loaded dynamically when needed.

## External libraries

- **Vite** runs the development server and builds the static site.
- **chess.js** implements chess rules and reads chess notation.
- **xlsx** reads and writes Excel workbooks.
- **CodeMirror** provides the Web Development code editor.

See [Data and synchronisation](04-data-and-synchronisation.md) for how information is stored and transferred, and [Design and modules](05-design-and-modules.md) for the module contract.
