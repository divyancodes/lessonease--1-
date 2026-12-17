'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const modulePath = path.join(__dirname, '..', 'public', 'js', 'lesson-phrases.js');
const source = fs.readFileSync(modulePath, 'utf8');

/* Loads the Phrases browser module with optional DOM stubs so its ordering, scoring, and validation helpers are testable. */
function loadPhraseHelpers(documentStub, commonStub) {
  const window = { LessonEaseCommon: commonStub || null };
  const document = documentStub || { getElementById: function () { return null; } };
  vm.runInNewContext(source, { window: window, document: document, console: console }, { filename: modulePath });
  return window.LessonEasePhrases;
}

/* Builds five ordered cards and representative linked questions for the phrase activity helpers. */
function makePhraseData() {
  const phrases = Array.from({ length: 5 }, function (_, index) {
    return { id: 'phrase-' + index, text: 'Plants use some sunlight', keyWord: 'sunlight' };
  });
  const questions = [
    { id: 'question-4', phraseId: 'phrase-4' },
    { id: 'question-1', phraseId: 'phrase-1' },
    { id: 'question-0', phraseId: 'phrase-0' },
    { id: 'question-2', phraseId: 'phrase-2' }
  ];
  return { phrases: phrases, questions: questions };
}

/* Ensures activities are presented in phrase order even when stored question rows arrive in another order. */
test('Phrases questions follow their linked cards in lesson order', function () {
  const helpers = loadPhraseHelpers();
  const data = makePhraseData();
  const ordered = helpers.getOrderedQuestions({ phrases: data.phrases, questions: data.questions });
  assert.deepEqual(Array.from(ordered, function (question) { return question.id; }), ['question-0', 'question-1', 'question-2', 'question-4']);
});

/* Identifies the selected incorrect choice and the correct answer without marking other choices. */
test('Phrases answer states label the correct answer and selected incorrect choice', function () {
  const getState = loadPhraseHelpers().getOptionAnswerState;
  assert.equal(getState(0, 1, 2), 'neutral');
  assert.equal(getState(1, 1, 2), 'incorrect');
  assert.equal(getState(2, 1, 2), 'correct');
  assert.equal(getState(2, 2, 2), 'correct');
  assert.equal(getState(1, null, 2), 'neutral');
});

/* Ensures results count only first answers and revisit the phrase linked to each incorrect or unanswered question. */
test('Phrases results preserve first-try scoring and point to the related phrases', function () {
  const helpers = loadPhraseHelpers();
  const data = makePhraseData();
  const questions = helpers.getOrderedQuestions(data);
  const attempts = Object.assign(Object.create(null), {
    'question-0': { correct: true, selectedIndex: 0 },
    'question-1': { correct: false, selectedIndex: 1 },
    'question-2': { correct: true, selectedIndex: 0 }
  });
  const result = helpers.summarizeFirstAttempts(data.phrases, questions, attempts);
  assert.equal(result.correct, 2);
  assert.equal(result.total, 4);
  assert.deepEqual(Array.from(result.revisit, function (phrase) { return phrase.id; }), ['phrase-1', 'phrase-4']);
});

/* Keeps unanswered question links reviewable and handles empty activity input without special-case errors. */
test('Phrases results include unanswered linked cards and handle empty data', function () {
  const helpers = loadPhraseHelpers();
  const data = makePhraseData();
  const result = helpers.summarizeFirstAttempts(data.phrases, [{ id: 'question-0', phraseId: 'phrase-0' }], Object.create(null));
  assert.equal(result.correct, 0);
  assert.equal(result.total, 1);
  assert.deepEqual(Array.from(result.revisit, function (phrase) { return phrase.id; }), ['phrase-0']);
  const empty = helpers.summarizeFirstAttempts([], [], Object.create(null));
  assert.equal(empty.correct, 0);
  assert.equal(empty.total, 0);
  assert.equal(empty.revisit.length, 0);
});

/* Clears the shared unanswered error and ARIA invalid state from every option after any choice is made. */
test('choosing any Phrases radio clears validation state from its whole question group', function () {
  const radioGroup = Array.from({ length: 3 }, function (_, index) {
    return {
      dataset: { phraseAnswer: 'question-1' },
      value: String(index),
      invalid: true,
      describedError: true,
      matches: function (selector) { return selector === 'input[data-phrase-answer]'; }
    };
  });
  const error = { textContent: 'Please choose an answer before moving on.', hidden: false };
  const documentStub = {
    getElementById: function (id) { return id === 'phrase-question-error-question-1' ? error : null; },
    querySelectorAll: function () { return radioGroup; }
  };
  const cleared = [];
  const commonStub = {
    clearValidationError: function (radio, errorElement) {
      assert.equal(errorElement, error);
      radio.invalid = false;
      radio.describedError = false;
      errorElement.textContent = '';
      errorElement.hidden = true;
      cleared.push(radio);
    }
  };
  const helpers = loadPhraseHelpers(documentStub, commonStub);
  helpers.rememberChoice({ target: radioGroup[2] });
  assert.equal(cleared.length, 3);
  assert.equal(radioGroup.every(function (radio) { return !radio.invalid && !radio.describedError; }), true);
  assert.equal(error.hidden, true);
  assert.equal(error.textContent, '');
});
