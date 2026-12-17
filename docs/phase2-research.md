# LessonEase source notes — Phase 2

Last checked: 2026-11-25. No credentials are recorded here.

## Anthropic provider references

- Messages API reference: https://docs.anthropic.com/en/api/messages
- Models overview: https://docs.anthropic.com/en/docs/about-claude/models

The Messages API supports structured message input and returns content blocks. The project uses a server-side `POST https://api.anthropic.com/v1/messages` request with `ANTHROPIC_API_KEY` and `AI_MODEL` read only from the server environment. The default model identifier is `claude-haiku-5-5` (present in the current Messages API model enum; keep it configurable via `AI_MODEL`). No Anthropic SDK is needed because the backend runs on Node 22 and uses built-in `fetch`. Provider response details and failures remain server-side; browser responses use only validated lesson JSON or the friendly error message. When the key is absent or `SAMPLE_MODE=true`, built-in photosynthesis sample mode avoids external API calls.

## Assets already bundled from Phase 1

- Atkinson Hyperlegible official repository: https://github.com/googlefonts/atkinson-hyperlegible
- SIL Open Font License text used for the bundled font: https://raw.githubusercontent.com/googlefonts/atkinson-hyperlegible/main/OFL.txt
- The decorative illustration is documented in `README.md` by its image-search listing title, “Abstract Botanical Composition with Earthy Tones and Delicate Leaf Outlines,” and source domain Vecteezy. The exact original listing URL was not retained in the Phase 1 handoff.
