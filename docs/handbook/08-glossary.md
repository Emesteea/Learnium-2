# Glossary

| Term | Definition |
| --- | --- |
| **Account / Learnium account** | The account created when a user signs in with Google. Stored in Cloudflare D1, it owns the user's profiles, optional Google Drive connection, Community activity, feedback, and administrative permissions. |
| **Activity** | An entry or view in which the learner reads, practises, or uses a specialised tool. |
| **Backup** | A downloadable or automatically saved JSON copy of one or more profiles. |
| **Book Philosophy** | The founding goal of making Learnium work like an interactive textbook, with explanation, examples, practice, and revision in one flow. See [Product overview](01-product-overview.md#the-book-philosophy). |
| **Challenge** | An individual learning programme within a profile, assigned to one discipline module. |
| **Change pack** | A Google Drive file containing a batch of changed records uploaded by synchronisation. |
| **Chess Notebook** | The standalone chess application on which Learnium 2 was built. Some internal database and backup identifiers retain its name for compatibility. |
| **Cloudflare D1** | The Cloudflare database that stores Learnium accounts, profiles, the last active profile, encrypted Google Drive authorisations, and Community data. |
| **Community** | The free section where learners discover, copy, and publish official and community challenges. |
| **Completion** | A mark indicating that a challenge or entry is finished. Practice results are stored separately. |
| **Conflict** | A situation in which two devices change the same record before receiving each other's changes. Learnium preserves both versions for review. |
| **Core / Platform / Container** | The shared part of Learnium that manages challenges, navigation, profiles, storage, backups, and synchronisation. |
| **Discipline module** | The code that provides the learning environment for a discipline, such as Chess or Web Development. |
| **Entry** | Any piece of content in a challenge, including Items, lessons, notes, and exercises. |
| **FEN** | Forsyth–Edwards Notation, a text format describing a chess position. |
| **General Learning Notebook** | The standalone general learning application whose backups can be imported into the General module. |
| **Google Drive connection** | An optional link between a Learnium account and one Google Drive, shared by all of the account's profiles. The Drive can belong to the Google account used for sign-in or to a different one. |
| **Guest** | A user who uses Learnium without signing in. Guest data is saved in the browser and automatically transferred to a Learnium account when the guest signs up or signs in. |
| **IndexedDB** | The browser database that stores Learnium's working data. |
| **Item** | An entry that groups other entries. Items can be nested to any depth. |
| **Local-first** | The design in which changes are saved on the user's device first and cloud synchronisation is optional. |
| **Module document** | A JSON value stored for one module and one challenge under `module:<moduleId>:<challengeId>`. |
| **Parent Path** | An Excel import column identifying the Item that should contain an imported entry, for example `Basics > First layer`. |
| **PGN** | Portable Game Notation, a text format for recording chess moves and games. |
| **Profile** | A separate learning space within an account, with its own challenges, content, history, and preferences. |
| **Profile bridge** | The Core mechanism that uses a hidden same-origin frame to operate on a profile other than the one currently open. |
| **Recovery snapshot** | A periodic copy of a profile's synchronised data saved in Google Drive for recovery. |
| **Registry** | `src/modules/registry.js`, the list of discipline modules included in the application. |
| **Restore** | Copying data from a backup into an existing profile, replacing its data, or into a new profile. The storage manager can also add exported challenges to existing data. |
| **Session** | A saved record of practice or training. In account management, a **sign-in session** is the record that keeps a browser signed in to a Learnium account. |
| **Common Tools** | Item, Note, Lesson, and Reference. These tools are shared by every discipline and implemented in Core. Reference is the display name of the stored Material type. A Note is one scrollable page. A Lesson can hold several pages inside one syllabus entry. The edit mode options bar writes a Note or Lesson. The reading mode options bar highlights, comments, finds, copies, and saves or discards reading changes after the entry is saved. On a Lesson, Previous and Next sit in the control bar. |
| **Shared syllabus** | The reusable syllabus implementation in `src/core/syllabus/`, used by Chess, General, Web Development, Rubik's Cube, and the module template. |
| **Quiz & Practice Tools** | Quiz, Flashcards, and Exercise. These tools are shared by every discipline and implemented in Core. |
| **Specialised Tools** | Tools that belong to one discipline, such as a Chess Puzzle or a Coding Workspace. |
| **Tools catalog** | The **Tools** page. It has three tabs: Common Tools, Quiz & Practice Tools, and Specialised Tools. Specialised Tools start as a list of modules; expanding a module shows that module's tools. Search, filters, sorting, and grid, list, and table views work like the Modules page. Each tool starts with its name and a short description, and expands to how it works and how to use it. On a wide screen, the side panel overview follows the open tab, the expanded module, and the expanded tool. Tools are added or imported inside a challenge. |
| **Soft deletion** | Marking a record with `deletedAt` so that it no longer appears in active lists. |
| **Syllabus** | The organised hierarchy of learning content within a challenge. |
| **Synchronisation** | Optional automatic exchange of learning data between devices through the user's Google Drive. Signed-in accounts also synchronise profile information through Cloudflare D1. |
| **Tombstone** | A record that something was deleted, allowing synchronisation to propagate the deletion. |
| **Worker** | The Cloudflare service that handles Google sign-in, Learnium accounts, Google Drive token renewal, and Community. The combined Worker is built from `workers/community/` and `workers/google-drive-auth/`. |
| **Workspace** | The code term for the group of profiles belonging to one account. In the Web Development module, **Coding Workspace** also names its code editor content type. |
