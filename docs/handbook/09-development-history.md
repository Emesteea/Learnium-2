# Development history

This document records how Learnium evolved, including the changes made, the decisions and reasons behind them, the alternatives considered, and the techniques used. It was reconstructed from the handbook, Git history, and pull requests in Learnium 2 and its predecessor applications.

Dates are in UTC. Some early commits were recorded in another time zone, so their local dates may differ by one day. For changes merged through a pull request, the entry uses the merge date unless it says otherwise. Where the available records do not explain a decision or list alternatives, the entry describes only the recorded change.

[History and future](07-history-and-future.md) summarises the main stages and lists earlier ideas that no longer apply. This page is the detailed chronological record. [Improvement history](15-improvement-history.md) lists the improvements and new features, grouped into updates.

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

## 2026-12-27 — Common Tools, Specialised Materials, and challenge discipline order

- **Changes:** Established four Common Tools in every module: Item, Note, Lesson, and Reference. Renamed Material to Reference in the interface while keeping the stored type `material`. Moved Quiz, Flashcards, and Exercise into Specialised Materials for the modules that already offered them. Chess now uses the shared syllabus for Common Tools and keeps Puzzles, Lines, Diagrams, and Games as Specialised Materials. Add and Import menus show Common Tools on the left and Specialised Materials on the right, stacking on smaller screens. The create-challenge discipline list now selects General by default, places General first, and sorts every other discipline alphabetically.
- **Decisions and reasons:** The project owner restarted the improvement stages and limited this step to classifying existing tools. General Learning remains the reference implementation for the four Common Tools. Existing entries, including older Material records, stay readable without a migration. Challenges saved without a module identifier still open as Chess.
- **Techniques:** The shared syllabus supplies the Common Tools. Modules register their remaining tools with `specialised: true`. Chess board training continues through the existing trainer.
- **References:** Branch `cursor/step1-common-tools-e681`.

## 2026-12-28 — Admin Panel activity monitoring, comment moderation, and announcement administration

- **Changes:** Added **User activity** and **Comments** sections to the administration panel, combining activity and comments from Community and Announcements with filters and moderation actions. Comments can now be hidden and restored. The administration panel opens only from the profile menu. Announcement creation, editing, approval, publishing, and deletion moved into the panel's **Announcements** section. The panel has its own colour theme and sidebar layout.
- **Decisions and reasons:** The project owner wanted one place to view and control each kind of user activity across sources, with filters to separate sources. Earlier versions did not contain this functionality. Existing sections and role assignment were kept. Favourites remain private, and anonymous content remains identifiable only by the owner.
- **Techniques:** Activity is read from existing D1 records. Hidden comments use `deleted = 2`, which existing public queries already exclude. Announcement administration reuses the existing composer and management views under `#/community/admin/announcements`.
- **Verification:** Automated tests, frontend build, Worker build, and browser tests for administration, announcements, and Community on desktop and mobile.
- **References:** Branch `cursor/step2-admin-panel-e681`.

## 2026-12-28 — Shared Quiz & Practice Tools and standardised shared tools

- **Changes:** Added **Quiz & Practice Tools** as a second shared group containing Quiz, Flashcards, and Exercise in every module, including Chess. Renamed Specialised Materials to **Specialised Tools**. Add and Import menus show Common Tools, Specialised Tools, and Quiz & Practice Tools in that order; General shows only the two shared groups. Removed Web Development's coding Exercise and its code extras on Notes and Lessons, Rubik's Cube's demonstrations on Notes and Lessons, and both modules' starter lessons. Updated the module template and added a module consistency checklist.
- **Decisions and reasons:** The project owner chose to keep both shared groups identical everywhere and to place discipline-specific behaviour only in Specialised Tools. Allowing modules to adjust quiz tools was considered and rejected. General defines the baseline, while Core holds the implementations. Because Learnium is in testing, outdated module data on shared tools is removed automatically. The backup format is unchanged so older backups still load.
- **Techniques:** `syllabusTypes()` builds each module's tool list, and module hooks run only for Specialised Tools. A repeatable cleanup in `src/core/syllabus/data/cleanup.js` runs on local load, restore, synchronisation, and Community publishing. Chess publishes Quiz & Practice Tools through the shared Community adapter.
- **Verification:** Automated tests, frontend build, and browser tests covering all four modules on desktop and mobile.
- **References:** Branch `cursor/step3-tool-groups-e681`.

## 2026-12-28 — Modules section and AI challenge templates

- **Changes:** Added **Modules** to the main navigation. It lists the available modules as tiles, and each module opens on its own page with an introduction, purpose, instructions, available tools, and an AI template that can be copied or downloaded. Learners can import the challenge an AI assistant produces by pasting it or uploading a file. Updated the module template and development rules so every module or tool change also updates its guide.
- **Decisions and reasons:** The project owner wanted learners to understand each module and to create complete challenges with an external AI assistant. The template uses the existing export format. Reference is omitted because an AI assistant cannot attach files, and the prompt asks for a Next steps entry describing what to add by hand. Learnium does not call any AI service, and learners are responsible for checking the content. Planned modules that are not built are hidden.
- **Techniques:** Core holds the shared prompt and shared tool examples in `src/core/module-guide/`. Each module provides `guide.js` with its page content, Specialised Tool examples, and import validation. Import assigns new identifiers and saves through the existing challenge restore path.
- **Verification:** Automated tests, frontend build, and browser tests covering every module's template and imported content on desktop and mobile.
- **References:** Branch `cursor/modules-tab-e681`.

## 2026-12-28 — Account details, simpler administration, and announcement formats

- **Changes:** The owner can view account email, Google Drive details, account creation date, profile and session counts, and comment and feedback counts in user details, along with a summary of guest visits. Comments moved into User activity, and reports and feedback were removed from User activity. The administration panel hides the main top bar and learner banners and offers Profile, App settings, and Sync status shortcuts. Announcements now use Short note, Title and message, or Media and content formats, with optional titles for media and a closable banner option for the first two. Announcement uploads and downloads were made more reliable, and attachments can be up to 15 MB.
- **Decisions and reasons:** The project owner wanted to inspect non-sensitive account information, remove duplicate administration sections, and publish short reminders without titles or links. Reports and feedback keep their own sections because they are suggestions and improvements rather than ordinary activity. Account details are limited to the owner. Short notes are shown both as banners and in the Announcements list.
- **Techniques:** A new `announcement_formats` table stores the format, banner setting, and styled text runs without altering existing tables. Uploads retry temporary Google Drive failures and report clearer errors, downloads prefer the storing account and fall back when a file fails its integrity check, and announcement saves accept larger requests. The composer validates each content element before saving.
- **Verification:** Automated tests, frontend build, Worker build, and browser tests for administration and announcements, including a PDF attachment and every content element, on desktop and mobile.
- **References:** Branch `cursor/admin-announcements-e681`.

## 2026-12-28 — Top-level administration and linked user details

- **Changes:** The administration panel moved to `#/admin`. The separate Banner announcements tab was removed, and Overview gained a **＋ Announcement** shortcut. Short notes are no longer counted in the Announcements badge. Usernames in the panel open user details, which now include activity, comment, feedback, copy, and comment moderation actions.
- **Decisions and reasons:** The project owner wanted one place for announcements, quicker access to creating them, and user details available wherever a username appears. Short notes are already visible as banners, so they do not add to the badge. Earlier banner announcements remain manageable in Manage announcements.
- **Techniques:** Earlier `#/community/admin` addresses redirect to `#/admin`. A shared username link opens the details dialog. The Worker marks short notes in the unread summary, filters feedback by user, and supplies user identifiers to moderators while keeping anonymous authors hidden from everyone except the owner.
- **Verification:** Automated tests, frontend build, Worker build, and browser tests for administration and announcements on desktop and mobile.
- **References:** Branch `cursor/admin-refinements-e681`.

## 2026-12-28 — Sticky banners, pinned challenges, and reset and deletion options

- **Changes:** Announcement banners stay fixed below the top bar. Closed banners remain closed until the announcement is edited, and closing no longer affects read status. Every unread announcement has a **Mark as read** button, and short notes stay unread until marked. The administration panel offers **Notify again** for published announcements with a closable banner. The challenge menu starts with **Pin challenge** and includes **Export challenge**. Settings gained options to reset or delete the current profile or the whole account. Guests can use **Exit guest mode**.
- **Decisions and reasons:** The project owner wanted banners to stay visible while scrolling, separate banner closing from reading, and a way to remind learners who ignored a task. Short notes remain outside the badge count. Reset and deletion options sit alongside the existing progress record actions. Resetting keeps Community activity, and the owner account cannot be deleted.
- **Techniques:** Closed banners are keyed to the announcement's update time and stored in `announcement_dismissals`; `announcement_notifications` records repeated notifications. Pins are stored on the challenge record. Resets retire the old profile ID and create a replacement so other devices cannot restore old data, and retired profiles' Google Drive files are removed. Account deletion removes D1 records in one batch and leaves expiring session hashes that tell other devices to erase local data.
- **Verification:** Automated tests, frontend build, Worker build, and browser tests for announcements, accounts, profiles, and the new reset and deletion flows on desktop and mobile.
- **References:** Branch `cursor/account-reset-and-banners-e681`.

## 2026-12-28 — Usage statistics, media banners, and AI templates

- **Changes:** The owner can clear usage statistics from Admin Settings by typing CLEAR. Media and content banners can be kept visible, using the same closable option as the other announcement formats. Chess AI templates ask for comments on moves when they help, and include commented examples. AI templates for every module now ask for complete lessons, nested Items, and practice in context, and the example challenge shows that structure.
- **Decisions and reasons:** Clearing statistics removes only visit, visitor, and daily usage records so testing counts can be reset without deleting users, publications, comments, feedback, or account activity. Media banners previously could always be closed; the owner asked for the same choice already available for short notes and title-and-message announcements. The templates were expanded so an assistant can produce a fuller challenge without copying a thin sample.
- **Alternatives considered:** Clearing statistics from the Statistics page was left aside so the destructive action stays with the other owner settings. A larger example that repeats every tool several times was avoided because it can lead the assistant to copy the sample topic.
- **Techniques:** The clear action deletes `app_metrics`, `app_visitors`, `app_daily_visitors`, and `app_daily_users`, and records the action in the activity log. Banner closing now follows the stored dismissible setting for every format. The shared example builder nests topics and places each tool group in its own Item.
- **Verification:** Unit tests, frontend build, Worker build, and browser checks for Admin Settings, the media banner option, and the module templates.
- **References:** Branch `cursor/stage6-admin-templates-e681`.

## 2026-12-28 — Announcement formatting and module import

- **Changes:** Title and message announcements, and the message, text, important notes, captions, link descriptions, and prepared answers in Media and content announcements, now support the same bold, italic, and underline formatting as short notes. On each module page, **Import a challenge** sits directly under the AI template, and the paste area has a **Clear** button. Pasting a module's full AI template, including the Chess template, now previews the example challenge.
- **Decisions and reasons:** Learners asked for the same formatting on the other announcement text fields, a quicker way to replace a mistaken paste, and the import area next to the template instead of at the bottom of the page. Pasting the template itself is a natural way to try the importer, so every module template is accepted as preview input.
- **Techniques:** Formatted announcement text is stored as styled text runs and rendered as escaped text. Message formatting uses the existing `announcement_formats` record; content-element formatting is stored with each element. The importer locates the challenge object that starts with `"format"` and reads a balanced JSON object, so braces in the surrounding instructions or in chess comments do not break the paste.
- **Verification:** Unit tests, frontend build, Worker build, and browser checks for announcement formatting and the module import area.
- **References:** Branch `cursor/announcement-formatting-import-e681`, pull request [#26](https://github.com/Emesteea/Learnium-2/pull/26).

## 2026-12-28 — Website branding, homepage progress, and syllabus contents

- **Changes:** The owner can change the website name, tagline, and logo in Admin Settings. The homepage shows discipline progress as coloured circles that wrap onto the next line, and **Import challenge** sits beside **New Challenge**. Each challenge has a contents tree. Ctrl+Left and Ctrl+Right move between neighbouring entries, and Ctrl+Shift+Left and Ctrl+Shift+Right move up or down a level.
- **Decisions and reasons:** Branding is stored by the Community Worker so guests and signed-in learners see the same identity. Homepage import accepts exported challenges, backups, and module AI templates. The contents tree stays available while reading or practising an entry.
- **Techniques:** Branding is saved in the existing `community_settings` table and read from a public Worker address. Logos are limited to small PNG, JPEG, or WebP images stored as data URLs. Homepage import restores a valid export when possible and otherwise uses the module challenge importer. The shared syllabus renders the tree and handles the keyboard shortcuts.
- **Verification:** Unit tests, frontend build, Worker build, and browser checks for the homepage, import, contents tree, and branding form.
- **References:** Branch `cursor/stage7-branding-home-tree-e681`, pull request [#27](https://github.com/Emesteea/Learnium-2/pull/27).

## 2026-12-28 — File explorer

- **Changes:** A compact file explorer replaces the challenge contents tree. It opens from a button below the logo on the homepage, from **Contents** inside a challenge, or with Ctrl+Shift+E (all challenges) and Shift+E (this challenge). It has its own filter and sort, Expand all, Collapse all, a lock that keeps it open, and an icon for each content type. It now works beside the chessboard.
- **Decisions and reasons:** The owner wanted one explorer for the homepage and challenges, sized like the VS Code explorer. The lock replaced an "open by default" setting so each learner can choose. Filters and sorting are separate from the homepage's. The explorer is not shown in the administration panel, which hides the learner layout.
- **Alternatives considered:** Keeping the tree inside each page was rejected because tools that draw their own page, such as Chess, removed it, and toggling it re-rendered the current activity.
- **Techniques:** The panel sits outside `#app`, and CSS moves the page. Activities can supply `leave()` so unfinished work is confirmed before another entry opens. Chess uses it to save an unfinished training session, and now stops its timer and keyboard listener when it closes.
- **Verification:** Unit tests, frontend build, and browser checks on desktop, narrow desktop, and phone sizes in light and dark themes, including Chess training, the coding workspace, and the cube timer. Ctrl+Shift+E was also checked in Firefox, which uses it for a developer tool. `tests/community.browser.cjs` stops at the same step before and after this change because a synchronisation notice covers a dialog button.
- **References:** Branch `cursor/file-explorer-e681`, pull request [#28](https://github.com/Emesteea/Learnium-2/pull/28).

## 2026-12-28 — Chessboard layout and universal jump shortcuts

- **Changes:** The chessboard always fits its panel, with or without banners, the Google Drive notice, or the explorer. Long titles no longer squeeze into a narrow column beside the mode buttons. The jump shortcuts now treat challenges as the top level, so they lead from the deepest entry to the homepage and into another challenge.
- **Decisions and reasons:** The board was sized from the window with a fixed allowance, so once banners took space from the page it covered its own buttons and was cut off. The owner asked for jump shortcuts that work everywhere: always inside a challenge, and elsewhere only while the explorer is open. Moving down returns to the last opened entry so that moving up does not lose the learner's place. On the homepage the keys move a highlight instead of opening every challenge passed. The explorer now sits beside the chessboard in narrow windows, because covering half the board made it unusable.
- **Alternatives considered:** Continuing into the next Item at the end of a level was rejected because it hides the learner's position.
- **Techniques:** `--page-top` measures everything above the page, and CSS container units size the board from its panel. The syllabus keyboard handler moved to the explorer, with the rules in a pure function. One jump runs at a time, and holding the keys does not repeat it. Option is accepted on a Mac, where Ctrl with an arrow key can switch desktops; this was not tested on a Mac.
- **Verification:** Unit tests, frontend build, and browser checks of every chess mode at five desktop sizes with the explorer open and closed, plus phone width, the other modules, and jumps across challenges, pages, and unfinished practice.
- **References:** Branch `cursor/universal-jump-shortcuts-e681`, pull request [#29](https://github.com/Emesteea/Learnium-2/pull/29).

## 2026-12-28 — Held jump shortcuts and the explorer button on every page

- **Changes:** Holding a jump shortcut keeps moving until the keys are released. Quick presses are no longer lost while a page opens. The file explorer button now appears on every page except the Admin Panel, instead of only on the homepage.
- **Decisions and reasons:** The owner found one press per jump too slow and the disappearing button inconsistent. A held key opens each entry it passes, because entries open fast enough and the learner can see where to stop. It moves at most once every 70 ms, and only after the last step finishes, so releasing the keys stops at once. Inside a challenge the button opens all challenges, because **Contents** already opens the current one.
- **Alternatives considered:** Moving only a highlight while the keys are held was rejected because nothing would be visible with the explorer closed.
- **Techniques:** Presses wait in a short queue and expire after one second. Pages reserve space for the button only where their own side margin is too narrow.
- **Verification:** Unit tests, frontend build, and browser checks of held and quick presses across levels, challenges, and coding tools, and of the button on eight kinds of page at five window sizes with the Google Drive notice shown and hidden.
- **References:** Branch `cursor/hold-to-jump-explorer-button-e681`, pull request [#30](https://github.com/Emesteea/Learnium-2/pull/30).

## 2026-12-28 — Adaptive dashboard, module colours, and Modules page layout

- **Changes:** The homepage dashboard shows only the disciplines a profile uses and adapts to how many there are. It now includes entries completed and practice time, and replaces the separate row of totals. Phones show bars instead of circles. Each module has its own colour on tiles, the dashboard, the Modules page, and explorer icons. Own, Community, official, and completed challenges each look different. The AI template on the Modules page is back to its earlier size, with the import area at full height below it.
- **Decisions and reasons:** The owner found statistics for unused modules inappropriate, especially on a blank guest profile. Purple is reserved for official challenges and green for completed ones, including close shades, so their meaning stays clear as modules are added. Red is reserved because it marks errors and deletion. Rubik's Cube moved from plum to rose pink, Chess from green to gold, and the colour set aside for Music from purple to olive. The template column no longer stays in place while scrolling, because it is taller than the window.
- **Alternatives considered:** Violet for Chess was rejected because it is too close to the official colour. Generating colours for unknown modules was replaced by a short approved list because generated colours could land on a reserved one.
- **Techniques:** Copies added from Community now save whether the original is official. Older copies are recognised by the creator name Learnium, which the service reserves for the team, so no lookup or data change is needed. A unit test compares hues in the OKLCH colour space.
- **Verification:** Unit tests, frontend build, and browser checks of blank, single-module, and multi-module profiles at desktop and phone sizes in light and dark themes, plus the explorer, homepage filter, Modules page, and account reset checks. `tests/community.browser.cjs` stops at the same step before and after this change because a synchronisation notice covers a dialog button.
- **References:** Branch `cursor/adaptive-dashboard-colours-e681`, pull request [#31](https://github.com/Emesteea/Learnium-2/pull/31).

## 2026-12-29 — Jump shortcuts wrap around

- **Changes:** Ctrl+Right on the last entry continues at the first entry, and Ctrl+Left on the first entry continues at the last. Holding the keys keeps moving through the list.
- **Decisions and reasons:** The owner wanted continuous movement without releasing the keys at either end. A list with only one entry still does nothing, so the page does not reopen the same entry. Up and down between levels are unchanged.
- **Alternatives considered:** Stopping at each end was the previous behaviour. It forced the learner to release the keys before continuing.
- **Techniques:** The neighbour lookup wraps the index. The existing hold pace of one step every 70 ms is unchanged.
- **Verification:** Unit tests and the explorer browser checks, including wrapping while moving between challenges, entries, and heavy tools.
- **References:** Branch `cursor/jump-shortcut-wrap-e681`, pull request [#32](https://github.com/Emesteea/Learnium-2/pull/32).

## 2026-12-29 — Compact layout experiment

- **Changes:** Challenge cards are shorter, and a wide homepage shows three cards per row. New Challenge, Import, search, filters, sort, and progress sit in a side column that stays visible while the list scrolls. In-app text actions use compact buttons. Syllabus rows, Community cards, and module tiles use less padding.
- **Decisions and reasons:** The owner found the current layout large and some actions easy to miss. This is an experiment. The previous layout can be restored by removing `src/layout-experiment.css` and putting the homepage controls back above the list. Chess, coding, and other tool pages keep their width. The administration panel keeps its text actions. Raw web addresses and links inside legal sentences stay as links.
- **Alternatives considered:** A floating New Challenge button was left out because search and filters would still scroll away.
- **Techniques:** The side column is sticky below the top bar and announcement banners. It is short enough to stay fully on screen at the end of the page, and it scrolls inside itself when its controls do not fit. New Challenge, search, filters, and sort stay at the top of that column. The column stacks above the list when the window is narrower than 1240 px or the explorer is open, so three cards still fit beside it.
- **Verification:** Unit tests, frontend build, and browser checks of the homepage, dashboard, explorer, filters, and Modules page.
- **References:** Branch `cursor/compact-layout-e681`, pull request [#33](https://github.com/Emesteea/Learnium-2/pull/33).

## 2026-12-29 — Previous homepage layout restored

- **Changes:** The compact layout experiment is removed. New Challenge, Import, progress, search, filters, and sort are back above the challenge list. Cards, text actions, and the earlier page spacing are restored. Jump shortcuts still wrap from the last entry to the first.
- **Decisions and reasons:** After reviewing the experiment, the owner did not find the compact layout better. The jump wrap stays because it was meant to be permanent.
- **Alternatives considered:** Keeping only the smaller cards or only the side column was not requested. The whole experiment was withdrawn.
- **Techniques:** The layout merge was reverted. The earlier handbook description of the homepage and buttons was restored, and the experiment's history entry was kept.
- **Verification:** Unit tests, frontend build, and browser checks of the homepage, dashboard, explorer, filters, and Modules page.
- **References:** Branch `cursor/restore-homepage-layout-e681`, pull request [#35](https://github.com/Emesteea/Learnium-2/pull/35).

## 2026-12-29 — Full layout and interface experiment

- **Changes:** The application uses a new layout and visual system. Wide screens place navigation in a left rail, and smaller screens keep a restyled top bar. The homepage lists challenges as a single column of rows. Pages, dialogs, the welcome screen, help pages, and module learning views share the same paper surfaces, serif titles, and square controls. Existing challenge, syllabus, explorer, profile, Community, announcement, and module actions remain available.
- **Decisions and reasons:** The owner asked for a different interface experiment that keeps every current capability and leaves storage, backup, and synchronisation unchanged. This branch is for review and can be left unmerged. Deploying `main` restores the previous site.
- **Alternatives considered:** The earlier compact homepage experiment was not reused. A sticky side column of homepage controls was also left out.
- **Techniques:** `src/studio.css` restyles the existing structure and class names. On wide screens the top bar becomes a side rail, and the file explorer opens beside that rail. `src/core/page-measure.js` treats a side rail as having no height above the page.
- **Verification:** Unit tests, the frontend build, and browser checks of the homepage, explorer, modules, syllabus tools, Community, announcements, profiles, administration, and account reset. Dialogs stay above the synchronisation notice so their actions remain reachable.
- **References:** Branch `cursor/036-full-layout-redesign-e681`, pull request [#36](https://github.com/Emesteea/Learnium-2/pull/36).

## 2026-12-29 — Dashboard tab and lighter challenge list

- **Changes:** Platform-wide progress moved to its own **Dashboard** tab, first in the navigation, with activity, streaks, recent sessions, module details, a challenge table, and challenges needing attention. **My challenges** has a shorter heading, one sticky control bar, and horizontal rows. The explorer button in the rail stays visible and closes the explorer. Challenge dashboards fold into a bar that shows the percentage. Phones get a bottom navigation bar, a single **Filters** button, smaller headings, and larger controls.
- **Decisions and reasons:** The owner approved these adjustments to the layout experiment. The Dashboard uses only existing records, and trends use practice sessions because entries have no completion date. A profile without challenges still opens My challenges, where it can create one.
- **Alternatives considered:** A collapsible menu for the five tabs on phones. A bottom bar keeps every tab one tap away.
- **Techniques:** The Dashboard is a second page inside the `home` view, so synchronised changes still refresh it. `sessionStorage` remembers the chosen page in the browser tab. The collapsible challenge dashboard comes from `layout/new-layout-2` and lives in the shared syllabus.
- **Verification:** Unit tests, the frontend build, and browser checks on desktop and phone sizes.
- **References:** Branch `cursor/037-dashboard-tab-and-lighter-challenges-e681`, targeting `cursor/036-full-layout-redesign-e681`.

## 2026-12-29 — Sticky navigation and location path

- **Changes:** The My challenges heading sticks with its controls. Syllabus pages, activities, Dashboard, Modules, Community, Announcements, and administration keep their main navigation and actions in a slim bar while scrolling. Every page inside a challenge, including chess activities, shows a clearer, clickable location path, and the browser tab title names the current page.
- **Decisions and reasons:** The owner wanted Back and other useful controls to stay reachable and always to know where they are. Full headers remain at the top of each page and shrink only after scrolling, because the full syllabus header was too tall to pin.
- **Alternatives considered:** A permanently compact header. Shrinking on scroll keeps the spacious header.
- **Techniques:** `src/core/sticky-nav.js` and `src/core/location-path.js` in Core. The slim bar for general pages forwards events to the original controls. Path links use the file explorer's checks before leaving an activity.
- **Verification:** Unit tests, the frontend build, the new `tests/sticky-nav.browser.cjs`, and browser checks on desktop and phone sizes.
- **References:** Branch `cursor/038-sticky-navigation-and-location-path-e681`, built from `cursor/037-dashboard-tab-and-lighter-challenges-e681`.

## 2026-12-29 — Separate administration controls and notifications

- **Changes:** Team controls moved from public Community and Announcements pages into the administration panel, which gained its own challenge detail view. The profile dot now covers all new administration work, a bell in the administration header groups work, activity, and service problems, and signed-in users have a personal Notifications bell. The Privacy Policy describes the stored notifications.
- **Decisions and reasons:** The owner wanted administration kept inside its panel, to notice new work from the main app, and to give users personal notifications apart from public announcements. The bell sits near the profile so the phone bottom bar keeps five tabs. Ordinary activity does not show the profile dot. Reasons for suspensions and role changes remain internal audit notes, while optional notes on challenge decisions are shown to creators and labelled accordingly.
- **Alternatives considered:** A sixth tab in the bottom navigation, and combining notifications with Announcements.
- **Techniques:** New D1 tables `community_notifications` and `admin_inbox_seen`. Notifications store references and resolve names and text when read, which preserves anonymity and hides removed content. The administration inbox is computed from existing records, so waiting work appears immediately. The administration detail view reuses the Community detail page.
- **Verification:** Unit tests including `tests/notifications.test.js`, the frontend and Worker builds, and browser checks with `tests/notifications.browser.cjs` and the related Community, administration, and announcement tests on desktop and phone sizes.
- **References:** Branch `cursor/039-admin-separation-and-notifications-e681`, built from `cursor/038-sticky-navigation-and-location-path-e681`.

## 2026-12-29 — Category manager, visible filters, and pinned headers

- **Changes:** Added a per-profile category manager and a category dropdown in the challenge forms. Removed the collapsed filters on My challenges and Community. Dashboard, Modules, Community, and Announcements now pin a compact header, syllabus pages pin the entry count and sorting, and administration keeps search, main filters, bulk actions, and announcement editor actions in reach. On wide screens the file explorer button moved to the top edge of the left rail.
- **Decisions and reasons:** The owner wanted to manage categories in one place, see every filter without opening a menu, and keep the Community header available while scrolling. A permanently compact header on the main pages keeps the real controls in reach. Detail pages and administration keep the slim bar because their full headers are too tall to pin. The work was limited to these changes, and alternative list views were left for a later update.
- **Alternatives considered:** One settings record holding every category, and keeping the slim bar on Community.
- **Techniques:** Each category is its own `settings` record, so backups and synchronisation carry it without a database or Worker change. Categories in use are listed even before they are saved. The explorer tab uses the page's left padding, and banners gained a little more.
- **Verification:** Unit tests including `tests/categories.test.js`, the frontend build, and browser checks for filters, categories, sticky navigation, the explorer, Community, Announcements, and administration on desktop and phone sizes.
- **References:** Branch `cursor/040-categories-and-sticky-headers-e681`, built from `cursor/039-admin-separation-and-notifications-e681`.

## 2026-12-29 — Grid, list, and table views, compact syllabus, and pinned administration headers

- **Changes:** Added grid, list, and table views with expandable details to My challenges, Community, and the syllabus. The syllabus gained compact rows, a connected tree, Expand all and Collapse all, previews, and a side panel. The file explorer button became a smaller, plainer icon fixed in the top-left corner. Administration pages now pin their full set of actions and filters. Announcement banners can be limited to the home page.
- **Decisions and reasons:** The owner wanted a choice of layouts, a denser syllabus, and an explorer button that stays in place. The earlier slim bar in administration left out most filters, so those pages now pin their real controls. Settings, Service health, challenge pages, and the editor keep the slim bar. The home page for banners covers Dashboard and My challenges.
- **Alternatives considered:** Separate markup for each view, and copying every administration filter into the slim bar.
- **Techniques:** CSS lays out the same markup from `data-view`. Each view choice is a `settings` record. `admin-sticky.js` gathers existing administration controls into one pinned header. The new D1 table `announcement_placements` stores banner placement, and missing records mean all pages.
- **Verification:** Unit tests, the frontend and Worker builds, and browser checks with `tests/views.browser.cjs`, `tests/admin-headers.browser.cjs`, and related tests on desktop and phone sizes. The administration check fills every list and activity tab with enough rows to scroll.
- **References:** Branch `cursor/041-views-syllabus-and-admin-headers-e681`, built from `cursor/040-categories-and-sticky-headers-e681`.

## 2026-12-29 — Selection, previews, multi-selection, and moving entries

- **Changes:** A click now selects and previews, a double click or Enter opens, and a right click shows options across My challenges, the syllabus, Community, the Dashboard table, and Modules. Arrow keys follow the view and Esc steps back. The side panel works in every view and on My challenges and Community, and **Up next** was removed. Added multi-selection with bulk actions, moving entries to any Item or challenge, duplication, drag and drop into Items, and a shortcut guide. Fixed Add and Import menus hidden behind the sticky toolbar, gave Items a distinct colour, animated the explorer's new book icon, and gave older entry types readable labels.
- **Decisions and reasons:** The owner wanted file-manager controls throughout the app. A **Select** button works alongside Ctrl and Shift clicks so that multi-selection is discoverable and usable on phones. Phones and touch screens keep one-tap opening. Specialised tools move only within their own module. The explorer keeps one-click opening because it only navigates, and administration lists keep their own controls with added arrow keys and context menus.
- **Alternatives considered:** Multi-selection only through modifier keys, and allowing specialised tools to move into other modules.
- **Techniques:** `src/core/selection.js` provides shared selection behaviour. `transfer.js` plans each move or duplication and saves it in one transaction, carrying soft-deleted descendants so that backups stay valid. No database or Worker changes were needed.
- **Verification:** Unit tests including `tests/selection.test.js`, the frontend build, and browser checks with `tests/selection.browser.cjs` and related tests on desktop and phone sizes.
- **References:** Branch `cursor/042-selection-previews-and-moving-e681`, built from `cursor/041-views-syllabus-and-admin-headers-e681`.

## 2026-12-29 — Linked explorer, clipboard for entries, and keyboard refinements

- **Changes:** Replaced the explorer's close button with a link toggle that shares selection, movement, and expansion with the open challenge and highlights its tree. Added Copy to… and cut, copy, and paste for entries, and Duplicate for challenges. Ctrl+click and a new Select menu item start selection mode with one item. Jump shortcuts stop at the ends, Down reliably selects the first item, keyboard movement scrolls further at the edges, arrows past either end scroll, and Esc no longer leaves an outline. Removed arrow-key navigation from administration.
- **Decisions and reasons:** The owner wanted the explorer and syllabus to work together when needed and to have both dialogs and clipboard commands. Cut entries are not changed until a paste succeeds, so abandoning a cut loses nothing. Duplicated challenges start fresh like duplicated entries. Arrow movement in the explorer does not leave an open activity or switch challenges, to avoid interrupting practice. The work focused on desktop and kept the basics working on phones.
- **Alternatives considered:** Removing cut entries immediately, and centring the linked tree again after every jump.
- **Techniques:** The syllabus exposes a `link` interface to the explorer. The clipboard lives in memory and reuses the transactional transfer plans. `revealDelta()` computes scrolling for both the page and the explorer. Administration sections are reachable with Tab.
- **Verification:** Unit tests, the frontend build, and browser checks with `tests/clipboard-link.browser.cjs` and related tests.
- **References:** Branch `cursor/043-explorer-link-and-clipboard-e681`, built from `cursor/042-selection-previews-and-moving-e681`.

## 2026-12-29 — Stepwise keyboard navigation, Open buttons, and module browsing

- **Changes:** Right now expands and then opens in lists and tables. Left and Esc collapse, clear the selection, go back, and finally close an unlocked explorer on the home page. Up above the first item clears the selection, and Left leaves an activity. Every openable item has a small Open button. Modules gained search, sorting, views, and a side panel. Publishing gained Select all. Table headings no longer appear in the Community list view.
- **Decisions and reasons:** The owner wanted consistent, stepwise keyboard navigation and a direct way to open items. Chess analysis keeps Left and Right for stepping through moves. On phones Esc still closes the explorer first because it covers the page.
- **Alternatives considered:** Going back immediately without clearing the selection, and moving move-stepping in Chess analysis to other keys.
- **Techniques:** `stepBack()` in `src/core/selection.js` serves both Esc and Left. `quickOpen()` builds the shared button, and `src/core/module-guide/browse.js` filters and sorts modules.
- **Verification:** Unit tests, the frontend build, and browser checks with `tests/navigation.browser.cjs` and related tests.
- **References:** Branch `cursor/044-navigation-modules-and-open-buttons-e681`, built from `cursor/043-explorer-link-and-clipboard-e681`.

## 2026-12-29 — Combined redesign and saved versions

- **Changes:** The nine redesign steps from 036 to 044 were gathered into one pull request into `main`. Each step and the state of `main` before them received a Git tag, listed under [Saved versions](06-development-and-deployment.md#saved-versions).
- **Decisions and reasons:** The owner accepted the layout experiment and wanted one merge while keeping every intermediate version easy to revisit.
- **Alternatives considered:** Merging the nine pull requests one at a time, and squash merging, which would fold the steps into a single commit.
- **Techniques:** Annotated Git tags point to the last commit of each step. The combined branch keeps all of those commits for a merge commit. `tests/account-reset.browser.cjs` now expects the Select item in the challenge menu.
- **Verification:** Unit tests, the frontend and Worker builds, and the full set of browser tests.
- **References:** Branch `cursor/045-combined-redesign-e681`, built from `cursor/044-navigation-modules-and-open-buttons-e681`.

## 2026-12-29 — Customisable AI templates, topic import, and Item export

- **Changes:** AI templates ask for research and offer Guided and Quick workflows, presets, and six ordered settings. Importing a generated challenge opens a pre-filled creation form. **Import item** adds one generated topic or exported Item anywhere in a challenge, and **Export item** saves an Item to a file. Failed imports offer a fix request for the AI.
- **Decisions and reasons:** The owner wanted better researched, more detailed material and a way to build challenges one topic at a time. One main Item per import and a single entry point on the challenge page keep the flow simple.
- **Alternatives considered:** A separate stored template for every combination of settings, and an import option inside every Item.
- **Techniques:** `preferences.js` defines each option once and `buildPrompt()` assembles the prompt. Item files use the distinct `learnium-2-item` format, and exports reuse the Community content adapters to validate untrusted files and drop progress.
- **Verification:** Unit tests, the frontend build, and browser checks with `tests/item-transfer.browser.cjs` and related tests.
- **References:** Branch `cursor/046-ai-templates-and-item-transfer-e681`.

## 2026-12-29 — Recorded the Book Philosophy and the Study and Prepare direction

- **Changes:** Documented the Book Philosophy as a founding product principle, with pointers in the history, design, module, and glossary pages, `README.md`, `AGENTS.md`, and a dated note above the original text of the Chess blueprint. Recorded the future direction of separate Study and Prepare modes. AI templates for every module now include a Book Philosophy section, and their examples interleave lessons, demonstrations, and practice.
- **Decisions and reasons:** The owner described the interactive textbook as one of the main inspirations for the application and a reason for its flexible syllabus. AI-generated material should not separate theory from practice. For future mobile design, the owner wants phones to focus on learning, practice, and revision, with preparation on separate pages reached through a mode switch. That redesign was postponed.
- **Alternatives considered:** Making phones study-only, with no way to prepare content.
- **Techniques:** `buildPrompt()` adapts the teaching cycle to the chosen approach and amount of practice. Module guides add `studyFlow` and `exampleFlow`. The import format is unchanged. Browser tests that seeded content from the old example now use `tests/helpers/sample-challenge.mjs`.
- **Verification:** Unit tests, the frontend build, and browser checks of the module guide, Item transfer, and the sample content.
- **References:** Branch `cursor/047-book-philosophy-e681`.

## 2026-12-31 — Improvement history

- **Changes:** Added [Improvement history](15-improvement-history.md), a chronological list of improvements and new features from the chess blueprint onward. Each entry is one update, with the date and time, and uses sub-stages when the update has several parts. The handbook rules and `AGENTS.md` now ask for an entry on that page when a feature is added or improved.
- **Decisions and reasons:** The owner asked for a record of every improvement and new feature, detailed enough to show what each update contained, without a separate entry for every small change. Development history remains the detailed engineering record.
- **Alternatives considered:** Adding times to every development-history entry, and recording every commit separately.
- **Techniques:** Times come from commit and merge times, converted to UTC. Features merged on 27 December and later left out of `main` are recorded and marked as not in the current application.
- **Verification:** Documentation only.
- **References:** Branch `cursor/048-improvement-history-e681`.

## 2026-12-31 — Handover for the next developer

- **Changes:** Added [Handover](16-handover.md), the starting page for a developer who has not seen the project. It records the current status, how to continue, and when the page itself must be updated. The handbook contents, `AGENTS.md`, and History and future now point to it.
- **Decisions and reasons:** The owner wants every developer to leave a current handover, so a replacement can continue by reading it. The page is updated for a large change, a change in direction, or a change in status. Small fixes do not require a rewrite. Other handbook pages, including the module rules and template, are still updated whenever the change affects them.
- **Alternatives considered:** Updating the handover after every change, and copying the full handbook into the handover.
- **Verification:** Documentation only.
- **References:** Branch `cursor/049-handover-e681`.

## 2026-12-31 — Restored the last Cursor handbook version

- **Changes:** Restored [Improvement history](15-improvement-history.md) and this page to the versions from the last Cursor commit, `e113963`, which added the handover. The later origins expansion of the improvement history was withdrawn, including the duplicated “Expanded the recorded origins” entry that had been appended here.
- **Decisions and reasons:** The owner asked to return to the last Cursor version, using a new commit rather than rewriting `main`. The earlier origins commits remain in Git history.
- **Alternatives considered:** Resetting `main` and force-pushing, which would have erased the later commits from the published branch.
- **Verification:** Documentation only. Compared the restored pages with `e113963`.
- **References:** Restored from `e113963`. The withdrawn origins commits are `35b601b` and `1b689b6`.

## 2026-12-31 — Mobile Study and Prepare

- **Changes:** Added Study and Prepare for phones and tablets about 860 px wide and below. Study is the default and is for opening existing challenges, reading, practising, revising, and marking complete. Prepare holds creation, import, edit, organise, and delete. Profile and Settings stay in both modes. Inside a challenge the bottom navigation can hide; Back and Menu remain. Chess on mobile keeps its current behaviour and uses a board-first layout. Desktop and the administration panel are unchanged.
- **Decisions and reasons:** The owner asked for mobile Study and Prepare, space-first layout, Lichess as the chess mobile reference without changing chess behaviour, and no desktop change. Features that do not consume space stay. Authoring is hidden in Study and remains available in Prepare.
- **Alternatives considered:** Applying Study and Prepare on desktop, removing advanced tools, and hiding the main navigation on every mobile page.
- **Techniques:** `src/core/mobile-mode.js` stores the mode on the device, applies it only at 860 px and below, and leaves administration outside the split. Shared syllabus, homepage, Community, Modules, and explorer authoring checks use `canAuthor()`.
- **Verification:** Unit tests, production build, and browser checks on desktop, 861 px, tablets, and a phone, including Study, Prepare, chess, dark theme, and the administration gate.
- **References:** Branch `cursor/stage2-mobile-study-prepare-f2aa`.

## 2026-12-31 — Mobile Back, Menu, and one-screen tools

- **Changes:** On phones and tablets, the phone or browser Back control now takes the same one step back as **Back**. The floating file-explorer book icon is removed on those widths; **Menu** and **Contents** open the explorer. The dark top bar is hidden on mobile learner pages. Main pages use a short utility row, and deeper pages use **Back** and **Menu**. Chess, Coding Workspace, Interactive Cube, and other wide activities keep the main tool in one screen, with the remaining details scrolling below. Desktop and the administration panel are unchanged.
- **Decisions and reasons:** The owner reviewed Study and Prepare and asked for these mobile refinements before deeper work. Space stays the priority. Chess behaviour is unchanged.
- **Alternatives considered:** Keeping the book icon, leaving the top bar on every mobile page, and letting chess pages scroll as a whole.
- **Techniques:** `src/core/mobile-mode.js` keeps one history trap while an in-app Back step or overlay is available, and hash routes still use the browser history. Mobile CSS locks board and wide-tool pages to the viewport.
- **Verification:** Unit tests, production build, and browser checks on a phone, a tablet width, and desktop, including chess Solve and Analyse, a Coding Workspace, and an Interactive Cube.
- **References:** Branch `cursor/mobile-nav-viewport-f2aa`.

## 2026-12-31 — Mobile header space and controls

- **Changes:** On phones and tablets, learner pages no longer keep the empty top space that belonged to the removed file-explorer book icon. Nested pages use one header row: **Back** and **Contents** on the left, and **Mark complete** and **Menu** on the right when those actions are present. The location path sits directly below that row, and the header stays in view while a reading page scrolls. On a phone about 480 px wide and below, Prepare moves **Edit** and **Delete** into **Menu** so the header does not wrap. Wider tablets keep those icons in the header. Desktop and the administration panel are unchanged.
- **Decisions and reasons:** The owner asked to remove the empty space and rearrange the basic buttons for easier mobile use. The header stays compact so a note or chessboard starts sooner. Desktop keeps its previous layout.
- **Alternatives considered:** Leaving the old book-icon padding, letting the header buttons wrap onto a second row, and hiding the Back label on every phone.
- **Techniques:** Mobile CSS overrides the old explorer padding and arranges the existing header controls. `placePageMenus()` puts **Menu** with the activity actions. On a narrow Prepare screen, **Menu** offers Edit and Delete when those header icons are hidden.
- **Verification:** Unit tests, production build, and browser checks on a phone, tablet widths, 861 px, and desktop, including Study, Prepare, a chess diagram, a note, and a scrolled reading page.
- **References:** Branch `cursor/mobile-header-space-f2aa`.

## 2027-01-01 — Withdrew the mobile version and moved it to the last stage

- **Changes:** Removed the mobile Study and Prepare work from pull requests #52, #53, and #54. Phones and tablets again use the earlier layout: the top bar, the bottom navigation, the file-explorer book icon, and studying and preparing on the same pages. The handbook now records the stage order as existing tools, extra useful tools, the language module, then app name and terminology after Version 1, with mobile usability last. Earlier history entries stay.
- **Decisions and reasons:** The owner decided that building the mobile version first meant redesigning it again whenever the rest of the app changed. Mobile work waits until the other stages are ready. Only those three mobile pull requests were undone. The older phone layout stays.
- **Alternatives considered:** Keeping the mobile version and continuing to refine it, resetting `main`, and removing the earlier phone layout as well.
- **Techniques:** The three mobile commits were reverted with new commits, so the earlier history on `main` stays. The stage order is recorded in [Handover](16-handover.md#what-to-do-next).
- **Verification:** The restored tree matched `d8ea07d` before the handbook order update. `npm test` passed 100 tests, and `npm run build` succeeded. Browser checks covered a phone, 860 px, 861 px, and desktop, including the top bar, bottom navigation, book icon, Add and Import, the file explorer, a saved challenge after reload, Settings, and the administration gate. The navigation and explorer browser tests also passed.
- **References:** Branch `cursor/undo-mobile-version-f2aa`.

## 2027-01-02 — Tools catalog

- **Changes:** Added **Tools** after **Modules** on the desktop left rail, and as a sixth tab on the phone and tablet bottom bar at 860 px and below. The Tools page is a catalog of current tool types: Common Tools, Specialised Tools grouped by discipline, then Quiz & Practice Tools. Each tool has a short description, a note that it is added or imported inside a challenge, and a link to the Modules pages. General is listed with no specialised tools. Web Development includes Code files as Import only. Shared catalog data lives in Core. Modules keep their own specialised types and descriptions. Modules page instructions and AI templates are unchanged.
- **Decisions and reasons:** The owner asked for a catalog of tool types, not a library of saved entries from challenges, and chose the sixth phone tab. A catalog of saved quizzes or puzzles across challenges would cut across the syllabus. The Modules pages remain the full guides.
- **Alternatives considered:** Keeping five phone tabs and placing Tools only on desktop, listing saved entries from challenges, and copying the Modules page tool lists into each module.
- **Techniques:** `src/core/tools-catalog.js` builds the catalog from Core shared types and each registered module's `types` and guide. `#/tools` loads only when opened, in the same way as Modules. Chess, Web Development, and Rubik's Cube now export `types` on the module.
- **Verification:** `npm test` and `npm run build`. Browser checks on desktop, 920 px, 860 px, 861 px, 390 px, and 320 px, including the bottom bar, Modules, My challenges, Community, Announcements, Dashboard, reload of `#/tools`, and a Modules guide link from the catalog.
- **References:** [Pull request #56](https://github.com/Emesteea/Learnium-2/pull/56), branch `cursor/tools-catalog-23bf`.

## 2027-01-02 — Tools catalog order, guides, and group tabs

- **Changes:** The Tools page now shows one group at a time, in this order: Common Tools, Quiz & Practice Tools, then Specialised Tools grouped by discipline. Each tool explains how it works and how to use it. The note that a tool is added or imported inside a challenge remains. Shared tool implementations are unchanged. Add and Import menus keep their own order.
- **Decisions and reasons:** The owner asked for the catalog order, detailed instructions from the existing Modules guide text, and separate tabs so a learner can open one group without scrolling past the others. Catalog copy starts from the Modules guide descriptions and adds only instructions already written in those guides, the user guide, module READMEs, or the tool itself.
- **Alternatives considered:** Keeping all three groups on one long page, and rewriting tool behaviour that the app does not already document.
- **Techniques:** `src/core/tools-catalog.js` stores the shared explanations and extra specialised sentences. The page tabs use the existing `challenge-tab` controls. `#/tools` opens Common Tools. `#/tools/practice` and `#/tools/specialised` open the other groups.
- **Verification:** `npm test` and `npm run build`. Browser checks on desktop, 390 px, and 320 px, including the three tabs, the detailed tool text, the added-inside-challenge note, a Modules guide link, and the unchanged Add menu order.
- **References:** Branch `cursor/tools-catalog-details-23bf`.

## 2027-01-02 — Record the Tools catalog guides pull request

- **Changes:** Recorded [pull request #57](https://github.com/Emesteea/Learnium-2/pull/57) for the Tools catalog order, guides, and group tabs.
- **References:** Branch `cursor/tools-catalog-details-23bf`.

## 2027-01-02 — Require Tools catalog updates with tool changes

- **Changes:** Whenever a tool is created or changed, `AGENTS.md` and the handbook now require updating the Tools catalog in the same change, including that tool's how-it-works and how-to-use text. The Modules guide and AI template requirement remains. This is a documentation rule correction. Product behaviour is unchanged.
- **Decisions and reasons:** The owner asked for the catalog update rule on the same pull request as the catalog guides. The canonical handbook place is the existing Module guide and AI template section, which already owns the same-change guide rule. `AGENTS.md` states the essential rule and links there. Pages that already restated the guide rule now include the catalog requirement and point at that section.
- **Alternatives considered:** Adding the catalog rule only to `AGENTS.md`, and repeating the full rule on architecture, user guide, and shared-utilities pages.
- **Techniques:** Extended the existing same-change sentences in `AGENTS.md`, [Module development](11-module-development.md#module-guide-and-ai-template), [Design and modules](05-design-and-modules.md#module-rules), the [handover](16-handover.md), and [`templates/module/README.md`](../../templates/module/README.md).
- **Verification:** `npm test` and `npm run build`.
- **References:** [Pull request #57](https://github.com/Emesteea/Learnium-2/pull/57), branch `cursor/tools-catalog-details-23bf`.

## 2027-01-02 — Tools catalog expanders

- **Changes:** Each Tools catalog card now starts collapsed, showing the tool name and the short description. Expanding a card shows the full how-it-works and how-to-use text, the added-or-imported note, and the Modules guide link. The three tabs and their order stay the same. Shared tools themselves are unchanged.
- **Decisions and reasons:** After pull request #57, the owner asked for each tool to be simply expandable, with only the short detail shown until it is expanded. One tool opens at a time so the page stays simple on a phone. The short description is the first how-it-works sentence already stored on the catalog entry.
- **Alternatives considered:** Leaving every tool fully open, as after pull request #57, and allowing several tools to stay open together.
- **Techniques:** Native `details` and `summary` markup in `src/core/tools-catalog.js`. `src/core/tools-catalog-view.js` closes the other tools when one opens, and closes any open tool when the tab changes.
- **Verification:** `npm test` and `npm run build`. Browser checks on desktop and a phone, including collapsed short detail, expanded full detail, and the three tabs.
- **References:** Branch `cursor/tools-catalog-expand-3be3`.

## 2027-01-02 — Record the Tools catalog expanders pull request

- **Changes:** Recorded [pull request #58](https://github.com/Emesteea/Learnium-2/pull/58) for the Tools catalog expanders.
- **References:** Branch `cursor/tools-catalog-expand-3be3`.

## 2027-01-02 — Tools catalog search, filters, and views

- **Changes:** The Tools page now has search, a filter, sorting, and grid, list, and table views, matching the Modules page controls. The three tabs, collapsed short details, and expand for full details remain. A search or filter can open the matching group so a learner can reach one tool without scrolling past the others.
- **Decisions and reasons:** After pull request #58, the owner asked for the same kinds of browsing controls Modules already offers. Search first matches a tool's name, short description, group, or discipline, so typing a tool name reaches that tool. If that finds nothing, the search also looks through the how-it-works and how-to-use text. Tools starts in the list, which keeps the current stacked cards. The filter separates tools added inside a challenge from Import-only tools.
- **Alternatives considered:** Searching only inside the open tab, and starting Tools in the grid like Modules.
- **Techniques:** `browseTools()` in `src/core/tools-catalog.js` filters and sorts the catalog. The page reuses the Modules-style controls and the shared view switcher, with a remembered `view:tools` choice.
- **Verification:** `npm test` and `npm run build`. Browser checks on desktop and a phone, including search, a filter, a non-default view, the three tabs, and expand for full details.
- **References:** Branch `cursor/tools-catalog-browse-3be3`.

## 2027-01-02 — Record the Tools catalog browse pull request

- **Changes:** Recorded [pull request #59](https://github.com/Emesteea/Learnium-2/pull/59) for Tools catalog search, filters, and views.
- **References:** Branch `cursor/tools-catalog-browse-3be3`.

## 2027-01-02 — Specialised Tools module list

- **Changes:** The Specialised Tools tab now starts as a list of modules. Expanding a module shows that module's specialised tools. Each specialised tool still starts collapsed with a short detail and expands for the full guide. Search, filters, sorting, views, and the Common Tools and Quiz & Practice Tools tabs stay in place.
- **Decisions and reasons:** After pull request #59, the owner asked for the Specialised Tools tab to open as a module list, so a learner sees the disciplines first. A search or filter still opens the matching module, so one tool remains easy to reach. One module and one tool stay open at a time.
- **Alternatives considered:** Leaving every module's tools visible under the module name, as after pull request #59.
- **Techniques:** Each discipline is a `details` element in `src/core/tools-catalog.js`. `src/core/tools-catalog-view.js` closes the other modules when one opens, and a search or filter opens the matching module.
- **Verification:** `npm test` and `npm run build`. Browser checks on desktop and a phone, including the collapsed module list, one expanded module, a collapsed specialised tool, and the other two tabs.
- **References:** Branch `cursor/tools-specialised-modules-3be3`.

## 2027-01-02 — Record the Specialised Tools module list pull request

- **Changes:** Recorded [pull request #60](https://github.com/Emesteea/Learnium-2/pull/60) for the Specialised Tools module list.
- **References:** Branch `cursor/tools-specialised-modules-3be3`.

## 2027-01-02 — Tools overview side panel

- **Changes:** The Tools side panel overview now follows the open tab, an expanded module, and an expanded tool. Counts and names match the modules and tools shown after switching tabs, expanding or collapsing, searching, filtering, sorting, and changing views. Collapsing a tool returns the overview to the current module or tab. The preview close button collapses the open tool. A search or filter that matches several modules leaves those modules collapsed, so the overview can count every matching module and tool. Shared tools themselves are unchanged.
- **Decisions and reasons:** After pull request #60, the owner reported that the Tools overview did not update when switching between modules and items, and asked for the whole tab and its overview behaviour to be more accurate. The previous panel ignored a collapsed tool, left a closed module's open tool in the preview, titled Common Tools and Quiz & Practice Tools as "Tools", and after a search that matched several modules described only the first open module.
- **Alternatives considered:** Leaving the overview tied only to an expanded tool, and auto-opening every module that a search or sort matched.
- **Techniques:** `toolsCatalogOverview()` in `src/core/tools-catalog.js` builds the overview from the modules and tools on the open tab. `src/core/tools-catalog-view.js` reads the open module and tool, updates the panel on every expand and collapse, and binds the preview close button. Sort no longer counts as a search, so sorting keeps the module list collapsed.
- **Verification:** `npm test` and `npm run build`. Browser checks on desktop and a phone, including tab switches, module and tool expand and collapse, search, filters, views, and the overview counts.
- **References:** Branch `cursor/tools-overview-panel-c413`.

## 2027-01-02 — Record the Tools overview side panel pull request

- **Changes:** Recorded [pull request #61](https://github.com/Emesteea/Learnium-2/pull/61) for the Tools overview side panel.
- **References:** Branch `cursor/tools-overview-panel-c413`.

## 2027-01-02 — Note and Lesson reading tools

- **Changes:** Notes stay one scrollable page. Lessons can hold several pages inside one syllabus entry, with Next and Previous. Both tools can highlight a word or passage in several colours, attach a short comment, and turn a selection into a bordered code block. A Lesson can use heading levels and numbering, and shows a table of contents from page titles and headings. Existing notes and single-page lessons keep their current text. Item is unchanged. The Note and Lesson editor is no longer wrapped in a label, so clicking the text does not turn on Bold. The Modules guides, AI templates, Tools catalog, and handbook were updated in the same change.
- **Decisions and reasons:** The owner asked for these Note and Lesson improvements and left the UI arrangement to the implementer. Shared Common Tools stay in Core. A Lesson keeps `content` so older single-page lessons, previews, and backups stay readable, and stores `pages` only when there is more than one page. Heading numbers are shown while studying and are not written into the saved heading text.
- **Alternatives considered:** Making each lesson page a separate syllabus entry, and requiring every existing lesson to be rewritten into a pages array.
- **Techniques:** Shared helpers in `src/core/syllabus/reading.js`, editor controls in `src/core/syllabus/components/reading-editor.js`, and the study view in `src/core/syllabus/features/reading-view.js`. `sanitizeRichText()` now keeps highlights, comments, `h4`, and code blocks.
- **Verification:** `npm test` and `npm run build`. Browser checks on desktop and a phone for a Note, a multi-page Lesson, highlight and comment, code format, headings, and the table of contents.
- **References:** Branch `cursor/note-lesson-improvements-57be`.

## 2027-01-02 — Record the Note and Lesson reading tools pull request

- **Changes:** Recorded [pull request #62](https://github.com/Emesteea/Learnium-2/pull/62) for the Note and Lesson reading tools.
- **References:** Branch `cursor/note-lesson-improvements-57be`.

## 2027-01-02 — Note and Lesson writing and reading tools

- **Changes:** Lesson Previous and Next now sit in a fixed bar at the bottom of the right panel, under a table of contents that scrolls on its own. A Note uses the same bottom bar without Previous and Next. Edit mode is for writing: tables pasted from Word or Excel, images that can be resized and placed, paragraph and column settings, text colour, a few fonts, code blocks, and find and replace. After Save changes, reading mode can highlight, comment, and find. Reading-mode changes stay until Save changes or Discard. Leaving with unsaved reading changes asks whether to save. Existing notes and lessons keep their current text. Item is unchanged. The Modules guides, AI templates, Tools catalog, and handbook were updated in the same change.
- **Decisions and reasons:** The owner asked for these Note and Lesson changes and left the UI arrangement to the implementer. Shared Common Tools stay in Core. Highlight and comment belong to reading mode so edit mode stays a writing surface. Reading drafts stay in memory until the learner saves or discards them.
- **Alternatives considered:** Saving highlights as soon as they are made, and keeping Previous and Next inside the lesson article.
- **Techniques:** `sanitizeRichText()` now keeps tables, column blocks, colour and font marks, paragraph alignment, and image size and placement. The writing editor is in `src/core/syllabus/components/reading-editor.js`. The reading view and bottom bar are in `src/core/syllabus/features/reading-view.js`.
- **Verification:** `npm test` and `npm run build`. Browser checks on desktop and a phone for the lesson panel bar, tables, images, layout, colour, fonts, reading-mode highlight and comment, unsaved reading changes, and find and replace.
- **References:** Branch `cursor/note-lesson-reading-tools-57be`.

## 2027-01-02 — Record the Note and Lesson writing and reading tools pull request

- **Changes:** Recorded [pull request #63](https://github.com/Emesteea/Learnium-2/pull/63) for the Note and Lesson writing and reading tools.
- **References:** Branch `cursor/note-lesson-reading-tools-57be`.

## 2027-01-02 — Remove top Previous and Next from Note and Lesson

- **Changes:** A Note no longer shows Previous, a page count, or Next. A Lesson keeps Previous and Next only in the bottom bar of the right panel. The earlier title-bar controls above the note or lesson are gone. Other activity types keep their sibling Previous and Next.
- **Decisions and reasons:** The owner asked for Lesson Previous and Next in the fixed bottom bar, and the desktop screenshots still showed Previous, a page count, and Next above the content. A Note has one page, so those controls do not belong on a Note at all.
- **Alternatives considered:** Leaving the title-bar sibling controls in place because they move between syllabus entries rather than lesson pages.
- **Techniques:** `renderActivity()` in `src/core/syllabus/features/workspace.js` omits the title-bar sibling navigation for notes and lessons, and binds those buttons only when they are present.
- **Verification:** `npm test` and `npm run build`. Desktop and phone checks that a Note shows no Previous or Next, and that a Lesson shows Previous and Next only in the bottom bar.
- **References:** Branch `cursor/note-lesson-reading-tools-57be`. Pull request #63.

## 2027-01-02 — Note and Lesson options bar, comments, and copy

- **Changes:** The Note and Lesson bars that hold highlight, comment, and similar actions are now the edit mode options bar and the reading mode options bar. Both stay sticky above the content. The bottom Previous and Next bar is the control bar. Save and Discard are small icons on the reading mode options bar, with no text, and those text buttons are gone from the bottom bar. A Note no longer shows a bottom bar, because it has no Previous and Next. Lesson table of contents titles show numbering, and a page numbering setting sits beside heading numbering. Both options bars can copy the whole page. Each code block has its own copy control, and code text is matrix green. A comment appears as a small icon above the selected word. Clicking the icon opens the comment in its own plate. Clicking elsewhere or scrolling hides an unlocked plate. A lock on the plate keeps it open, and a locked comment may overlap the content behind it. Highlight colours sit in one Highlight dropdown. Existing notes and lessons keep their current text. Item is unchanged. The Modules guides, AI templates, Tools catalog, and handbook were updated in the same change.
- **Decisions and reasons:** The owner asked for these names and controls after pull request #63. Page numbering defaults to `1` when a lesson has no saved setting, so existing table of contents titles show numbers without rewriting the lesson text. Comment icons, plates, and copy buttons are display controls and are stripped before save.
- **Alternatives considered:** Leaving Save and Discard as text on the bottom bar, and keeping separate highlight colour buttons.
- **Techniques:** Shared helpers in `src/core/syllabus/reading.js` and `src/core/syllabus/reading-chrome.js`. The writing editor is in `src/core/syllabus/components/reading-editor.js`. The reading view is in `src/core/syllabus/features/reading-view.js`. `sanitizeRichText()` drops copy buttons and comment chrome if they reach a save.
- **Verification:** `npm test` and `npm run build`. Browser checks on desktop and a phone for sticky options bars, Save and Discard icons, contents numbering, copy controls, green code, comment icons and plates, and the Highlight dropdown.
- **References:** Branch `cursor/note-lesson-options-bar-d5e2`.

## 2027-01-02 — Record the Note and Lesson options bar pull request

- **Changes:** Recorded [pull request #64](https://github.com/Emesteea/Learnium-2/pull/64) for the Note and Lesson options bar, comments, and copy.
- **References:** Branch `cursor/note-lesson-options-bar-d5e2`. Pull request #64.

## 2027-01-02 — Lesson contents heading numbers and comment icon placement

- **Changes:** The Lesson table of contents keeps heading numbers when heading numbering is on, beside the page title numbers from page numbering. A comment icon now sits fully above the commented word, with the plate, auto-hide, and lock unchanged.
- **Decisions and reasons:** The contents screenshots showed numbered page titles and unnumbered headings because that test lesson had heading numbering set to None. Heading numbers already belong in the contents when the setting is on. The comment icon overlapped the top of the highlighted word, so the icon now sits in space above the word.
- **Alternatives considered:** Numbering contents headings even when heading numbering is None.
- **Techniques:** `lessonToc()` already supplies heading prefixes from `headingNumbering`. The comment icon placement is in the `.reading-comment-host` and `.reading-comment-icon` rules.
- **Verification:** `npm test` and `npm run build`. Desktop and phone checks of Lesson contents with both numbering settings on, and a desktop check that the comment icon sits above the word.
- **References:** Branch `cursor/note-lesson-options-bar-d5e2`. Pull request #64.
