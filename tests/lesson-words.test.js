'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const modulePath = path.join(__dirname, '..', 'public', 'js', 'lesson-words.js');
const source = fs.readFileSync(modulePath, 'utf8');

/* Loads the browser module in a tiny DOM-free context so its pure matching helpers can be tested directly. */
function loadWordsHelpers() {
  const window = {};
  const document = { getElementById: function () { return null; } };
  vm.runInNewContext(source, { window: window, document: document, console: console }, { filename: modulePath });
  return window.LessonEaseWords;
}

/* Builds valid matching rows with either one or two picture distractors for each target word. */
function makeLevel(distractorCount) {
  const words = Array.from({ length: 5 }, function (_, index) {
    return { id: 'word-' + index, word: 'Word ' + index };
  });
  const matching = words.map(function (word, index) {
    const distractorWordIds = [];
    for (let offset = 1; offset <= distractorCount; offset += 1) {
      distractorWordIds.push(words[(index + offset) % words.length].id);
    }
    return { id: 'match-' + index, wordId: word.id, distractorWordIds: distractorWordIds };
  });
  return { words: words, matching: matching };
}

/* Ensures matching always returns the target plus exactly the configured one or two distractors. */
test('Words matching builds two- and three-picture sets and includes the correct target', function () {
  const helpers = loadWordsHelpers();
  [1, 2].forEach(function (distractorCount) {
    const level = makeLevel(distractorCount);
    const originalRows = JSON.stringify(level.matching);
    const choices = helpers.createMatchingChoices(level, 'word-0', function () { return 0; });
    assert.equal(choices.length, distractorCount + 1);
    assert.equal(choices.filter(function (item) { return item.id === 'word-0'; }).length, 1);
    assert.equal(new Set(choices.map(function (item) { return item.id; })).size, choices.length);
    assert.equal(JSON.stringify(level.matching), originalRows, 'choice shuffling must not mutate stored lesson rows');
  });
});

/* Ensures picture-state mapping highlights only the correct target and the learner's incorrect selection. */
test('Words matching states label the correct picture and selected incorrect picture', function () {
  const getState = loadWordsHelpers().getPictureChoiceState;
  assert.equal(getState('word-0', 'word-0', null), 'neutral');
  assert.equal(getState('word-0', 'word-0', 'word-1'), 'correct');
  assert.equal(getState('word-1', 'word-0', 'word-1'), 'incorrect');
  assert.equal(getState('word-2', 'word-0', 'word-1'), 'neutral');
  assert.equal(getState('word-0', 'word-0', 'word-0'), 'correct');
});

/* Ensures malformed matching references never create a partial or misleading choice set. */
test('Words matching rejects missing targets, missing distractors, and invalid distractor counts', function () {
  const helpers = loadWordsHelpers();
  const level = makeLevel(1);
  assert.equal(helpers.createMatchingChoices(level, 'missing-word').length, 0);
  level.matching[0].distractorWordIds = ['missing-word'];
  assert.equal(helpers.createMatchingChoices(level, 'word-0').length, 0);
  level.matching[0].distractorWordIds = [];
  assert.equal(helpers.createMatchingChoices(level, 'word-0').length, 0);
});

/* Ensures score summaries count only the first answer map and list all incorrect or unanswered words. */
test('Words results score first tries and suggest incorrect or unanswered cards for review', function () {
  const helpers = loadWordsHelpers();
  const level = makeLevel(1);
  const attempts = Object.assign(Object.create(null), {
    'word-0': true,
    'word-1': false,
    'word-2': true
  });
  const result = helpers.summarizeFirstAttempts(level.words, attempts);
  assert.equal(result.correct, 2);
  assert.equal(result.total, 5);
  assert.deepEqual(result.revisit.map(function (word) { return word.id; }), ['word-1', 'word-3', 'word-4']);
});

/* Confirms an empty word set produces a stable numeric result instead of a special-case error. */
test('Words results handle an empty list safely', function () {
  const result = loadWordsHelpers().summarizeFirstAttempts([], Object.create(null));
  assert.equal(result.correct, 0);
  assert.equal(result.total, 0);
  assert.equal(result.revisit.length, 0);
});
