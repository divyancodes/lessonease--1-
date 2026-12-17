'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

/* Creates a small DOM-like element with the tree and data-selector behavior used by the editor. */
class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.attributes = Object.create(null);
    this.dataset = new Proxy(Object.create(null), {
      set: function (target, key, value) {
        target[key] = String(value);
        return true;
      }
    });
  }

  /* Appends a node or expands a document fragment in the same order as the browser DOM. */
  appendChild(child) {
    if (child.tagName === '#document-fragment') this.children.push(...child.children);
    else this.children.push(child);
    return child;
  }

  /* Appends several nodes using the single-node operation above. */
  append(...children) {
    for (const child of children) this.appendChild(child);
  }

  /* Replaces existing children with the provided nodes or fragment. */
  replaceChildren(...children) {
    this.children = [];
    this.append(...children);
  }

  /* Stores an accessible attribute for the editor's field labels and errors. */
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  /* Matches the data-attribute selectors used when collecting the rendered editor controls. */
  matches(selector) {
    const match = selector.match(/^\[data-([a-z0-9-]+)(?:="([^"]*)")?\]$/);
    if (!match) return false;
    const property = match[1].replace(/-([a-z])/g, function (_, letter) { return letter.toUpperCase(); });
    const value = this.dataset[property];
    return value !== undefined && (match[2] === undefined || value === match[2]);
  }

  /* Finds matching descendants without including the current element, as Element.querySelectorAll does. */
  querySelectorAll(selector) {
    const found = [];
    function visit(node) {
      for (const child of node.children) {
        if (child.matches(selector)) found.push(child);
        visit(child);
      }
    }
    visit(this);
    return found;
  }

  /* Returns the first matching descendant when the editor asks for a single form field. */
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

/* Loads the browser editor module into a tiny isolated DOM environment for regression checks. */
function loadEditor() {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/teacher-editor.js'), 'utf8');
  const context = {
    window: {},
    document: {
      createElement: function (tagName) { return new FakeElement(tagName); },
      createDocumentFragment: function () { return new FakeElement('#document-fragment'); }
    }
  };
  vm.runInNewContext(source, context, { filename: 'teacher-editor.js' });
  return context.window.LessonEaseTeacherEditor;
}

/* Confirms a two-option phrase question retains option zero and its correct answer during collection. */
test('phrase editor collection preserves both options when the correct answer is option zero', function () {
  const editor = loadEditor();
  const lesson = {
    title: 'Plants use sunlight',
    defaultLevel: 2,
    levels: {
      1: { enabled: false, words: [], matching: [] },
      2: {
        enabled: true,
        phrases: [{ id: 'phrase-one', text: 'Plants use sunlight', keyWord: 'sunlight', meaning: 'Light from the sun.', emoji: '☀️', pictureDescription: 'Sunlight on a plant.' }],
        questions: [{ id: 'question-one', phraseId: 'phrase-one', question: 'What do plants use?', options: ['Light', 'Sand'], correctIndex: 0, explanation: 'Plants use light.' }]
      },
      3: { enabled: false, summary: '', vocabulary: [], sections: [], questions: [] }
    }
  };
  const root = new FakeElement('div');
  editor.render(root, lesson, 2);
  const collected = editor.collect(root, lesson, 2);
  const phraseQuestion = collected.levels[2].questions[0];

  assert.equal(JSON.stringify(phraseQuestion.options), JSON.stringify(['Light', 'Sand']));
  assert.equal(phraseQuestion.correctIndex, 0);
});

/* Confirms the same 1–2 choice bounds used by the matching editor are explicit and testable. */
test('matching editor accepts one or two distractors and rejects empty or oversized rows', function () {
  const editor = loadEditor();
  assert.equal(editor.hasValidMatchingChoiceCount(0), false);
  assert.equal(editor.hasValidMatchingChoiceCount(1), true);
  assert.equal(editor.hasValidMatchingChoiceCount(2), true);
  assert.equal(editor.hasValidMatchingChoiceCount(3), false);
});

/* Confirms deleting a sole distractor automatically replaces it while removing the deleted word's own row. */
test('deleting a matching distractor repairs remaining rows with an available word', function () {
  const editor = loadEditor();
  const matching = [
    { id: 'match-a', wordId: 'a', distractorWordIds: ['b'] },
    { id: 'match-b', wordId: 'b', distractorWordIds: ['a', 'c'] }
  ];
  const remainingWords = [{ id: 'a' }, { id: 'c' }];
  const repaired = editor.removeWordFromMatching(matching, 'b', remainingWords);

  assert.equal(repaired.length, 1);
  assert.equal(repaired[0].wordId, 'a');
  assert.equal(JSON.stringify(repaired[0].distractorWordIds), JSON.stringify(['c']));
});
