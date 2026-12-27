# Learnium 2 module dashboard design

This page records the problems, alternatives, and decisions behind the shared dashboard. The current implementation rules are in the [module dashboard contract](11-module-development.md#module-dashboard-contract).

## Problems considered

Learning disciplines organise content differently. Chess has nested Items and exercises, Web Development can use projects and milestones, Mathematics can use topics and problems, and General learning may use goals or notes. Rubik's Cube and Music include ongoing practice, where solve times, repertoire, and practice frequency can be more useful than a completion percentage. Some modules will therefore have no meaningful completion count.

Other risks include displaying missing statistics as zero, hiding useful existing Chess statistics behind a fixed metric limit, storing duplicate progress data that becomes stale, and allowing discipline-specific data to leak into Core.

## Alternatives

- **Each module renders its own dashboard.** This offers flexibility but makes visual consistency dependent on every module author.
- **Core registers metrics and calculates them.** This centralises presentation but requires Core to understand different data structures and introduces unnecessary registration and lifecycle rules.
- **Modules supply plain dashboard data to a shared Core renderer.** Each module decides what its data means, and Core controls the common presentation. This is the chosen approach.

## Decisions and changes to the proposal

- The three layers are supported sections, and each section is optional. A practice-oriented module can show activity and metrics without a completion percentage. Sections appear in a consistent order when present.
- Progress can be reported as completed and total counts or as a percentage for weighted milestones. The existing global `getProgress` contract remains compatible, and the global dashboard continues to aggregate challenges independently.
- Three to five main metrics is a recommendation. Core does not automatically hide additional metrics. Modules place secondary statistics in an expandable details section, which avoids adding another page or navigation route. Chess shows its Common Tools and Specialised Materials in the main dashboard.
- Metrics support either progress bars or standalone values, such as a best solve time or the number of songs in a repertoire.
- Unsupported sections and metrics are omitted. A supported statistic that is currently unavailable displays "Unavailable", which distinguishes it from a real value of zero.
- Dashboards are calculated from current saved data whenever the module renders. There is no additional dashboard storage, event system, or database migration.
- Core escapes all supplied text. Modules use the shared renderer for their main dashboard and can keep specialised tools elsewhere in their workspace.

This approach keeps future module development to a small data-mapping function while giving every module the same layout, themes, responsive behaviour, and empty states. The implementation contract is in [the module template guide](11-module-development.md#module-dashboard-contract).
