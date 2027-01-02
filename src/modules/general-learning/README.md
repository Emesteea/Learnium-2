# General learning module

This module brings General Learning Notebook into Learnium 2. It includes the Common Tools Item, Note, Lesson, and Reference, plus the Quiz & Practice Tools Quiz, Flashcards, and Exercise, with an edit mode options bar for tables, images, layout, colour, and fonts, a reading mode options bar for highlights, comments, copy, and save or discard, code blocks, multi-page Lessons whose contents show page numbers and, when heading numbering is on, heading numbers, embedded images, file previews, practice history, and Excel imports. Both groups come from Learnium Core, and General has no Specialised Tools.

The module uses Learnium 2 Core for challenges, navigation, storage, and backups. Its dashboard uses the shared Learnium dashboard renderer.

## Installation

General is included in Learnium 2 and registered in `src/modules/registry.js`. Create a challenge and select **General** to use it.

The shared syllabus, forms, Excel imports, and material viewer are in `src/core/syllabus/`. To develop changes, run `npm run dev` from the Learnium 2 folder and open a General challenge.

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
├── dashboard.js                Re-export of the shared dashboard
├── components/
│   └── ui.js                   Re-export of shared interface helpers
├── data/
│   ├── storage.js              Re-export of shared syllabus storage
│   └── legacy.js               General Learning Notebook backup conversion
├── features/
│   ├── workspace.js            Configuration of the shared syllabus
│   └── legacy-import.js        Import of previous backups
└── utils/
    └── index.js                Re-export of shared syllabus utilities
```
