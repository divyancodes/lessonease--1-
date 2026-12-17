'use strict';

const { buildAdaptationPrompt, buildWordsPhrasesPrompt, buildOverviewPrompt, SUPPORT_LABELS } = require('./prompts');
const { validateLessonContent } = require('./storage');

const AI_FRIENDLY_ERROR = 'Something went wrong while preparing the lesson. Please try again in a moment.';
const DEFAULT_MODEL = 'claude-haiku-5-5';
const SAMPLE_ORIGINAL = 'Plants use sunlight, water, and carbon dioxide to make sugar. This process is called photosynthesis. Plants release oxygen during this process.';

/* Returns the built-in, teacher-ready photosynthesis lesson for safe demos without an API key. */
function createSampleLesson(supports) {
  const currentTime = new Date().toISOString();
  return {
    code: null,
    status: 'draft',
    title: 'How plants make food',
    original: SAMPLE_ORIGINAL,
    supports: Array.isArray(supports) ? supports.filter(function (support) { return Object.hasOwn(SUPPORT_LABELS, support); }) : [],
    summary: 'Plants use sunlight, water, and carbon dioxide to make sugar. This process is called photosynthesis, and oxygen is released.',
    vocabulary: [
      { term: 'Photosynthesis', definition: 'The process plants use to make sugar with light, water, and carbon dioxide.' },
      { term: 'Carbon dioxide', definition: 'A gas in the air that plants use during photosynthesis.' },
      { term: 'Oxygen', definition: 'A gas plants release during photosynthesis.' }
    ],
    sections: [
      { id: 'section-light', title: 'Plants use light', text: 'A plant takes in sunlight through its leaves. Sunlight gives the plant energy for photosynthesis.', steps: ['The leaves take in sunlight.', 'The sunlight gives the plant energy.'] },
      { id: 'section-materials', title: 'Plants use water and carbon dioxide', text: 'The plant takes in water through its roots. It also takes in carbon dioxide from the air.', steps: ['Roots take in water.', 'Leaves take in carbon dioxide from the air.'] },
      { id: 'section-sugar', title: 'Plants make sugar and release oxygen', text: 'The plant uses sunlight, water, and carbon dioxide to make sugar. The plant releases oxygen.', steps: ['The plant uses the sunlight, water, and carbon dioxide.', 'The plant makes sugar and releases oxygen.'] }
    ],
    questions: [
      { id: 'question-light', sectionId: 'section-light', question: 'What gives the plant energy for photosynthesis?', options: ['Sunlight', 'Sand', 'A sound'], correctIndex: 0, explanation: 'Sunlight gives the plant energy for photosynthesis.' },
      { id: 'question-materials', sectionId: 'section-materials', question: 'Where does a plant take in water?', options: ['Through its roots', 'Through its flowers', 'From the sunlight'], correctIndex: 0, explanation: 'The plant takes in water through its roots.' },
      { id: 'question-sugar', sectionId: 'section-sugar', question: 'What does the plant release during photosynthesis?', options: ['Oxygen', 'Sand', 'Sunlight'], correctIndex: 0, explanation: 'The plant releases oxygen during photosynthesis.' }
    ],
    levels: {
      1: {
        enabled: true,
        words: [
          { id: 'word-sunlight', word: 'Sunlight', meaning: 'Light from the sun.', emoji: '☀️', pictureDescription: 'A bright sun shining in the sky.' },
          { id: 'word-water', word: 'Water', meaning: 'A clear liquid plants need.', emoji: '💧', pictureDescription: 'A drop of clear water.' },
          { id: 'word-roots', word: 'Roots', meaning: 'Plant parts that take in water.', emoji: '🌱', pictureDescription: 'Plant roots growing under the soil.' },
          { id: 'word-sugar', word: 'Sugar', meaning: 'Food plants make during photosynthesis.', emoji: '🍬', pictureDescription: 'A small piece of sugar.' },
          { id: 'word-oxygen', word: 'Oxygen', meaning: 'A gas plants release.', emoji: '💨', pictureDescription: 'Air moving gently from a green leaf.' }
        ],
        matching: [
          { id: 'match-sunlight', wordId: 'word-sunlight', distractorWordIds: ['word-water', 'word-roots'] },
          { id: 'match-water', wordId: 'word-water', distractorWordIds: ['word-sugar', 'word-oxygen'] },
          { id: 'match-roots', wordId: 'word-roots', distractorWordIds: ['word-sunlight', 'word-sugar'] },
          { id: 'match-sugar', wordId: 'word-sugar', distractorWordIds: ['word-water', 'word-oxygen'] },
          { id: 'match-oxygen', wordId: 'word-oxygen', distractorWordIds: ['word-roots', 'word-sunlight'] }
        ]
      },
      2: {
        enabled: true,
        phrases: [
          { id: 'phrase-sunlight', text: 'Sunlight gives plants energy', keyWord: 'Sunlight', meaning: 'Light from the sun.', emoji: '☀️', pictureDescription: 'A bright sun shining in the sky.' },
          { id: 'phrase-roots', text: 'Roots take in water', keyWord: 'Roots', meaning: 'Plant parts that take in water.', emoji: '🌱', pictureDescription: 'Plant roots growing under the soil.' },
          { id: 'phrase-leaves', text: 'Leaves take in carbon dioxide', keyWord: 'Leaves', meaning: 'The flat green parts of a plant.', emoji: '🍃', pictureDescription: 'A green leaf on a plant.' },
          { id: 'phrase-sugar', text: 'Plants make sugar', keyWord: 'sugar', meaning: 'Food plants make during photosynthesis.', emoji: '🍬', pictureDescription: 'A small piece of sugar.' },
          { id: 'phrase-oxygen', text: 'Plants release oxygen', keyWord: 'oxygen', meaning: 'A gas plants release.', emoji: '💨', pictureDescription: 'Air moving gently from a green leaf.' }
        ],
        questions: [
          { id: 'phrase-question-sunlight', phraseId: 'phrase-sunlight', question: 'What gives plants energy?', options: ['Sunlight', 'Sand', 'Sound'], correctIndex: 0, explanation: 'Sunlight gives plants energy for photosynthesis.' },
          { id: 'phrase-question-leaves', phraseId: 'phrase-leaves', question: 'What takes in carbon dioxide?', options: ['Leaves', 'Roots', 'Sugar'], correctIndex: 0, explanation: 'Leaves take in carbon dioxide from the air.' },
          { id: 'phrase-question-oxygen', phraseId: 'phrase-oxygen', question: 'What do plants release?', options: ['Oxygen', 'Sugar', 'Sunlight'], correctIndex: 0, explanation: 'Plants release oxygen during photosynthesis.' }
        ]
      },
      3: { enabled: true }
    },
    defaultLevel: 1,
    createdAt: currentTime,
    updatedAt: currentTime
  };
}

/* Checks whether provider requests should be replaced with the built-in sample for a safe demo. */
function shouldUseSampleMode() {
  return String(process.env.SAMPLE_MODE || '').toLowerCase() === 'true' || !String(process.env.ANTHROPIC_API_KEY || '').trim();
}

/* Removes optional markdown fences so the JSON parser can handle common model formatting mistakes. */
function stripCodeFences(output) {
  return String(output || '').trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
}

/* Validates generated lesson content against the source, selected supports, and section-specific questions. */
function validateGeneratedContent(candidate, expectedOriginal, expectedSupports, requireAllOverviewLevels) {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) throw new Error('Invalid generated lesson.');
  if (candidate.original !== expectedOriginal) throw new Error('Source text was not preserved.');
  if (!Array.isArray(candidate.supports) || JSON.stringify(candidate.supports) !== JSON.stringify(expectedSupports)) {
    throw new Error('Selected supports were not preserved.');
  }

  const normalized = validateLessonContent(candidate);
  if (requireAllOverviewLevels && (
    !normalized.levels[1].enabled || !normalized.levels[2].enabled || !normalized.levels[3].enabled || normalized.defaultLevel !== 3
  )) throw new Error('Quick overview must include all levels and start at Sentences.');
  for (const section of normalized.sections) {
    const questionCount = normalized.questions.filter(function (question) { return question.sectionId === section.id; }).length;
    if (questionCount < 1 || questionCount > 2) throw new Error('Each section needs one or two questions.');
  }
  return normalized;
}

/* Sends one structured request to the Anthropic Messages API and returns only its text blocks. */
async function callAnthropic(systemPrompt, retry) {
  const apiKey = String(process.env.ANTHROPIC_API_KEY || '').trim();
  const model = String(process.env.AI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const userPrompt = retry
    ? systemPrompt + '\n\nReturn the same requested JSON shape again. Check carefully that it is valid JSON and follows every field and reference rule.'
    : systemPrompt;

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: model,
      max_tokens: 8192,
      messages: [{ role: 'user', content: userPrompt }]
    }),
    signal: AbortSignal.timeout(45000)
  });
  if (!response.ok) throw new Error('Provider request was not successful.');
  const payload = await response.json();
  if (!payload || !Array.isArray(payload.content)) throw new Error('Provider returned no message content.');
  const textParts = payload.content.filter(function (block) { return block && block.type === 'text' && typeof block.text === 'string'; });
  if (!textParts.length) throw new Error('Provider returned no text content.');
  return textParts.map(function (block) { return block.text; }).join('\n');
}

/* Requests, parses, validates, and retries a generated lesson exactly once before using a friendly failure. */
async function generateLesson(prompt, expectedOriginal, expectedSupports, maxAttempts, requireAllOverviewLevels) {
  const attemptLimit = Number.isInteger(maxAttempts) && maxAttempts > 0 ? maxAttempts : 2;
  if (shouldUseSampleMode()) {
    const sample = createSampleLesson(expectedSupports);
    if (requireAllOverviewLevels) sample.defaultLevel = 3;
    return { lesson: sample, sampleMode: true };
  }

  for (let attempt = 0; attempt < attemptLimit; attempt += 1) {
    try {
      const rawOutput = await callAnthropic(prompt, attempt === 1);
      const parsed = JSON.parse(stripCodeFences(rawOutput));
      const lesson = validateGeneratedContent(parsed, expectedOriginal, expectedSupports, requireAllOverviewLevels);
      const currentTime = new Date().toISOString();
      lesson.code = null;
      lesson.status = 'draft';
      lesson.createdAt = currentTime;
      lesson.updatedAt = currentTime;
      return { lesson: lesson, sampleMode: false };
    } catch (error) {
      if (attempt === attemptLimit - 1) throw new Error(AI_FRIENDLY_ERROR);
    }
  }
  throw new Error(AI_FRIENDLY_ERROR);
}

/* Requests only the selected Words or Phrases data once, then validates it with the shared lesson model. */
async function generateWordsPhrases(text, supports, selectedLevels) {
  if (shouldUseSampleMode()) {
    const sample = createSampleLesson(supports);
    if (!selectedLevels.includes(1)) sample.levels[1] = { enabled: false, words: [], matching: [] };
    else sample.levels[1].enabled = true;
    if (!selectedLevels.includes(2)) sample.levels[2] = { enabled: false, phrases: [], questions: [] };
    else sample.levels[2].enabled = true;
    sample.levels[3] = { enabled: false };
    sample.defaultLevel = selectedLevels[0];
    return { lesson: validateLessonContent(sample), sampleMode: true };
  }
  const prompt = buildWordsPhrasesPrompt(text, selectedLevels);
  const rawOutput = await callAnthropic(prompt, false);
  const parsed = JSON.parse(stripCodeFences(rawOutput));
  const sample = createSampleLesson(supports);
  sample.original = String(text || '');
  sample.levels[1] = selectedLevels.includes(1)
    ? { enabled: true, words: parsed.words, matching: parsed.matching }
    : { enabled: false, words: [], matching: [] };
  sample.levels[2] = selectedLevels.includes(2)
    ? { enabled: true, phrases: parsed.phrases, questions: parsed.questions }
    : { enabled: false, phrases: [], questions: [] };
  sample.levels[3] = { enabled: false };
  sample.defaultLevel = selectedLevels[0];
  return { lesson: validateLessonContent(sample), sampleMode: false };
}

/* Creates an unsaved lesson from one grouped Words/Phrases request and the existing Sentences request. */
async function generateSelectedLesson(text, supports, selectedLevels, defaultLevel) {
  const wantsWordsOrPhrases = selectedLevels.includes(1) || selectedLevels.includes(2);
  const wantsSentences = selectedLevels.includes(3);
  const jobs = [];
  if (wantsWordsOrPhrases) jobs.push(generateWordsPhrases(text, supports, selectedLevels.filter(function (level) { return level !== 3; })));
  if (wantsSentences) jobs.push(generateLesson(buildAdaptationPrompt(text, supports), String(text || ''), supports, 1));
  const results = await Promise.allSettled(jobs);
  let lowerResult = null;
  let sentenceResult = null;
  let resultIndex = 0;
  if (wantsWordsOrPhrases) lowerResult = results[resultIndex++];
  if (wantsSentences) sentenceResult = results[resultIndex];

  let lowerFailed = Boolean(lowerResult && lowerResult.status === 'rejected');
  const sentenceFailed = Boolean(sentenceResult && sentenceResult.status === 'rejected');
  const sampleMode = results.some(function (result) { return result.status === 'fulfilled' && result.value.sampleMode; });
  if (sentenceFailed && (!lowerResult || lowerResult.status !== 'fulfilled')) throw new Error(AI_FRIENDLY_ERROR);

  const lesson = sentenceResult && sentenceResult.status === 'fulfilled'
    ? sentenceResult.value.lesson
    : createSampleLesson(supports);
  lesson.original = String(text || '');
  lesson.supports = supports;
  if (lowerResult && lowerResult.status === 'fulfilled') {
    lesson.levels[1] = lowerResult.value.lesson.levels[1];
    lesson.levels[2] = lowerResult.value.lesson.levels[2];
  } else {
    lesson.levels[1] = { enabled: false, words: [], matching: [] };
    lesson.levels[2] = { enabled: false, phrases: [], questions: [] };
  }
  lesson.levels[3] = { enabled: Boolean(sentenceResult && sentenceResult.status === 'fulfilled') };
  const enabledLevels = [1, 2, 3].filter(function (level) { return lesson.levels[level].enabled; });
  lesson.defaultLevel = enabledLevels.includes(defaultLevel) ? defaultLevel : (enabledLevels[0] || defaultLevel);

  let validated;
  try {
    validated = validateLessonContent(lesson);
  } catch (error) {
    if (!lowerResult || lowerResult.status !== 'fulfilled') throw new Error(AI_FRIENDLY_ERROR);
    lowerFailed = true;
    lesson.levels[1] = { enabled: false, words: [], matching: [] };
    lesson.levels[2] = { enabled: false, phrases: [], questions: [] };
    const remainingLevels = [1, 2, 3].filter(function (level) { return lesson.levels[level].enabled; });
    lesson.defaultLevel = remainingLevels.includes(defaultLevel) ? defaultLevel : (remainingLevels[0] || defaultLevel);
    validated = validateLessonContent(lesson);
  }
  const currentTime = new Date().toISOString();
  validated.code = null;
  validated.status = 'draft';
  validated.createdAt = currentTime;
  validated.updatedAt = currentTime;
  return { lesson: validated, sampleMode: sampleMode, partialFailure: lowerFailed, sentenceFailure: sentenceFailed };
}

/* Creates an unsaved adapted lesson while keeping the legacy request path for older callers. */
async function generateAdaptedLesson(text, supports, selectedLevels, defaultLevel) {
  const selectedSupports = Array.isArray(supports) ? supports.filter(function (support) { return Object.hasOwn(SUPPORT_LABELS, support); }) : [];
  if (Array.isArray(selectedLevels)) return generateSelectedLesson(text, selectedSupports, selectedLevels, defaultLevel);
  const prompt = buildAdaptationPrompt(text, selectedSupports);
  return generateLesson(prompt, String(text || ''), selectedSupports);
}

/* Creates an unsaved overview from source text or a topic, with a cautious prompt for topic-only requests. */
async function generateOverview(text, topic) {
  const sourceText = String(text || '').trim();
  const selectedTopic = String(topic || '').trim();
  const prompt = buildOverviewPrompt(sourceText, selectedTopic);
  const sampleSupports = [];
  return generateLesson(prompt, sourceText || selectedTopic, sampleSupports, 2, true);
}

module.exports = { generateAdaptedLesson, generateOverview, AI_FRIENDLY_ERROR, DEFAULT_MODEL };
