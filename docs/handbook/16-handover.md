# Handover

Read this page before changing Learnium 2. It tells a developer who has not seen the project what the application is, what is finished, what is still only a direction, and how to continue. The rest of the handbook holds the detailed rules. If this page and another handbook page disagree, follow the other page and the owner's latest instruction, then correct whichever document is wrong.

**Last updated:** 2027-01-02 11:40 UTC

## Keeping this page current

Every developer, human or AI, keeps this page accurate enough that the next developer can continue from it alone, then follow the links.

Update this page in the same change when any of these happen:

- A large feature, or a change in the direction of the product
- A change to the rules, the architecture, or the way work is done
- A change in what is finished and what is still open
- Anything that would make a newcomer misunderstand the project or the next step

A small fix does not need a rewrite of this page. If the fix changes the status or the next step, correct those sections.

Other handbook pages are updated whenever a change affects what they describe, including product behaviour, architecture, data, design rules, module rules, and deployment. Keep each rule in one canonical place and link to it from here. The module rules and the starting files for a new module live in [Module development](11-module-development.md), [Design and modules](05-design-and-modules.md), and [`templates/module/`](../../templates/module/). Update those when the module contract or the template changes. Update this page only when a newcomer would otherwise get the wrong picture of how modules are built.

Every change still appends an entry to [Development history](09-development-history.md). A feature or improvement also appends an entry to [Improvement history](15-improvement-history.md).

## What this project is

Learnium 2 is a free, local-first learning application. A learner creates a challenge for one discipline, builds a nested syllabus, studies and practises, and tracks progress. Data is saved in the browser. Google sign-in and Google Drive synchronisation are optional. The published site is [https://emesteea.github.io/Learnium-2/](https://emesteea.github.io/Learnium-2/). Deployment is manual, through the **Deploy Learnium 2 to GitHub Pages** workflow. Merging to `main` does not publish the site.

The application is built with Vite, vanilla JavaScript, and CSS. Core owns challenges, navigation, profiles, storage, backups, synchronisation, and the shared syllabus. Each discipline is a module. The current modules are Chess, General, Web Development, and Rubik's Cube. Mathematics and Music are planned and cannot be selected yet.

The owner directs the product and does not write the code. Follow the owner's current instruction. Treat future ideas in the documentation as proposals until the owner asks for them.

## Read next

1. [AGENTS.md](../../AGENTS.md)
2. [Handbook contents](README.md)
3. [Product overview](01-product-overview.md), including [the Book Philosophy](01-product-overview.md#the-book-philosophy)
4. [User guide](02-user-guide.md)
5. [Architecture](03-architecture.md)
6. [Design and modules](05-design-and-modules.md)
7. [Development and deployment](06-development-and-deployment.md)
8. The latest entries in [Development history](09-development-history.md) and [Improvement history](15-improvement-history.md)

Then read the pages for the area you will change. Module work also needs [Module development](11-module-development.md) and [`templates/module/`](../../templates/module/).

`Chess_Training_App_Blueprint_v1_1.md` is historical. Current behaviour is defined by the code, the handbook, and the owner.

## Ideas that must stay intact

**Book Philosophy.** Learnium should feel like an interactive textbook. Teach one idea, show it, let the learner practise it, then revise. Do not place all theory in one area and all practice in another. Nested Items, free ordering, and specialised tools beside lessons exist so this is possible. Learners may still organise material however they want. When changing a tool, ask which part of that cycle it serves, whether it sits beside the explanation, and whether the learner can move on cleanly. AI templates must keep asking for this mixed order.

**Flexible syllabus.** Every module uses the shared syllabus. **Add** and **Import** exist at the challenge root and inside every Item. Menus show Common Tools, then Specialised Tools, then Quiz & Practice Tools. General has no Specialised Tools. Build a new module from [`templates/module/`](../../templates/module/). Do not copy or alter shared tools inside a module. When a module or tool is created or changed, update the Modules guide, the AI template, and the Tools catalog in the same change, including the tool's how-it-works and how-to-use text. The canonical rule is in [Module guide and AI template](11-module-development.md#module-guide-and-ai-template).

**Learner control.** The learner owns the curriculum and the completion marks. Practice results are stored separately from completion.

**Data safety.** Store persistent data through Core. Keep profiles isolated. Keep existing databases, backups, and synchronisation compatible. Never commit secrets. The project must stay usable without paid services.

**Study and Prepare.** The owner wants phones to focus on learning, practice, and revision. Preparation should live on separate pages, reached by a mode switch. This is agreed future direction and is not built yet. It is the last stage, after the rest of the app is ready. Until then, keep current features working on phones, and keep authoring controls easy to tell apart from study controls. See [Design and modules](05-design-and-modules.md#future-direction-separate-study-and-prepare-modes) and [What to do next](#what-to-do-next).

## How the code is laid out

| Place | Role |
| --- | --- |
| `src/core/` | Shared application: challenges, navigation, syllabus, profiles, synchronisation, Community |
| `src/core/syllabus/` | Shared syllabus used by every module |
| `src/core/module-guide/` | Modules pages, AI templates, challenge and topic import |
| `src/core/tools-catalog.js` | Tools catalog of current tool types |
| `src/modules/<id>/` | One discipline. Register it in `src/modules/registry.js` |
| `src/modules/<id>/guide.js` | Module page text and AI template content. Keep it free of CSS imports |
| `templates/module/` | Starting point for a new module |
| `workers/` | Cloudflare Worker for sign-in, accounts, Drive token renewal, and Community |
| `tests/` | Unit tests and Playwright browser tests |
| `docs/handbook/` | Product and development rules |

Start the app with `npm install` and `npm run dev`, then open `http://localhost:5174/Learnium-2/`. Use the same address every time. A different host or port is a different browser database.

## How to make a change

1. Read this page, then the handbook pages for the area you will touch.
2. Do only what the owner asked. A future idea in the documentation is not a task.
3. Preserve existing user data and behaviour.
4. If behaviour, architecture, data, module rules, or other handbook rules change, update the handbook pages that own those rules, in the same change.
5. Append a dated entry to [Development history](09-development-history.md). Do not rewrite or delete earlier entries. If an old entry is wrong, append a correction.
6. If the change adds or improves a feature, append an entry to [Improvement history](15-improvement-history.md). Group related changes. Use sub-stages when one paragraph would leave out important changes.
7. Update this handover page when the change is large, changes direction, or would otherwise leave a new developer with the wrong status or next step.
8. Run `npm test` and `npm run build`. For interface changes, use the app in a browser on desktop and a narrow screen, including related pages that show the same data.
9. Put the work on its own branch, open a pull request into `main`, and describe what changed and how it was checked.
10. Do not deploy, merge, or change production services unless the owner asks.

## Current status

As of 2027-01-02, the application includes the four modules, the shared syllabus, a Tools catalog of current tool types, profiles, guest use, Google sign-in, optional Drive synchronisation, backups, Community, announcements, administration, the file explorer, the layout redesign, customisable AI templates, topic import, Item export, the Book Philosophy in the documentation and AI templates, and the improvement history. **Tools** sits after **Modules** on the desktop rail and is a sixth tab on the phone and tablet bottom bar. The catalog has three tabs: Common Tools, Quiz & Practice Tools, then Specialised Tools. Specialised Tools start as a list of modules. Expanding a module shows that module's specialised tools. Search, filters, sorting, and grid, list, and table views work like the Modules page. Each tool starts collapsed with its name and a short description. Expanding it shows how it works and how to use it, and notes that the tool is added or imported inside a challenge. It does not open saved entries. On a wide screen, the Tools side panel overview follows the open tab, the expanded module, and the expanded tool, and its counts match what is shown. Phones and tablets use the top bar, the bottom navigation, the file-explorer book icon, and the same pages for studying and preparing. The later mobile Study and Prepare work was withdrawn so the mobile version can be built last, after the rest of the app is ready. A Note stays one scrollable page. A Lesson can hold several pages inside one syllabus entry, with Previous and Next only in the control bar of the right panel, heading numbering, page numbering, and a table of contents whose titles show numbering and that scrolls above that bar. A Note shows no Previous and Next. The edit mode options bar writes a Note or Lesson, including tables, images, paragraph and column settings, colour, fonts, find and replace, and copy. After save, the reading mode options bar can highlight from a dropdown, comment, find, copy, and save or discard. Those options bars stay sticky above the content. Comments appear as icons with a plate that can be locked open. Existing notes and single-page lessons keep their current text.

These directions are recorded and not built:

- Separate Study and Prepare modes, especially for phones.
- A continuous study flow across syllabus entries. **Next** currently moves only within one Item, and each activity opens on its own page. A Lesson can already move between its own pages.
- Richer textbook features such as activities inside a reading page and revision sessions. Notes and Lessons already support writing tools, reading-mode highlights, short comments, and copy controls.
- Mathematics and Music modules.

## What to do next

The owner set this order. Do the stages in this order, and do not start a later stage until the owner asks:

1. Existing tools. Improve the current Common Tools, Specialised Tools, and Quiz & Practice Tools.
2. Extra useful tools.
3. Language module.
4. After Version 1: app name and terminology.
5. Mobile usability, last. This includes the separate Study and Prepare design for phones.

Community and administration should stay stable while this work is unfinished.

If the owner describes a new idea, restate it, check it against the Book Philosophy and the data rules, and confirm the scope before building.

## Where to look when unsure

- How a learner uses a feature: [User guide](02-user-guide.md)
- Where code belongs: [Architecture](03-architecture.md) and [Development and deployment](06-development-and-deployment.md)
- Data, backups, and synchronisation: [Data and synchronisation](04-data-and-synchronisation.md)
- A word used in the app or code: [Glossary](08-glossary.md)
- Why something was built: [Development history](09-development-history.md) and [Improvement history](15-improvement-history.md)
- How to build a module: [Module development](11-module-development.md) and [`templates/module/`](../../templates/module/)
