# Development history

This document records how Learnium evolved, including the changes made, the decisions and reasons behind them, the alternatives considered, and the techniques used. It was reconstructed from the handbook, Git history, and pull requests in Learnium 2 and its predecessor applications.

Dates are in UTC. Some early commits were recorded in another time zone, so their local dates may differ by one day. For changes merged through a pull request, the entry uses the merge date unless it says otherwise. Where the available records do not explain a decision or list alternatives, the entry describes only the recorded change.

[History and future](07-history-and-future.md) summarises the main stages and lists earlier ideas that no longer apply. This page is the detailed chronological record.

## Adding an entry

Append a dated entry to the end of this document in the same change as every update, following the [handbook maintenance rules](README.md#keeping-the-handbook-current). Use the heading format `## YYYY-MM-DD — Short title`. Describe the changes and include decisions, reasons, alternatives considered, and techniques when they are known. Link related pull requests and commits. If a related pull request is opened after the entry is written, record its link in a subsequent entry.

## Early planning

The project began with a personal goal of spending a year improving at chess through a structured curriculum and regular practice, keeping learning materials, exercises, and progress together. The date of this initial idea is not recorded.

Early **Personal Learning Platform** blueprints expanded the idea to several subjects and multiple profiles. They proposed a universal core with exercise catalogues, schedules, and reusable learning templates. The chess blueprint names four earlier documents: `Personal_Learning_Platform_Full_Project_Blueprint_v1.docx`, `Personal_Learning_Platform_Blueprint_v1_1.docx`, `Personal_Learning_Platform_Blueprint_v1_3.docx`, and `Personal_Learning_Platform_Blueprint_v2_0_Draft.docx`. Their dates are not recorded in this repository.

## 2026-12-18 — Chess training blueprint

- **Changes:** The Personal Chess Training App blueprint, version 1.1, was prepared on 18 December 2026 and amended on 19 December 2026. It defined a single-user, chess-only application in which the learner organises challenges into nested Items and adds Puzzles, Lines, Diagrams, Games, and Notes.
- **Decisions and reasons:** The learner controls the curriculum and completion. Training results are separate records and do not imply mastery. The blueprint treated the broader multi-subject and multi-profile plans as reference material, retaining useful ideas about recoverable storage, data integrity, and training history.
- **Alternatives and scope:** The first release excluded general-purpose learning, multiple profiles, collaboration, online accounts, cloud synchronisation, chess-engine evaluation, fixed curricula, AI-generated lessons, and native desktop or mobile packaging.
- **Techniques:** The plan specified browser-based IndexedDB storage, versioned JSON backups with validation and a safety export before restoring, Excel imports with previews, and an existing library for chess rules and FEN/PGN notation.
- **References:** [Chess training blueprint](../../Chess_Training_App_Blueprint_v1_1.md).

## 2026-12-21 — Chess Notebook

- **Changes:** Chess Notebook MVP v1.0 implemented the standalone chess application. GitHub Pages deployment was configured on the same day. Later changes fixed note images and dialog dismissal and improved the note viewer and navigation.
- **Decisions and techniques:** The application used Vite, vanilla JavaScript, and local IndexedDB. It included manual backups, automatic folder backups, Excel imports, a chessboard, training, and analysis. Training followed the main line of each PGN, with alternative branches stored as separate Lines. The first version had no chess engine or cloud synchronisation.
- **References:** [`6c997e8`](https://github.com/Emesteea/Chess-Notebook/commit/6c997e822faedf4f29cd9d840bfa6312f0c5a828), [`d81e087`](https://github.com/Emesteea/Chess-Notebook/commit/d81e087f9593cafcc80f014ce891dd3784617b16), [`3c39a59`](https://github.com/Emesteea/Chess-Notebook/commit/3c39a59230396a2d231ef9e3e1af14df259aacc4), [`44f4e56`](https://github.com/Emesteea/Chess-Notebook/commit/44f4e56bb0e4a96d88a101bda4b1e53c5132e42b). No pull requests are recorded for these changes.

## 2026-12-21 — General Learning Notebook

- **Changes:** A separate General Learning Notebook provided nested Items, Lessons, Notes, Quizzes, Flashcards, Exercises, and Materials, with Excel imports and backups. GitHub Pages deployment was configured, and the note and lesson viewer layout was improved on the same day.
- **Decisions and techniques:** It used the Chess Notebook interface and behaviour as a reference but remained independent, with its own `general-learning-notebook-local` database. It was single-user and did not include profiles or Chess integration.
- **References:** [`8ce8f9b`](https://github.com/Emesteea/General-Learning-Notebook/commit/8ce8f9b575de78e87024ff8b436bae41e8d18e7e), [`9f8c560`](https://github.com/Emesteea/General-Learning-Notebook/commit/9f8c5609eddf5dbbff8f9bebc4d35f4f1c050672), [`eaef88d`](https://github.com/Emesteea/General-Learning-Notebook/commit/eaef88d4f73a2b5f16fa523ef45ba8d71cc295fe). No pull requests are recorded for these changes.

## 2026-12-25 — First Learnium container and challenge management

- **Changes:** The first Learnium started as an independent container platform. Its first phase provided an application shell, hash routing, and placeholder pages. The second phase added challenge storage, a catalogue of Chess and General Learning disciplines, and challenge creation, listing, editing, completion, and deletion.
- **Decisions and reasons:** The two standalone notebooks duplicated the homepage, challenge management, and storage, so a shared platform was designed to host specialised modules. Core owned database access. Disciplines used permanent identifiers, and challenges referring to unknown disciplines retained their identifiers.
- **Techniques:** Vite, vanilla JavaScript, GitHub Pages, and the `learnium-local` IndexedDB database.
- **References:** [Learnium #1](https://github.com/Emesteea/Learnium/pull/1), [Learnium #2](https://github.com/Emesteea/Learnium/pull/2), [Learnium #3](https://github.com/Emesteea/Learnium/pull/3), [Learnium #4](https://github.com/Emesteea/Learnium/pull/4), [Learnium #5](https://github.com/Emesteea/Learnium/pull/5), [Learnium #6](https://github.com/Emesteea/Learnium/pull/6), [Learnium #7](https://github.com/Emesteea/Learnium/pull/7), [Learnium #8](https://github.com/Emesteea/Learnium/pull/8).

## 2026-12-25 — First Learnium module SDK, discovery, and previewer

- **Changes:** The first Learnium defined a module contract and SDK, added an official starter module, discovered modules automatically at build time, and added a Module Previewer.
- **Decisions and techniques:** Modules used manifests and `createModule(platform)`, followed by `mount()` and `unmount()`. Vite's `import.meta.glob` discovered modules, and the runtime rejected duplicate, invalid, or incompatible modules. The previewer mounted modules with an isolated test challenge. Module notes were initially stored in memory.
- **References:** [Learnium #9](https://github.com/Emesteea/Learnium/pull/9), [Learnium #10](https://github.com/Emesteea/Learnium/pull/10), [Learnium #11](https://github.com/Emesteea/Learnium/pull/11).

## 2026-12-26 — First Learnium persistent storage and Google Drive

- **Changes:** The first Learnium added journalled challenge storage, persistent module records, deletion markers, integrity checks, and JSON export. It then added Google Drive connection, incremental synchronisation, read-only diagnostics, recovery snapshots, and conflict resolution.
- **Decisions and techniques:** Chess and General Learning had separate database stores. The database was upgraded through several versions. Google Drive used the hidden app data folder, with snapshots, change packs, and hash checks. Google Identity Services kept access tokens in memory; after a page refresh, the app attempted to reauthorise and asked the user to reconnect if interaction was required. Recovery retained the latest two valid snapshots.
- **References:** [Learnium #12](https://github.com/Emesteea/Learnium/pull/12), [Learnium #13](https://github.com/Emesteea/Learnium/pull/13), [Learnium #14](https://github.com/Emesteea/Learnium/pull/14), [Learnium #15](https://github.com/Emesteea/Learnium/pull/15), [Learnium #16](https://github.com/Emesteea/Learnium/pull/16), [Learnium #17](https://github.com/Emesteea/Learnium/pull/17), [Learnium #18](https://github.com/Emesteea/Learnium/pull/18), [Learnium #19](https://github.com/Emesteea/Learnium/pull/19), [Learnium #20](https://github.com/Emesteea/Learnium/pull/20).

## 2026-12-26 — First Learnium integration of Chess

- **Changes:** Chess Notebook was adapted as the first Learnium's Chess module in three stages: mounting the module, adding the nested syllabus and forms, and adding the board, training, analysis, import, and export.
- **Decisions and reasons:** Chess used the platform's storage so that Core retained control of challenges, IndexedDB, and Drive. The module did not automatically import standalone Chess Notebook data. General Learning Notebook remained a separate reference application.
- **References:** [Learnium #21](https://github.com/Emesteea/Learnium/pull/21), [Learnium #22](https://github.com/Emesteea/Learnium/pull/22), [Learnium #23](https://github.com/Emesteea/Learnium/pull/23).

## 2026-12-26 — Initial Learnium 2

- **Changes:** Learnium 2 was created from Chess Notebook with a shared Core, a Chess module, a module template, a global dashboard, and shared module dashboards. Chess was the only discipline available initially; General, Web Development, Mathematics, Rubik's Cube, and Music were listed as under development.
- **Decisions and reasons:** Learnium 2 retained Chess Notebook's functionality, database, and backup compatibility while introducing a simpler module contract. Modules default-export an object with `open(context)` and are registered explicitly. This replaced the first Learnium's SDK, manifests, automatic discovery, and separate module storage.
- **Dashboard alternatives:** Each module could render its own dashboard, which would make consistency depend on every module author. Core could register and calculate metrics, which would require Core to understand discipline-specific data. The chosen design lets modules supply plain data to a shared Core renderer. Dashboards are calculated from saved data, avoiding additional storage or database migrations.
- **Techniques:** IndexedDB, central backups, an explicit module registry, and shared CSS. Modules are registered and tested within the application.
- **References:** [`1a2c735`](https://github.com/Emesteea/Learnium-2/commit/1a2c735a003cfd52155900946c0f418f727042b6); [Dashboard design](12-module-dashboard-design.md).

## 2026-12-26 — General Learning module

- **Changes:** General Learning Notebook's functionality was added to Learnium 2 as the General module, including import of backups from the standalone notebook.
- **Decisions and techniques:** The module used Core for challenges, navigation, storage, and backups, and used the shared dashboard renderer. At this stage, the syllabus implementation lived inside the General module.
- **References:** [`7c2a542`](https://github.com/Emesteea/Learnium-2/commit/7c2a542bf5805fc858c942b6c5d77d62cde8f4e7).

## 2026-12-26 — Web Development module

- **Changes:** Web Development added lessons, a coding studio, coding exercises, projects, a library, and developer utilities. Its first version organised these features into separate tabs. A follow-up improved saving when closing and reopening the module, and made the Windows launcher install missing CodeMirror dependencies.
- **Techniques:** CodeMirror for editing, and a sandboxed iframe for running user code without access to Learnium's page or storage. The first version stored the module's content in one Core document per challenge.
- **References:** [`e6c62d7`](https://github.com/Emesteea/Learnium-2/commit/e6c62d7ddb55629afb290c8231f33eb49dd3b095), [`9b93b75`](https://github.com/Emesteea/Learnium-2/commit/9b93b75697021e730a88a6d23ce291755241c5ad).

## 2026-12-26 — Shared interactive syllabus

- **Changes:** General's syllabus moved into Core as `src/core/syllabus/`. Web Development was converted from its tab-based workspace to this syllabus, and the module template was updated to use it as well.
- **Decisions and reasons:** Every discipline should provide a simple, consistent interactive syllabus, with **Add** and **Import** at every level and specialised tools in the same menus. The initial module template had allowed each discipline to define its own workspace. Chess retained its original syllabus while following the same user-facing pattern.
- **Techniques:** A configurable `createSyllabus()` function provides common content, imports, and storage. Web Development stores specialised fields on entries and converts content saved by its earlier tab-based version.
- **References:** [`92ccf1b`](https://github.com/Emesteea/Learnium-2/commit/92ccf1b84264a8573bb8772027a70850a5d6f3ed), [`1017774`](https://github.com/Emesteea/Learnium-2/commit/10177742195055250516b908c24efc3a3361cf00).

## 2026-12-26 — Rubik's Cube module

- **Changes:** Rubik's Cube added an interactive 3×3 cube, algorithms, exercises, and solve timers to the shared syllabus. A follow-up fixed layout and reset behaviour.
- **Decisions and techniques:** The module supports only the 3×3 cube. Saved content includes a puzzle identifier, and puzzle-specific logic is kept separately to leave room for other variants.
- **References:** [`4ddaaf8`](https://github.com/Emesteea/Learnium-2/commit/4ddaaf8d5a0f3ddd5cc2177163eebe68182ab8bf), [`6c12540`](https://github.com/Emesteea/Learnium-2/commit/6c12540587b6eea6795f21178d13acf481e3befb).

## 2026-12-26 — Persistent Google Drive synchronisation

- **Changes:** Optional Google Drive synchronisation was added for all modules, with offline tracking, incremental uploads, separate attachments, conflict resolution, recovery snapshots, and settings.
- **Decisions and reasons:** The first Learnium's Google access could require manual reconnection after token expiry. Learnium 2 uses a Cloudflare Worker to renew authorisation automatically. Local saving remains independent of Drive. Change tracking was stored in existing settings within the same transaction as each change, keeping the database version unchanged for compatibility with Chess Notebook.
- **Techniques:** OAuth 2.0 with state and PKCE checks, vector clocks, content-addressed attachments, deletion records, and resumable uploads. Learnium 2 reuses the previous Learnium's public OAuth client while storing its Drive files separately.
- **References:** [PR #1](https://github.com/Emesteea/Learnium-2/pull/1); [`01a2b4b`](https://github.com/Emesteea/Learnium-2/commit/01a2b4bfa745bfc69e500f736ac45ea1efaf9bd3), [`0cb24cb`](https://github.com/Emesteea/Learnium-2/commit/0cb24cb4a6e85c1698592b932b256f66eb2365c3).

## 2026-12-26 — Default authentication service

- **Changes:** The manual authentication service address field was removed from the Google Drive dialog.
- **Decisions and techniques:** Learnium uses the deployed Cloudflare authentication service by default. `VITE_GOOGLE_AUTH_URL` remains available as an override, and existing connections continue to use the service through which they originally connected.
- **References:** [PR #2](https://github.com/Emesteea/Learnium-2/pull/2); [`31765bd`](https://github.com/Emesteea/Learnium-2/commit/31765bd630984d88151e3db52cd21d1524e1c386).

## 2026-12-26 — Public help, privacy, and terms

- **Changes:** Added Help & About and public Privacy Policy and Terms of Service pages, linked from the application and before connecting Google Drive.
- **Decisions and reasons:** The public policy addresses can be added to Google Auth platform branding. The pages are static files in `public/`, and the privacy policy can be read without JavaScript.
- **References:** [PR #3](https://github.com/Emesteea/Learnium-2/pull/3); [`e78075a`](https://github.com/Emesteea/Learnium-2/commit/e78075a81d88e89b3043d7c21d4e0e680815fb76), [`393b715`](https://github.com/Emesteea/Learnium-2/commit/393b715dd82207cb0344d30add0e221e899b0f39), [`3db5ed2`](https://github.com/Emesteea/Learnium-2/commit/3db5ed226aaab7d0675ed4c2fa1b2df74c5734d9).

## 2026-12-26 — Google Search Console verification

- **Changes:** Added a Google Search Console verification file to `public/`.
- **Decisions and reasons:** The file allows the owner to verify the published website and must remain in place to maintain verification.
- **References:** [PR #4](https://github.com/Emesteea/Learnium-2/pull/4); [`34948cf`](https://github.com/Emesteea/Learnium-2/commit/34948cfa0bfdba47aa558b5044a9fb4efdace345).

## 2026-12-26 — Learnium 2 backup filenames

- **Changes:** Downloaded backups, automatic folder backups, and the Chess import template adopted Learnium 2 filenames.
- **Decisions and reasons:** Existing backups remain restorable. Automatic backup rotation keeps the five newest copies across old and new filenames.
- **References:** [PR #5](https://github.com/Emesteea/Learnium-2/pull/5); [`c7726c3`](https://github.com/Emesteea/Learnium-2/commit/c7726c3a0ec7ee50a0bb383d11467ac342d14454).

## 2026-12-27 — Profiles, Google sign-in, and selective backups

- **Changes:** Added up to three separate profiles, optional Google sign-in and sign-out, selective export and restore, and email-based feedback for signed-in users. Follow-up fixes addressed the profile menu and mobile branding, and ensured that automatic backups made through another profile included all profiles.
- **Decisions and reasons:** The default profile retains the existing database so that current users keep their data. One Google account synchronises all of its profiles through one Drive. Different Google accounts open separate workspaces. The profile limit is configurable and can be removed. The change reused the existing deployment setup.
- **Techniques:** Separate IndexedDB databases and Drive file identifiers per profile, hidden same-origin frames for operating on other profiles, and permanent profile deletion markers. Single-profile backups retained their existing format.
- **References:** [PR #6](https://github.com/Emesteea/Learnium-2/pull/6); [`2be3c57`](https://github.com/Emesteea/Learnium-2/commit/2be3c570b32aafb081d41f94258daebd54b2dda8), [`776ee16`](https://github.com/Emesteea/Learnium-2/commit/776ee16cfc40be66b026f253ea4a97fd345d8acb), [`e513f97`](https://github.com/Emesteea/Learnium-2/commit/e513f97453a6ed1655ddbc82e1ab8545dd91452d), [`f449458`](https://github.com/Emesteea/Learnium-2/commit/f4494580e980dda78f0e48cbfb923b071b0a499f).

## 2026-12-27 — Learnium 2 handbook

- **Changes:** Added the handbook for users and developers and `AGENTS.md` for AI coding assistants. The earlier chess blueprint was marked as historical, and outdated module documentation was corrected.
- **Decisions and reasons:** The current codebase and handbook define the project; earlier planning documents remain historical references.
- **References:** [PR #7](https://github.com/Emesteea/Learnium-2/pull/7); [`7a58a13`](https://github.com/Emesteea/Learnium-2/commit/7a58a13bfffdc69671cf4ce5e44eafd198a6605e).

## 2026-12-27 — Community challenges

- **Changes:** Added a free Community section for publishing, discovering, and copying challenges, with favourites, likes, comments, reports, and moderation.
- **Decisions and reasons:** Creators choose which content to share. Progress is never published, and notes are excluded by default. Copies are independent and remain available if the original is removed. The additional `drive.file` permission is requested only when the user first publishes.
- **Techniques:** Published files are stored in the creator's Google Drive. The existing Cloudflare Worker delivers those files because browsers on other websites cannot read Google Drive's public download addresses directly, and the browser verifies a checksum. Cloudflare D1 stores the catalogue and social activity, using a free service tier.
- **References:** [PR #8](https://github.com/Emesteea/Learnium-2/pull/8); [`a856c05`](https://github.com/Emesteea/Learnium-2/commit/a856c055b1a811659f124f9001b0dc97723f9a5c), [`905ddb9`](https://github.com/Emesteea/Learnium-2/commit/905ddb923be498cad38c9e81d99b62fffae94afb), [`80125ba`](https://github.com/Emesteea/Learnium-2/commit/80125ba03e1ce034b748daec8ddbef7eba9508a6).

## 2026-12-27 — Administration, usage statistics, and in-app feedback

- **Changes:** Added an administration dashboard with usage statistics, user management, announcements, moderation tools, and service checks. In-app feedback with replies replaced the earlier email-based feedback. Publications, comments, and feedback began using the active profile's name, with an anonymous option.
- **Decisions and reasons:** Owners are registered in the Worker code, and the server checks permissions for every administrative request. Users can disable usage statistics. Existing owner configuration continued to work during the transition. A follow-up ensured that scheduled announcements appear only after their start time and corrected statistics totals.
- **Techniques:** The existing Community D1 database stores the additional records, and the Worker creates new tables automatically.
- **References:** [PR #9](https://github.com/Emesteea/Learnium-2/pull/9); [`9a0b966`](https://github.com/Emesteea/Learnium-2/commit/9a0b966ead6218632f0ded7a336ebeed7f60d088), [`e0e51fc`](https://github.com/Emesteea/Learnium-2/commit/e0e51fc8611529397ef27ae1abeb9c0938d807f4), [`846151b`](https://github.com/Emesteea/Learnium-2/commit/846151b6b8cc9b5d645d9cd52750f87903538eeb).

## 2026-12-27 — Consolidated handbook documentation

- **Changes:** Added this development history and a [shared utilities and components](10-shared-utilities.md) reference. Moved the detailed dashboard, module development, Google Drive, profile, and Community documentation into the handbook, removed duplicated guidance, and left links at the previous locations.
- **Decisions and reasons:** The project owner requested a central handbook in which each rule has one canonical place. Every subsequent update must append a history entry in the same change and preserve earlier entries.
- **References:** Documentation change on branch `cursor/handbook-consolidation-1957`; no pull request was opened for this change.

## 2026-12-27 — Separate Learnium accounts and Google Drive

- **Changes:** Separated Google sign-in from Google Drive connection. Added a welcome page with **Continue with Google** and **Continue as guest**, a setup flow for new accounts, automatic transfer of guest data, sign-out that hides account data, Drive connection and storage warnings, and a storage manager for exporting, permanently deleting, and restoring challenges. Updated the handbook and the public help, privacy, and terms pages to describe this behaviour.
- **Decisions and reasons:** Previously, signing in with Google also connected that account's Google Drive. Google sign-in now requests only the basic `openid`, `email`, and `profile` permissions. Cloudflare D1 stores accounts, profiles, the last active profile, and the Drive link, so profiles are available across devices before Drive is connected. Google Drive stores learning data. New users finish setup by connecting Drive or choose to finish later.
- **Drive and account rules:** Each Learnium account connects to one Google Drive shared by all profiles, using either the same Google account or a different one. The encrypted Drive authorisation is stored in Cloudflare so other devices connect automatically. Users can disconnect and reconnect the same Drive. Community publications, comments, feedback, and administrative permissions belong to the Learnium account. Existing users migrate while keeping their data.
- **Storage management:** A full-width warning below the navigation bar appears when Drive is disconnected. Another warning appears when Drive is nearly full. Users can export or delete data and restore exported data later.
- **Techniques:** Separate OAuth flows with state and PKCE checks; automatically created D1 tables; hashed, renewable session tokens; AES-256-GCM encryption of Drive refresh credentials; timestamp-based profile merging and permanent deletion markers; and resumable guest transfers that record completion in the destination database. Migration imports earlier profile information from Drive once and preserves existing Community identities. Storage cleanup writes a compacted snapshot, records progress in a local journal, and removes superseded Drive files. Browser tests in `tests/accounts.browser.cjs` simulate several devices and Google services.
- **Deployment and cost:** The project remains free and reuses the existing Cloudflare Worker, D1 database, and secrets. The project owner merges and deploys, deploying the combined Cloudflare Worker before GitHub Pages. Google Cloud may need the basic `openid`, `email`, and `profile` permissions added.
- **Handbook consolidation:** The [consolidated handbook](#2026-12-27--consolidated-handbook-documentation) was integrated with this update, keeping current guidance in one central handbook.
- **Verification:** Updated the existing browser tests for guest access and separate sign-in and Drive connection. All five browser test suites passed with simulated Google services. The desktop welcome heading uses two lines.
- **References:** [Pull request #10](https://github.com/Emesteea/Learnium-2/pull/10), [`70e1c50`](https://github.com/Emesteea/Learnium-2/commit/70e1c50735e7cf7252549c00543c45342518061c), [`088749c`](https://github.com/Emesteea/Learnium-2/commit/088749cbc61e90996ec88515538601ce2dde16d8), [`a5c9c44`](https://github.com/Emesteea/Learnium-2/commit/a5c9c44e29d27960e91a5c452fd9f1bdeb36255c), [`5503675`](https://github.com/Emesteea/Learnium-2/commit/5503675103a9bac253ba907fe8289045eba31026), [`bcaa2ef`](https://github.com/Emesteea/Learnium-2/commit/bcaa2ef23cc3ad7a197f0198f104f5ffa14f6ed9).

## 2026-12-27 — Preserve shared Chess Notebook data during guest transfer

- **Changes:** Transferring guest data from the original `main` workspace into an existing account now keeps the default `chess-notebook-local` database. Learnium still hides the transferred workspace. Google sign-in errors now describe sign-in when the request expires or is invalid.
- **Decisions and reasons:** The earlier Chess Notebook app shares the original database when both apps run in the same browser on the same website. Deleting that database after copying would also remove the data used by Chess Notebook.
- **References:** [Pull request #10](https://github.com/Emesteea/Learnium-2/pull/10).

## 2026-12-27 — Background synchronisation, profile switching, and homepage filters

- **Changes:** Profiles with local data now open immediately while Google Drive synchronises in the background. Added a non-blocking notice for synchronisation failures. Profile switching displays the name of the selected profile. Added homepage search, filters, and grouping, with optional category and difficulty fields for challenges.
- **Decisions and reasons:** The previous startup overlay blocked interaction for up to five seconds on every visit. A loading screen remains for the first download of an empty profile. New challenge fields are optional, so existing challenges need no migration.
- **Techniques:** Deferred the initial synchronisation until the controller rendered the local data. Saved the selected profile locally before reloading and uploaded that choice from the new page.
- **References:** Branch `cursor/stage1-usability-1957`.

## 2026-12-27 — Refine filter layout and verify background synchronisation

- **Changes:** Kept the homepage filter controls in place when opening additional filters. Placed the synchronisation failure notice inside the application shell so it is hidden when the user signs out. Added browser checks for background synchronisation, profile-switching messages, and continuing with local data while offline.

## 2026-12-27 — Correct background synchronisation browser test

- **Changes:** Corrected the profile browser test to switch between two different profiles when checking background synchronisation.

## 2026-12-27 — Separate official and community challenges

- **Changes:** Added **Official Challenges** and **Community challenges** tabs to Community. **Discover** remains the default and shows a selection of official challenges first, followed by community challenges. Official challenges use purple cards and a badge identifying the Learnium team.
- **Decisions and reasons:** Discover introduces learners to both kinds of challenges, while dedicated tabs keep official and learner-created content separate. Existing search, filters, favourites, publishing, and administration remain available. The tabs use the existing Community API, so they work with the previously deployed Worker.
- **References:** Local branch `cursor/stage1-community-1957`.

## 2026-12-27 — Announcement service and administrator role

- **Changes:** Added a Worker service for announcement drafts, approval, scheduling, expiration, archiving, media, reactions, comments, polls, questions, and moderation. The owner can assign an administrator role.
- **Decisions and reasons:** Existing announcements remain in their original D1 table, with additional information in new tables. Media is stored in Google Drive, preferring the owner's connected Drive.
- **References:** Local branch `cursor/stage1-community-1957`.

## 2026-12-27 — Dedicated Announcements section

- **Changes:** Added **Announcements** beside **Community** in the main navigation, with unread counts, guest access through direct links, a composer for combined content, approval controls, publishing schedules, and learner interactions. Added administrator role assignment to the administration panel and updated the handbook and privacy policy.
- **Decisions and reasons:** Existing banner announcements remain available. When the frontend reaches an older Worker, the section shows those existing announcements. Media uses the owner's Google Drive when available and offers the publisher's Google Drive otherwise.
- **Verification:** Automated tests, frontend build, and Worker build passed. Browser tests covered Community tabs and Announcements on desktop and mobile with simulated Google and Cloudflare services.
- **References:** Local branch `cursor/stage1-community-1957`.

## 2026-12-27 — Shared Common Tools for every module

- **Changes:** Added a platform-wide Common Tools collection: Items, Notes, Lessons, References, Links, Tasks, Milestones, Timetable, and Drawing. Renamed the displayed Material label to Reference while keeping the internal `material` identifier. Split Add and Import menus into Tools and Materials columns. Chess, General, Web Development, Rubik's Cube, and the module template now use the same shared implementation. Registered modules must declare the required Common Tools, and an automated check fails if any are missing.
- **Decisions and reasons:** Common Tools are compulsory for every existing and future module, including Rubik's Cube. Specialised Materials remain module-owned. Existing Material, note, lesson, quiz, flashcard, and exercise records stay readable. Chess keeps its trainer for Puzzles, Lines, Diagrams, and Games, and retains training history when entries are deleted.
- **Techniques:** Shared type registry, forms, viewers, import headers, and Community field handling in Core. Chess now opens challenges through `createSyllabus()` and keeps chess-specific forms, import, and training as specialised extensions.
- **Limitations:** Link previews are plain links. Drawing currently stores vector marks in the entry. Notes and Lessons still share the existing rich-text editor. Challenge package import and export, navigation redesign, and the later Chess and Web Development workstreams remain unfinished.
- **Verification:** `npm test` and `npm run build` after the Common Tools change. Browser checks of Add menus and new tools in each module are recorded with this update.

## 2026-12-27 — Notes, images, compact syllabus, and challenge packages

- **Changes:** Distinguished Notes and Lessons, added Note autosave and conversion to Lessons, stored new Note and Lesson images as compressed attachments, and added a shared image viewer. Simplified quiz and flashcard editors, compacted the nested syllabus, completed timetable overlap checks and drawing tools, and added challenge package export and import. Add and Import menus now stay inside the viewport on desktop and mobile.
- **Decisions and reasons:** Existing embedded images remain readable. Challenge packages create a new copy and stay separate from backups. Link previews remain plain links so the application does not need a new paid or always-on preview service.
- **Techniques:** Image attachments reuse the existing `<moduleId>-asset:` settings records. Community publishing remaps image identifiers in formatted content. Challenge import validates the whole file before writing remapped records.
- **Limitations:** Navigation redesign, settings regrouping, Help separation, and the Chess and Web Development workstreams remain unfinished.
- **Verification:** Unit tests, production build, and browser checks of menus, Notes, Lessons, images, and challenge import/export.

## 2026-12-27 — Fix Note and Lesson image insertion

- **Changes:** Corrected the Note and Lesson editor so images can be chosen, pasted, or dropped again. Nested Size and Align labels had closed the surrounding form field, which moved the file control and blocked insertion. Quiz and flashcard editors now keep one question or card open when adding or duplicating an entry.
- **Decisions and reasons:** The content editor uses a field group instead of a single wrapping label, so toolbar controls stay inside the editor.
- **Verification:** `npm test`, `npm run build`, and browser checks of image insertion and viewing, the quiz editor, drawing, compact Items, challenge packages, and Add menus in General, Chess, Rubik's Cube, and Web Development.

## 2026-12-27 — Navigation, dashboard, settings, and Help

- **Changes:** Added a collapsible left navigation panel, a phone drawer, and a compact bottom bar. Moved overall progress to Dashboard, added Syllabus, Practice, and Progress tabs on challenge roots, regrouped Settings, and created in-app Help and Feedback. About, Privacy Policy, and Terms of Service remain available from the footer and About.
- **Decisions and reasons:** Profile creation and switching stay in the profile menu. Challenge tabs remember the last selected section. Help stays inside the application so guidance and feedback do not depend on opening a new tab.
- **Techniques:** Hash addresses `#/dashboard`, `#/help`, and `#/about` open the new sections. The selected challenge tab is stored as a profile setting.
- **Limitations:** Chess and Web Development workstreams remain unfinished.
- **Verification:** Unit tests, production build, and browser checks of navigation, Dashboard, challenge tabs, Settings, Help, and mobile layout.

## 2026-12-27 — Chess sounds, analysis, and resume

- **Changes:** Added quiet Chess sounds with an on/off setting and volume control. Analysis comments now support types, grouping, and reordering while older comments remain readable. Board marks are thinner and more transparent, highlights are available, and temporary marks clear from an empty-square click or the existing clear button. Analyse mode can save, copy, and download a validated analysis line, FEN, PGN, and board PNG. Chess challenges can resume the last opened activity and practise puzzles that previously had mistakes.
- **Decisions and reasons:** Existing annotation records are read as notes when they have no type. Analysis export is checked with chess.js before it is copied or downloaded. Lines saved from a custom position keep that starting FEN.
- **Techniques:** Sounds use the Web Audio API. Analysis comments are loaded only for the current challenge. PNG export draws the current board, pieces, and marks onto a canvas.
- **Limitations:** Chess still has no evaluation engine. The Web Development workstream remains unfinished.
- **Verification:** Unit tests for sounds, comments, and export, `npm test`, `npm run build`, and browser checks of analysis, export, resume, and mobile analysis controls.

## 2026-12-27 — Web Development snippets and full-window editor

- **Changes:** Added Code Snippets as a Web Development tool with HTML, CSS, and JavaScript editors, a sandboxed live preview, copy, theme and preview-mode controls, expected output, explanation, and tags. Coding Workspaces and Code Snippets can expand to the full window and restore the previous layout.
- **Decisions and reasons:** Snippets reuse the existing sandboxed runner. Expanding changes the layout of the current editor so code, cursor position, and undo history stay in place. On a wide screen the snippet editor and live output sit side by side; on a narrow screen they stack.
- **Techniques:** Snippet previews build a temporary workspace for the existing runner. Expand uses a fixed full-window layout on the current studio or snippet editor.
- **Limitations:** Code Snippets are created from the Add menu and are not yet part of the Excel import templates.
- **Verification:** Unit tests for snippet preview workspaces, `npm test`, `npm run build`, and browser checks of side-by-side preview, console output, copy, autosave, expand, restore, and the stacked mobile layout.
- **References:** Branch `cursor/web-snippets-e681`.

## 2026-12-27 — Help topics and Chess analysis controls

- **Changes:** Added Help topics for Chess practice and analysis, and for Web Development Code Snippets and full-window editors. The design handbook now records those Web Development tools beside the Chess syllabus notes. The Chess title bar now keeps Train and Analyse inside the activity panel when the side navigation is open.
- **Decisions and reasons:** In-app Help should find the Chess and Web Development features added after the Help page was introduced. The user guide remains the detailed reference. The Chess mode buttons were wider than the remaining title-bar space and were clipped by the activity panel.
- **Verification:** Help search unit tests, `npm test`, `npm run build`, a browser search for snippet and analyse, and a 1280px Chess Analyse layout check.
- **References:** Branch `cursor/final-review-e681`.
