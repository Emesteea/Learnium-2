# General learning module

This module brings General Learning Notebook into Learnium 2. It includes nested syllabus Items, Lessons, Notes, Quizzes, Flashcards, Exercises, and Materials, with rich-text editing, embedded images, file previews, practice history, and Excel imports.

The module uses Learnium 2 Core for challenges, navigation, storage, and backups. Its dashboard uses the shared Learnium dashboard renderer.

## Preview before installing

From your Learnium 2 folder, run the Module Previewer and select this `general-learning` folder:

```sh
npm run preview:module -- "/full/path/to/general-learning"
```

On Windows, you can also double-click `START_MODULE_PREVIEWER.bat` and choose this folder.

## Install manually

1. Copy this entire folder to `Learnium-2/src/modules/general-learning/`.
2. Edit `Learnium-2/src/modules/registry.js`:

   ```js
   import chess from './chess/index.js';
   import general from './general-learning/index.js';

   export default [chess, general];
   ```

3. Run `npm run build`, or start Learnium 2 with `npm run dev`.
4. Create a challenge and select **General**.

No changes to Learnium Core and no additional dependencies are required. The module uses `xlsx`, which Learnium 2 already includes.

## Transfer existing General Learning Notebook data

1. In the original General Learning Notebook, open Settings and download a full backup.
2. In Learnium 2, create or open a **General** challenge.
3. Click **Import from General Learning Notebook** and select the downloaded JSON backup.
4. Select the challenges to transfer. You can add them as new challenges or add one challenge's content to the current challenge.

Importing keeps your existing Learnium 2 challenges, including Chess challenges. Importing the same backup again creates additional copies.

## Data and backups

Entries, practice sessions, and import records are stored in Learnium Core's existing database stores. Attachments are stored as JSON-compatible records in Core settings, and sorting preferences use the module's per-challenge document. Learnium 2's **Settings → Backup & data** backs up and restores all of this data.

## Files

```text
general-learning/
├── index.js                    Module registration and homepage progress
├── dashboard.js                Shared dashboard data and progress
├── styles.css                  Styles scoped to General learning
├── components/
│   ├── forms.js                Content editors
│   └── ui.js                   Shared dialogs and notifications
├── data/
│   ├── storage.js              Learnium Core storage and restore validation
│   └── legacy.js               General Learning Notebook backup conversion
├── features/
│   ├── workspace.js            Syllabus, reading, and practice
│   ├── importer.js             Excel templates and workbook reading
│   ├── material-viewer.js      Word document preview
│   └── legacy-import.js        Import of previous backups
└── utils/
    └── index.js                Content types and shared utilities
```
