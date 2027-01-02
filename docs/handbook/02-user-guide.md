# User guide

## Getting started

Open [Learnium 2](https://emesteea.github.io/Learnium-2/) in a web browser. The welcome page offers two choices:

- **Continue with Google** creates a free Learnium account or signs you in to an existing one. Google shares your basic identity: your account identifier, name, email address, and profile picture.
- **Continue as guest** lets you use Learnium without an account. Guest data is saved only in this browser.

New accounts see setup steps for naming their first profile and connecting Google Drive. Choose **Finish later** to start learning and connect Drive at another time. To resume setup, open your account from the profile menu and choose **Complete account setup**.

To run the application locally, see [Development and deployment](06-development-and-deployment.md).

On a wide screen, the left rail contains the website logo and name, which return to the homepage, the main navigation, the profile menu, **Help & About**, and **Settings**. The main pages are **Dashboard**, **My challenges**, **Modules**, **Tools**, **Community**, and **Announcements**. On a smaller screen those controls move to a top bar, and on tablets and phones the six main pages move to a bar at the bottom of the screen. **Dashboard** is the first page in the navigation. Learnium opens there when the profile has at least one challenge; otherwise it opens **My challenges**. Reloading keeps whichever of the two you last chose in that browser tab, and leaving a challenge returns to **My challenges**. The owner can change the website name, tagline, and logo in **Admin → Settings**.

When you scroll down a long page, its main navigation and actions stay at the top. The main pages and most Admin Panel pages keep their own compact header there, and other pages show a slim bar until you scroll back up.

A typical learning flow is:

1. Create a challenge and choose a discipline.
2. Open the challenge and divide it into Items, such as units or topics.
3. Add or import lessons, notes, exercises, and other material.
4. Study and practise, marking content complete as you go.
5. Review your progress on the challenge dashboard and the **Dashboard** page.

## Create and manage challenges

Select **New Challenge** on the homepage. Choose a discipline and enter a challenge name. **Import challenge** beside it adds a challenge from an exported challenge file, a backup, or a module AI template. **General** is selected by default and appears first; the other disciplines follow in alphabetical order. You can also add a main objective, start date, target date, category, difficulty, and description. The discipline is fixed when the challenge is created.

Choose a category from the **Category** list, or select **＋ New category…** and type a name. To manage your categories, select the gear beside the category filter, or **Categories** when you have no challenges. You can add, rename, and delete categories there and see how many challenges use each one. Renaming a category updates its challenges. Deleting one keeps its challenges and makes them uncategorised. Categories from imported challenges join the list automatically. Each profile has its own categories, which are included in backups and synchronisation. Community publications use Community's own fixed categories.

The homepage separates challenges into **Active** and **Completed** tabs. Search for a challenge or filter by discipline, category, difficulty, target date, or Community origin. All of these controls are shown together. Challenges can be grouped by discipline, category, or difficulty. Existing challenges without a category appear under **Uncategorised**. You can sort challenges by title, modification date, completion date, or creation order. These controls stay at the top of the screen while you scroll. On phones, select **Filters** beside the search box to reach the filters, grouping, and sorting. In manual order with no grouping, drag the handle on a card to rearrange challenges.

Use the three view buttons beside the controls to show challenges as a **grid**, a **list**, or a **table**. The grid is the default and shows each challenge's discipline, title, and progress. Double-click a challenge to open it (tap once on a phone), or select its arrow to see its description, category, difficulty, dates, and activity. Community and syllabus pages have the same views, and each of these three areas remembers its own choice.

Use a challenge's actions menu, or right-click the challenge, to pin it, edit it, open its settings, duplicate it, export it, mark it complete or reopen it, or delete it. Pinned challenges show a **Pinned** mark and appear first in their list or group. The pin is saved with the challenge and synchronises with it. **Export challenge** downloads that challenge and its content in the same format as the storage manager, so you can restore it from **Settings → Backup & data**. **Duplicate challenge** creates an independent copy with the same contents, attachments, and settings. The copy starts incomplete and unpinned, without practice history or a link to the original's Community publication. Deleting a challenge removes it and its contents from active lists and retains past training history.

**Challenge settings** shows the challenge's practice sessions, practice time, and completed entries. There you can reset completion marks or clear practice history for that challenge while keeping its study content. **Settings → Progress records** provides the same reset actions for the whole current profile.

### Selecting and opening

On a computer, My challenges, the syllabus, Community, the Dashboard table, and Modules work like a file manager. On phones and touch screens, one tap opens an item.

| Action | Result |
| --- | --- |
| Click | Select the item and preview it in the side panel |
| **Open**, double-click, or **Enter** | Open it. Every item has a small **Open** button in every view |
| Right-click or **Shift+F10** | Show its options |
| **Up** / **Down** | Move the selection, passing through expanded contents. With nothing selected, Down selects the first item. Up above the first item or row clears the selection and shows the overview. Down past the end scrolls |
| **Home** / **End** | First or last item |
| **Right** / **Left** in a grid | Move sideways and continue on the next or previous row, stopping at the ends |
| **Right** in a list or table | Expand a collapsed container, then open it. Other items open at once. After opening a container this way, Right continues with its first item |
| **Left** in a list or table | The same steps as Esc |
| **Left** in an activity | Go back one level. Right does nothing. In Chess **Analyse** mode these keys step through moves, so use Esc |
| **F2** / **Delete** | Edit or delete the selection |
| **Esc** | One step per press: close a menu or dialog, cancel a cut, collapse the selected container or the one holding the selection, clear the selection, then go back one level. On Dashboard and My challenges, the last step closes an unlocked explorer |
| **?** | Show the keyboard shortcuts, also available in **Settings** |

On wide screens, a side panel appears in every view of My challenges, the syllabus, Community, Modules, and Tools. With nothing selected it summarises what is shown, following your filters. Select one item to preview it or several to see a summary. On Tools, the overview follows the open tab. Expand a module to summarise that module, and expand a tool to preview it. Collapse the tool or module to return to the overview of what is shown. The last button in the view switcher hides or shows the panel, and Learnium remembers that choice. When you go back to a list, Learnium keeps your selection and scroll position until the app reloads.

To act on one or several items, select **Select** and tick them, choose **Select** from an item's menu, or **Ctrl+click** an item (**⌘+click** on a Mac). Further Ctrl+clicks add or remove items. You can also use **Shift+click** or **Shift** with an arrow key for a range, and **Ctrl+A** for all. The bar at the bottom offers:

- **Challenges:** pin, unpin, change category, duplicate, mark complete, reopen, and delete.
- **Syllabus entries:** mark complete or incomplete, cut, copy, move, copy to another place, duplicate, and delete.
- **Community favourites:** remove from favourites.

In administration lists, right-clicking a row shows its actions and the arrow keys scroll the page.

### File explorer

The file explorer lists challenges with all their nested contents. Open it with the small book icon in the top-left corner beside the left rail, or the button below the logo on smaller screens, or press **Ctrl+Shift+E**. Both work on every page except the Admin Panel. Except on phones, the icon stays in the explorer's top-left corner while it is open, and selecting it again closes the explorer, even if you opened it with **Contents**. It shows every active challenge and has these controls:

- **Filter** and **Sort** change only the explorer, not the homepage. The sort order is remembered on the device; filters clear when Learnium reloads. Pinned challenges stay first.
- **Expand all** and **Collapse all** open or close every listed level.
- **Link** connects the explorer with the open challenge in both **This challenge** and **All challenges**. Selection, movement, expanding, and collapsing are shared in both directions. Moving to an entry outside the level on the page shows the level that contains it. In **All challenges**, the open challenge's tree is tinted and centred. While you are inside an activity, or on another challenge's rows, the arrow keys move only in the explorer. Turn the link off to use the two sides independently. The link starts on and the choice is remembered on the device.
- **Lock** keeps the explorer open on that device, even after Learnium is closed and reopened. It cannot be closed until it is unlocked. An unlocked explorer stays open between pages and starts closed the next time Learnium loads.

Inside a challenge, **Contents** or **Shift+E** shows only that challenge. Use **This challenge** and **All challenges** to switch. Press the same shortcut again to close an unlocked explorer. Shortcuts do nothing while you are typing.

One click opens a row. The arrow keys and Esc follow the rules for lists, and on the home page top-level challenges stay expanded so the next step closes the explorer. Right-clicking a row shows its options. You can also drag syllabus entries onto an Item or challenge in the explorer.

Opening another entry saves your changes, or asks first if practice is in progress. On a phone, the explorer slides over the page, closes after you open an entry, and has no lock.

### Jump shortcuts

| Shortcut | Action |
| --- | --- |
| **Ctrl+Left**, **Ctrl+Right** | Previous or next entry at the same level. At the top of a challenge, previous or next challenge. |
| **Ctrl+Shift+Left** | Up one level. From the top of a challenge, returns to the homepage with the full explorer open and that challenge highlighted. |
| **Ctrl+Shift+Right** | Down one level, to the entry you last opened there, or the first one. |

Hold the keys to keep moving, and release them to stop. Inside a challenge, these work whether the explorer is open or closed. On the homepage and the Modules, Tools, Community, and Announcements pages, they work only while the explorer is open: Ctrl+Left and Ctrl+Right move the highlight, and Ctrl+Shift+Right or Enter opens the highlighted challenge. Challenges follow the explorer's own filters and sort order. Movement stops at the first and last entry. The explorer scrolls to keep some space around the current row and to show the contents of an expanded container. The shortcuts do nothing while you are typing. On a Mac, use **Option** instead of Ctrl if macOS uses Ctrl to switch desktops.

## Build a syllabus

Open a challenge to see its syllabus. Select **Contents** to browse it in the [file explorer](#file-explorer). [Jump shortcuts](#jump-shortcuts) move between entries from the keyboard. Use **Items** to group content, and nest Items as deeply as you need. For example:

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

You can sort entries, and manual order lets you drag entries to rearrange them within the same level. To rearrange beside an Item, drop near its edge.

To move entries, choose **Move to…** from the right-click menu or the selection bar and pick any Item or challenge. You can also drag entries onto the middle of an Item. Contents, attachments, and practice history move with them. Common Tools and Quiz & Practice Tools can move between disciplines. Specialised Tools, and Items that contain them, can move only within the same discipline, and the dialog explains why other destinations are unavailable. **Duplicate** places a copy after the original, including its contents and attachments. The copy starts incomplete and without practice history. **Copy to…** puts such a copy, under the original name, in any Item or challenge that could accept a move.

You can also **Cut** (**Ctrl+X**) or **Copy** (**Ctrl+C**) entries and **Paste** (**Ctrl+V**) them in the level you are viewing. These commands are in the right-click menus and the selection bar, and a strip above the entries offers **Paste here**. Right-click an Item and choose **Paste inside** to paste into it. A copy can be pasted repeatedly. Cut entries look faded and stay in place until a paste succeeds, so cancelling with **Esc**, a refused paste, or reloading leaves them where they were. The path at the top shows the challenge, items, and entry you are in. Select any earlier step to go there, or **…** to see steps that did not fit. On a phone or beside a chessboard, select the path to see every step. When viewing content, previous and next controls move between neighbouring entries. Inside a Lesson with several pages, Next and Previous move between those pages. On a wide screen, the Lesson table of contents sits in the right side panel beside Mark as studied. On a phone, open Contents.

The syllabus starts as a list with nested entries joined by lines. **Expand all** and **Collapse all** open or close every Item. In grid view, an open Item shows its contents across the full row below its card. Items have a tinted background to distinguish them from the content they hold. On a wide screen, the side panel summarises your progress until you select an entry. Select the eye icon on an entry to preview it there or, where there is no panel, below the entry. On phones, open the preview to edit or delete an entry.

### Tool groups

Every challenge has **Add** and **Import** menus. They show Common Tools, then the discipline's Specialised Tools, then Quiz & Practice Tools. General shows only Common Tools and Quiz & Practice Tools.

**Common Tools** are the same in every discipline:

| Type | Use |
| --- | --- |
| **Item** | Groups other content into a section of the syllabus. |
| **Note** | One scrollable page for a quick reminder. A Note does not show Previous and Next. The edit mode options bar stays above the content for writing, including tables, images you can resize and place, paragraph and column settings, text colour, a few fonts, code blocks, find and replace, and copy. After you save, the reading mode options bar can highlight from a dropdown, comment, find, copy, and save or discard those reading changes. |
| **Lesson** | Formatted learning material. A lesson can hold several scrollable pages. Previous and Next sit only in the control bar at the bottom of the right panel, under a table of contents that scrolls on its own. Page titles in that table of contents show numbering. When heading numbering is on, the headings under those titles show their numbers too. Pages belong to that lesson and are not separate syllabus entries. Lessons also support the same writing tools as a Note, heading levels, heading numbering and page numbering (none, 1, 1.1, or A), and the reading mode options bar. Existing single-page lessons keep working. |
| **Reference** | One TXT, PDF, DOCX, XLSX, or XLS file, up to 25 MB. Learnium previews the file and lets you download the original. Existing Material entries remain available as References. |

**Specialised Tools** belong to the current discipline and are described under [Disciplines](#disciplines).

**Quiz & Practice Tools** are also the same in every discipline:

| Type | Use |
| --- | --- |
| **Quiz** | Multiple-choice, true/false, and typed-answer questions, with immediate feedback and optional explanations. |
| **Flashcards** | A deck of cards to review, rating each card Again, Hard, or Got it. |
| **Exercise** | A task with instructions, an optional reference answer, and criteria for assessing your own work. |

Open **Tools** in the main navigation to see the current tool types. The page has three tabs, in this order: Common Tools, Quiz & Practice Tools, and Specialised Tools. Open one tab to see that group without scrolling past the others. Specialised Tools start as a list of modules. Expand a module to see that module's specialised tools. This catalog order is separate from the Add and Import menus, which still show Common Tools, then Specialised Tools, then Quiz & Practice Tools. Search by tool name or description, filter to tools added inside a challenge or Import only, sort by name, and choose a grid, list, or table. A search or filter can open the matching group and, when one module holds the results, that module, so you can reach one tool without scrolling past the others. Each tool starts collapsed, with its name and a short description. Expand a tool to see how it works and how to use it, using the Modules guide text and the matching instructions already in this guide, plus a note that the tool is added or imported inside a challenge and a link to the Modules guide. On a wide screen, the side panel overview names the open tab and counts the modules and tools shown. Expand a module or a tool to update that overview, and collapse it to return. General has no specialised tools. Web Development includes **Code files**, which is available from Import only.

## Disciplines

Open **Modules** in the main navigation to read about each available module and how to use it. Search by name, description, or tool, sort by name or number of Specialised Tools, and choose a grid, list, or table.

### Build a challenge with an AI assistant

1. Open a module on the **Modules** page. Keep the **Standard** template, pick another ready-made one, or choose **Customise manually…** to set purpose, approach, depth, size, practice, and tone in order and then choose **Generate**. Options that conflict with earlier choices are unavailable. **Outline only** asks for the course structure alone. **Details** adds your topic, level, goal, and language. Copy or download the template.
2. Give the template to an AI assistant of your choice. It is asked to research reliable sources. It is also asked to arrange the material like a textbook, following each idea with its own examples and practice. In **Guided** mode it proposes an outline and waits for your approval; in **Quick** mode it replies with the JSON at once.
3. Paste the assistant's response into **Import a challenge**, which sits directly under the AI template, or upload it as a file. Use **Clear** to empty the paste area.
4. Choose **Preview challenge**. The creation form opens with the details filled in, so you can adjust them before choosing **Create challenge**. The challenge is added to the current profile. Pasting a module's own AI template also previews its example challenge.
5. Open the challenge and follow its **Next steps** entry to add any images or Reference files yourself.

Learnium does not contact an AI service. It checks the structure of the file and reports which entry has a problem. **Copy fix request for AI** gives you a message to send back to the assistant. Review the content for accuracy yourself.

### Build a challenge topic by topic

On the main page of a challenge, choose **Import → Import item**. The dialog holds a single-topic template for that module, with the same choices as the full template and the challenge's details filled in. The assistant returns one main Item containing everything for the topic. Paste the response or choose a file, preview it, and pick where in the current challenge to put it.

### Export an Item

Right-click any Item, in the syllabus or the explorer, and choose **Export item**. The file keeps the Item's contents, Reference files, and Chess annotations, and leaves out progress and practice history. Import it with **Import item**; each import creates a new copy. Items containing only shared tools can go into any discipline, while specialised tools need the same discipline.

### Chess

Chess uses the same Common Tools and Quiz & Practice Tools as the other disciplines, and adds Puzzles, Lines, Diagrams, and Games. Existing Chess notes remain available. Shared tools use the shared Excel templates. Puzzle, Line, Diagram, and Game imports continue to use the Chess workbook.

- **Puzzles** store a starting position and a solution.
- **Lines** store opening or other move sequences for practice.
- **Games** store recorded games to study.
- **Diagrams** show a position for viewing and analysis.
- **Notes** support formatted text, images, tables, and code blocks on the edit mode options bar. After you save, the reading mode options bar can highlight, comment, find, copy, and save or discard those reading changes.

Positions use FEN, and move sequences use PGN, the standard text formats for chess. In **Solve** or **Train** mode, play the saved moves and receive hints or reveal a move when needed. Training follows the main line of the PGN, so save alternative branches as separate Lines. In **Analyse** mode, explore legal moves, add comments, and mark the board with arrows and circles. Chess does not include an engine that evaluates positions.

Learnium 2 can restore backups from the earlier Chess Notebook application through **Backup & data**.

### General

General is suitable for any subject and uses Common Tools and Quiz & Practice Tools. To transfer content from the earlier General Learning Notebook, open a General challenge and choose **Import from General Learning Notebook**. You can add the transferred challenges as new challenges or add one challenge's content to the current challenge. Existing challenges are kept. Importing the same file again creates additional copies.

### Web Development

Web Development adds:

- **Coding Workspace:** edit HTML, CSS, and JavaScript files, preview the result, view console output, and save checkpoints. Workspaces save automatically.
- **Project:** track tasks, milestones, links, and documentation for work in Learnium or on your own computer.
- **Developer Utility:** work with JSON, URL encoding, Base64, and timestamps.

You can import code files directly. See the [Web Development guide](../../src/modules/web-development/README.md) for details.

### Rubik's Cube

Rubik's Cube currently supports the 3×3 cube and adds:

- **Interactive Cube:** turn, scramble, undo, and play back moves.
- **Algorithm:** save a preferred algorithm and alternatives, watch a demonstration, and record familiarity.
- **Cube Exercise:** perform moves or answer a recognition question.
- **Solve Timer:** time solves and review history and averages.

See the [Rubik's Cube guide](../../src/modules/rubiks-cube/README.md) for import formats.

## Community

Use **Community** in the main navigation to browse free official and community challenges. Search and filter by discipline, level, category, language, or source. On phones, select **Filters** to reach these filters and sorting. Open a challenge to preview its syllabus and read comments.

- **Add to my challenges** creates an independent copy in the chosen profile. The learner keeps this copy if the creator removes the original. A newer published version can be added as a separate copy.
- Sign in with Google to favourite, like, comment, or report. These actions use your Learnium account and work without connecting Google Drive. Favourites are private to your Learnium account.
- **Publish a challenge**, or **Publish to Community** in a challenge's actions menu, opens a three-step dialog: details, content selection, and preview. Notes are excluded by default. **Select all** includes everything, notes too. Publishing requires a connected Google Drive to store the published challenge.
- **My published** lets the creator publish updates, edit details, unpublish, republish, or delete a publication.
- Publications and comments use the active profile's name. Select **Use an anonymous name** to show a generated learner name for that item.
- The **Notifications** bell near your profile tells you about comments, likes, replies, answers, moderation decisions, account changes, and feedback replies. Select an item to open it, or use **Mark all as read**.
- Owners, administrators, developers, and moderators open their panel from the profile menu. All team controls are inside that panel, and a dot on the profile button signals new work. See [Community](14-community.md) for setup and roles.

## Track progress

Each challenge has a dashboard showing progress and practice activity relevant to its discipline. It starts folded into a **Challenge progress** bar that shows the completion percentage. Select the bar to open or close the full overview.

The **Dashboard** page covers the current profile:

- **Overview:** overall progress, active and completed challenges, entries completed, practice sessions, and practice time in total and over the last 7 and 30 days.
- **Practice activity:** a daily chart for the last 14 days, active days in the last 30, and your current and longest streaks. A streak continues until the end of the day after your last practice.
- **Recent sessions:** your five latest sessions. Select one to open it.
- **Needs attention:** active challenges past their target date, due within 14 days, or without activity for 14 days or more.
- **Challenges:** a table of progress, entries, sessions, practice time, last activity, and target date. Double-click a row to open that challenge. On smaller screens the rows become cards.

Charts and streaks count practice sessions only. Reading or completing an entry without a practice session does not add to them.

The dashboard includes only the disciplines in which you have at least one challenge, active or completed. With one discipline, the overview takes that discipline's name and colour. With several, **By module** shows each discipline's challenges, entries, practice time, and last use, with progress as a circle, or as a bar on phones. With seven or more, it shows the six used most recently, and **Show all** displays the rest. A profile without challenges shows no statistics.

### Challenge tiles

Each discipline has its own colour: blue for General, gold for Chess, orange for Web Development, and rose pink for Rubik's Cube. The tile also shows where a challenge came from:

- **Your own challenges** have a coloured left edge and a light tint.
- **Community challenges** have a full border in the discipline's colour and a **Community** label.
- **Official challenges** are purple with an **Official** badge.
- **Completed challenges** are green, whatever their discipline or source.

Overall progress is the average of all challenges, with each challenge carrying equal weight. A challenge that you mark complete counts as 100%. Otherwise, its progress comes from its module.

## Profiles

Learnium starts with one profile named **My profile**. Open the profile menu in the navigation rail or top bar and choose **Create new profile** to add another. You can have up to three profiles in total, including the default one.

Each profile has separate challenges, content, progress, and preferences. Profile names must be unique within the account, ignoring capitalisation, and can contain up to 40 characters.

Select a profile from the same menu to switch to it. Learnium saves pending changes and reopens on that profile's homepage. Choose **Manage profiles** to rename or delete profiles. Deleting a profile deletes its learning data, and the deletion reaches other devices signed in to your account. The deletion dialog offers to download a backup first. At least one profile must remain.

When you are signed in, Learnium saves your profile list and last selected profile in Cloudflare, even if Google Drive is disconnected. Signing in on another device opens the profile you last selected.

Profiles organise learning data; they have no passwords. Anyone using the same browser can open the profiles of the account or guest session currently open.

## Learnium account and synchronisation

As a guest, choose **Sign in with Google** from the profile menu or **Settings → Google account**, then **Continue with Google**. Your guest data is automatically added to your Learnium account, whether you are creating an account or signing in to an existing one. A new account keeps your guest profiles. When you sign in to an existing account, data from one guest profile is added to that account's active profile. Several guest profiles are added as separate profiles if there is room within the profile limit. See [Transferring guest data](04-data-and-synchronisation.md#transferring-guest-data) for details.

Your Learnium account manages all of its profiles and your Community activity. Connecting Google Drive is a separate, optional step. Open **Settings → Google Drive** and choose **Use the same Google account** or **Choose another Google account**, then approve access to Learnium's app data.

All profiles in your Learnium account share one Google Drive. A Google Drive account can be linked to only one Learnium account. The first synchronisation combines existing local data with the data already in that Google Drive, so download a backup before connecting if you want a separate copy.

Sign in to the same Learnium account on another device to access your profiles. Learnium saves the Drive authorisation in encrypted form in Cloudflare, so the other device connects to the same Drive automatically.

Learnium stores synchronised data in a hidden application folder in Google Drive. It cannot access your other Drive files.

Synchronisation runs automatically when the app opens, after changes, when the browser reconnects, when you return to the app, and periodically while the app is visible. Use **Settings → Google Drive** to check its status, synchronise manually, or review conflicts. If two devices change the same record before synchronising, Learnium keeps both versions so you can choose which to retain.

### When Google Drive is not connected

A full-width warning banner below the top navigation bar appears when Google Drive is not connected. Your changes are still saved in the browser. Select **Connect now** to open the connection options. Guests see **Sign in to connect**, and a previously connected account sees **Reconnect**.

To pause synchronisation, open **Settings → Google Drive** and select **Disconnect**. This pauses synchronisation on all devices for your account while keeping you signed in and keeping your data. You can reconnect the same Google Drive later.

### Signing out

Choose **Sign out** from the profile menu or the account dialog. Learnium tries to synchronise your changes and warns you if some data has not reached Google Drive. You can download a backup from the same dialog.

Signing out hides your account's profiles and learning data in this browser and returns to the welcome page. Sign in again to open them. Your other devices remain signed in, and your Google Drive connection remains saved for the account. To use a different Learnium account, sign out and sign in with the other Google account; that account opens its own separate set of profiles.

If you used Learnium before sign-in and Google Drive were separated, Learnium updates your existing connection automatically when this browser still has it saved. Otherwise, sign in with the Google account you used before. Your existing profiles, learning data, and Community activity are preserved.

### Exiting guest mode

Guests can choose **Exit guest mode** from the profile menu. The dialog warns that guest data is not backed up and offers **Sign in with Google** or **Download a backup**. Confirming erases all guest data in this browser and returns to the welcome page.

### Resetting or deleting a profile or account

**Settings → Reset or delete** contains actions that permanently erase learning content. Each action explains what it removes, offers a backup download, and requires you to type **RESET** or **DELETE**.

- **Reset current profile** erases the content, progress, and settings of the current profile and keeps its name.
- **Delete current profile** permanently removes the current profile and its content. If it is the only profile, a new blank profile replaces it.
- **Reset account** erases every profile and its content and leaves one blank profile. Your account, Google Drive connection, and Community activity remain.
- **Delete account** permanently removes your Learnium account, all profiles and their content, your Community activity, your feedback, and every sign-in session, then returns to the welcome page. The Learnium owner account cannot be deleted.

Resetting or deleting a profile and resetting an account keep your Community publications and comments. When Google Drive is connected, the matching Learnium files in Drive are removed too. Your other devices apply the change the next time they connect. Guests see only the two profile actions.

### Freeing up Google Drive storage

Learnium shows a warning banner when your Google Drive storage is at least 85% full, and another warning when it is full. This storage is shared with Gmail and Google Photos. Select **Manage storage** or **Free up space** in the banner. You can also open **Manage storage** from **Settings → Google Drive**, or **Settings → Backup & data → Export, delete, or restore selected challenges**.

1. Select the challenges you want to archive. The list shows challenges from all your profiles, with the largest first.
2. Select **Export selected** and check that the downloaded file is saved.
3. Select **Delete selected permanently** and confirm. This removes the challenges, their content, attachments, and practice history from this device and your other synchronised devices.

To bring exported challenges back, open the same storage manager and choose the file under **Restore exported challenges**. Learnium adds them to your existing data. If a challenge already exists with different content, the imported version is saved as a copy.

**Clean synchronisation history** keeps your current learning data and replaces older synchronisation history and recovery snapshots with one current recovery snapshot for each profile. If deleted profiles still occupy space in Google Drive, the storage manager also lets you remove their files. Published Community versions remain available until you remove them under **Community → My published**.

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

Signed-in users can choose **Feedback** from the profile menu or **Send feedback** in Settings, with or without a Google Drive connection. Write a suggestion, problem, or question and send it directly to Learnium. Use your profile name or an anonymous name. Read replies under **My feedback**. Your learning data is not included.

Learnium collects general usage statistics. Turn off **Settings → Usage statistics → Share usage statistics** to stop sending them from this browser. The owner can clear the collected usage statistics from **Admin → Settings**.
