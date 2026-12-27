# Working on Learnium 2

Learnium 2 is a free, local-first multi-learning web application built with Vite, vanilla JavaScript, and CSS. Core manages challenges and shared services; discipline modules provide their own learning environments.

Before changing the project, read the [Learnium 2 handbook](docs/handbook/README.md). It describes the product, architecture, data, design rules, and development workflow.

## Essential rules

- The current Learnium 2 codebase and handbook define the project. `Chess_Training_App_Blueprint_v1_1.md` and other earlier blueprints are historical references only.
- Follow the project owner's current instructions. Treat future ideas in the documentation as proposals.
- Build new discipline modules from [`templates/module/`](templates/module/README.md) using the shared interactive syllabus. Provide **Add** and **Import** at every syllabus level, with common content and specialised tools in the same menus.
- Keep modules independent of one another, and keep discipline-specific logic out of Core unless it is shared.
- Store persistent data through Core. Preserve existing user data, profile isolation, and compatibility with existing databases and backups.
- Keep the application operable without paid services. Never commit secrets.
- Verify changes with `npm test` and `npm run build`. For interface changes, also test the affected flows in a browser, including relevant related pages and desktop and mobile layouts.
- Update the handbook and affected detailed documentation when behaviour, architecture, or development rules change.

Deployment to GitHub Pages is manual through the **Deploy Learnium 2 to GitHub Pages** workflow.
