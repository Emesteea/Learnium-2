# History and future

## Evolution of the project

Learnium's design changed considerably as the project developed. This page summarises that evolution to explain why the current application is structured as it is. Earlier plans are historical references; the current Learnium 2 application is the basis for further development. See [Development history](09-development-history.md) for the detailed record and [Improvement history](15-improvement-history.md) for the improvements and new features, with the date and time of each update. A new developer should start with the [handover](16-handover.md).

### The inspiration: an interactive book

One of the ideas that most inspired the owner to build this application was an advanced, interactive textbook. In a chess book of that kind, the reader could study the theory, explore annotated moves, solve puzzles, and replay master games within the book itself. The syllabus was designed to be flexible from the start so that material of every kind could be arranged in this way. The idea carried over from chess to every discipline and is recorded as [the Book Philosophy](01-product-overview.md#the-book-philosophy).

### 1. A structured chess challenge

The project began with a personal goal of spending a year improving at chess through a structured curriculum and regular practice. The aim was to keep learning materials, exercises, and progress together.

### 2. Personal learning platform plans

Early **Personal Learning Platform** blueprints expanded the idea to several subjects and multiple profiles. They proposed a universal core with a broad set of features, including exercise catalogues, schedules, and reusable learning templates.

### 3. Standalone notebooks

The work then focused on practical standalone applications. **Chess Notebook** provided a flexible chess syllabus, an interactive board, training, analysis, and notes. **General Learning Notebook** provided lessons, notes, quizzes, flashcards, exercises, and materials for other subjects.

### 4. The first Learnium

The two notebooks duplicated features such as the homepage, challenge management, and storage. The first **Learnium** was designed as a container platform hosting specialised modules. Its plans included a module SDK, versioned manifests, automatic module discovery, and a separate module previewer.

### 5. Learnium 2

**Learnium 2** was built directly from Chess Notebook, retaining its chess functionality and data compatibility. It introduced a simpler Core and module contract, then added General, Web Development, and Rubik's Cube.

General's syllabus became the shared syllabus in Core, establishing a common design for new disciplines. The platform subsequently gained optional Google Drive synchronisation, public help and policy pages, multiple profiles, Google sign-in, and selective backups.

## Ideas retained

- [The Book Philosophy](01-product-overview.md#the-book-philosophy): learning material arranged like an interactive textbook.
- A shared platform with independent discipline modules.
- Challenges as separate learning programmes, each assigned to one module.
- Flexible, learner-created syllabi with nested Items.
- Manual control over completion, with practice results recorded separately.
- Local-first storage, central backups, and optional synchronisation through the user's Google Drive.
- A lightweight application built with Vite and vanilla JavaScript and hosted on GitHub Pages.

## Earlier ideas that do not describe Learnium 2

| Earlier idea | Current Learnium 2 |
| --- | --- |
| A single-user, chess-only application | Multiple disciplines and up to three profiles by default |
| A fixed curriculum, gated progression, or an integrated AI coach | Learner-created syllabi |
| A universal exercise catalogue linking exercises across locations | Content stored directly within each challenge's syllabus |
| The first Learnium's `createModule(platform)` SDK, manifests, and automatic module discovery | A default-exported module object with `open(context)`, registered explicitly in `src/modules/registry.js` |
| A separate database store for each module and the `learnium-local` database | Common stores in a database per profile; the original default database is `chess-notebook-local` |
| A required Module Previewer and independent module runtime | Modules are registered and tested within the Learnium 2 application |
| Google access requiring manual reconnection after token expiry | Persistent connection with automatic renewal through the Cloudflare Worker |
| A release limited to Chess while General was deferred | Chess, General, Web Development, and Rubik's Cube are all available |

`Chess_Training_App_Blueprint_v1_1.md` in the repository root is one of these historical documents. It can help explain the original Chess design, but current Chess behaviour should be checked in `src/modules/chess/`.

The standalone Chess Notebook and General Learning Notebook remain separate applications. Learnium 2 supports importing their data through the compatibility and import features described in the [user guide](02-user-guide.md).

## Possible future work

The owner's current stage order is recorded in [Handover](16-handover.md#what-to-do-next): existing tools, extra useful tools, the language module, app name and terminology after Version 1, and mobile usability last.

The ideas below were recorded during development. They are not built yet. Apart from that stage order, they are not committed requirements.

- **Separate Study and Prepare modes:** the owner's direction for future mobile design. Mobile usability is the last stage, after the rest of the app is ready. See [Handover](16-handover.md#what-to-do-next) and [Design and modules](05-design-and-modules.md#future-direction-separate-study-and-prepare-modes).
- **The interactive book:** possible steps towards a continuous reading and practice experience. See [Design and modules](05-design-and-modules.md#future-direction-the-interactive-book).
- **Mathematics and Music:** both are listed as planned disciplines and can be created from the module template.
- **More profiles:** the profile limit can be increased or removed, potentially as part of a future paid plan. No payment system exists.
- **Additional cube variants:** Rubik's Cube currently implements only 3×3. Its stored data includes a puzzle identifier, and puzzle-specific logic is kept in `puzzles/`, leaving room for other variants.
- **Storage growth:** add a dedicated Core database store if future modules need many individual records.
- **Loading performance:** load entire module workspaces on demand if the application grows.
- **Dependency checks:** add stricter checks for dependencies between Core and modules, and separate more module-specific styles if needed.

When the owner approves a future feature, update the relevant handbook pages as part of implementing it.
