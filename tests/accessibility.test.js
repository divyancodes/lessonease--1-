'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const modulePath = path.join(__dirname, '..', 'public', 'js', 'accessibility.js');
const source = fs.readFileSync(modulePath, 'utf8');

/* Loads the shared accessibility API in a small fake browser with observable speech controls. */
function loadAccessibilityHarness() {
  const status = { textContent: '' };
  const controls = {
    pause: { disabled: true },
    resume: { disabled: true },
    stop: { disabled: true }
  };
  const selectors = {
    '[data-a11y-status]': status,
    '[data-action="pause"]': controls.pause,
    '[data-action="resume"]': controls.resume,
    '[data-action="stop"]': controls.stop
  };
  const document = {
    readyState: 'loading',
    addEventListener: function () {},
    querySelector: function (selector) { return selectors[selector] || null; }
  };
  const speech = {
    cancelCount: 0,
    pauseCount: 0,
    resumeCount: 0,
    utterances: [],
    cancel: function () { this.cancelCount += 1; },
    speak: function (utterance) {
      this.utterances.push(utterance);
      if (typeof utterance.onstart === 'function') utterance.onstart();
    },
    pause: function () {
      this.pauseCount += 1;
      const utterance = this.utterances[this.utterances.length - 1];
      if (utterance && typeof utterance.onpause === 'function') utterance.onpause();
    },
    resume: function () {
      this.resumeCount += 1;
      const utterance = this.utterances[this.utterances.length - 1];
      if (utterance && typeof utterance.onresume === 'function') utterance.onresume();
    }
  };
  const window = {
    speechSynthesis: speech,
    SpeechSynthesisUtterance: function SpeechSynthesisUtterance(text) { this.text = text; }
  };
  vm.runInNewContext(source, { window: window, document: document, console: console }, { filename: modulePath });
  return { api: window.LessonEaseAccess, speech: speech, controls: controls, status: status };
}

/* Confirms A− reduces the default 100% setting and both size controls stay within the supported range. */
test('text size can shrink below default and stays between 80 and 200 percent', function () {
  const getNextTextSize = loadAccessibilityHarness().api.getNextTextSize;
  assert.equal(getNextTextSize(100, -10), 90);
  assert.equal(getNextTextSize(80, -10), 80);
  assert.equal(getNextTextSize(190, 10), 200);
  assert.equal(getNextTextSize(100, 10), 110);
  assert.equal(getNextTextSize('invalid', 0), 100);
});

/* Confirms Pause retains the same utterance and Resume continues it without cancelling or restarting. */
test('read aloud pauses and resumes the current utterance', function () {
  const harness = loadAccessibilityHarness();
  harness.api.speakText('A lesson to read.');
  const utterance = harness.speech.utterances[0];
  assert.equal(utterance.text, 'A lesson to read.');
  assert.equal(harness.controls.pause.disabled, false);
  assert.equal(harness.controls.resume.disabled, true);

  harness.api.pauseSpeech();
  assert.equal(harness.speech.pauseCount, 1);
  assert.equal(harness.speech.cancelCount, 1, 'only the initial replacement cancel should have run');
  assert.equal(harness.speech.utterances.length, 1);
  assert.equal(harness.controls.pause.disabled, true);
  assert.equal(harness.controls.resume.disabled, false);
  assert.match(harness.status.textContent, /paused/i);

  harness.api.resumeSpeech();
  assert.equal(harness.speech.resumeCount, 1);
  assert.equal(harness.speech.utterances[0], utterance, 'Resume must keep the same utterance object');
  assert.equal(harness.speech.utterances.length, 1, 'Resume must not start a second utterance');
  assert.equal(harness.controls.pause.disabled, false);
  assert.equal(harness.controls.resume.disabled, true);
  assert.match(harness.status.textContent, /resumed/i);
});

/* Confirms Stop cancels the active utterance and leaves Resume unavailable until a new Listen action. */
test('stop cancels read-aloud and cannot be resumed', function () {
  const harness = loadAccessibilityHarness();
  harness.api.speakText('A lesson to stop.');
  harness.api.pauseSpeech();
  harness.api.stopSpeech();

  assert.equal(harness.speech.cancelCount, 2);
  assert.equal(harness.controls.pause.disabled, true);
  assert.equal(harness.controls.resume.disabled, true);
  assert.equal(harness.controls.stop.disabled, true);
  assert.match(harness.status.textContent, /select listen to start again/i);

  harness.api.resumeSpeech();
  assert.equal(harness.speech.resumeCount, 0);
  assert.equal(harness.speech.utterances.length, 1);
});
