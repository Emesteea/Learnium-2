# Learnium 2 handbook

Learnium 2 is a free, local-first learning platform. Learners create challenges, build their own nested syllabi, study and practise with tools suited to each discipline, and track their progress. Their data is saved in the browser, with optional Google Drive synchronisation and downloadable backups.

This handbook explains the purpose, design, rules, and architecture of the application for users, developers, and AI coding assistants.

## Contents

| Document | What it covers |
| --- | --- |
| [1. Product overview](01-product-overview.md) | Purpose, main concepts, product principles, available disciplines, and current scope |
| [2. User guide](02-user-guide.md) | How to create challenges, study, use each discipline, manage profiles, synchronise, and back up data |
| [3. Architecture](03-architecture.md) | Technical structure, startup and navigation, and the responsibility of each main folder and file |
| [4. Data and synchronisation](04-data-and-synchronisation.md) | Data model, local storage, profiles, Google sign-in, synchronisation, backups, and restore |
| [5. Design and modules](05-design-and-modules.md) | Interface design rules, the shared interactive syllabus, dashboards, and how to build a new module |
| [6. Development and deployment](06-development-and-deployment.md) | Development rules, local setup, testing, configuration, and publishing |
| [7. History and future](07-history-and-future.md) | How the project evolved, which earlier ideas no longer apply, and possible future work |
| [8. Glossary](08-glossary.md) | Definitions of the terms used in the application and source code |

## Where to start

- **Users:** read the [product overview](01-product-overview.md) and the [user guide](02-user-guide.md).
- **Developers:** read the product overview, [architecture](03-architecture.md), [data and synchronisation](04-data-and-synchronisation.md), and [development and deployment](06-development-and-deployment.md).
- **Module developers:** read the product overview and architecture, then [design and modules](05-design-and-modules.md) and the [module template guide](../../templates/module/README.md).
- **AI coding assistants:** start with [AGENTS.md](../../AGENTS.md), then read this handbook before making changes.

## Which information takes priority

1. A current, explicit decision by the project owner defines what to build next.
2. This handbook describes the current Learnium 2 product and the rules for developing it.
3. The source code shows exactly how the application currently behaves. If the code and this handbook disagree, check the code and recent Git history, then correct whichever is wrong.
4. Earlier blueprints and planning documents, including `Chess_Training_App_Blueprint_v1_1.md` in the repository root, record the project's history. They are useful background only. The current Learnium 2 project supersedes them.

Future ideas are labelled as such throughout this handbook. A future idea becomes a development task only when the project owner decides to pursue it.

## Detailed reference documents

- [Module template guide](../../templates/module/README.md): full module contract, syllabus configuration, dashboard fields, and visual components.
- [Dashboard design](../module-dashboard-design.md): reasons behind the shared dashboard design.
- [Google Drive synchronisation](../google-drive-sync.md): setup and operation of the authentication service and synchronisation.
- [Community](../community.md): sharing challenges, Community architecture, and enabling the service.
- [Profiles and Google accounts](../profiles.md): profile capacity and storage settings.
- [General](../../src/modules/general-learning/README.md), [Web Development](../../src/modules/web-development/README.md), and [Rubik's Cube](../../src/modules/rubiks-cube/README.md): details of individual modules.

## Keeping the handbook current

When a change affects the product's behaviour, architecture, data formats, module contract, design rules, or deployment, update the relevant handbook pages in the same change. Keep the handbook focused on how the application works and why it works that way. Git history and pull requests record individual tasks.
