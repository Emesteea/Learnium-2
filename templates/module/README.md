# Learnium 2 module template

This folder contains the starting files for a new discipline module. For instructions on copying, configuring, and registering the template, see [Module development](../../docs/handbook/11-module-development.md) in the Learnium 2 handbook.

Core automatically provides Common Tools and Quiz & Practice Tools. Register only this discipline's Specialised Tools in `types`, and use the syllabus hooks only for those tools. Check the result against the [consistency checklist](../../docs/handbook/11-module-development.md#consistency-checklist).

Fill in `guide.js` with the module's introduction, purpose, instructions, and an AI template example for every Specialised Tool. When the module or one of its tools is created or changed, update the guide, the AI template, and the Tools catalog in the same change, including that tool's how-it-works and how-to-use text. See [Module guide and AI template](../../docs/handbook/11-module-development.md#module-guide-and-ai-template).

Follow [the Book Philosophy](../../docs/handbook/01-product-overview.md#the-book-philosophy) when designing tools, and describe a typical teaching cycle for the discipline in `studyFlow`.
