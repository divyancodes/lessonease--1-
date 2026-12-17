# LessonEase

LessonEase is a calm, accessible prototype that helps teachers prepare classroom lessons in a clear, student-centred format. The landing page, teacher workflow, lesson codes, Sentences viewer, accessibility toolbar, and unsaved quick AI overview remain in place. Support-level Phases 3 and 4 add a student level picker plus Words and Phrases learning experiences while preserving Sentences.

## Project structure

```text
public/
  index.html                 Landing page
  teacher.html               Teacher adaptation, review, editing, and publishing
  approved.html              Student lesson-code entry
  ai.html                    Unsaved quick AI overview form
  lesson.html                Approved or one-session AI lesson viewer
  manus-routes.json          Page route manifest
  assets/                    Botanical artwork and locally hosted font files/license
  css/style.css              Shared layout, typography, responsive, and teacher styles
  css/accessibility.css      Accessibility setup and toolbar styles
  js/common.js               Shared greeting and inline validation helpers
  js/accessibility.js        Preferences, speech, dictation, and toolbar
  js/teacher.js              Teacher workflow and API controller
  js/teacher-editor.js       Safe DOM editor renderer and lesson collector
  js/approved.js             Lesson-code validation and viewer navigation
  js/ai-overview.js          Overview API request and temporary session handoff
  js/lesson.js               Lesson loader, level picker, and small module controller
  js/lesson-sentences.js     Existing Sentences reader, practice, scoring, and revision
  js/lesson-words.js         Words cards, matching, first-try score, and revisit links
  js/lesson-phrases.js       Phrase cards, linked questions, first-try score, and revisit links
server/
  server.js                  Express routes, validation, errors, rate limits, and access checks
  storage.js                 Backward-compatible level validation, private code/key generation, atomic JSON storage
  prompts.js                 Adaptation and overview prompt builders
  ai.js                      Anthropic API calls, response validation/retry, and Sample mode
data/
  lessons.json               JSON lesson store (starts empty)
tests/
  api.test.js                Isolated API integration tests using a temporary store
  teacher-editor.test.js     Phrase editor collection and matching-choice regression tests
  lesson-words.test.js       DOM-free matching-choice, answer-state, and first-try scoring tests
  lesson-phrases.test.js     DOM-free answer-state, question-order, and first-try/revisit helper tests
  lesson-sentences.test.js   DOM-free Sentences answer-state regression tests
.env.example                 Environment-variable names and safe demo defaults
Dockerfile                   Node 22 container configuration
```

## Run the app

Use Node.js 22 and pnpm 11.25.0. From the project root:

```sh
pnpm install --frozen-lockfile
cp .env.example .env
pnpm start
```

Open `http://localhost:3000`. The managed Preview uses the same `pnpm start` command; its Express server serves the static `public/` files and `/api/*` endpoints. The teacher adaptation request works in **Sample mode** without credentials and returns a built-in photosynthesis lesson, visibly labeled “Sample mode.” This intentionally demonstrates the workflow without sending the pasted text to an AI provider.

To enable live adaptation, add your provider key only to the server environment (for a local run, set it in `.env`, which is not committed):

```dotenv
ANTHROPIC_API_KEY=your-key
AI_MODEL=claude-haiku-5-5
SAMPLE_MODE=false
```

`SAMPLE_MODE=true` forces the built-in sample even when a key is present. The server reads `ANTHROPIC_API_KEY` and `AI_MODEL`; neither value is sent to or embedded in browser code. **Live Anthropic requests have not been tested in this environment because no API key is configured.**

Run the backend/API tests with:

```sh
pnpm test
```

The tests use a temporary JSON file and do not alter `data/lessons.json`.

## Teacher flow and lesson data

On `teacher.html`, a teacher can paste up to 6,000 characters, optionally set a title, choose reading supports, select Words, Phrases, and/or Sentences (Sentences is checked initially), and choose a suggested starting level from the selected levels. One adaptation action groups Words and Phrases together and uses the existing Sentences adaptation request when Sentences is selected. The teacher reviews the original beside accessible, keyboard-operable tabs for generated levels. Words fields include meanings, emoji, picture descriptions, optional teacher notes, matching distractors, and optional images; Phrases fields include short phrases, key words, meanings, emoji, picture descriptions, optional images, and phrase-linked questions with editable answer options. Sentences retains its existing summary, sections, numbered steps, vocabulary, and section-linked practice editor. Dynamic lesson content is written with safe DOM text/value APIs, not HTML injection.

Teachers can add and remove items, questions, and answer options within the level limits; change emoji and descriptions; and upload PNG/JPG/WebP image files up to 300 KiB. Images remain as Data URLs in the lesson record; no external symbol set is scraped, hotlinked, or bundled. The editor shows “If you use picture symbols from a symbol set, check its licence terms.” If grouped Words/Phrases generation fails, the UI says “We couldn't prepare the Words/Phrases version this time. You can try again, or publish with the levels that worked.” Successful levels remain reviewable. Saving creates an unpublished draft. The teacher must check “I have reviewed this content for accuracy” before the Approve and publish button becomes available.

`POST /api/adapt` returns an unsaved draft. Saving creates a six-character code from an alphabet that omits easily confused characters and a long random private edit key. The teacher sees these details after saving; browser “My lessons” stores each code/key pair in that browser's `localStorage`. Cross-device editing uses the code plus key, with the key sent to the server in the `x-edit-key` header. Treat the key like a password. It is not recoverable if lost.

Lesson records, including the teacher's original text and adapted text, are written to `data/lessons.json` with atomic file replacement. This prototype has no database or account system. Local JSON-file persistence is intended for the prototype; container filesystems may be temporary, so do not treat this file as durable production storage. A teacher's share link opens the student code-entry page; students see only published lessons and never receive an edit key. Teacher edit responses omit the key as well. Updating a published lesson returns it to draft until the teacher confirms the review step and publishes again.

On `approved.html`, a student enters the six-character lesson code. A lesson with multiple enabled levels opens “How would you like to learn this?” with the suggested starting level selected; a lesson with one enabled level opens it directly. The student can use “Change how I'm learning” to switch among enabled Words, Phrases, and Sentences without losing progress. The original-lesson toggle stays available across levels. Words shows one picture-and-word card at a time, offers deliberate read-aloud with a slower default and the shared speech-speed control, and keeps meanings and teacher notes hidden until “Show meaning.” Matching presents the word with two or three picture choices, records only the first answer, marks an incorrect selection red and the correct picture green with readable labels, and provides “Words to look at again” links when needed. Phrases shows 5–10 short cards in lesson order, with the key word bold and underlined; its meaning opens only when the student taps that word. Phrase-linked multiple-choice questions display their related phrase, score first answers, identify incorrect and correct options with readable feedback, and suggest relevant phrase cards to revisit. Sentences keeps its existing section-by-section reader, practice, scoring, and review links, with explicit correct/incorrect option labels and explanatory feedback. Student choices and scores stay in page memory.

**Teacher-approved demo:** Enter code `KT78GE` on `approved.html` to open **Sample lesson: How plants make food**. It contains Words, Phrases, and Sentences, with Words suggested first. It is stored as a published demo fixture through the app's review gate; it is clearly labeled as a sample and is not a substitute for a teacher checking suitability before classroom use.

On `ai.html`, a student can paste source text or request a brief topic overview. The result includes a Words, Phrases, and Sentences level picker and is not saved or assigned a share code. It is transferred via guarded session storage for the current tab, consumed once by `lesson.html`, then removed; answers and scores stay only in page memory. AI results persistently show “AI-generated. Not reviewed by a teacher. It may contain mistakes.” Topic-only output has a stronger caution because there is no source text to compare. With no provider key, Sample mode returns the built-in example; live Anthropic requests remain untested because no API key is configured, though a stubbed provider test validates all three enabled levels, retries an incomplete response, and confirms no Quick AI lesson is written to the API test's temporary JSON store.

## Support-level data model (Phase 1)

Lessons keep the existing Level 3 fields (`summary`, `vocabulary`, `sections`, and `questions`). New records can also carry `levels.1` for **Words**, `levels.2` for **Phrases**, and `levels.3.enabled` for **Sentences**, plus `defaultLevel`. Level 1 stores word cards and matching references; Level 2 stores phrase cards and phrase-linked questions. Optional uploaded pictures are stored as PNG/JPG/WebP base64 Data URLs and are limited to 300 KiB of decoded image data each. The JSON request limit is 10 MiB so a lesson can include multiple valid images.

The server validates level item ids and references, word and phrase lengths, image MIME types and sizes, selected-level requests, and answer indexes. A lesson cannot be published unless at least one support level is enabled. Lessons already stored without a `levels` property are read as Level 3 only, with Sentences enabled and `defaultLevel: 3`; they continue to use the existing Sentences module. Sample mode still uses the photosynthesis example, now with sample Words, Phrases, and Sentences data. The teacher workflow exposes the data model through checked level choices, grouped generation, accessible review tabs, and per-level editing; the student viewer implements all three levels.

## Teacher generation and review (Phase 2)

`POST /api/adapt` accepts an optional `selectedLevels` array (`1`, `2`, and/or `3`) and a `defaultLevel` chosen from that array. Older callers that omit these fields keep the existing adaptation behavior. The Words and Phrases prompt is one grouped Anthropic Messages API request; when Sentences is selected, its existing adaptation prompt is sent separately and remains unchanged. A grouped Words/Phrases failure does not discard a successful Sentences result. The live provider/model continue to be read from the server environment; no provider credentials are sent to browser code.

The teacher editor presents generated levels in a tablist with ARIA tabs, a labelled tab panel, and Left/Right/Home/End keyboard navigation. The current tab is collected before switching, saving, or publishing. Accuracy confirmation is cleared after content changes. The Publish button stays disabled until the teacher checks the accuracy confirmation, while the server independently checks the review flag, enabled levels, image signatures and limits, and lesson structure. The edit key remains teacher-only, is sent only in authorized request headers, and is never returned to students.

## API routes

| Method and route | Purpose |
| --- | --- |
| `POST /api/adapt` | Adapt source text into an unsaved draft; accepts optional selected levels/default level and returns `sampleMode` and partial-generation status |
| `POST /api/overview` | Produce an unsaved overview for the quick AI flow; creates no code or lesson record |
| `POST /api/lessons` | Save a draft and return `{ code, editKey }` to its teacher |
| `PUT /api/lessons/:code` | Update a draft; requires `x-edit-key` |
| `POST /api/lessons/:code/publish` | Publish after `{ reviewed: true }`; requires `x-edit-key` |
| `GET /api/lessons/:code` | Return a published lesson only, with no edit key |
| `GET /api/lessons/:code/edit` | Return the teacher edit view; requires `x-edit-key` |
| `GET /api/health` | Health check for the server runtime |

The backend validates lesson structure and request limits, protects teacher routes with the private key, applies simple in-memory rate limits, and returns friendly JSON errors without provider or filesystem details. API responses are marked no-store.

## Accessibility and privacy

All pages reuse the accessibility setup and the same floating toolbar on the right side. Its icon-led panel includes A−/A+ text sizing from 80% to 200% (default 100%), display preferences, read-aloud and dictation options, speech speed, Pause, Resume, Stop, and Reset. Pause preserves the current spoken position so Resume can continue; Stop cancels playback and Listen starts a fresh read. The teacher workflow uses labels, keyboard-operable controls, visible focus, live character count, inline screen-reader-announced errors, and a visible Sample mode status; it does not use `alert()`. Saved preferences and the teacher's code/key list use guarded browser `localStorage`. The list is local to that browser and is not synchronized. Anyone with access to the browser profile may be able to read its stored edit keys, so protect the device and clear the browser's stored LessonEase data when appropriate.

The app has no accounts, logins, managed database, analytics, payments, tracking, student-name fields, or student personal-data collection. Student answers and scores are not sent to the server. Teachers should not paste student names or other personal details into lesson material. The AI request is made only from the server when a live key is configured; use Sample mode to demonstrate without provider transmission. Browser read-aloud and dictation support varies; microphone permission may be required for speech recognition, and typing remains available. Hosting or CDN infrastructure may retain operational logs outside this application.

## Phase 5 quick verification checklist

Run the automated checks first:

```sh
pnpm test
find public/js server tests -type f -name '*.js' -print0 | xargs -0 -n1 node --check
git diff --check
```

For a hands-on pass, open the right-side accessibility launcher on every page and use only the keyboard to open the icon-led panel, reach its controls, and close it with Escape. Test A−/A+, high contrast, readable font, line spacing, and saved preferences. Open a Sample lesson, move among enabled levels, navigate Words and Phrases, open/close meanings, choose answers, and review the result links. Confirm unanswered Phrases “Next” shows “Please choose an answer before moving on.” and returns focus to the answer choices; check that feedback and score changes are announced. At a narrow viewport, confirm the launcher and panel remain usable. With a screen reader, check picture descriptions, level and card progress, radio labels, private meanings, feedback, and the persistent Quick AI caution. Verify read-aloud starts only after Listen, Pause holds the current utterance, Resume continues from that point, and Stop cancels it. Try an older Sentences-only lesson and Sample mode without a provider key. This code pass uses automated/static checks and HTTP checks; no browser or screen-reader walkthrough was run.

## Phase boundaries

The original landing, teacher flow, and Sentences viewer flows are preserved. Support-level Phases 1–5 are implemented, including Words, Phrases, accessible level pickers, and the Quick AI overview flow. The accessibility follow-up adds the shared right-side toolbar and pause/resume controls. Remaining verification includes the hands-on checklist above and a live Anthropic smoke test if a provider key is configured; automated tests use temporary JSON storage and stub the provider. Auto-publish is disabled, and no publication was performed.
