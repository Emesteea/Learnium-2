# Improvement history

This page lists the improvements and new features in Learnium, from the earliest dated record. Each entry is one improvement. Related commits and small follow-up fixes are folded into that entry. When one paragraph would leave out changes that matter, the entry is split into sub-stages.

This is the readable record of what was added. [Development history](09-development-history.md) keeps the fuller engineering record, including decisions, alternatives, techniques, and small corrections. [History and future](07-history-and-future.md) summarises the main stages of the project.

Times are in UTC. Where only a date is known, the entry says so. The date of the first idea is not recorded.

## Adding an entry

When a change adds or improves a feature, append an entry to the end of this page in the same change, and keep every earlier entry. Use the heading `## YYYY-MM-DD HH:MM UTC — Short title`, or `## YYYY-MM-DD (time not recorded) — Short title` when the time is unknown. Describe what changed and why, at enough detail that a later reader can see what the improvement contained. Use sub-stages when the update has several distinct parts. Leave out small internal fixes unless a learner or developer would notice them; if they belong to an improvement, mention them inside that entry. A change that is only a small correction does not need an entry here, but it still needs an entry in [Development history](09-development-history.md).

## Undated — The first idea and the early platform plans

The project began with a personal goal of spending a year improving at chess, keeping lessons, exercises, and progress together. The date of that idea is not recorded.

Early **Personal Learning Platform** blueprints then widened the idea to several subjects and several profiles. They proposed one shared core, exercise catalogues, schedules, and reusable learning templates. The chess blueprint names four of those documents: `Personal_Learning_Platform_Full_Project_Blueprint_v1.docx`, `Personal_Learning_Platform_Blueprint_v1_1.docx`, `Personal_Learning_Platform_Blueprint_v1_3.docx`, and `Personal_Learning_Platform_Blueprint_v2_0_Draft.docx`. Their dates are not in this repository.

One of the ideas that most shaped the later design was an advanced, interactive textbook: theory, then a way to explore it, then practice, inside the same book. That idea is now recorded as [the Book Philosophy](01-product-overview.md#the-book-philosophy).

## 2026-12-18 (time not recorded) — Chess training blueprint

The Personal Chess Training App blueprint, version 1.1, described a single-user chess application. The learner would organise challenges into nested Items and add Puzzles, Lines, Diagrams, Games, and Notes. The curriculum and completion stayed under the learner's control. Training results were separate records and did not imply mastery.

The first release left out general learning, multiple profiles, accounts, synchronisation, a chess engine, a fixed curriculum, AI-generated lessons, and native apps. The plan used browser storage, versioned backups, Excel imports, and standard chess notation. The blueprint was amended on 19 December 2026. See the [Chess training blueprint](../../Chess_Training_App_Blueprint_v1_1.md).

## 2026-12-21 07:11 UTC — Chess Notebook

**What changed.** Chess Notebook MVP v1.0 was the first working application. A learner could build a nested chess syllabus and add puzzles, lines, diagrams, games, and notes. Each position opened on an interactive board for viewing, training, or analysis. Training followed the main line of a move sequence. The app saved data in the browser, imported material from an Excel workbook, and could download or automatically save backups.

**Same day.** GitHub Pages deployment was set up at 07:25 UTC. Later the same day, note images and dialog closing were fixed, and the note viewer and navigation were improved.

**Why.** The blueprint needed a working chess syllabus before any wider platform. Chess Notebook stayed a standalone application, and Learnium 2 can still restore its backups.

## 2026-12-21 09:51 UTC — General Learning Notebook

**What changed.** A separate General Learning Notebook provided the same kind of syllabus for any subject: nested Items, Lessons, Notes, Quizzes, Flashcards, Exercises, and Materials, with Excel imports and backups.

**Why.** Other subjects needed the notebook idea without a chessboard. It followed the Chess Notebook interface, kept its own database, and did not include profiles or chess. GitHub Pages deployment and a viewer layout improvement followed the same day. Learnium 2 can import its backups.

## 2026-12-25 16:44 UTC — The first Learnium

The two notebooks repeated the homepage, challenge management, and storage. The first Learnium was built as a shared platform that could host specialised modules. It is not the current application, but it established the idea of one container with separate disciplines.

### Sub-stage 1 — 16:55 to 18:48 UTC — Container and challenge management

The application shell, address-based navigation, and placeholder pages came first. Challenge storage followed, with a catalogue of Chess and General Learning, and creating, listing, editing, completing, and deleting challenges. Core owned the database. A challenge whose discipline was unknown kept its discipline identifier.

### Sub-stage 2 — 19:01 to 19:25 UTC — Module contract and previewer

Modules received a contract and a starter kit. They were discovered automatically when the application was built, and a Module Previewer could open a module against a test challenge. Duplicate or incompatible modules were rejected.

### Sub-stage 3 — 2026-12-26 05:24 to 09:37 UTC — Durable storage and Google Drive

Challenge storage became durable, with a change journal, deletion markers, integrity checks, and JSON export. Google Drive connection, incremental synchronisation, diagnostics, recovery snapshots, and conflict resolution followed. Drive files lived in a hidden application folder. After a page refresh, the app tried to restore access and asked the learner to reconnect if needed.

### Sub-stage 4 — 09:59 to 10:22 UTC — Chess inside the platform

Chess Notebook was adapted as the first Learnium's Chess module in three steps: mounting the module, adding the nested syllabus and forms, and adding the board, training, analysis, import, and export. Chess used the platform's storage. It did not automatically import data from the standalone Chess Notebook. General Learning Notebook stayed a separate reference application.

Learnium 2 later replaced this platform's module kit, automatic discovery, and separate module storage with a simpler design. The reasons are in [History and future](07-history-and-future.md).

## 2026-12-26 18:26 UTC — Learnium 2 begins

Learnium 2 was built directly from Chess Notebook. During the same evening it became a multi-discipline application with one shared syllabus.

### Sub-stage 1 — 18:26 UTC — Shared Core and Chess

The first Learnium 2 had a shared Core, a Chess module, a module template, and dashboards. Chess was the only discipline available at first. General, Web Development, Mathematics, Rubik's Cube, and Music were listed as under development. Chess Notebook's features, database, and backups were kept. Modules became a simple exported object registered in one list, replacing the first Learnium's module kit.

Dashboards are drawn by Core from plain data supplied by each module, so every discipline shares one appearance and Core does not need to understand each discipline's records.

### Sub-stage 2 — 19:20 UTC — General

General Learning Notebook's syllabus, lessons, notes, quizzes, flashcards, exercises, and materials became the General module, including import of backups from the standalone notebook. At this stage the syllabus code lived inside General.

### Sub-stage 3 — 20:14 UTC — Web Development

Web Development added lessons, a coding studio, coding exercises, projects, a library, and developer utilities. The first version used separate tabs. Code ran in a sandbox that could not reach Learnium's page or storage. A follow-up improved saving when leaving and returning to the module.

### Sub-stage 4 — 20:42 UTC — Shared interactive syllabus

General's syllabus moved into Core. Every discipline was meant to offer the same nested syllabus, with **Add** and **Import** at every level and specialised tools in the same menus. Web Development was converted from tabs to this syllabus, and the module template was updated to use it. Content saved by the earlier tab layout was converted. Chess kept its own syllabus code while following the same pattern for the learner.

### Sub-stage 5 — 21:10 UTC — Rubik's Cube

Rubik's Cube added an interactive 3×3 cube, algorithms, exercises, and solve timers on the shared syllabus. A follow-up fixed layout and reset behaviour. Only the 3×3 cube is supported. Saved content includes a puzzle identifier so other cube types can be added later.

## 2026-12-26 22:30 UTC — Google Drive synchronisation

**What changed.** Learners could optionally synchronise every module through their own Google Drive. Saving on the device stayed independent of Drive. Synchronisation tracked offline changes, uploaded only what had changed, stored attachments separately, resolved conflicts, and kept recovery snapshots. A Cloudflare service renewed Google access automatically, so the learner did not have to reconnect after the access expired.

**Follow-up at 23:00 UTC.** The manual service-address field was removed from the Google Drive dialog. Learnium uses the deployed service by default, and an address can still be set for development.

**Why.** The first Learnium could require a manual reconnect after access expired. Learnium 2 kept the existing database layout so Chess Notebook data stayed compatible.

## 2026-12-26 23:01 UTC — Public help, privacy, and terms

**What changed.** Help & About, a Privacy Policy, and Terms of Service were published as pages that can be opened without signing in, and linked from the application and from the Google Drive connection screen.

**Why.** The public policy addresses were needed for Google sign-in branding. The privacy policy can be read without JavaScript. A Google Search Console verification file was added at 23:10 UTC so the owner could verify the published site.

**Follow-up at 23:25 UTC.** Downloaded backups, automatic folder backups, and the Chess import template used Learnium 2 filenames. Older backups remained restorable, and automatic backups kept the five newest copies under either name.

## 2026-12-27 03:34 UTC — Profiles, Google sign-in, and selective backups

**What changed.** An account could hold up to three separate profiles, each with its own challenges, content, progress, and preferences. Learners could sign in with Google or continue without signing in. Backups could export or restore selected profiles. Signed-in users could send feedback by email.

**Why.** The default profile kept the existing database, so current users kept their data. One Google account synchronised all of its profiles through one Drive. Follow-up fixes corrected the profile menu and mobile branding, and made automatic backups include every profile.

## 2026-12-27 04:59 UTC — Project handbook

**What changed.** The Learnium 2 handbook was added for users and developers, and `AGENTS.md` was added for coding assistants. The chess blueprint was marked as a historical document, and outdated module notes were corrected.

**Why.** The current application and handbook define the project. Earlier plans remain background only.

## 2026-12-27 05:57 UTC — Community challenges

**What changed.** A free Community section let learners publish, discover, and copy challenges. It included favourites, likes, comments, reports, and moderation.

**Why.** Creators choose what to share. Progress is never published, and notes are left out unless the creator includes them. A copied challenge is independent and remains if the original is removed. Published files are stored in the creator's Google Drive, and the catalogue is stored in the existing free Cloudflare database.

## 2026-12-27 07:36 UTC — Administration, usage statistics, and in-app feedback

**What changed.** An administration dashboard added usage statistics, user management, announcements, moderation, and service checks. Feedback moved into the application, with replies. Publications, comments, and feedback used the active profile's name, with an option to appear under a generated name.

**Why.** Administrative permission is checked on the server for every request. Learners can turn usage statistics off. A follow-up kept scheduled announcements hidden until their start time and corrected the statistics totals.

## 2026-12-27 10:01 UTC — Separate accounts and Google Drive

**What changed.** Signing in with Google and connecting Google Drive became separate steps. A welcome page offered **Continue with Google** or **Continue as guest**. New accounts could name a profile and connect Drive, or finish later. Guest data transferred into the account. Signing out hid that account's data on the device. A warning appeared when Drive was disconnected or nearly full, and a storage manager could export, permanently delete, and restore challenges.

**Why.** Signing in had also connected that Google account's Drive. Sign-in now asks only for basic identity. Profiles are stored with the Learnium account, so they are available on another device before Drive is connected. One account connects to one Drive, which may belong to the same Google account or another one. Existing users kept their data.

**Related work in the same update.** The handbook was consolidated: this development history and the shared utilities reference were added, and detailed guides were moved into the handbook so each rule has one place. Transferring guest data from the original workspace also kept the shared Chess Notebook database, because the earlier Chess Notebook app uses that same database in the browser.

## 2026-12-27 15:12 UTC — Background sync, filters, Community tabs, and Announcements

This update made everyday use faster and added the public notice board.

### Sub-stage 1 — Background synchronisation and challenge filters

A profile with local data opened immediately while Drive synchronised in the background. A failed synchronisation showed a notice that did not block the page. Switching profiles showed the selected profile's name. The homepage gained search, filters, and grouping, and challenges gained optional category and difficulty.

**Why.** Startup had blocked the page for up to five seconds. A loading screen remained only for the first download of an empty profile. A later small correction kept the filter controls in place and hid the failure notice after sign-out.

### Sub-stage 2 — Official and community challenges

Community gained **Official Challenges** and **Community challenges** tabs. **Discover** stayed the default and showed official challenges first. Official challenges use a purple card and a badge for the Learnium team.

### Sub-stage 3 — Announcements

An announcement service supported drafts, approval, scheduling, expiry, media, reactions, comments, polls, and questions. **Announcements** was added beside **Community**, with unread counts. Guests could open an announcement from a direct link. An administrator role could be assigned. Earlier banner announcements remained available.

## 2026-12-27 17:12 UTC — Shared tools, navigation, and discipline tools that later left main

These changes were merged on 27 December, then `main` returned to the version from before them. They are not in the current application. The work is kept on `cursor/keep-current-main-e681`. The later tool-group updates started again from the Announcements version. They are listed here because they were real improvements at the time.

### Sub-stage 1 — 17:12 UTC — Common Tools and challenge packages

Every module received a shared set of tools: Items, Notes, Lessons, References, Links, Tasks, Milestones, Timetable, and Drawing. Quizzes, flashcards, and exercises stayed available as shared practice tools. Notes and Lessons were distinguished, images were stored as compressed attachments, a shared image viewer was added, the syllabus was made more compact, and a challenge could be exported and imported as a package.

### Sub-stage 2 — 17:27 UTC — Dashboard, side navigation, and Help

A collapsible side navigation, a phone drawer, and a compact bottom bar were added. Overall progress moved to a Dashboard. A challenge opened with Syllabus, Practice, and Progress tabs. Settings were regrouped, and in-app Help with search was added.

### Sub-stage 3 — 17:28 UTC — Chess sounds, analysis, and resume

Chess gained optional sounds for moves, captures, checks, and castling. Analysis gained typed comments, board marks, and a menu to save or download the line, position, move record, and board image. A Chess challenge could resume the last activity and retry puzzles that had mistakes.

### Sub-stage 4 — 17:43 UTC — Code snippets and a full-window editor

Web Development gained Code Snippets, with editors, a sandboxed preview, copy, and expected output. Coding Workspaces and snippets could expand to the full window and return to the previous layout.

### Sub-stage 5 — 17:43 UTC — Help topics and Chess Analyse layout

Help search found the new Chess and Web Development tools. The Chess title bar kept Train and Analyse visible when the side navigation was open.

## 2026-12-27 19:27 UTC — Common Tools for every module

**What changed.** Every module offered the same four Common Tools: Item, Note, Lesson, and Reference. Material was renamed Reference on screen, while existing Material entries stayed readable. Tools outside that set stayed with their module. Add and Import showed Common Tools first. New challenges selected General by default, with General first and the other disciplines in alphabetical order.

**Why.** This restarted the tool work from a smaller shared set, after the wider Common Tools update was no longer on `main`. Chess used the shared Excel templates for the common types and kept its own workbook for puzzles, lines, diagrams, and games.

## 2026-12-28 05:46 UTC — Administration activity and comments

**What changed.** The administration panel gained **User activity** and **Comments**, covering Community and Announcements, with filters and moderation. Comments could be hidden and restored. Announcement management moved into the panel, which opened only from the profile menu and received its own layout.

**Why.** The owner wanted one place to review each kind of activity. Favourites stayed private. Anonymous authors stayed hidden except from the owner.

## 2026-12-28 07:52 UTC — Quiz and Practice Tools

**What changed.** Quiz, Flashcards, and Exercise became a second shared group, **Quiz & Practice Tools**, in every module, including Chess. The remaining module tools were named **Specialised Tools**. Add and Import showed Common Tools, then Specialised Tools, then Quiz & Practice Tools. General showed only the two shared groups.

Module-specific extras on the shared tools were removed: Web Development's coding exercise and code extras on notes and lessons, Rubik's Cube demonstrations on notes and lessons, and both modules' starter lessons. The module template and a consistency checklist were added.

**Why.** Both shared groups stay identical in every discipline. Anything specific to a discipline belongs in a Specialised Tool.

## 2026-12-28 08:51 UTC — Modules page and AI challenge templates

**What changed.** **Modules** was added to the main navigation. Each module has a page with an introduction, purpose, instructions, and tools, plus an AI template that can be copied or downloaded. A learner can give the template to an AI assistant, then paste or upload the result to import a challenge.

**Why.** Learners needed to understand each module and to create a challenge with an assistant of their choice. Learnium does not contact an AI service. The template uses the existing export format. Reference files are left out because an assistant cannot attach them, and the template asks for a **Next steps** entry listing what to add by hand. Modules that are not built yet are hidden. Every later module or tool change must update that module's guide.

## 2026-12-28 11:00 UTC — Account details, simpler administration, and announcement formats

**What changed.** The owner could see account details, Drive details, and usage counts, plus a summary of guest visits. Duplicate administration sections were removed. Announcements gained three formats: Short note, Title and message, and Media and content. Short notes and title-and-message announcements could use a closable banner. Attachments could be up to 15 MB, and uploads retried temporary Drive failures.

**Why.** Account details are limited to the owner. Short reminders did not need a title. Reports and feedback kept their own sections.

## 2026-12-28 12:04 UTC — Administration at its own address

**What changed.** The administration panel moved to its own address. Overview gained a shortcut to create an announcement. Short notes stopped adding to the Announcements badge. A username in the panel opened that user's details, including activity and moderation actions.

**Why.** Announcements needed one place, and user details needed to be reachable wherever a name appeared. Older administration addresses redirect to the new one.

## 2026-12-28 13:18 UTC — Banners, pinned challenges, and reset options

**What changed.** Announcement banners stayed below the top bar while the page scrolled. Closing a banner no longer marked the announcement as read. Every unread announcement gained **Mark as read**. The owner could notify everyone again about a closable banner. A challenge could be pinned or exported from its menu. Settings gained reset and delete actions for the current profile and the account, and guests gained **Exit guest mode**.

**Why.** Closing a banner and reading an announcement are different actions. Reset keeps Community activity. The owner account cannot be deleted. A reset replaces the profile so another device cannot restore the old data.

## 2026-12-28 16:14 UTC — Fuller AI templates, media banners, and clearing statistics

**What changed.** AI templates for every module asked for complete lessons, nested Items, and practice placed with the topic, and the example challenge showed that structure. Chess templates asked for comments on moves when a comment explained an idea. Media banners could be kept on screen, matching the choice already available for the other formats. The owner could clear usage statistics by typing CLEAR.

**Why.** An assistant needed a fuller example without copying a thin sample. Clearing statistics removed visit counts only, so users and their content stayed. A later Book Philosophy update changed the example so it no longer groups practice apart from lessons.

## 2026-12-28 16:55 UTC — Announcement formatting and challenge import

**What changed.** More announcement text could use bold, italic, and underline. On each module page, **Import a challenge** moved directly under the AI template, and the paste area gained **Clear**. Pasting a module's own template, including the Chess template, previewed the example challenge.

**Why.** The import area belonged next to the template. Pasting the template itself is a natural way to try the importer, so the importer reads the challenge data even when the surrounding instructions are included.

## 2026-12-28 17:18 UTC — Branding, homepage progress, and syllabus contents

**What changed.** The owner could change the website name, tagline, and logo. The homepage showed each discipline's progress. **Import challenge** sat beside **New Challenge** and accepted exported challenges, backups, and AI templates. Each challenge gained a contents tree, and keyboard shortcuts moved between neighbouring entries and between levels.

**Why.** Branding is stored with the Community service so every visitor sees the same name. The contents tree stayed available while an entry was open. The file explorer later replaced that tree.

## 2026-12-28 18:59 UTC — File explorer

**What changed.** A compact file explorer replaced the contents tree. It lists every challenge and its nested contents. It opens from a button, from **Contents** inside a challenge, or with **Ctrl+Shift+E**. **Shift+E** shows only the current challenge. It has its own filter and sort, **Expand all**, **Collapse all**, a lock that keeps it open, and an icon for each content type. It stays available beside the chessboard. Opening another entry asks first if practice is unfinished.

**Why.** The owner wanted one explorer for the homepage and for challenges, sized like the explorer in VS Code. The lock lets each learner choose whether it stays open. Its filters are separate from the homepage filters. The earlier tree lived inside each page, and tools such as Chess, which draw their own screen, removed it.

**Later.** Linking the explorer to the open challenge, and dragging entries onto it, came with the layout redesign.

## 2026-12-28 20:02 UTC — Chessboard layout and jump shortcuts

**What changed.** The chessboard fits its panel when banners, the Drive notice, or the explorer take space. Long titles no longer squeeze beside the mode buttons. Jump shortcuts treat challenges as the top level, so they can move from a deep entry back to the homepage and into another challenge. Inside a challenge they work whether the explorer is open or closed. Elsewhere they work only while the explorer is open.

**Why.** The board had been sized from the window, so banners could cover its buttons. Moving down returns to the entry last opened at that level. The explorer sits beside the chessboard in a narrow window, because covering the board made it unusable. Continuing into the next Item at the end of a level was rejected, because the learner would lose track of where they were.

## 2026-12-28 20:30 UTC — Held jump shortcuts and the explorer button

**What changed.** Holding a jump shortcut keeps moving until the keys are released. Quick presses are kept while a page opens. The explorer button appears on every page except the administration panel.

**Why.** One press per jump was too slow, and a button that appeared only on the homepage was inconsistent. Holding the keys opens each entry it passes, at a steady pace, and stops as soon as the keys are released.

## 2026-12-28 21:27 UTC — Adaptive dashboard and module colours

**What changed.** The homepage dashboard shows only the disciplines a profile uses. It includes completed entries and practice time. Phones show progress as bars. Each module has its own colour on tiles, the dashboard, the Modules page, and explorer icons. A learner's own challenges, Community copies, official challenges, and completed challenges each look different.

**Why.** Statistics for unused modules were misleading, especially on a new guest profile. Purple is reserved for official challenges, green for completed work, and red for errors and deletion, so those meanings stay clear as modules are added. Chess became gold and Rubik's Cube became rose pink.

## 2026-12-29 07:06 UTC — Jump shortcuts wrap around

**What changed.** Moving past the last entry continues at the first, and moving before the first continues at the last. Holding the keys keeps moving through the list. A list with only one entry does nothing.

**Why.** The learner should be able to keep moving without releasing the keys at either end. This change stayed after the compact layout experiment was withdrawn.

## 2026-12-29 07:11 UTC — Compact layout experiment, then restored

**What changed.** A compact homepage put shorter cards three to a row and kept New Challenge, search, filters, and progress in a side column. After review, that experiment was removed at 07:23 UTC. The previous homepage layout returned. The jump-shortcut wrap stayed.

**Why.** The owner found the existing layout large, tried the compact version, and then preferred the previous homepage. The whole experiment was withdrawn rather than keeping only the smaller cards or the side column.

## 2026-12-29 20:32 UTC — Layout redesign

The application moved to a new layout, then gained the Dashboard, sticky navigation, categories, views, selection, the linked explorer, and Open buttons. The nine steps were built one after another and merged together. Each step is kept as a saved version, listed under [Saved versions](06-development-and-deployment.md#saved-versions). The times below are when each step was finished.

### Sub-stage 1 — 08:41 UTC — Full layout

Wide screens place navigation in a left rail. Smaller screens keep a restyled top bar. The homepage lists challenges as rows. Pages, dialogs, the welcome screen, help pages, and learning views share the same surfaces, serif titles, and square controls. Existing actions stayed available. Storage, backup, and synchronisation were unchanged.

### Sub-stage 2 — 09:49 UTC — Dashboard and a lighter challenge list

Platform-wide progress moved to its own **Dashboard** tab, with activity, streaks, recent sessions, and challenges that need attention. **My challenges** gained a shorter heading, one sticky control bar, and challenge rows. A challenge dashboard folds into a bar that shows the percentage. Phones gained a bottom navigation bar, a single **Filters** button, and larger controls. A profile with no challenges still opens **My challenges**.

### Sub-stage 3 — 10:48 UTC — Sticky navigation and location path

Main controls stay in view while a page scrolls. Every page inside a challenge, including chess activities, shows a clickable path from the challenge down to the current place. The browser tab names the current page. Full headers stay at the top and shrink only after scrolling.

### Sub-stage 4 — 11:57 UTC — Administration controls and notifications

Team controls moved off the public Community and Announcements pages and into the administration panel. A dot on the profile button signals new administration work. Signed-in users gained a personal Notifications bell, separate from announcements. The bell sits near the profile so the phone bar keeps its tabs.

### Sub-stage 5 — 13:32 UTC — Categories and pinned headers

Each profile gained a category manager, and challenge forms gained a category list. Filters on **My challenges** and Community stayed visible instead of hiding in a menu. The main pages pin a compact header. On wide screens the explorer button moved to the top of the left rail.

### Sub-stage 6 — 14:11 UTC — Grid, list, and table views

**My challenges**, Community, and the syllabus gained grid, list, and table views, with expandable details. The syllabus gained compact rows, a connected tree, **Expand all**, **Collapse all**, previews, and a side panel. The explorer button became a smaller icon fixed in the corner. Administration pages pin their full set of filters and actions. A banner can be limited to the home page.

### Sub-stage 7 — 15:42 UTC — Selection, previews, and moving

On a computer, a click selects and previews, a double click or Enter opens, and a right click shows options. This applies to **My challenges**, the syllabus, Community, the Dashboard table, and Modules. Arrow keys follow the view, and Esc steps back. Multi-selection supports bulk actions. Entries can be moved to any Item or challenge, duplicated, or dragged into an Item. Phones keep one-tap opening. Specialised tools move only within their own discipline. Items received a distinct colour, and the Add and Import menus were fixed so they appear above the sticky toolbar.

### Sub-stage 8 — 17:21 UTC — Linked explorer and clipboard

The explorer can share selection, movement, and expansion with the open challenge, and highlight that challenge's tree. Entries can be copied to another place, or cut, copied, and pasted. A challenge can be duplicated. Cut entries stay in place until a paste succeeds. Duplicated challenges start without progress or practice history.

### Sub-stage 9 — 19:36 UTC — Keyboard steps and Open buttons

In lists and tables, Right expands a container and then opens it. Left and Esc collapse, clear the selection, go back, and finally close an unlocked explorer. Every item that can be opened has a small **Open** button. Modules gained search, sorting, views, and a side panel. Publishing gained **Select all**. Chess analysis keeps Left and Right for stepping through moves.

## 2026-12-29 22:27 UTC — Customisable AI templates and topic import

**What changed.** AI templates ask the assistant to research reliable sources. **Guided** mode asks for a plan and waits for approval; **Quick** mode asks for the finished challenge at once. The learner can keep the Standard template, choose another ready-made template, or set purpose, approach, depth, size, practice, and tone. Those settings unlock in order, and a choice that conflicts with an earlier one is unavailable.

Importing a generated challenge opens the creation form with the details filled in, so they can be adjusted before the challenge is created. Inside a challenge, **Import item** adds one generated topic, as a single main Item, and asks where to put it. **Export item** saves an Item with its contents, files, and chess annotations, without progress. A failed import offers a message to send back to the assistant.

**Why.** The owner wanted better researched material and a way to build a challenge one topic at a time. One stored template is assembled from the chosen settings, rather than keeping a separate template for every combination. Import is offered on the challenge page, and only places content inside that challenge.

## 2026-12-29 23:29 UTC — Book Philosophy

**What changed.** The Book Philosophy was recorded as a founding principle: learning material should work like an interactive textbook, with explanation, examples, and practice in one flow. The same idea was added to the history, design, and module pages, the project README, and a dated note above the original chess blueprint. The future direction of separate Study and Prepare modes was recorded for mobile design and marked as not yet built.

AI templates now tell the assistant to teach one idea at a time and to place that idea's examples and practice beside it, rather than putting all theory in one place and all practice in another. Each module describes a typical cycle for its discipline. The example data follows that mixed order. Preferences can change where a cycle starts and how much practice it has, and they cannot separate theory from practice.

**Why.** The owner described the interactive book as one of the main inspirations for the application, and as a reason the syllabus was kept flexible. For phones, the owner wants learning, practice, and revision on their own pages, with preparation reached through a mode switch. That redesign was postponed.

## 2026-12-31 05:20 UTC — Improvement history

**What changed.** This page was added. It lists improvements and new features by date and time, groups related changes, and uses sub-stages when an update has several parts. Future improvements are added here. Small corrections stay in the development history unless they belong inside an improvement.

**Why.** The owner asked for a record of every improvement and new feature, detailed enough to show what each update contained, without a separate entry for every small change.

## 2026-12-31 05:51 UTC — Handover for the next developer

**What changed.** A handover page was added for a developer who has not seen the project. It explains the application, the ideas that must stay intact, how to make a change, the current status, and what is still only a direction. It links to the handbook pages and the module template instead of copying them.

**Why.** The owner wants the next developer, human or AI, to understand the project and continue from this page. The page is updated when a large change or a change in direction would otherwise make it misleading. The other handbook pages are still updated whenever a change affects them.

**Where it is.** [Handover](16-handover.md).

## 2026-12-31 14:20 UTC — Mobile Study and Prepare

**What changed.** Phones and tablets about 860 px wide and below now open in Study. The learner can switch to Prepare. Study shows the Dashboard, existing challenges, reading, practice, revision, and completion. Prepare holds New Challenge, Import, Add, edit, organise, and delete. Profile and Settings stay in both modes. Inside a challenge, the bottom navigation can hide, and Back stays clear. Chess keeps Train, Solve, Analyse, comments, and marks, with a board-first mobile layout. Desktop and Admin are unchanged.

**Why.** Combined study and authoring controls crowded phones. The owner asked for Study as the default mobile mode, Prepare for creation, space management as a priority, and Lichess as the chess mobile layout reference without changing existing chess behaviour.

**Where it is.** Homepage, syllabus, activities, Community, Modules, and the file explorer on mobile. Desktop keeps the previous combined pages.

## 2026-12-31 15:00 UTC — Mobile Back, Menu, and one-screen tools

**What changed.** On phones and tablets, the phone or browser Back control goes one step back, the same as **Back**. The file-explorer book icon is gone on those widths; **Menu** opens the explorer, and **Contents** still opens it inside a challenge. The dark top bar is hidden on mobile learner pages. Chess and other wide tools stay in one screen, with the remaining details scrolling below the locked controls.

**Why.** The owner reviewed the mobile Study and Prepare screens and asked for these simpler layout fixes before deeper work.

**Where it is.** Mobile learner pages, the file explorer, chess training, and other wide activities. Desktop is unchanged.

## 2026-12-31 15:30 UTC — Mobile header space and controls

**What changed.** Phones and tablets no longer leave an empty band above Back. Nested pages keep Back, Contents, Mark complete, and Menu on one row, with the location path directly below. The header stays in view while a reading page scrolls. On a narrow phone, Prepare keeps Edit and Delete in Menu so that row stays together.

**Why.** The owner asked to remove the leftover empty space and rearrange the basic mobile buttons for clearer use.

**Where it is.** Mobile syllabus, note, chess, and other nested learner pages. Desktop is unchanged.

## 2027-01-01 08:30 UTC — Mobile version withdrawn and moved to the last stage

**What changed.** The mobile Study and Prepare version from the three updates above was withdrawn. Phones and tablets use the earlier layout again. The next work is existing tools, then extra useful tools, then the language module, then the app name and terminology after Version 1. Mobile usability is last.

**Why.** The owner decided that building mobile first meant redesigning it whenever the rest of the app changed.

**Where it is.** The restored phone and tablet layout, and the stage order in [Handover](16-handover.md#what-to-do-next).

## 2027-01-02 07:23 UTC — Tools catalog

**What changed.** **Tools** is now a main page after **Modules**. On phones and tablets at 860 px and below it is a sixth tab on the bottom bar. The page lists current tool types in Add order: Common Tools, Specialised Tools grouped by discipline, then Quiz & Practice Tools. Each tool has a short description and is added or imported inside a challenge. The Modules pages keep the full guides. General has no specialised tools. Code files appears as an Import-only Web Development tool.

**Why.** The owner asked for a catalog of available tools, so a learner can see what each discipline offers before opening a challenge. Saved entries stay inside their challenges.

**Where it is.** The desktop left rail, the phone and tablet bottom bar, and `#/tools`.

## 2027-01-02 07:40 UTC — Tools catalog order, guides, and group tabs

**What changed.** The Tools page now opens one group at a time. The tabs are Common Tools, Quiz & Practice Tools, then Specialised Tools grouped by discipline. Each tool explains how it works and how to use it, and still says that it is added or imported inside a challenge. Shared tools themselves are unchanged.

**Why.** The owner asked for this catalog order and for enough detail that a learner can understand each tool before opening a challenge. Separate tabs keep one group in view without scrolling past the others.

**Where it is.** `#/tools`, with `#/tools/practice` and `#/tools/specialised` for the other groups.

## 2027-01-02 08:40 UTC — Tools catalog expanders

**What changed.** Each tool on the Tools page now starts collapsed, with its name and a short description. Expanding the tool shows how it works, how to use it, the note that it is added or imported inside a challenge, and the Modules guide link. One tool is open at a time. The three tabs and their order are unchanged.

**Why.** After the detailed catalog guides landed, the owner asked that each tool stay short until the learner expands it, so the page is easier to scan on desktop and on a phone.

**Where it is.** `#/tools`, with `#/tools/practice` and `#/tools/specialised` for the other groups.

## 2027-01-02 08:50 UTC — Tools catalog search, filters, and views

**What changed.** The Tools page now has search, a filter, sorting, and grid, list, and table views, like the Modules page. The three tabs stay. Each tool still starts collapsed and expands for the full details. A search or filter can open the matching group, so a learner can reach one tool without scrolling past the others.

**Why.** The owner asked for the same browsing controls Modules already offers, while keeping the shorter collapsed catalog.

**Where it is.** `#/tools`, with `#/tools/practice` and `#/tools/specialised` for the other groups.

## 2027-01-02 09:05 UTC — Specialised Tools module list

**What changed.** The Specialised Tools tab now starts as a list of modules. Expanding a module shows that module's specialised tools. Each specialised tool still starts collapsed and expands for the full guide. Search, filters, views, and the other two tabs stay.

**Why.** The owner asked for the Specialised Tools tab to show the modules first, so the tools of one discipline appear only after that module is opened.

**Where it is.** `#/tools/specialised`.

## 2027-01-02 09:25 UTC — Tools overview side panel

**What changed.** On a wide screen, the Tools side panel overview now follows the open tab, an expanded module, and an expanded tool. It names that selection and counts the modules and tools actually shown. Collapsing a tool or module returns the overview to the current list. Search, filters, sorting, and views keep those counts in step with the page. Phones still show no side panel.

**Why.** After the Specialised Tools module list, the owner found that the overview did not update when switching between modules and items, and asked for the whole tab and its overview behaviour to be more accurate.

**Where it is.** `#/tools`, with `#/tools/practice` and `#/tools/specialised` for the other groups. The side panel appears at 1100 px and wider.

## 2027-01-02 10:40 UTC — Note and Lesson reading tools

**What changed.** A Note stays one scrollable page for a quick reminder. A Lesson can hold several pages inside the same lesson, each page scrollable, with Next and Previous. Those pages are parts of one lesson, not separate syllabus entries. Existing single-page lessons keep working, and existing notes and lessons keep their current text.

Both tools can highlight a word or passage in several colours and attach a short comment. Selecting text and choosing Code on the formatting bar turns the selection into a bordered code block with a dark background and a common code colour. Choosing Code first lets the learner type in that block; leaving it returns to normal text.

A Lesson can use heading levels and numbering: none, 1, 1.1, or A. On a wide screen, a table of contents built from headings and page titles sits in the right side panel beside Mark as studied. On a phone, Contents opens that table.

**Why.** The owner asked to improve the current Note and Lesson tools as part of the existing-tools stage, so a reminder stays short and a lesson can be studied in pages like a book.

**Where it is.** Add or open a Note or Lesson inside a challenge. Item is unchanged.

## 2027-01-02 11:03 UTC — Note and Lesson writing and reading tools

**What changed.** On a Lesson, Previous and Next sit in a fixed bar at the bottom of the right panel. The table of contents scrolls above that bar and does not cover it. A Note has the same bar with Save changes and Discard, without Previous and Next, because a Note has one page. Note contents list the headings on that page.

Edit mode is for writing. A Note or Lesson can keep a table pasted from Word or Excel, resize and place an image, set paragraph alignment and open spacing, use two columns, choose a text colour, and use serif, sans, or mono type. Find and replace works while editing.

After Save changes, reading mode can highlight a word or passage, add a short comment, and find text. Those reading changes stay until Save changes or Discard. Leaving with unsaved reading changes asks whether to save.

**Why.** The owner asked for the next Note and Lesson improvements in the existing-tools stage, so writing and reading are easier to tell apart and a lesson can be studied without the contents covering the page controls.

**Where it is.** Add or open a Note or Lesson inside a challenge. Item is unchanged.

## 2027-01-02 11:40 UTC — Note and Lesson options bar, comments, and copy

**What changed.** The bar with highlight, comment, and similar actions is the options bar: the edit mode options bar while writing, and the reading mode options bar after save. Both stay sticky above the content. The bottom Previous and Next bar is the control bar.

Save and Discard are small icons with no text on the reading mode options bar for both Note and Lesson. Those text buttons are gone from the bottom bar. A Note has no control bar, because it has no Previous and Next.

Lesson table of contents titles show numbering. Page numbering sits beside heading numbering, with the same choices: none, 1, 1.1, or A. Existing lessons without that setting show 1, 2, 3.

Each options bar can copy the whole page. Each code block has its own copy control. Code text is matrix green.

A comment appears as a small icon above the selected word or section. Clicking the icon opens the comment in its own plate. Clicking elsewhere or scrolling hides it. A lock on the plate keeps it open, and a locked comment may overlap the content. Highlight colours sit in one Highlight dropdown.

**Why.** The owner asked for the next Note and Lesson improvements after the writing and reading tools, so the bars have clear names, reading controls stay in reach, and comments and code are easier to use while studying.

**Where it is.** Add or open a Note or Lesson inside a challenge. Item is unchanged.
