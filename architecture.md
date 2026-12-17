# LessonEase architecture and interface notes

## Application structure

LessonEase is a plain HTML, CSS, and vanilla JavaScript web app served by a small Node.js/Express server. Server-side lesson records use JSON storage. Frontend modules are split by page and student learning mode; there is no frontend framework, build step, database, or account system.

## Shared accessibility behavior

All page templates load `public/js/accessibility.js` and `public/css/accessibility.css`, and include a `[data-accessibility-toolbar]` mount point in the shared header. The script inserts one reusable toolbar, applies preferences saved in guarded browser `localStorage`, and handles optional speech/dictation through browser Web Speech APIs. No speech request is sent to the backend.

The interface is a small floating launcher anchored to the right edge. Activating it opens a compact, labelled control panel; controls use simple symbols such as A− and A+, with visible text labels and accessible names. On narrow viewports the launcher moves to the lower-right and its panel opens above it. This keeps tools consistently discoverable without taking a full-width row from the page header.

Read-aloud state is managed in the shared accessibility script. Pause retains the active utterance for Resume; Stop cancels it, after which Listen starts a new utterance. The existing saved speech-speed preference and page-specific slow-speed default continue to apply.

## Interface principles

Keep the existing calm, high-legibility visual style, large touch targets, visible keyboard focus, high-contrast support, and reduced-motion behavior. A compact side dock should not introduce new persistent page layout space. Preserve the first-visit setup dialog and all current page-specific accessibility affordances.
