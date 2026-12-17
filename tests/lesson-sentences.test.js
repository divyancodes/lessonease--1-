'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const modulePath = path.join(__dirname, '..', 'public', 'js', 'lesson-sentences.js');
const source = fs.readFileSync(modulePath, 'utf8');

/* Loads the Sentences browser module with inert event targets so its answer-state helper can be tested. */
function loadSentenceHelpers() {
  const eventTarget = { addEventListener: function () {} };
  const document = { getElementById: function () { return eventTarget; } };
  const window = { LessonEaseCommon: {} };
  vm.runInNewContext(source, { window: window, document: document, console: console }, { filename: modulePath });
  return window.LessonEaseSentences;
}

/* Confirms correct and selected incorrect choices are mapped separately from untouched distractors. */
test('Sentences answer states label the correct answer and selected incorrect choice', function () {
  const getState = loadSentenceHelpers().getOptionAnswerState;
  assert.equal(getState(0, 1, 2), 'neutral');
  assert.equal(getState(1, 1, 2), 'incorrect');
  assert.equal(getState(2, 1, 2), 'correct');
  assert.equal(getState(2, 2, 2), 'correct');
  assert.equal(getState(1, null, 2), 'neutral');
});
