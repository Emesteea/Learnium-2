# Glossary

| Term | Definition |
| --- | --- |
| **Account** | The owner of a group of profiles. An account can be connected to Google, and the user can also use Learnium locally without signing in. |
| **Activity** | An entry or view in which the learner reads, practises, or uses a specialised tool. |
| **Backup** | A downloadable or automatically saved JSON copy of one or more profiles. |
| **Challenge** | An individual learning programme within a profile, assigned to one discipline module. |
| **Change pack** | A Google Drive file containing a batch of changed records uploaded by synchronisation. |
| **Chess Notebook** | The standalone chess application on which Learnium 2 was built. Some internal database and backup identifiers retain its name for compatibility. |
| **Community** | The free section where learners discover, copy, and publish official and community challenges. |
| **Completion** | A mark indicating that a challenge or entry is finished. Practice results are stored separately. |
| **Conflict** | A situation in which two devices change the same record before receiving each other's changes. Learnium preserves both versions for review. |
| **Core / Platform / Container** | The shared part of Learnium that manages challenges, navigation, profiles, storage, backups, and synchronisation. |
| **Discipline module** | The code that provides the learning environment for a discipline, such as Chess or Web Development. |
| **Entry** | Any piece of content in a challenge, including Items, lessons, notes, and exercises. |
| **FEN** | Forsyth–Edwards Notation, a text format describing a chess position. |
| **General Learning Notebook** | The standalone general learning application whose backups can be imported into the General module. |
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
| **Restore** | Copying data from a backup into an existing profile, replacing its data, or into a new profile. |
| **Session** | A saved record of practice or training. |
| **Shared syllabus** | The reusable syllabus implementation in `src/core/syllabus/`, used by General, Web Development, Rubik's Cube, and the module template. |
| **Soft deletion** | Marking a record with `deletedAt` so that it no longer appears in active lists. |
| **Specialised tool** | A content type added by a discipline, such as a Coding Workspace or an Interactive Cube. |
| **Syllabus** | The organised hierarchy of learning content within a challenge. |
| **Synchronisation** | Optional automatic exchange of changes between devices through the user's Google Drive. |
| **Tombstone** | A record that something was deleted, allowing synchronisation to propagate the deletion. |
| **Worker** | The Cloudflare service `workers/google-drive-auth/worker.js`, which handles Google authorisation and token renewal. |
| **Workspace** | The code term for the group of profiles belonging to one account. In the Web Development module, **Coding Workspace** also names its code editor content type. |
