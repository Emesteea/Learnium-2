# User guide

## Getting started

Open [Learnium 2](https://emesteea.github.io/Learnium-2/) in a web browser. You can start learning immediately without signing in. To run the application locally, see [Development and deployment](06-development-and-deployment.md).

The top bar contains the **Learnium 2** logo, which returns to the homepage, the profile menu, **Help & About**, and **Settings**.

A typical learning flow is:

1. Create a challenge and choose a discipline.
2. Open the challenge and divide it into Items, such as units or topics.
3. Add or import lessons, notes, exercises, and other material.
4. Study and practise, marking content complete as you go.
5. Review your progress on the challenge dashboard and the homepage.

## Create and manage challenges

Select **New Challenge** on the homepage. Choose a discipline and enter a challenge name. You can also add a main objective, start date, target date, and description. The discipline is fixed when the challenge is created.

The homepage separates challenges into **Active** and **Completed** tabs. You can sort challenges by title, modification date, completion date, or creation order. In manual order, drag the handle on a card to rearrange challenges.

Use a challenge's actions menu to edit it, open its settings, mark it complete or reopen it, or delete it. Deleting a challenge removes it and its contents from active lists and retains past training history.

**Challenge settings** shows the challenge's practice sessions, practice time, and completed entries. There you can reset completion marks or clear practice history for that challenge while keeping its study content. **Settings → Progress records** provides the same reset actions for the whole current profile.

## Build a syllabus

Open a challenge to see its syllabus. Use **Items** to group content, and nest Items as deeply as you need. For example:

```text
Learning web development
├── HTML
│   ├── Lesson: Page structure
│   ├── Coding Workspace: My first page
│   └── Quiz: HTML basics
└── CSS
    ├── Lesson: Selectors and layout
    └── Flashcards: CSS properties
```

At the top level of a challenge and inside every Item, use:

- **Add** to create content. You can create several Items at once by entering one title per line.
- **Import** to add many entries from an Excel workbook. Download the template for the content type, fill it in, upload it, and review the preview before saving.

In General, Web Development, and Rubik's Cube, leave **Parent Path** empty in an import to place content in the level where you started the import. To place it elsewhere, enter a path from the challenge root, such as `Basics > First layer`. Chess uses a workbook with separate sheets for its content types.

You can sort entries, and manual order lets you drag entries to rearrange them within the same level. Breadcrumbs take you back to higher levels. When viewing content, previous and next controls move between neighbouring entries.

### Common content

General, Web Development, and Rubik's Cube share these content types:

| Type | Use |
| --- | --- |
| **Item** | Groups other content into a section of the syllabus. |
| **Lesson** | Formatted learning material, with optional embedded images. |
| **Note** | Formatted personal notes, with optional embedded images. |
| **Quiz** | Multiple-choice, true/false, and typed-answer questions, with immediate feedback and optional explanations. |
| **Flashcards** | A deck of cards to review, rating each card Again, Hard, or Got it. |
| **Exercise** | A task with instructions, an optional reference answer, and criteria for assessing your own work. |
| **Material** | One TXT, PDF, DOCX, XLSX, or XLS file, up to 25 MB. Learnium previews the file and lets you download the original. |

## Disciplines

### Chess

Chess has its own syllabus with Items, Puzzles, Lines, Diagrams, and Games, as well as Notes.

- **Puzzles** store a starting position and a solution.
- **Lines** store opening or other move sequences for practice.
- **Games** store recorded games to study.
- **Diagrams** show a position for viewing and analysis.
- **Notes** support formatted text and images.

Positions use FEN, and move sequences use PGN, the standard text formats for chess. In **Solve** or **Train** mode, play the saved moves and receive hints or reveal a move when needed. Training follows the main line of the PGN, so save alternative branches as separate Lines. In **Analyse** mode, explore legal moves, add comments, and mark the board with arrows and circles. Chess does not include an engine that evaluates positions.

Learnium 2 can restore backups from the earlier Chess Notebook application through **Backup & data**.

### General

General is suitable for any subject and uses the common content types. To transfer content from the earlier General Learning Notebook, open a General challenge and choose **Import from General Learning Notebook**. You can add the transferred challenges as new challenges or add one challenge's content to the current challenge. Existing challenges are kept. Importing the same file again creates additional copies.

### Web Development

Web Development adds:

- **Coding Workspace:** edit HTML, CSS, and JavaScript files, preview the result, view console output, and save checkpoints. Workspaces save automatically.
- **Project:** track tasks, milestones, links, and documentation for work in Learnium or on your own computer.
- **Developer Utility:** work with JSON, URL encoding, Base64, and timestamps.

Lessons and notes can include code examples that open in a Coding Workspace. Exercises can check code automatically. You can import code files directly, and an empty challenge offers starter lessons. See the [Web Development guide](../../src/modules/web-development/README.md) for details.

### Rubik's Cube

Rubik's Cube currently supports the 3×3 cube and adds:

- **Interactive Cube:** turn, scramble, undo, and play back moves.
- **Algorithm:** save a preferred algorithm and alternatives, watch a demonstration, and record familiarity.
- **Cube Exercise:** perform moves or answer a recognition question.
- **Solve Timer:** time solves and review history and averages.

An empty challenge offers an optional beginner syllabus. See the [Rubik's Cube guide](../../src/modules/rubiks-cube/README.md) for import formats.

## Community

Use **Community** in the top bar to browse free official and community challenges. Search and filter by discipline, level, category, language, or source. Open a challenge to preview its syllabus and read comments.

- **Add to my challenges** creates an independent copy in the chosen profile. The learner keeps this copy if the creator removes the original. A newer published version can be added as a separate copy.
- Sign in with Google to favourite, like, comment, or report. Favourites are private to the Google account.
- **Publish a challenge**, or **Publish to Community** in a challenge's actions menu, opens a three-step dialog: details, content selection, and preview. Notes are excluded by default.
- **My published** lets the creator publish updates, edit details, unpublish, republish, or delete a publication.
- Publications and comments use the active profile's name. Select **Use an anonymous name** to show a generated learner name for that item.
- Owners, developers, and moderators can open their panel from the profile menu, the Google account dialog, or Community. See [Community](../community.md) for setup and roles.

## Track progress

Each challenge has a dashboard showing progress and practice activity relevant to its discipline. The homepage shows overall progress across the current profile and progress for each discipline.

Overall progress is the average of all challenges, with each challenge carrying equal weight. A challenge that you mark complete counts as 100%. Otherwise, its progress comes from its module.

## Profiles

Learnium starts with one profile named **My profile**. Open the profile menu in the top bar and choose **Create new profile** to add another. You can have up to three profiles in total, including the default one.

Each profile has separate challenges, content, progress, and preferences. Profile names must be unique within the account, ignoring capitalisation, and can contain up to 40 characters.

Select a profile from the same menu to switch to it. Learnium saves pending changes and reopens on that profile's homepage. Choose **Manage profiles** to rename or delete profiles. Deleting a profile deletes its learning data, and the deletion reaches other devices if synchronisation is enabled. The deletion dialog offers to download a backup first. At least one profile must remain.

Profiles organise learning data; they have no passwords. Anyone who can use the same browser can open its local profiles.

## Google account and synchronisation

Choose **Sign in with Google** from the profile menu or **Settings → Google account**, then **Continue with Google**. Signing in also connects Google Drive. The first time you sign in, your existing local profiles become associated with that account.

One Google account manages all of its profiles. Sign in with the same Google account on another device to access them. The first synchronisation combines existing local data with the data already in that account's Google Drive, so download a backup before connecting if you want a separate copy.

Learnium stores synchronised data in a hidden application folder in Google Drive. It cannot access your other Drive files.

Synchronisation runs automatically when the app opens, after changes, when the browser reconnects, when you return to the app, and periodically while the app is visible. Use **Settings → Google Drive** to check its status, synchronise manually, or review conflicts. If two devices change the same record before synchronising, Learnium keeps both versions so you can choose which to retain.

Signing out stops synchronisation on that device. Your data remains in the browser and in Google Drive. To use a different Google account, sign out and sign in with the other account; that account opens its own separate set of profiles.

## Back up and restore

Your working data belongs to the current browser and website address. Clearing the browser's site data removes it, and another browser or device starts with separate data. Download backups regularly or connect Google Drive.

### Download a backup

Open **Settings → Backup & data → Download full backup**. If you have one profile, the file downloads immediately. If you have several, select the profiles to include; the current profile is selected initially.

The downloaded file is named like `learnium-2-backup-20261227.json`. It contains your learning data without encryption, so store it somewhere safe.

### Restore a backup

Open **Settings → Backup & data → Restore from backup** and choose a Learnium 2 or Chess Notebook backup.

- If both your account and the backup contain only one profile, confirm to replace the current profile's data.
- Otherwise, choose **Restore one profile** or **Restore all profiles**, and select a destination for each. A destination can be an existing profile or a new profile with its own name, if the profile limit allows it.

Restoring into an existing profile **replaces** that profile's data. Learnium validates the backup and downloads a copy of the existing data before replacing it. Restoring as a new profile creates an independent copy. Profiles that you do not select remain unchanged.

You can reuse the same backup file. For example, restore a saved profile into one profile, then restore the same file again as a new profile. If Google Drive is connected, restored data synchronises to your other devices.

### Automatic folder backups

In browsers that support folder access, choose **Choose backup folder** in **Backup & data**. Learnium writes a backup after changes and keeps the five newest automatic copies. With several profiles, automatic backups include all profiles in the account. The folder permission stays on that browser and device.

Google Drive also keeps recent recovery snapshots. Download one from **Settings → Google Drive**, then restore it through **Backup & data**.

## Appearance, help, and feedback

**Settings → Appearance** offers Light, Dark, and Use device setting. The theme is saved with the current profile.

**Help & About** opens the public help page. The homepage footer also links to the **Privacy Policy** and **Terms of Service**.

Signed-in users can choose **Feedback** from the profile menu or **Send feedback** in Settings. Write a suggestion, problem, or question and send it directly to Learnium. Use your profile name or an anonymous name. Read replies under **My feedback**. Your learning data is not included.

Learnium collects general usage statistics. Turn off **Settings → Usage statistics → Share usage statistics** to stop sending them from this browser.
