# Learnium 2 handbook

Learnium 2 is a free, local-first learning platform. Learners create challenges, build their own nested syllabi, study and practise with tools suited to each discipline, and track their progress. Their learning data is saved in the browser, with optional Google Drive synchronisation and downloadable backups. Users can continue as guests or sign in with Google to a Learnium account, whose account and profile information is stored in Cloudflare D1.

This handbook explains the purpose, design, rules, and architecture of the application for users, developers, and AI coding assistants.

## Contents

| Document | What it covers |
| --- | --- |
| [1. Product overview](01-product-overview.md) | Purpose, main concepts, product principles including the Book Philosophy, available disciplines, and current scope |
| [2. User guide](02-user-guide.md) | How to create challenges, study, use each discipline, manage profiles, synchronise, and back up data |
| [3. Architecture](03-architecture.md) | Technical structure, startup and navigation, and the responsibility of each main folder and file |
| [4. Data and synchronisation](04-data-and-synchronisation.md) | Data model, local storage, Learnium accounts, profiles, guest data, Google sign-in, synchronisation, storage cleanup, backups, and restore |
| [5. Design and modules](05-design-and-modules.md) | Interface design rules, the shared interactive syllabus, dashboards, and how to build a new module |
| [6. Development and deployment](06-development-and-deployment.md) | Development rules, local setup, testing, configuration, and publishing |
| [7. History and future](07-history-and-future.md) | How the project evolved, which earlier ideas no longer apply, and possible future work |
| [8. Glossary](08-glossary.md) | Definitions of the terms used in the application and source code |
| [9. Development history](09-development-history.md) | Chronological record of changes, decisions, reasons, alternatives, techniques, and related pull requests |
| [10. Shared utilities and components](10-shared-utilities.md) | Reusable Core functions and components, import paths, and usage examples |
| [11. Module development](11-module-development.md) | Creating a module from the template, syllabus configuration, module contract, and dashboard fields |
| [12. Dashboard design](12-module-dashboard-design.md) | Reasons behind the shared dashboard design |
| [13. Google Drive synchronisation](13-google-drive-sync.md) | Setup and updating of the combined Cloudflare Worker, Google OAuth, and synchronisation |
| [14. Community](14-community.md) | Sharing challenges, Community architecture, enabling the service, and administration |
| [15. Improvement history](15-improvement-history.md) | Improvements and new features by date and time, grouped into updates, with sub-stages where an update has several parts |
| [16. Handover](16-handover.md) | Starting point for a new developer: current status, how to continue, and when to update this page |

## Where to start

- **Users:** read the [product overview](01-product-overview.md) and the [user guide](02-user-guide.md).
- **Developers:** read the product overview, [architecture](03-architecture.md), [data and synchronisation](04-data-and-synchronisation.md), and [development and deployment](06-development-and-deployment.md).
- **Module developers:** read the product overview and architecture, then [design and modules](05-design-and-modules.md) and the [module template guide](11-module-development.md).
- **New developers and AI coding assistants:** start with the [handover](16-handover.md), then [AGENTS.md](../../AGENTS.md), then this handbook before making changes.

## Which information takes priority

1. A current, explicit decision by the project owner defines what to build next.
2. This handbook describes the current Learnium 2 product and the rules for developing it.
3. The source code shows exactly how the application currently behaves. If the code and this handbook disagree, check the code and recent Git history, then correct whichever is wrong.
4. Earlier blueprints and planning documents, including `Chess_Training_App_Blueprint_v1_1.md` in the repository root, record the project's history. They are useful background only. The current Learnium 2 project supersedes them.

Future ideas are labelled as such throughout this handbook. A future idea becomes a development task only when the project owner decides to pursue it.

## Module documentation

The starting files for a new module are in [`templates/module/`](../../templates/module/). Individual modules describe their specific tools and data:

- [General](../../src/modules/general-learning/README.md)
- [Web Development](../../src/modules/web-development/README.md)
- [Rubik's Cube](../../src/modules/rubiks-cube/README.md)

## Keeping the handbook current

When a change affects the product's behaviour, architecture, data formats, module contract, design rules, or deployment, update the relevant handbook pages in the same change. Keep each rule in one canonical place and link to it from other pages.

**Every update must append a dated entry to [Development history](09-development-history.md) in the same change, preserving all earlier entries.** This applies to code, documentation, configuration, and other project changes. Record what changed and, where known, the decisions, reasons, alternatives considered, techniques used, and related pull requests. If an earlier entry needs correction, append a new entry explaining the correction.

**When a change adds or improves a feature, also append an entry to [Improvement history](15-improvement-history.md),** following the rules on that page. Group related changes into one update, and use sub-stages when the update has several distinct parts. A small correction does not need an improvement entry.

**Keep the [handover](16-handover.md) accurate.** Update it in the same change when a large feature, a change in direction, a change to the rules, or a change in current status would otherwise leave the next developer with the wrong picture. A small fix does not need a rewrite of that page.
