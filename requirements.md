# LessonEase product requirements

## Product and core flows

LessonEase helps teachers prepare and review classroom lessons, then lets students open approved lessons by code and learn through Words, Phrases, or Sentences. Teacher review, private edit-key handling, draft privacy, first-attempt scoring, and the existing Quick AI caution remain intact. The built-in photosynthesis sample remains available as a teacher-reviewed demo lesson.

## Accessibility controls

- Every page provides the same saved accessibility preferences through a persistent floating toolbar on the right side. On narrow screens, the launcher may move to the lower-right corner to preserve usable space.
- A compact launcher opens a single icon-led panel rather than a row/grid of accessibility feature tiles. Controls have readable visible labels, descriptive accessible names, keyboard support, and visible focus.
- The panel includes A−/A+ text sizing from 80% to 200% (default 100%), high contrast, readable font, line spacing, read-aloud support, speech speed, page read-aloud, pause, resume, stop, dictation preference, and reset.
- Pause holds the current Web Speech utterance so Resume continues from its paused position. Stop cancels the utterance; starting again after Stop uses Listen. Speech never starts automatically and unsupported browser features receive a friendly message.
- Saved preferences continue to use guarded browser `localStorage`; speech and voice recognition remain client-side and browser-dependent.

## Existing feedback and error requirements

- In Sentences, Phrases, and Words matching, visibly distinguish incorrect selections in red and correct answers in green, while also giving readable text feedback so colour is not the only signal.
- Errors remain friendly, inline, announced accessibly, and styled red; preserve the existing error wording and focus/clearing behavior.
- Preserve the existing lesson flows, sample data, privacy boundaries, data model, and all previously requested behavior while implementing the toolbar change.

## Project constraints

Keep the existing plain HTML/CSS/vanilla JavaScript frontend and small Node.js/Express backend with JSON storage. Do not add a framework, database, account system, analytics, tracking, or new paid service for this change. Do not publish the site unless the user separately requests publication.
