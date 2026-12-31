# Product overview

## Purpose

Learnium 2 helps people pursue structured, long-term learning across different subjects. A learner can collect study material, organise it into a curriculum, practise it, and see what they have completed, all in one place.

One of the founding goals of Learnium is to make learning feel like reading an advanced, interactive textbook, in which explanation, examples, and practice flow together. This goal is called [the Book Philosophy](#the-book-philosophy).

The project began as a way to organise a year of serious chess study. The same need exists in other subjects: lessons, notes, files, exercises, and practice results are often scattered across documents and websites. Learnium brings them together while allowing each discipline to have the tools it needs. Chess needs a chessboard and game notation; programming needs a code editor; other subjects may need quizzes, flashcards, or reading material.

Learnium 2 is free to use and is designed to operate without paid services. It is available at [https://emesteea.github.io/Learnium-2/](https://emesteea.github.io/Learnium-2/) and can also run locally.

## Main concepts

```text
Account (optional Learnium account through Google sign-in, or local guest use)
└── Profile
    └── Challenge  ── uses one ──>  Discipline module
        └── Syllabus entries
            ├── Item
            │   ├── Item (nested further as needed)
            │   ├── Lesson
            │   └── Exercise
            └── Note
```

| Concept | Meaning |
| --- | --- |
| **Platform / Core** | The shared application. It provides the homepage, challenge management, profiles, navigation, storage, backups, synchronisation, and common interface elements. |
| **Discipline module** | A reusable learning environment for one discipline. It defines that discipline's content and specialised tools. |
| **Account / workspace** | The group of profiles belonging to one Learnium account, or to a guest. The code calls this group a workspace. |
| **Profile** | A separate learning space within an account. Each profile has its own challenges, content, practice history, and preferences. |
| **Challenge** | An individual learning programme, such as learning chess endgames or building a first website. Each challenge uses exactly one discipline module. |
| **Entry** | A piece of content inside a challenge's syllabus. |
| **Item** | An entry that contains other entries. Items can represent units, chapters, topics, or any other grouping, and can be nested to any depth. |

A module and a challenge are different things. For example, the Chess module is installed once, and a user can create several separate Chess challenges. Each challenge keeps its own content and progress.

## Product principles

### The Book Philosophy

The Book Philosophy is one of the most basic goals of Learnium and one of the main ideas that inspired its owner to build the application. Use it whenever you improve a tool, create a new one, or shape how learning material is organised.

**The idea.** A good textbook teaches in a cycle. It explains the theory, gives examples, adds diagrams or anything else that makes the idea clearer, and asks questions. The reader then practises, takes notes, revises, and repeats the cycle with the next idea. Learnium aims to be an advanced version of that book, one that interacts with the reader.

**An example.** In an interactive chess book, the reader studies some theory and follows an annotated line of moves. They can analyse and explore that line, solve the puzzles that follow, replay a master's game, and set up a position to explore, all as part of the same book. The same ambition applies to every discipline. A programming book lets the reader run and change its code, and a cube book lets them watch and perform its moves.

**What this means for Learnium:**

- **Mix explanation and practice.** Follow each idea with its own examples and practice. Do not pile all the theory in one place and all the practice in another.
- **Support an uninterrupted study flow.** Material should be well planned and in a sensible order, so that the learner can move through it from start to finish.
- **Keep the system flexible.** Nested Items, freely ordered entries, and specialised tools beside shared ones exist largely to make this kind of book possible. The teaching cycle is guidance. Learners remain free to organise their material as they wish, as described under [Learner-controlled syllabi](#learner-controlled-syllabi).
- **Apply it to every module.** Each discipline expresses the cycle with its own tools.

When designing or changing a tool, ask:

1. Which part of the cycle does it serve: explaining, showing, checking, practising, note-taking, or revising?
2. Does it sit naturally beside the explanation it belongs to?
3. Can the learner move smoothly from it to the next step?

Today, the flexible syllabus supports this arrangement and the [AI templates](11-module-development.md#module-guide-and-ai-template) ask for it explicitly. Each activity still opens on its own page. Ideas for bringing them closer together are in [Future direction: the interactive book](05-design-and-modules.md#future-direction-the-interactive-book).

### One platform, specialised disciplines

Shared responsibilities belong to Core. Every discipline uses the same challenge management, storage, backup, and synchronisation services. Discipline-specific learning tools stay inside their modules. This keeps the application consistent and allows new disciplines to be added without rebuilding the platform.

### Learner-controlled syllabi

Learners supply and organise their own content. Learnium does not require a fixed curriculum or a fixed number of levels.

Every discipline should feel like a simple, beginner-friendly interactive syllabus. The challenge root and every nested Item provide **Add** and **Import** buttons. Common Tools, Specialised Tools, and Quiz & Practice Tools are available through these same menus.

### Separate progress and practice results

Completion records whether the learner has finished studying an entry. The learner can change completion marks, and some practice activities mark an entry complete when finished. Practice sessions record results such as quiz answers, chess accuracy, or cube solve times separately. Completing content does not by itself measure mastery.

### Local-first data ownership

Changes are saved in the browser first. Users can continue as guests to learn and save their work without creating an account. Optional Google sign-in creates or opens a Learnium account and transfers the guest's data into it. Users can separately connect one Google Drive to synchronise the learning data of all their profiles across devices. Cloudflare stores account and profile information.

Users can download their data at any time. Data integrity and recovery are central requirements: backups are validated before restoration, and existing data is preserved when the application changes.

### Simple, consistent, and extensible

The interface is designed for beginners, with familiar controls, clear feedback, and support for desktop and mobile screens. The code is a single application written in vanilla JavaScript. New features should reuse existing services and avoid unnecessary layers of abstraction. On phones and tablets, Study and Prepare follow [Mobile Study and Prepare modes](05-design-and-modules.md#mobile-study-and-prepare-modes). Mobile changes must leave the desktop interface unchanged.

## Available disciplines

| Discipline | Module ID | Learning environment |
| --- | --- | --- |
| Chess | `chess` | Shared tools plus puzzles, opening lines, diagrams, and games, with an interactive chessboard for training and analysis |
| General | `general-learning` | Common Tools and Quiz & Practice Tools |
| Web Development | `web-development` | Shared tools plus a code editor and preview, projects, and developer utilities |
| Rubik's Cube | `rubiks-cube` | Shared tools plus an interactive 3×3 cube, algorithms, cube exercises, and solve timers |

Mathematics and Music appear in the discipline list as under development and cannot currently be selected for a new challenge.

## Current scope

The current application includes:

- A dashboard with platform-wide progress and a homepage for challenge management.
- The four discipline modules listed above.
- One default profile, with the option to create two more.
- Optional Learnium accounts through Google sign-in, guest use with automatic transfer of guest data on sign-in, and synchronisation of all profiles through one separately connected Google Drive.
- Storage management for exporting, permanently deleting, and restoring selected challenges.
- A free Community section for discovering, copying, and publishing official and community challenges, with favourites, likes, comments, and moderation.
- Manual and automatic backups, with selective export and restore across profiles.
- Light, dark, and device-based themes.
- Public Help & About, Privacy Policy, and Terms of Service pages, in-app feedback with replies, and personal notifications for signed-in users.
- An administration panel with user activity monitoring, comment moderation, usage statistics, feedback management, announcements, and other moderation tools.

Learnium is a personal learning application. It does not currently include real-time collaboration, payments, or a built-in AI tutor. See [History and future](07-history-and-future.md) for possible extensions.
