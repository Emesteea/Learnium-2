# Product overview

## Purpose

Learnium 2 helps people pursue structured, long-term learning across different subjects. A learner can collect study material, organise it into a curriculum, practise it, and see what they have completed, all in one place.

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

### One platform, specialised disciplines

Shared responsibilities belong to Core. Every discipline uses the same challenge management, storage, backup, and synchronisation services. Discipline-specific learning tools stay inside their modules. This keeps the application consistent and allows new disciplines to be added without rebuilding the platform.

### Learner-controlled syllabi

Learners supply and organise their own content. Learnium does not require a fixed curriculum or a fixed number of levels. Some modules offer optional starter content to help beginners.

Every discipline should feel like a simple, beginner-friendly interactive syllabus. The challenge root and every nested Item provide **Add** and **Import** buttons. Common content and specialised tools are available through these same menus.

### Separate progress and practice results

Completion records whether the learner has finished studying an entry. The learner can change completion marks, and some practice activities mark an entry complete when finished. Practice sessions record results such as quiz answers, chess accuracy, or cube solve times separately. Completing content does not by itself measure mastery.

### Local-first data ownership

Changes are saved in the browser first. Users can continue as guests to learn and save their work without creating an account. Optional Google sign-in creates or opens a Learnium account and transfers the guest's data into it. Users can separately connect one Google Drive to synchronise the learning data of all their profiles across devices. Cloudflare stores account and profile information.

Users can download their data at any time. Data integrity and recovery are central requirements: backups are validated before restoration, and existing data is preserved when the application changes.

### Simple, consistent, and extensible

The interface is designed for beginners, with familiar controls, clear feedback, and support for desktop and mobile screens. The code is a single application written in vanilla JavaScript. New features should reuse existing services and avoid unnecessary layers of abstraction.

## Available disciplines

| Discipline | Module ID | Learning environment |
| --- | --- | --- |
| Chess | `chess` | Common Tools plus puzzles, opening lines, diagrams, and games, with an interactive chessboard for training and analysis |
| General | `general-learning` | Common Tools plus quizzes, flashcards, and exercises |
| Web Development | `web-development` | Common Tools plus quizzes, flashcards, exercises, a code editor and preview, projects, and developer utilities |
| Rubik's Cube | `rubiks-cube` | Common Tools plus quizzes, flashcards, exercises, an interactive 3×3 cube, algorithms, cube exercises, and solve timers |

Mathematics and Music appear in the discipline list as under development and cannot currently be selected for a new challenge.

## Current scope

The current application includes:

- A homepage with platform-wide progress and challenge management.
- The four discipline modules listed above.
- One default profile, with the option to create two more.
- Optional Learnium accounts through Google sign-in, guest use with automatic transfer of guest data on sign-in, and synchronisation of all profiles through one separately connected Google Drive.
- Storage management for exporting, permanently deleting, and restoring selected challenges.
- A free Community section for discovering, copying, and publishing official and community challenges, with favourites, likes, comments, and moderation.
- Manual and automatic backups, with selective export and restore across profiles.
- Light, dark, and device-based themes.
- Public Help & About, Privacy Policy, and Terms of Service pages, and in-app feedback with replies.
- An administration panel with user activity monitoring, comment moderation, usage statistics, feedback management, announcements, and other moderation tools.

Learnium is a personal learning application. It does not currently include real-time collaboration, payments, or a built-in AI tutor. See [History and future](07-history-and-future.md) for possible extensions.
