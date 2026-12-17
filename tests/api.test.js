'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { after, before, test } = require('node:test');

const temporaryStore = path.join(os.tmpdir(), 'lessonease-' + randomUUID() + '.json');
process.env.LESSONEASE_DATA_FILE = temporaryStore;
process.env.SAMPLE_MODE = 'true';
delete process.env.ANTHROPIC_API_KEY;
const { createApp } = require('../server/server');
const storage = require('../server/storage');

let server;
let baseUrl;

/* Creates a small, valid lesson payload that exercises the same schema used by the teacher editor. */
function makeLesson(title) {
  return {
    status: 'draft',
    title: title || 'Water in a classroom garden',
    original: 'Plants use water to grow.',
    supports: ['simpler-words'],
    summary: 'Plants need water. Roots take in water.',
    vocabulary: [{ term: 'Roots', definition: 'Parts of a plant that take in water.' }],
    sections: [{ id: 'section-one', title: 'Roots take in water', text: 'Roots take in water from the soil.', steps: ['Look at the roots.', 'Notice the soil around them.'] }],
    questions: [{ id: 'question-one', sectionId: 'section-one', question: 'What takes in water?', options: ['Roots', 'Clouds', 'Rocks'], correctIndex: 0, explanation: 'Roots take in water from the soil.' }]
  };
}

/* Creates a valid Levels 1 and 2 payload for exercising server-side validation and publishing. */
function makeMultiLevelLesson(enabled) {
  const lesson = makeLesson('Photosynthesis support levels');
  const active = enabled !== false;
  const words = [
    ['sunlight', 'Sunlight', 'Light from the sun.'],
    ['water', 'Water', 'A clear liquid plants need.'],
    ['roots', 'Roots', 'Plant parts that take in water.'],
    ['sugar', 'Sugar', 'Food plants make with sunlight.'],
    ['oxygen', 'Oxygen', 'A gas plants release.']
  ].map(function (entry) {
    return { id: 'word-' + entry[0], word: entry[1], meaning: entry[2], emoji: '🌱', pictureDescription: entry[1] + ' in a simple picture.' };
  });
  const phrases = [
    ['sunlight', 'Plants use sunlight', 'sunlight'],
    ['roots', 'Roots take in water', 'Roots'],
    ['leaves', 'Leaves take in air', 'Leaves'],
    ['sugar', 'Plants make sugar', 'sugar'],
    ['oxygen', 'Plants release oxygen', 'oxygen']
  ].map(function (entry) {
    return { id: 'phrase-' + entry[0], text: entry[1], keyWord: entry[2], meaning: 'A useful lesson word.', emoji: '🌱', pictureDescription: 'A plant in a simple picture.' };
  });
  lesson.levels = {
    1: {
      enabled: active,
      words: words,
      matching: words.map(function (word, index) {
        return { id: 'match-' + index, wordId: word.id, distractorWordIds: [words[(index + 1) % words.length].id, words[(index + 2) % words.length].id] };
      })
    },
    2: {
      enabled: active,
      phrases: phrases,
      questions: [
        { id: 'phrase-question-1', phraseId: phrases[0].id, question: 'What do plants use?', options: ['Sunlight', 'Sand'], correctIndex: 0, explanation: 'Plants use sunlight.' },
        { id: 'phrase-question-2', phraseId: phrases[2].id, question: 'What takes in air?', options: ['Leaves', 'Rocks'], correctIndex: 0, explanation: 'Leaves take in air.' },
        { id: 'phrase-question-3', phraseId: phrases[4].id, question: 'What do plants release?', options: ['Oxygen', 'Sand'], correctIndex: 0, explanation: 'Plants release oxygen.' }
      ]
    },
    3: { enabled: active }
  };
  lesson.defaultLevel = 1;
  return lesson;
}

/* Starts an isolated Express instance against a temporary file so tests never touch project lesson data. */
before(async function startApiTestServer() {
  await fs.writeFile(temporaryStore, '[]\n', { encoding: 'utf8', mode: 0o600 });
  server = createApp().listen(0, '127.0.0.1');
  await new Promise(function waitUntilListening(resolve, reject) {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  baseUrl = 'http://127.0.0.1:' + server.address().port;
});

/* Closes the isolated test server and removes its temporary JSON file. */
after(async function stopApiTestServer() {
  if (server) await new Promise(function closeServer(resolve) { server.close(resolve); });
  await fs.rm(temporaryStore, { force: true });
});

/* Confirms the no-key demo adapts with the built-in photosynthesis sample and exposes its mode flag. */
test('adapt endpoint uses photosynthesis sample mode without an API key', async function checkSampleAdaptation() {
  const response = await fetch(baseUrl + '/api/adapt', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: 'A short example lesson.', supports: ['simpler-words'] })
  });
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.sampleMode, true);
  assert.equal(payload.lesson.title, 'How plants make food');
  assert.equal(payload.lesson.original.includes('photosynthesis'), true);
  assert.equal(payload.lesson.supports[0], 'simpler-words');
  assert.equal(payload.lesson.levels[1].words.length, 5);
  assert.equal(payload.lesson.levels[2].phrases.length, 5);
  assert.equal(payload.lesson.levels[3].enabled, true);
  assert.equal(payload.lesson.defaultLevel, 1);
  assert.equal(storage.validateLessonContent(payload.lesson).levels[1].enabled, true);
});

/* Confirms selected-level choices control Sample tabs and the suggested level is restricted to that selection. */
test('adapt endpoint enables only selected Sample levels and validates the starting level', async function checkSelectedSampleLevels() {
  const response = await fetch(baseUrl + '/api/adapt', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: 'A short example lesson.', supports: [], selectedLevels: [2, 3], defaultLevel: 3 })
  });
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.lesson.levels[1].enabled, false);
  assert.equal(payload.lesson.levels[2].enabled, true);
  assert.equal(payload.lesson.levels[3].enabled, true);
  assert.equal(payload.lesson.defaultLevel, 3);

  const invalid = await fetch(baseUrl + '/api/adapt', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: 'A short example lesson.', selectedLevels: [1], defaultLevel: 3 })
  });
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).error, 'Please choose a suggested starting level from the selected levels.');
});

/* Confirms one grouped live request can prepare both lower levels without requesting Sentences. */
test('Words and Phrases are generated together in one provider request', async function checkGroupedGeneration() {
  const ai = require('../server/ai');
  const originalFetch = globalThis.fetch;
  const originalSampleMode = process.env.SAMPLE_MODE;
  const originalApiKey = process.env.ANTHROPIC_API_KEY;
  const providerCalls = [];
  const lower = makeMultiLevelLesson().levels;
  process.env.SAMPLE_MODE = 'false';
  process.env.ANTHROPIC_API_KEY = 'test-key';
  globalThis.fetch = async function fakeAnthropic(url, options) {
    const requestBody = JSON.parse(options.body);
    assert.equal(url, 'https://api.anthropic.com/v1/messages');
    assert.equal(requestBody.model, process.env.AI_MODEL || 'claude-haiku-5-5');
    providerCalls.push(requestBody.messages[0].content);
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ words: lower[1].words, matching: lower[1].matching, phrases: lower[2].phrases, questions: lower[2].questions }) }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const result = await ai.generateAdaptedLesson('Plants use sunlight.', [], [1, 2], 2);
    assert.equal(providerCalls.length, 1);
    assert.match(providerCalls[0], /Generate only the requested levels below/);
    assert.equal(result.sampleMode, false);
    assert.equal(result.lesson.levels[1].enabled, true);
    assert.equal(result.lesson.levels[2].enabled, true);
    assert.equal(result.lesson.levels[3].enabled, false);
    assert.equal(result.lesson.defaultLevel, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSampleMode === undefined) delete process.env.SAMPLE_MODE;
    else process.env.SAMPLE_MODE = originalSampleMode;
    if (originalApiKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = originalApiKey;
  }
});

/* Confirms a failed grouped request preserves the successful Sentences result after one call per group. */
test('a failed Words and Phrases request returns the successful Sentences level once', async function checkPartialGeneration() {
  const ai = require('../server/ai');
  const originalFetch = globalThis.fetch;
  const originalSampleMode = process.env.SAMPLE_MODE;
  const originalApiKey = process.env.ANTHROPIC_API_KEY;
  const providerCalls = [];
  const sourceText = 'Plants use sunlight.';
  process.env.SAMPLE_MODE = 'false';
  process.env.ANTHROPIC_API_KEY = 'test-key';
  globalThis.fetch = async function fakeAnthropic(url, options) {
    const requestBody = JSON.parse(options.body);
    const prompt = requestBody.messages[0].content;
    providerCalls.push(prompt);
    if (prompt.includes('Generate only the requested levels below')) return new Response('{}', { status: 503 });
    const sentences = makeLesson();
    sentences.original = sourceText;
    sentences.supports = [];
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(sentences) }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const result = await ai.generateAdaptedLesson(sourceText, [], [1, 3], 3);
    assert.equal(providerCalls.length, 2);
    assert.equal(providerCalls.filter(function (prompt) { return prompt.includes('Generate only the requested levels below'); }).length, 1);
    assert.equal(result.partialFailure, true);
    assert.equal(result.lesson.levels[1].enabled, false);
    assert.equal(result.lesson.levels[3].enabled, true);
    assert.equal(result.lesson.defaultLevel, 3);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSampleMode === undefined) delete process.env.SAMPLE_MODE;
    else process.env.SAMPLE_MODE = originalSampleMode;
    if (originalApiKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = originalApiKey;
  }
});

/* Confirms the exact friendly server validation messages for empty and overlong teacher source text. */
test('adapt endpoint returns the required empty and over-limit messages', async function checkAdaptValidation() {
  const emptyResponse = await fetch(baseUrl + '/api/adapt', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: '   ', supports: [] })
  });
  const emptyPayload = await emptyResponse.json();
  assert.equal(emptyResponse.status, 400);
  assert.equal(emptyPayload.error, 'Please paste your lesson text before continuing.');

  const longResponse = await fetch(baseUrl + '/api/adapt', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: 'x'.repeat(6001), supports: [] })
  });
  const longPayload = await longResponse.json();
  assert.equal(longResponse.status, 400);
  assert.equal(longPayload.error, 'This lesson is a little long. Please shorten it to 6000 characters or fewer.');
});

/* Confirms topic-only overview remains unsaved and includes all sample levels with Sentences suggested. */
test('overview endpoint accepts a topic without saving a lesson code', async function checkTopicOverview() {
  const response = await fetch(baseUrl + '/api/overview', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: '', topic: 'Plants' })
  });
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.aiMode, true);
  assert.equal(payload.sampleMode, true);
  assert.equal(payload.lesson.title, 'How plants make food');
  assert.equal(payload.lesson.code, null);
  assert.equal(payload.lesson.levels[1].enabled, true);
  assert.equal(payload.lesson.levels[2].enabled, true);
  assert.equal(payload.lesson.levels[3].enabled, true);
  assert.equal(payload.lesson.defaultLevel, 3);
});

/* Verifies the live overview schema requests all levels and returns an unsaved, validated AI lesson. */
test('live Quick AI overview validates and transfers all levels without writing lesson storage', async function checkLiveMultiLevelOverview() {
  const ai = require('../server/ai');
  const originalFetch = globalThis.fetch;
  const originalSampleMode = process.env.SAMPLE_MODE;
  const originalApiKey = process.env.ANTHROPIC_API_KEY;
  const candidate = makeMultiLevelLesson();
  candidate.original = 'Photosynthesis';
  candidate.supports = [];
  candidate.defaultLevel = 3;
  const originalStore = await fs.readFile(temporaryStore, 'utf8');
  let capturedPrompt = '';
  let providerCalls = 0;
  process.env.SAMPLE_MODE = 'false';
  process.env.ANTHROPIC_API_KEY = 'test-key';
  globalThis.fetch = async function fakeAnthropic(url, options) {
    const requestBody = JSON.parse(options.body);
    capturedPrompt = requestBody.messages[0].content;
    providerCalls += 1;
    if (providerCalls === 1) {
      const incomplete = JSON.parse(JSON.stringify(candidate));
      incomplete.levels[1].enabled = false;
      return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(incomplete) }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(candidate) }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const result = await ai.generateOverview('', 'Photosynthesis');
    assert.equal(providerCalls, 2);
    assert.match(capturedPrompt, /all three enabled learning levels/);
    assert.match(capturedPrompt, /defaultLevel set to 3/);
    assert.equal(result.sampleMode, false);
    assert.equal(result.lesson.levels[1].enabled, true);
    assert.equal(result.lesson.levels[2].enabled, true);
    assert.equal(result.lesson.levels[3].enabled, true);
    assert.equal(result.lesson.defaultLevel, 3);
    assert.equal(result.lesson.code, null);
    assert.equal(await fs.readFile(temporaryStore, 'utf8'), originalStore);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSampleMode === undefined) delete process.env.SAMPLE_MODE;
    else process.env.SAMPLE_MODE = originalSampleMode;
    if (originalApiKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = originalApiKey;
  }
});

/* Confirms only an authorized teacher can edit a draft and the server never echoes its secret key. */
test('draft edit requires the private key and lesson JSON omits that key', async function checkDraftAuthorization() {
  const createResponse = await fetch(baseUrl + '/api/lessons', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ lesson: makeLesson() })
  });
  const created = await createResponse.json();
  assert.equal(createResponse.status, 201);
  assert.match(created.code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
  assert.equal(created.editKey.length >= 40, true);

  const studentResponse = await fetch(baseUrl + '/api/lessons/' + created.code);
  const studentPayload = await studentResponse.json();
  assert.equal(studentResponse.status, 403);
  assert.equal(studentPayload.error, "This lesson isn't available yet. Ask your teacher.");

  const unauthorizedResponse = await fetch(baseUrl + '/api/lessons/' + created.code + '/edit');
  assert.equal(unauthorizedResponse.status, 403);

  const teacherResponse = await fetch(baseUrl + '/api/lessons/' + created.code + '/edit', {
    headers: { 'x-edit-key': created.editKey }
  });
  const teacherPayload = await teacherResponse.json();
  assert.equal(teacherResponse.status, 200);
  assert.equal(teacherPayload.lesson.editKey, undefined);
  assert.equal(teacherPayload.lesson.status, 'draft');
});

/* Confirms edits stay draft until review confirmation, then become public with no edit key. */
test('draft updates require a separate reviewed publish action', async function checkPublishFlow() {
  const createResponse = await fetch(baseUrl + '/api/lessons', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ lesson: makeLesson('Original title') })
  });
  const created = await createResponse.json();

  const updateResponse = await fetch(baseUrl + '/api/lessons/' + created.code, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', 'x-edit-key': created.editKey },
    body: JSON.stringify({ lesson: makeLesson('Revised title') })
  });
  const updatePayload = await updateResponse.json();
  assert.equal(updateResponse.status, 200);
  assert.equal(updatePayload.lesson.title, 'Revised title');
  assert.equal(updatePayload.lesson.editKey, undefined);

  const blockedResponse = await fetch(baseUrl + '/api/lessons/' + created.code + '/publish', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-edit-key': created.editKey },
    body: JSON.stringify({ reviewed: false })
  });
  const blockedPayload = await blockedResponse.json();
  assert.equal(blockedResponse.status, 400);
  assert.equal(blockedPayload.error, 'Please confirm you have reviewed this lesson before publishing.');

  const publishResponse = await fetch(baseUrl + '/api/lessons/' + created.code + '/publish', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-edit-key': created.editKey },
    body: JSON.stringify({ reviewed: true })
  });
  const published = await publishResponse.json();
  assert.equal(publishResponse.status, 200);
  assert.equal(published.lesson.status, 'published');
  assert.equal(published.lesson.editKey, undefined);

  const studentResponse = await fetch(baseUrl + '/api/lessons/' + created.code);
  const studentPayload = await studentResponse.json();
  assert.equal(studentResponse.status, 200);
  assert.equal(studentPayload.lesson.editKey, undefined);
  assert.equal(studentPayload.lesson.status, 'published');
});

/* Confirms malformed section references and answer indexes are rejected before lesson storage. */
test('lesson creation rejects broken question references and indexes', async function checkLessonValidation() {
  const lesson = makeLesson();
  lesson.questions[0].sectionId = 'not-a-section';
  const response = await fetch(baseUrl + '/api/lessons', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ lesson: lesson })
  });
  assert.equal(response.status, 400);
  assert.equal(await response.text().then(function (text) { return text.includes('correctIndex'); }), false);
});

/* Confirms old payloads normalize to Sentences only and valid level references survive validation. */
test('legacy lessons normalize to Level 3 and valid level data passes validation', function checkLegacyAndLevelModel() {
  const oldLesson = storage.validateLessonContent(makeLesson());
  assert.deepEqual(oldLesson.levels, {
    1: { enabled: false, words: [], matching: [] },
    2: { enabled: false, phrases: [], questions: [] },
    3: { enabled: true }
  });
  assert.equal(oldLesson.defaultLevel, 3);

  const newLesson = storage.validateLessonContent(makeMultiLevelLesson());
  assert.equal(newLesson.levels[1].words.length, 5);
  assert.equal(newLesson.levels[2].phrases.length, 5);
  assert.equal(newLesson.defaultLevel, 1);
});

/* Rejects duplicate ids, broken word/phrase links, and out-of-range Level 2 answer indexes. */
test('level data rejects duplicate ids and invalid references', function checkLevelReferences() {
  const duplicate = makeMultiLevelLesson();
  duplicate.levels[2].phrases[0].id = duplicate.levels[1].words[0].id;
  assert.throws(function () { storage.validateLessonContent(duplicate); });

  const collisionsWithSentences = makeMultiLevelLesson();
  collisionsWithSentences.levels[1].words[0].id = collisionsWithSentences.sections[0].id;
  assert.throws(function () { storage.validateLessonContent(collisionsWithSentences); });

  const brokenMatch = makeMultiLevelLesson();
  brokenMatch.levels[1].matching[0].wordId = 'missing-word';
  assert.throws(function () { storage.validateLessonContent(brokenMatch); });

  const brokenQuestion = makeMultiLevelLesson();
  brokenQuestion.levels[2].questions[0].correctIndex = 2;
  assert.throws(function () { storage.validateLessonContent(brokenQuestion); });
});

/* Protects the student activity floor by requiring one phrase question for every consecutive pair of cards. */
test('enabled Phrases data requires an activity question for every one-or-two-card group', function checkPhraseQuestionCoverage() {
  const missingFinalGroup = makeMultiLevelLesson();
  missingFinalGroup.levels[2].questions = missingFinalGroup.levels[2].questions.slice(0, 2);
  assert.throws(function () { storage.validateLessonContent(missingFinalGroup); });
  assert.equal(storage.validateLessonContent(makeMultiLevelLesson()).levels[2].questions.length, 3);
});

/* Protects the required word and phrase counts, short meanings, and enabled starting-level choice. */
test('level data enforces content bounds and an enabled default level', function checkLevelBounds() {
  const tooFewWords = makeMultiLevelLesson();
  tooFewWords.levels[1].words.pop();
  assert.throws(function () { storage.validateLessonContent(tooFewWords); });

  const tooManyWords = makeMultiLevelLesson();
  for (let index = 0; index < 6; index += 1) {
    const suffix = String(index + 1);
    tooManyWords.levels[1].words.push({ id: 'word-extra-' + suffix, word: 'Extra ' + suffix, meaning: 'One more word.', emoji: '🌱', pictureDescription: 'An extra word.' });
  }
  assert.throws(function () { storage.validateLessonContent(tooManyWords); });

  const longMeaning = makeMultiLevelLesson();
  longMeaning.levels[1].words[0].meaning = 'one two three four five six seven eight nine';
  assert.throws(function () { storage.validateLessonContent(longMeaning); });

  const longPhrase = makeMultiLevelLesson();
  longPhrase.levels[2].phrases[0].text = 'Plants use sunlight with water to make sugar';
  assert.throws(function () { storage.validateLessonContent(longPhrase); });

  const disabledDefault = makeMultiLevelLesson();
  disabledDefault.defaultLevel = 2;
  disabledDefault.levels[2].enabled = false;
  assert.throws(function () { storage.validateLessonContent(disabledDefault); });
});

/* Enforces the 300 KB limit on decoded image bytes while accepting allowed image data URLs. */
test('level image data accepts the size limit and rejects larger files', function checkImageLimit() {
  const atLimit = makeMultiLevelLesson();
  const pngBytes = Buffer.alloc(storage.MAX_IMAGE_BYTES);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(pngBytes);
  atLimit.levels[1].words[0].imageData = 'data:image/png;base64,' + pngBytes.toString('base64');
  assert.equal(storage.validateLessonContent(atLimit).levels[1].words[0].imageData.startsWith('data:image/png;base64,'), true);

  const tooLarge = makeMultiLevelLesson();
  const oversizedJpeg = Buffer.alloc(storage.MAX_IMAGE_BYTES + 1);
  Buffer.from([255, 216, 255]).copy(oversizedJpeg);
  tooLarge.levels[1].words[0].imageData = 'data:image/jpeg;base64,' + oversizedJpeg.toString('base64');
  assert.throws(function () { storage.validateLessonContent(tooLarge); });

  const wrongType = makeMultiLevelLesson();
  wrongType.levels[1].words[0].imageData = 'data:image/gif;base64,' + Buffer.from('image').toString('base64');
  assert.throws(function () { storage.validateLessonContent(wrongType); });

  const mismatchedType = makeMultiLevelLesson();
  mismatchedType.levels[1].words[0].imageData = 'data:image/png;base64,' + Buffer.from('not a PNG').toString('base64');
  assert.throws(function () { storage.validateLessonContent(mismatchedType); });
});

/* Confirms the JSON request limit accommodates multiple individually valid 300 KB lesson images. */
test('lesson API accepts a valid multi-image payload above the old request limit', async function checkImageRequestLimit() {
  const lesson = makeMultiLevelLesson();
  const pngBytes = Buffer.alloc(storage.MAX_IMAGE_BYTES);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(pngBytes);
  const dataUrl = 'data:image/png;base64,' + pngBytes.toString('base64');
  lesson.levels[1].words.slice(0, 3).forEach(function (word) { word.imageData = dataUrl; });
  const response = await fetch(baseUrl + '/api/lessons', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ lesson: lesson })
  });
  assert.equal(response.status, 201);
});

/* Ensures an otherwise valid draft with every level disabled cannot be published. */
test('publishing requires at least one enabled level', async function checkEnabledLevelGate() {
  const createResponse = await fetch(baseUrl + '/api/lessons', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ lesson: makeMultiLevelLesson(false) })
  });
  const created = await createResponse.json();
  assert.equal(createResponse.status, 201);

  const publishResponse = await fetch(baseUrl + '/api/lessons/' + created.code + '/publish', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-edit-key': created.editKey },
    body: JSON.stringify({ reviewed: true })
  });
  const payload = await publishResponse.json();
  assert.equal(publishResponse.status, 400);
  assert.equal(payload.error, 'Please choose at least one way to present this lesson.');
});

/* Reads a previously stored Sentences lesson with no levels field through the public API. */
test('published legacy JSON records load as Level 3 only', async function checkStoredLegacyLesson() {
  const legacy = Object.assign(makeLesson('Stored older lesson'), {
    code: 'ABC234',
    editKey: 'teacher-secret',
    status: 'published',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });
  await fs.writeFile(temporaryStore, JSON.stringify([legacy]) + '\n', { encoding: 'utf8', mode: 0o600 });
  const response = await fetch(baseUrl + '/api/lessons/ABC234');
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.lesson.levels[1].enabled, false);
  assert.equal(payload.lesson.levels[2].enabled, false);
  assert.equal(payload.lesson.levels[3].enabled, true);
  assert.equal(payload.lesson.defaultLevel, 3);
  assert.equal(payload.lesson.editKey, undefined);
});
