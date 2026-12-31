# Learnium 2

**Multi-Learning Platform**

A free, local-first learning app based on Chess Notebook. Learnium Core manages challenges and shared services, while discipline modules provide their own learning environments.

Learnium is built around the idea of an interactive textbook, where explanations, examples, and practice flow together. Read [the Book Philosophy](docs/handbook/01-product-overview.md#the-book-philosophy).

For a complete introduction for users and developers, read the [Learnium 2 handbook](docs/handbook/README.md). It covers the product's purpose, user guide, architecture, data, design rules, and development workflow. A developer new to the project should start with the [handover](docs/handbook/16-handover.md).

## Open it on Windows

1. Extract the ZIP file.
2. Install Node.js if it is not already installed.
3. Double-click `START_LEARNIUM_2.bat`.

The opener installs dependencies the first time, starts the local server, and opens the app at `http://localhost:5174/Learnium-2/`. Keep the server window open while using Learnium 2. Close that window to stop it.

Use the same browser and exact address each time. The app stores its working data in that browser's IndexedDB; changing `localhost` to `127.0.0.1` or changing the port creates a separate local database.

You can also run it manually from this folder with `npm install` once and `npm run dev`.

## Data safety

- Use **Backup & data → Download full backup** to save a portable JSON copy.
- Restore validates the file and downloads a copy of current data before replacing it.
- Where the browser supports folder access, connect a folder for automatic backups. The app keeps the five newest verified automatic copies there.
- Challenges, entries, analysis comments and board marks, practice sessions, module data, and portable display preferences are included in backups. The folder permission itself stays with the current browser/device.
- You can continue as a guest or sign in with Google to create a Learnium account. Guest data is automatically transferred to your account when you sign in.
- Learning data stays on this device unless you connect Google Drive, export a backup, or move a backup. When you sign in, Cloudflare stores your account and profile information. Community publications, feedback, and optional usage statistics are also sent to the corresponding services.
- Optional Google Drive synchronisation keeps learning data up to date across devices. Connect Google Drive separately after signing in; it then connects automatically on your other devices. See [Google Drive synchronisation](docs/handbook/13-google-drive-sync.md).
- Learnium 2 opens existing Chess Notebook data and restores Chess Notebook backups. When both applications run in the same browser at the same address, they share this database. Download a full backup before switching between them.

## Project layout

- `src/core/controller.js` — homepage, challenge management, navigation, and settings.
- `src/core/challenges.js` — challenge creation form and discipline selection.
- `src/core/modules.js` — module registration and lookup.
- `src/core/db.js` — IndexedDB storage and atomic updates.
- `src/core/module-data.js` — storage for additional discipline modules.
- `src/core/sync/` — optional Google Drive connection, incremental synchronisation, conflicts, and recovery snapshots.
- `workers/google-drive-auth/` — Cloudflare authentication functions for Google sign-in and Google Drive authorisation.
- `workers/community/` — combined Cloudflare Worker for Learnium accounts, Community, and Cloudflare D1 storage.
- `src/core/backup.js` — central backup, restore, and optional automatic folder copies.
- `src/core/dom.js`, `src/core/utils.js`, `src/core/form-fields.js` — shared interface and utilities.
- `src/core/dashboard.js` — platform-wide learning progress across disciplines.
- `src/core/module-dashboard.js` — shared dashboard components used within discipline modules.
- `src/modules/registry.js` — approved modules available in the application.
- `src/modules/chess/` — the original Chess Notebook syllabus, board, training, analysis, notes, and Excel import.
- `src/core/syllabus/` — shared interactive syllabus used by General, Web Development, and Rubik's Cube.
- `src/core/profiles.js` — profiles and their separate storage.
- `src/core/welcome.js`, `src/core/session.js`, `src/core/cloud-account.js` — welcome page, Learnium sessions, guest data transfer, and account profiles.
- `src/core/storage-manager.js` — exporting, permanently deleting, and restoring selected challenges.
- `src/modules/general-learning/` — General syllabus and import from General Learning Notebook.
- `src/modules/web-development/` — Web Development syllabus, code editor, projects, and utilities.
- `src/modules/rubiks-cube/` — Rubik's Cube syllabus with an interactive 3×3 cube, algorithms, exercises, and solve timers.
- `src/styles.css` — shared visual styling and responsive layout.
- `templates/module/` — starting point for new discipline modules; see the [module development guide](docs/handbook/11-module-development.md).

Run `npm run build` to create a production build in `dist/`.

## GitHub Pages

The production build uses the base path `/Learnium-2/`, matching the intended `Learnium-2` repository. In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**. Then run **Deploy Learnium 2 to GitHub Pages** from the Actions tab. The workflow builds the application and publishes `dist/`. The project owner merges and deploys changes. If the Cloudflare Worker also changed, deploy the combined Worker before GitHub Pages; see [Updating the existing deployment](docs/handbook/13-google-drive-sync.md#updating-the-existing-deployment).

## Current scope

The homepage shows platform-wide module and challenge statistics. Overall learning progress is the average progress of all non-deleted challenges. Completed challenges count as 100%; active challenges use the progress reported by their module. Each discipline module displays its own specialised dashboard.

Chess, General, Web Development, and Rubik's Cube are available for creating challenges. Mathematics and Music are listed as under development.


Chess supports Challenges, nested Items, Puzzles, Lines, Diagrams, Games, and Notes. Training follows the mainline of each PGN; store alternate opening branches as separate Line entries. There is no chess engine evaluation in this version.

## Possible future improvements

- Add Mathematics and Music modules using the module template.
- Add a dedicated database store if future modules need many individual records.
- Load module workspaces on demand if the application grows.
- Add stricter checks for dependencies between Core and modules, and separate module-specific styles if needed.
