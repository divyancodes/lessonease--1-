/* Builds and reads the teacher's structured lesson editor using DOM nodes rather than user-content HTML. */
(function () {
  "use strict";

  /* Makes a browser-safe unique lesson item id with a readable prefix. */
  function makeId(prefix) {
    const unique = window.crypto && typeof window.crypto.randomUUID === "function"
      ? window.crypto.randomUUID()
      : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    return prefix + "-" + unique;
  }

  /* Creates a labelled text input or textarea and binds it to one editor data field. */
  function createField(labelText, value, options) {
    const config = options || {};
    const wrapper = document.createElement("div");
    wrapper.className = "form-field editor-field";
    const label = document.createElement("label");
    label.textContent = labelText;
    const control = document.createElement(config.multiline ? "textarea" : "input");
    if (!config.multiline) control.type = "text";
    else control.rows = config.rows || 3;
    control.value = String(value || "");
    if (config.maxLength) control.maxLength = config.maxLength;
    if (config.dataGroup && config.dataKey !== undefined) control.dataset[config.dataGroup] = config.dataKey;
    label.appendChild(control);
    wrapper.appendChild(label);
    return { wrapper: wrapper, control: control };
  }

  /* Creates an accessible native select control for choosing a question's correct answer. */
  function createSelectField(labelText, choices, selectedValue, dataGroup, dataKey) {
    const wrapper = document.createElement("div");
    wrapper.className = "form-field editor-field";
    const label = document.createElement("label");
    label.textContent = labelText;
    const select = document.createElement("select");
    select.dataset[dataGroup] = dataKey;
    for (const choice of choices) {
      const option = document.createElement("option");
      option.value = String(choice.value);
      option.textContent = choice.label;
      select.appendChild(option);
    }
    select.value = String(selectedValue);
    label.appendChild(select);
    wrapper.appendChild(label);
    return wrapper;
  }

  /* Creates a button that asks the teacher editor controller to perform one named action. */
  function createActionButton(label, action, extraData) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button-quiet editor-action";
    button.textContent = label;
    button.dataset.editorAction = action;
    if (extraData) {
      for (const key of Object.keys(extraData)) button.dataset[key] = String(extraData[key]);
    }
    return button;
  }

  /* Adds a nonempty safe text paragraph for blank image previews and editor guidance. */
  function createTextNote(className, text) {
    const note = document.createElement("p");
    note.className = className;
    note.textContent = text;
    return note;
  }

  /* Creates an optional image upload and preview while keeping the picture description editable as alt text. */
  function createImageEditor(item, kind) {
    const wrapper = document.createElement("div");
    wrapper.className = "image-editor-field";
    const label = document.createElement("label");
    const input = document.createElement("input");
    const inputId = "image-" + kind + "-" + item.id;
    label.htmlFor = inputId;
    label.textContent = "Picture image (PNG, JPG or WebP; up to 300 KB)";
    input.id = inputId;
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp";
    input.dataset.imageUpload = "true";
    input.dataset.imageId = item.id;
    input.dataset.imageKind = kind;

    const preview = document.createElement("div");
    preview.className = "image-preview";
    preview.dataset.imagePreview = "true";
    if (item.imageData) {
      const image = document.createElement("img");
      image.src = item.imageData;
      image.alt = item.pictureDescription || "Lesson picture";
      preview.appendChild(image);
    } else {
      preview.appendChild(createTextNote("image-empty-note", "No picture uploaded."));
    }

    const removeButton = createActionButton("Remove picture", "remove-image", { imageId: item.id, imageKind: kind });
    wrapper.append(label, input, preview, removeButton);
    return wrapper;
  }

  /* Creates one multiple-choice question card with editable options and a correct-answer selector. */
  function createQuestionCard(question, index, levelTwo) {
    const card = document.createElement("article");
    card.className = "editor-card question-card";
    card.dataset.questionCard = "true";
    card.dataset.questionId = question.id;
    if (levelTwo) card.dataset.phraseId = question.phraseId;
    const heading = document.createElement("h4");
    heading.textContent = (levelTwo ? "Phrase question " : "Practice question ") + (index + 1);
    card.appendChild(heading);
    const questionGroup = levelTwo ? "phraseQuestionField" : "questionField";
    card.appendChild(createField("Question", question.question, { multiline: true, rows: 2, maxLength: 600, dataGroup: questionGroup, dataKey: "question" }).wrapper);

    const optionsFieldset = document.createElement("fieldset");
    optionsFieldset.className = "question-options-fieldset";
    const legend = document.createElement("legend");
    legend.textContent = levelTwo ? "Answer options (choose 2 or 3)" : "Answer options (choose 3 or 4)";
    optionsFieldset.appendChild(legend);
    const choices = [];
    for (let optionIndex = 0; optionIndex < question.options.length; optionIndex += 1) {
      const row = document.createElement("div");
      row.className = "option-editor-row";
      const optionGroup = levelTwo ? "phraseOptionIndex" : "optionIndex";
      const field = createField("Option " + (optionIndex + 1), question.options[optionIndex], { maxLength: 300, dataGroup: optionGroup, dataKey: optionIndex });
      row.appendChild(field.wrapper);
      row.appendChild(createActionButton("Remove option " + (optionIndex + 1), "remove-option", { optionIndex: optionIndex }));
      optionsFieldset.appendChild(row);
      choices.push({ value: optionIndex, label: "Option " + (optionIndex + 1) });
    }
    optionsFieldset.appendChild(createActionButton("Add an option", "add-option"));
    card.appendChild(optionsFieldset);
    card.appendChild(createSelectField("Correct answer", choices, question.correctIndex, questionGroup, "correctIndex"));
    card.appendChild(createField("Explanation", question.explanation, { multiline: true, rows: 2, maxLength: 800, dataGroup: questionGroup, dataKey: "explanation" }).wrapper);
    card.appendChild(createActionButton("Remove question " + (index + 1), "remove-question"));
    return card;
  }

  /* Creates one removable numbered step field within its Sentences section card. */
  function createStepField(step, index) {
    const row = document.createElement("div");
    row.className = "step-editor-row";
    const field = createField("Step " + (index + 1), step, { multiline: false, maxLength: 600, dataGroup: "stepValue", dataKey: "true" });
    row.appendChild(field.wrapper);
    row.appendChild(createActionButton("Remove step " + (index + 1), "remove-step", { stepIndex: index }));
    return row;
  }

  /* Creates one Sentences section editor with text, numbered steps, and section-specific questions. */
  function createSectionCard(section, sectionIndex, questions) {
    const card = document.createElement("article");
    card.className = "editor-card section-card";
    card.dataset.sectionCard = "true";
    card.dataset.sectionId = section.id;
    const heading = document.createElement("h4");
    heading.textContent = "Section " + (sectionIndex + 1);
    card.appendChild(heading);
    card.appendChild(createField("Section title", section.title, { maxLength: 140, dataGroup: "sectionField", dataKey: "title" }).wrapper);
    card.appendChild(createField("Section text", section.text, { multiline: true, rows: 5, maxLength: 6000, dataGroup: "sectionField", dataKey: "text" }).wrapper);

    const stepsHeading = document.createElement("h5");
    stepsHeading.textContent = "Numbered steps";
    card.appendChild(stepsHeading);
    const stepsList = document.createElement("div");
    stepsList.className = "steps-editor-list";
    for (let stepIndex = 0; stepIndex < section.steps.length; stepIndex += 1) stepsList.appendChild(createStepField(section.steps[stepIndex], stepIndex));
    stepsList.appendChild(createActionButton("Add a step", "add-step"));
    card.appendChild(stepsList);

    const questionHeading = document.createElement("h5");
    questionHeading.textContent = "Practice questions for this section";
    card.appendChild(questionHeading);
    for (let questionIndex = 0; questionIndex < questions.length; questionIndex += 1) card.appendChild(createQuestionCard(questions[questionIndex], questionIndex, false));
    card.appendChild(createActionButton("Add a question", "add-question"));
    card.appendChild(createActionButton("Remove this section", "remove-section"));
    return card;
  }

  /* Builds the Sentences vocabulary editor while keeping every term and definition in text controls. */
  function createVocabularyEditor(root, vocabulary) {
    const section = document.createElement("section");
    section.className = "vocabulary-editor";
    section.setAttribute("aria-labelledby", "vocabulary-heading");
    const heading = document.createElement("h4");
    heading.id = "vocabulary-heading";
    heading.textContent = "Key words";
    section.appendChild(heading);

    for (let index = 0; index < vocabulary.length; index += 1) {
      const item = document.createElement("article");
      item.className = "editor-card vocabulary-card";
      item.dataset.vocabularyCard = "true";
      item.dataset.vocabularyIndex = String(index);
      item.appendChild(createField("Word " + (index + 1), vocabulary[index].term, { maxLength: 120, dataGroup: "vocabularyField", dataKey: "term" }).wrapper);
      item.appendChild(createField("Definition", vocabulary[index].definition, { multiline: true, rows: 2, maxLength: 700, dataGroup: "vocabularyField", dataKey: "definition" }).wrapper);
      item.appendChild(createActionButton("Remove word " + (index + 1), "remove-vocabulary"));
      section.appendChild(item);
    }
    root.appendChild(section);
  }

  /* Creates an editable Words card with meaning, emoji, description, optional picture, notes, and match choices. */
  function createWordCard(word, index, matching, words) {
    const card = document.createElement("article");
    card.className = "editor-card word-card";
    card.dataset.wordCard = "true";
    card.dataset.wordId = word.id;
    const heading = document.createElement("h4");
    heading.textContent = "Word " + (index + 1);
    card.appendChild(heading);
    card.appendChild(createField("Key word", word.word, { maxLength: 80, dataGroup: "wordField", dataKey: "word" }).wrapper);
    card.appendChild(createField("Short meaning (up to 8 words)", word.meaning, { maxLength: 240, dataGroup: "wordField", dataKey: "meaning" }).wrapper);
    card.appendChild(createField("Emoji", word.emoji, { maxLength: 32, dataGroup: "wordField", dataKey: "emoji" }).wrapper);
    card.appendChild(createField("Picture description", word.pictureDescription, { maxLength: 240, dataGroup: "wordField", dataKey: "pictureDescription" }).wrapper);
    card.appendChild(createField("Optional teacher note", word.teacherNote || "", { multiline: true, rows: 2, maxLength: 500, dataGroup: "wordField", dataKey: "teacherNote" }).wrapper);
    card.appendChild(createImageEditor(word, "word"));

    const matchingFieldset = document.createElement("fieldset");
    matchingFieldset.className = "matching-editor-fieldset";
    const matchingLegend = document.createElement("legend");
    matchingLegend.textContent = "Choose one or two other words for matching choices";
    matchingFieldset.appendChild(matchingLegend);
    const selectedIds = matching ? matching.distractorWordIds : [];
    const matchingError = document.createElement("p");
    matchingError.className = "inline-error matching-error";
    matchingError.id = "matching-error-" + word.id;
    matchingError.setAttribute("role", "alert");
    matchingError.hidden = true;
    for (const otherWord of words) {
      if (otherWord.id === word.id) continue;
      const label = document.createElement("label");
      label.className = "matching-option";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = otherWord.id;
      checkbox.dataset.distractorWordId = "true";
      checkbox.checked = selectedIds.includes(otherWord.id);
      const text = document.createElement("span");
      text.textContent = otherWord.word;
      label.append(checkbox, text);
      matchingFieldset.appendChild(label);
    }
    matchingFieldset.appendChild(matchingError);
    card.appendChild(matchingFieldset);
    const removeWordButton = createActionButton("Remove this word", "remove-word");
    removeWordButton.disabled = words.length <= 5;
    card.appendChild(removeWordButton);
    return card;
  }

  /* Creates an editable phrase card and nests its phrase-linked questions beneath it. */
  function createPhraseCard(phrase, index, questions) {
    const card = document.createElement("article");
    card.className = "editor-card phrase-card";
    card.dataset.phraseCard = "true";
    card.dataset.phraseId = phrase.id;
    const heading = document.createElement("h4");
    heading.textContent = "Phrase " + (index + 1);
    card.appendChild(heading);
    card.appendChild(createField("Phrase (3 to 6 words)", phrase.text, { maxLength: 240, dataGroup: "phraseField", dataKey: "text" }).wrapper);
    card.appendChild(createField("Key word in this phrase", phrase.keyWord, { maxLength: 80, dataGroup: "phraseField", dataKey: "keyWord" }).wrapper);
    card.appendChild(createField("Short meaning (up to 8 words)", phrase.meaning, { maxLength: 240, dataGroup: "phraseField", dataKey: "meaning" }).wrapper);
    card.appendChild(createField("Emoji", phrase.emoji, { maxLength: 32, dataGroup: "phraseField", dataKey: "emoji" }).wrapper);
    card.appendChild(createField("Picture description", phrase.pictureDescription, { maxLength: 240, dataGroup: "phraseField", dataKey: "pictureDescription" }).wrapper);
    card.appendChild(createImageEditor(phrase, "phrase"));

    const headingQuestions = document.createElement("h5");
    headingQuestions.textContent = "Questions for this phrase";
    card.appendChild(headingQuestions);
    for (let questionIndex = 0; questionIndex < questions.length; questionIndex += 1) card.appendChild(createQuestionCard(questions[questionIndex], questionIndex, true));
    card.appendChild(createActionButton("Add a question for this phrase", "add-phrase-question"));
    card.appendChild(createActionButton("Remove this phrase", "remove-phrase"));
    return card;
  }

  /* Adds the shared lesson title and summary fields used by every support-level tab. */
  function appendLessonBasics(fragment, lesson, includeSummary) {
    fragment.appendChild(createField("Lesson title", lesson.title, { maxLength: 120, dataGroup: "lessonField", dataKey: "title" }).wrapper);
    if (includeSummary) fragment.appendChild(createField("Two-sentence summary", lesson.summary, { multiline: true, rows: 3, maxLength: 1600, dataGroup: "lessonField", dataKey: "summary" }).wrapper);
  }

  /* Renders the existing Sentences experience with its summary, sections, vocabulary, and practice. */
  function renderSentencesEditor(root, lesson) {
    const fragment = document.createDocumentFragment();
    appendLessonBasics(fragment, lesson, true);
    const sectionList = document.createElement("div");
    sectionList.className = "section-editor-list";
    for (let sectionIndex = 0; sectionIndex < lesson.sections.length; sectionIndex += 1) {
      const section = lesson.sections[sectionIndex];
      const questions = lesson.questions.filter(function (question) { return question.sectionId === section.id; });
      sectionList.appendChild(createSectionCard(section, sectionIndex, questions));
    }
    fragment.appendChild(sectionList);
    createVocabularyEditor(fragment, lesson.vocabulary);
    root.replaceChildren(fragment);
  }

  /* Renders the selected Words cards and their editable matching choices into the active tab panel. */
  function renderWordsEditor(root, lesson) {
    const fragment = document.createDocumentFragment();
    appendLessonBasics(fragment, lesson, false);
    const heading = document.createElement("h4");
    heading.textContent = "Words in this lesson";
    fragment.appendChild(heading);
    const level = lesson.levels[1];
    for (let index = 0; index < level.words.length; index += 1) {
      const word = level.words[index];
      const matching = level.matching.find(function (entry) { return entry.wordId === word.id; });
      fragment.appendChild(createWordCard(word, index, matching, level.words));
    }
    root.replaceChildren(fragment);
  }

  /* Renders the selected Phrases cards with short questions tied to each phrase. */
  function renderPhrasesEditor(root, lesson) {
    const fragment = document.createDocumentFragment();
    appendLessonBasics(fragment, lesson, false);
    const heading = document.createElement("h4");
    heading.textContent = "Phrases in this lesson";
    fragment.appendChild(heading);
    const level = lesson.levels[2];
    for (let index = 0; index < level.phrases.length; index += 1) {
      const phrase = level.phrases[index];
      const questions = level.questions.filter(function (question) { return question.phraseId === phrase.id; });
      fragment.appendChild(createPhraseCard(phrase, index, questions));
    }
    root.replaceChildren(fragment);
  }

  /* Renders one selected level while keeping all lesson-derived text inside safe DOM fields. */
  function renderLessonEditor(root, lesson, level) {
    if (level === 1) renderWordsEditor(root, lesson);
    else if (level === 2) renderPhrasesEditor(root, lesson);
    else renderSentencesEditor(root, lesson);
  }

  /* Collects edited Sentences fields and section-linked questions without parsing HTML. */
  function collectSentences(root, lesson) {
    const titleField = root.querySelector('[data-lesson-field="title"]');
    const summaryField = root.querySelector('[data-lesson-field="summary"]');
    lesson.title = titleField ? titleField.value.trim() : lesson.title;
    lesson.summary = summaryField ? summaryField.value.trim() : lesson.summary;

    const sections = [];
    const questions = [];
    for (const card of root.querySelectorAll("[data-section-card]")) {
      const sectionId = card.dataset.sectionId;
      const original = lesson.sections.find(function (item) { return item.id === sectionId; }) || { id: sectionId, title: "", text: "", steps: [] };
      const titleControl = card.querySelector('[data-section-field="title"]');
      const textControl = card.querySelector('[data-section-field="text"]');
      sections.push({
        id: sectionId,
        title: titleControl ? titleControl.value.trim() : original.title,
        text: textControl ? textControl.value.trim() : original.text,
        steps: Array.from(card.querySelectorAll('[data-step-value="true"]')).map(function (field) { return field.value.trim(); }).filter(Boolean)
      });
      for (const questionCard of card.querySelectorAll("[data-question-card]")) {
        const questionField = questionCard.querySelector('[data-question-field="question"]');
        const answerField = questionCard.querySelector('[data-question-field="correctIndex"]');
        const explanationField = questionCard.querySelector('[data-question-field="explanation"]');
        const options = Array.from(questionCard.querySelectorAll("[data-option-index]")).map(function (field) { return field.value.trim(); });
        questions.push({
          id: questionCard.dataset.questionId,
          sectionId: sectionId,
          question: questionField ? questionField.value.trim() : "",
          options: options,
          correctIndex: answerField ? Number(answerField.value) : 0,
          explanation: explanationField ? explanationField.value.trim() : ""
        });
      }
    }
    lesson.sections = sections;
    lesson.questions = questions;

    const vocabulary = [];
    for (const card of root.querySelectorAll("[data-vocabulary-card]")) {
      const termField = card.querySelector('[data-vocabulary-field="term"]');
      const definitionField = card.querySelector('[data-vocabulary-field="definition"]');
      vocabulary.push({ term: termField ? termField.value.trim() : "", definition: definitionField ? definitionField.value.trim() : "" });
    }
    lesson.vocabulary = vocabulary;
  }

  /* Collects word text, uploaded images, and the selected matching distractors for Level 1. */
  function collectWords(root, lesson) {
    const level = lesson.levels[1];
    const originalWords = level.words;
    const words = [];
    const matching = [];
    for (const card of root.querySelectorAll("[data-word-card]")) {
      const id = card.dataset.wordId;
      const original = originalWords.find(function (word) { return word.id === id; }) || { id: id };
      const read = function (key) { const field = card.querySelector('[data-word-field="' + key + '"]'); return field ? field.value.trim() : (original[key] || ""); };
      const word = { id: id, word: read("word"), meaning: read("meaning"), emoji: read("emoji"), pictureDescription: read("pictureDescription") };
      const note = read("teacherNote");
      const imageData = original.imageData;
      if (note) word.teacherNote = note;
      if (imageData) word.imageData = imageData;
      words.push(word);
      const oldMatch = level.matching.find(function (entry) { return entry.wordId === id; });
      const distractorWordIds = Array.from(card.querySelectorAll("[data-distractor-word-id]:checked")).map(function (input) { return input.value; });
      matching.push({ id: oldMatch ? oldMatch.id : makeId("match"), wordId: id, distractorWordIds: distractorWordIds });
    }
    level.words = words;
    level.matching = matching;
  }

  /* Collects phrase content and phrase-linked answer choices from the Level 2 tab. */
  function collectPhrases(root, lesson) {
    const level = lesson.levels[2];
    const originalPhrases = level.phrases;
    const phrases = [];
    const questions = [];
    for (const card of root.querySelectorAll("[data-phrase-card]")) {
      const id = card.dataset.phraseId;
      const original = originalPhrases.find(function (phrase) { return phrase.id === id; }) || { id: id };
      const read = function (key) { const field = card.querySelector('[data-phrase-field="' + key + '"]'); return field ? field.value.trim() : (original[key] || ""); };
      const phrase = { id: id, text: read("text"), keyWord: read("keyWord"), meaning: read("meaning"), emoji: read("emoji"), pictureDescription: read("pictureDescription") };
      if (original.imageData) phrase.imageData = original.imageData;
      phrases.push(phrase);
      for (const questionCard of card.querySelectorAll("[data-question-card]")) {
        const questionField = questionCard.querySelector('[data-phrase-question-field="question"]');
        const answerField = questionCard.querySelector('[data-phrase-question-field="correctIndex"]');
        const explanationField = questionCard.querySelector('[data-phrase-question-field="explanation"]');
        const options = Array.from(questionCard.querySelectorAll("[data-phrase-option-index]")).map(function (field) { return field.value.trim(); });
        questions.push({
          id: questionCard.dataset.questionId,
          phraseId: id,
          question: questionField ? questionField.value.trim() : "",
          options: options,
          correctIndex: answerField ? Number(answerField.value) : 0,
          explanation: explanationField ? explanationField.value.trim() : ""
        });
      }
    }
    level.phrases = phrases;
    level.questions = questions;
  }

  /* Reads the active level's controls into a copied lesson model before saving or switching tabs. */
  function collectLesson(root, baseLesson, level) {
    const lesson = JSON.parse(JSON.stringify(baseLesson));
    if (level === 1) collectWords(root, lesson);
    else if (level === 2) collectPhrases(root, lesson);
    else collectSentences(root, lesson);
    return lesson;
  }

  /* Returns whether a matching row has one or two distractor choices, as required by lesson validation. */
  function hasValidMatchingChoiceCount(selectedCount) {
    return Number.isInteger(selectedCount) && selectedCount >= 1 && selectedCount <= 2;
  }

  /* Removes a word from matching rows and replaces any emptied distractor list with a remaining word. */
  function removeWordFromMatching(matching, removedWordId, remainingWords) {
    const remainingIds = new Set(remainingWords.map(function (word) { return word.id; }));
    return matching.filter(function (entry) { return entry.wordId !== removedWordId; }).map(function (entry) {
      const distractorWordIds = entry.distractorWordIds.filter(function (id) { return id !== removedWordId && remainingIds.has(id); });
      if (!distractorWordIds.length) {
        const replacement = remainingWords.find(function (word) { return word.id !== entry.wordId; });
        if (replacement) distractorWordIds.push(replacement.id);
      }
      return Object.assign({}, entry, { distractorWordIds: distractorWordIds });
    });
  }

  window.LessonEaseTeacherEditor = Object.freeze({ makeId: makeId, render: renderLessonEditor, collect: collectLesson, hasValidMatchingChoiceCount: hasValidMatchingChoiceCount, removeWordFromMatching: removeWordFromMatching });
})();
