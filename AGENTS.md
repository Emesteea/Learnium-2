# Working on Learnium 2

Learnium 2 is a free, local-first multi-learning web application built with Vite, vanilla JavaScript, and CSS. Core manages challenges and shared services; discipline modules provide their own learning environments.

Before changing the project, read the [handover](docs/handbook/16-handover.md) and then the [Learnium 2 handbook](docs/handbook/README.md). They describe the product, architecture, data, design rules, current status, and development workflow.

## Essential rules

- The current Learnium 2 codebase and handbook define the project. `Chess_Training_App_Blueprint_v1_1.md` and other earlier blueprints are historical references only.
- Follow the project owner's current instructions. Treat future ideas in the documentation as proposals.
- Follow [the Book Philosophy](docs/handbook/01-product-overview.md#the-book-philosophy) when improving or creating tools and when shaping learning material. For future mobile design, see the [Study and Prepare direction](docs/handbook/05-design-and-modules.md#future-direction-separate-study-and-prepare-modes).
- Build new discipline modules from [`templates/module/`](templates/module/) using the shared interactive syllabus, as described in the [module development guide](docs/handbook/11-module-development.md). Provide **Add** and **Import** at every syllabus level, with Common Tools, Specialised Tools, and Quiz & Practice Tools in the same menus. Do not modify the shared Common Tools or Quiz & Practice Tools inside a module.
- Whenever a module or tool is created or changed, update its Modules page instructions and AI template in the same change. Whenever a tool is created or changed, also update the Tools catalog in the same change, including that tool's how-it-works and how-to-use text. These rules are described in [Module guide and AI template](docs/handbook/11-module-development.md#module-guide-and-ai-template).
- Keep modules independent of one another, and keep discipline-specific logic out of Core unless it is shared.
- Store persistent data through Core. Preserve existing user data, profile isolation, and compatibility with existing databases and backups.
- Keep the application operable without paid services. Never commit secrets.
- Verify changes with `npm test` and `npm run build`. For interface changes, also test the affected flows in a browser, including relevant related pages and desktop and mobile layouts.
- Update the handbook when behaviour, architecture, or development rules change. Keep each rule in one canonical place.
- **Every update must append a dated entry to [Development history](docs/handbook/09-development-history.md) in the same change, preserving all earlier entries.** This applies to code, documentation, configuration, and other project changes.
- **When a change adds or improves a feature, also append an entry to [Improvement history](docs/handbook/15-improvement-history.md).** Group related changes into one update, and use sub-stages when one paragraph would leave out changes that matter. Do not add a separate improvement entry for a small correction.
- **Keep the [handover](docs/handbook/16-handover.md) accurate for the next developer.** Update it when a large feature, a change in direction, a change to the rules, or a change in current status would otherwise leave that developer with the wrong picture. Update the other handbook pages whenever the change affects what they describe, including the module rules and [`templates/module/`](templates/module/).

Deployment to GitHub Pages is manual through the **Deploy Learnium 2 to GitHub Pages** workflow.
