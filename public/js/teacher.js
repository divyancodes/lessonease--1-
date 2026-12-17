/* Connects the teacher page to the LessonEase API and manages safe editing and browser-only lesson access. */
(function () {
  "use strict";

  const common = window.LessonEaseCommon;
  const editor = window.LessonEaseTeacherEditor;
  const form = document.getElementById("adapt-form");
  const source = document.getElementById("lesson-source");
  const title = document.getElementById("lesson-title");
  const count = document.getElementById("character-count");
  const review = document.getElementById("review-panel");
  const editorRoot = document.getElementById("lesson-editor");
  const tabsRoot = document.getElementById("level-tabs");
  const STORE_KEY = "lessonease.teacher.lessons.v1";
  const CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
  const MAX_IMAGE_BYTES = 300 * 1024;
  const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
  const LEVEL_NAMES = { 1: "Words", 2: "Phrases", 3: "Sentences" };
  let currentLesson = null;
  let credentials = null;
  let currentLevel = 3;

  if (!common || !editor || !form || !source || !review || !editorRoot || !tabsRoot) return;

  /* Creates a short stable identifier for newly added editor items. */
  function newId(prefix) {
    return editor.makeId(prefix);
  }

  /* Shows an inline error, marks and focuses its related control, and never reveals technical details. */
  function showError(control, errorNode, message) {
    common.showValidationError(control, errorNode, message);
  }

  /* Clears a related inline error when its control has been corrected. */
  function clearError(control, errorNode) {
    common.clearValidationError(control, errorNode);
  }

  /* Performs a same-origin JSON request and converts server failures into friendly messages. */
  async function request(path, options) {
    const response = await fetch(path, Object.assign({ credentials: "same-origin", headers: { "Content-Type": "application/json" } }, options || {}));
    let payload = {};
    try { payload = await response.json(); } catch (error) { payload = {}; }
    if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : "We could not complete this request just now. Please try again.");
    return payload;
  }

  /* Reads saved code and edit-key pairs from this browser, tolerating unavailable or malformed storage. */
  function readSavedLessons() {
    try {
      const value = JSON.parse(window.localStorage.getItem(STORE_KEY) || "[]");
      return Array.isArray(value) ? value.filter(function (item) { return item && CODE_PATTERN.test(item.code) && typeof item.editKey === "string"; }) : [];
    } catch (error) { return []; }
  }

  /* Saves a lesson's private access pair locally without sending it anywhere except its authorized API header. */
  function rememberLesson(code, editKey, lessonTitle) {
    const saved = readSavedLessons().filter(function (item) { return item.code !== code; });
    saved.unshift({ code: code, editKey: editKey, title: lessonTitle || "Untitled lesson", savedAt: new Date().toISOString() });
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(saved.slice(0, 50))); } catch (error) { return false; }
    renderSavedLessons();
    return true;
  }

  /* Renders My lessons using textContent and button nodes, never interpolating lesson text as HTML. */
  function renderSavedLessons() {
    const list = document.getElementById("saved-lessons-list");
    const empty = document.getElementById("saved-lessons-empty");
    if (!list || !empty) return;
    const saved = readSavedLessons();
    list.replaceChildren();
    empty.hidden = saved.length > 0;
    for (const item of saved) {
      const row = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "saved-lesson-button";
      button.dataset.savedCode = item.code;
      button.textContent = (item.title || "Untitled lesson") + " — " + item.code;
      row.appendChild(button);
      list.appendChild(row);
    }
  }

  /* Returns teacher-selected support-level numbers in their fixed Words, Phrases, Sentences order. */
  function selectedLevels() {
    return Array.from(form.querySelectorAll('input[name="selectedLevels"]:checked')).map(function (control) { return Number(control.value); });
  }

  /* Keeps suggested-start radios usable only for checked levels and selects the first remaining choice. */
  function syncStartingLevelChoices() {
    const selected = selectedLevels();
    const radios = Array.from(form.querySelectorAll('input[name="defaultLevel"]'));
    for (const radio of radios) radio.disabled = !selected.includes(Number(radio.value));
    const checked = radios.find(function (radio) { return radio.checked && !radio.disabled; });
    if (!checked && selected.length) {
      const replacement = radios.find(function (radio) { return Number(radio.value) === selected[0]; });
      if (replacement) replacement.checked = true;
    }
    if (!selected.length) radios.forEach(function (radio) { radio.checked = false; });
    if (selected.length) clearError(form.querySelector('input[name="selectedLevels"]'), document.getElementById("level-selection-error"));
  }

  /* Copies a saved lesson's enabled levels and suggested start into the teacher selection controls. */
  function setLevelChoicesFromLesson(lesson) {
    for (const control of form.querySelectorAll('input[name="selectedLevels"]')) {
      control.checked = Boolean(lesson.levels && lesson.levels[control.value] && lesson.levels[control.value].enabled);
    }
    for (const radio of form.querySelectorAll('input[name="defaultLevel"]')) radio.checked = Number(radio.value) === lesson.defaultLevel;
    syncStartingLevelChoices();
  }

  /* Keeps the requested checkboxes available for retry while choosing the successful suggested start. */
  function setLevelChoicesForRetry(requestedLevels, suggestedLevel) {
    for (const control of form.querySelectorAll('input[name="selectedLevels"]')) control.checked = requestedLevels.includes(Number(control.value));
    for (const radio of form.querySelectorAll('input[name="defaultLevel"]')) radio.checked = Number(radio.value) === suggestedLevel;
    syncStartingLevelChoices();
  }

  /* Updates the publish button so accuracy review is explicitly completed before publishing. */
  function syncPublishButton() {
    document.getElementById("publish-button").disabled = !document.getElementById("review-confirmation").checked;
  }

  /* Clears the accuracy confirmation whenever a teacher changes content in the active editor. */
  function markLessonAsChanged() {
    document.getElementById("review-confirmation").checked = false;
    syncPublishButton();
    document.getElementById("review-error").hidden = true;
  }

  /* Updates the live character count and enforces the source field's visible maximum. */
  function updateCharacterCount() {
    if (source.value.length > 6000) source.value = source.value.slice(0, 6000);
    count.textContent = String(source.value.length);
    const error = document.getElementById("adapt-error");
    if (source.value.trim()) clearError(source, error);
  }

  /* Displays a friendly API or network error inline and focuses the relevant control. */
  function showRequestError(control, errorNode, error) {
    const message = error && error.message ? error.message : "We could not complete this request just now. Please try again.";
    showError(control, errorNode, message);
  }

  /* Returns the enabled level numbers that have actual review tabs. */
  function generatedLevels() {
    if (!currentLesson || !currentLesson.levels) return [];
    return [1, 2, 3].filter(function (level) { return currentLesson.levels[level] && currentLesson.levels[level].enabled; });
  }

  /* Reads the active tab before a level transition so edits in every generated level remain in the model. */
  function collectActiveLevel() {
    if (currentLesson && currentLesson.levels && currentLesson.levels[currentLevel] && currentLesson.levels[currentLevel].enabled) {
      currentLesson = editor.collect(editorRoot, currentLesson, currentLevel);
    }
  }

  /* Renders labelled tab buttons, keeps the active tab and editor connected, and exposes an empty state. */
  function renderReviewTabs(focusActive) {
    const levels = generatedLevels();
    if (!levels.includes(currentLevel)) currentLevel = levels.includes(currentLesson.defaultLevel) ? currentLesson.defaultLevel : (levels[0] || 3);
    tabsRoot.replaceChildren();
    for (const level of levels) {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.id = "level-tab-" + level;
      tab.className = "level-tab";
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-controls", "lesson-editor");
      tab.setAttribute("aria-selected", String(level === currentLevel));
      tab.tabIndex = level === currentLevel ? 0 : -1;
      tab.dataset.levelTab = String(level);
      tab.textContent = LEVEL_NAMES[level];
      tabsRoot.appendChild(tab);
    }
    const hasLevels = levels.length > 0;
    editorRoot.hidden = !hasLevels;
    document.getElementById("no-generated-levels").hidden = hasLevels;
    const managementByLevel = { 1: "words-management", 2: "phrases-management", 3: "sentences-management" };
    for (const managementId of Object.values(managementByLevel)) document.getElementById(managementId).hidden = !hasLevels || managementId !== managementByLevel[currentLevel];
    if (hasLevels) {
      editorRoot.setAttribute("aria-labelledby", "level-tab-" + currentLevel);
      editor.render(editorRoot, currentLesson, currentLevel);
      if (focusActive) {
        const activeTab = tabsRoot.querySelector('[data-level-tab="' + currentLevel + '"]');
        if (activeTab) activeTab.focus({ preventScroll: true });
      }
    } else {
      editorRoot.replaceChildren();
      editorRoot.removeAttribute("aria-labelledby");
    }
  }

  /* Collects edits from the current tab, preserves a valid suggested start, and returns the complete lesson. */
  function collectCurrentLesson() {
    if (!currentLesson) return null;
    collectActiveLevel();
    const levels = generatedLevels();
    const selectedStart = form.querySelector('input[name="defaultLevel"]:checked');
    const requestedStart = selectedStart ? Number(selectedStart.value) : currentLesson.defaultLevel;
    currentLesson.defaultLevel = levels.includes(requestedStart) ? requestedStart : (levels[0] || currentLesson.defaultLevel || 3);
    if (!currentLesson.title.trim()) currentLesson.title = "Untitled lesson";
    return currentLesson;
  }

  /* Posts teacher text, supports, and levels to adaptation and presents generated review tabs. */
  async function adaptLesson(event) {
    event.preventDefault();
    const errorNode = document.getElementById("adapt-error");
    const levelError = document.getElementById("level-selection-error");
    const status = document.getElementById("adapt-status");
    const button = document.getElementById("adapt-button");
    status.textContent = "";
    if (!source.value.trim()) {
      showError(source, errorNode, "Please paste your lesson text before continuing.");
      return;
    }
    if (source.value.length > 6000) {
      showError(source, errorNode, "This lesson is a little long. Please shorten it to 6000 characters or fewer.");
      return;
    }
    const levels = selectedLevels();
    if (!levels.length) {
      showError(form.querySelector('input[name="selectedLevels"]'), levelError, "Please choose at least one support level.");
      return;
    }
    clearError(source, errorNode);
    clearError(form.querySelector('input[name="selectedLevels"]'), levelError);
    syncStartingLevelChoices();
    const startControl = form.querySelector('input[name="defaultLevel"]:checked');
    const defaultLevel = startControl ? Number(startControl.value) : levels[0];
    button.disabled = true;
    status.textContent = "Preparing your lesson. This may take a moment.";
    const supports = Array.from(form.querySelectorAll('input[name="supports"]:checked')).map(function (control) { return control.value; });
    try {
      const result = await request("/api/adapt", { method: "POST", body: JSON.stringify({ text: source.value, supports: supports, selectedLevels: levels, defaultLevel: defaultLevel }) });
      currentLesson = Object.assign({}, result.lesson, { title: title.value.trim() || result.lesson.title, original: source.value, supports: supports, status: "draft" });
      credentials = null;
      currentLevel = currentLesson.defaultLevel || 3;
      document.getElementById("original-copy").textContent = source.value;
      document.getElementById("sample-label").hidden = result.sampleMode !== true;
      const generationNote = document.getElementById("generation-note");
      generationNote.textContent = result.partialFailure
        ? "We couldn't prepare the Words/Phrases version this time. You can try again, or publish with the levels that worked."
        : (result.sentenceFailure ? "The Sentences version could not be prepared this time. You can continue with the levels that worked." : "");
      generationNote.hidden = !generationNote.textContent;
      document.getElementById("credential-panel").hidden = true;
      document.getElementById("review-confirmation").checked = false;
      syncPublishButton();
      document.getElementById("review-error").hidden = true;
      setLevelChoicesForRetry(levels, currentLesson.defaultLevel);
      renderReviewTabs(false);
      review.hidden = false;
      status.textContent = result.sampleMode ? "Sample lesson ready. Review and edit it before saving." : "Your draft is ready. Review and edit it before saving.";
      review.scrollIntoView({ behavior: "smooth", block: "start" });
      document.getElementById("review-heading").focus({ preventScroll: true });
    } catch (error) {
      showRequestError(source, errorNode, error);
      status.textContent = "";
    } finally { button.disabled = false; }
  }

  /* Adds private code and key details to the teacher-only panel with safe text assignments. */
  function showCredentials(code, editKey, message) {
    const panel = document.getElementById("credential-panel");
    const codeNode = document.getElementById("lesson-code");
    const link = document.getElementById("student-link");
    const keyNode = document.getElementById("edit-key-value");
    document.getElementById("credential-status").textContent = message;
    codeNode.textContent = code;
    link.href = "/approved.html?code=" + encodeURIComponent(code);
    link.textContent = "Open the lesson code page.";
    keyNode.textContent = editKey;
    panel.hidden = false;
  }

  /* Saves a new lesson or updates an existing draft while preserving the teacher's private key. */
  async function saveDraft(lesson) {
    const payload = { lesson: lesson };
    if (credentials) {
      await request("/api/lessons/" + encodeURIComponent(credentials.code), {
        method: "PUT", headers: { "Content-Type": "application/json", "x-edit-key": credentials.editKey }, body: JSON.stringify(payload)
      });
      currentLesson = Object.assign({}, lesson, { status: "draft" });
      return credentials;
    }
    const result = await request("/api/lessons", { method: "POST", body: JSON.stringify(payload) });
    credentials = { code: result.code, editKey: result.editKey };
    currentLesson = Object.assign({}, lesson, { code: result.code, status: "draft" });
    rememberLesson(result.code, result.editKey, lesson.title);
    return credentials;
  }

  /* Saves the teacher's changes as an unpublished draft and reveals the private access details. */
  async function handleSaveDraft() {
    const button = document.getElementById("save-draft-button");
    const status = document.getElementById("review-status");
    const errorNode = document.getElementById("review-error");
    status.textContent = "Saving your draft.";
    errorNode.hidden = true;
    button.disabled = true;
    try {
      const lesson = collectCurrentLesson();
      const access = await saveDraft(lesson);
      rememberLesson(access.code, access.editKey, lesson.title);
      showCredentials(access.code, access.editKey, "Draft saved. Your code and private edit key are shown below.");
      status.textContent = "Draft saved. It is not available to students yet.";
    } catch (error) {
      showRequestError(editorRoot.querySelector("input, textarea") || button, errorNode, error);
      status.textContent = "";
    } finally { button.disabled = false; }
  }

  /* Saves the current draft, requires explicit accuracy review, and publishes only after both succeed. */
  async function handlePublish() {
    const button = document.getElementById("publish-button");
    const checkbox = document.getElementById("review-confirmation");
    const errorNode = document.getElementById("review-error");
    const status = document.getElementById("review-status");
    status.textContent = "";
    if (!checkbox.checked) {
      showError(checkbox, errorNode, "Please confirm you have reviewed this lesson before publishing.");
      return;
    }
    errorNode.hidden = true;
    button.disabled = true;
    status.textContent = "Saving and publishing your reviewed lesson.";
    try {
      const lesson = collectCurrentLesson();
      const access = await saveDraft(lesson);
      await request("/api/lessons/" + encodeURIComponent(access.code) + "/publish", {
        method: "POST", headers: { "Content-Type": "application/json", "x-edit-key": access.editKey }, body: JSON.stringify({ reviewed: true })
      });
      currentLesson = Object.assign({}, lesson, { status: "published", code: access.code });
      rememberLesson(access.code, access.editKey, lesson.title);
      showCredentials(access.code, access.editKey, "Lesson published. Share the code with students; keep your edit key private.");
      status.textContent = "Your lesson is published and ready to share.";
    } catch (error) {
      showRequestError(checkbox, errorNode, error);
      status.textContent = "";
    } finally { syncPublishButton(); }
  }

  /* Loads a saved lesson into the editable teacher view after server-side edit-key verification. */
  async function loadLessonForEditing(code, editKey, focusControl) {
    const status = document.getElementById("edit-status");
    const codeError = document.getElementById("edit-code-error");
    const keyError = document.getElementById("edit-key-error");
    status.textContent = "Opening your lesson for editing.";
    try {
      const response = await request("/api/lessons/" + encodeURIComponent(code) + "/edit", { headers: { "x-edit-key": editKey } });
      credentials = { code: code, editKey: editKey };
      currentLesson = response.lesson;
      title.value = currentLesson.title;
      source.value = currentLesson.original;
      updateCharacterCount();
      form.querySelectorAll('input[name="supports"]').forEach(function (input) { input.checked = currentLesson.supports.includes(input.value); });
      setLevelChoicesFromLesson(currentLesson);
      currentLevel = currentLesson.defaultLevel || 3;
      document.getElementById("original-copy").textContent = currentLesson.original;
      document.getElementById("sample-label").hidden = true;
      document.getElementById("generation-note").hidden = true;
      document.getElementById("credential-panel").hidden = true;
      document.getElementById("review-confirmation").checked = false;
      syncPublishButton();
      renderReviewTabs(false);
      review.hidden = false;
      clearError(document.getElementById("edit-code"), codeError);
      clearError(document.getElementById("edit-key"), keyError);
      status.textContent = "Lesson opened. Review your edits before publishing again.";
      review.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      showRequestError(focusControl, focusControl.id === "edit-key" ? keyError : codeError, error);
      status.textContent = "";
    }
  }

  /* Validates a six-character confusion-safe code and private key before opening a cross-device lesson. */
  async function handleCrossDevice(event) {
    event.preventDefault();
    const codeField = document.getElementById("edit-code");
    const keyField = document.getElementById("edit-key");
    const code = codeField.value.trim().toUpperCase();
    codeField.value = code;
    if (!CODE_PATTERN.test(code)) {
      showError(codeField, document.getElementById("edit-code-error"), "Please enter a valid six-character lesson code.");
      return;
    }
    if (!keyField.value.trim()) {
      showError(keyField, document.getElementById("edit-key-error"), "Please enter your private edit key.");
      return;
    }
    await loadLessonForEditing(code, keyField.value.trim(), keyField);
  }

  /* Finds an editable Sentences section by its stable id for delegated editor controls. */
  function findSection(lesson, id) {
    return lesson.sections.find(function (item) { return item.id === id; });
  }

  /* Finds a Words item by its stable id for delegated editor controls. */
  function findWord(lesson, id) {
    return lesson.levels[1].words.find(function (item) { return item.id === id; });
  }

  /* Finds a Phrases item by its stable id for delegated editor controls. */
  function findPhrase(lesson, id) {
    return lesson.levels[2].phrases.find(function (item) { return item.id === id; });
  }

  /* Finds one question in the active level using the id stored on its safe editor card. */
  function findActiveQuestion(lesson, id) {
    const collection = currentLevel === 2 ? lesson.levels[2].questions : lesson.questions;
    return collection.find(function (item) { return item.id === id; });
  }

  /* Builds a concise valid new Sentences practice question for the selected section. */
  function newSentencesQuestion(sectionId) {
    return { id: newId("question"), sectionId: sectionId, question: "New question", options: ["Option one", "Option two", "Option three"], correctIndex: 0, explanation: "Add a short explanation." };
  }

  /* Builds a phrase-linked question with the two answer choices required by Level 2 validation. */
  function newPhraseQuestion(phraseId) {
    return { id: newId("phrase-question"), phraseId: phraseId, question: "Choose the matching meaning.", options: ["Option one", "Option two"], correctIndex: 0, explanation: "Add a short explanation." };
  }

  /* Clears the current image error after an accepted file has been added or removed. */
  function clearImageError(control) {
    clearError(control || editorRoot.querySelector('[data-image-upload]'), document.getElementById("editor-image-error"));
  }

  /* Writes one image preview node from an accepted local Data URL and the teacher's description. */
  function renderImagePreview(preview, imageData, description) {
    preview.replaceChildren();
    if (imageData) {
      const image = document.createElement("img");
      image.src = imageData;
      image.alt = description || "Lesson picture";
      preview.appendChild(image);
    } else {
      const note = document.createElement("p");
      note.className = "image-empty-note";
      note.textContent = "No picture uploaded.";
      preview.appendChild(note);
    }
  }

  /* Reads a selected browser file as a Data URL without uploading it to an external service. */
  function readImageFile(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.addEventListener("load", function () { resolve(String(reader.result || "")); }, { once: true });
      reader.addEventListener("error", function () { reject(new Error("We could not read that image. Please try another file.")); }, { once: true });
      reader.readAsDataURL(file);
    });
  }

  /* Validates image MIME type and size, then keeps an accepted picture only in the lesson editor as a Data URL. */
  async function handleImageUpload(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    const imageLevel = currentLevel;
    const imageId = input.dataset.imageId;
    const errorNode = document.getElementById("editor-image-error");
    if (file.size > MAX_IMAGE_BYTES) {
      input.value = "";
      showError(input, errorNode, "That image is too big. Please choose one under 300 KB.");
      return;
    }
    if (!IMAGE_TYPES.has(file.type)) {
      input.value = "";
      showError(input, errorNode, "Please choose a PNG, JPG or WebP image.");
      return;
    }
    try {
      const imageData = await readImageFile(file);
      collectActiveLevel();
      const collection = imageLevel === 1 ? currentLesson.levels[1].words : currentLesson.levels[2].phrases;
      const item = collection.find(function (entry) { return entry.id === imageId; });
      if (!item) return;
      item.imageData = imageData;
      const preview = input.parentElement.querySelector("[data-image-preview]");
      if (preview && preview.isConnected) renderImagePreview(preview, item.imageData, item.pictureDescription);
      input.value = "";
      clearImageError(input);
      markLessonAsChanged();
    } catch (error) {
      showError(input, errorNode, error.message || "We could not read that image. Please try another file.");
    }
  }

  /* Applies one requested add, remove, or reorder action and safely re-renders the active lesson editor. */
  function handleEditorAction(event) {
    const button = event.target.closest("[data-editor-action]");
    if (!button || !currentLesson) return;
    collectActiveLevel();
    const action = button.dataset.editorAction;
    const sectionCard = button.closest("[data-section-card]");
    const section = sectionCard ? findSection(currentLesson, sectionCard.dataset.sectionId) : null;
    const wordCard = button.closest("[data-word-card]");
    const word = wordCard ? findWord(currentLesson, wordCard.dataset.wordId) : null;
    const phraseCard = button.closest("[data-phrase-card]");
    const phrase = phraseCard ? findPhrase(currentLesson, phraseCard.dataset.phraseId) : null;
    const questionCard = button.closest("[data-question-card]");
    const question = questionCard ? findActiveQuestion(currentLesson, questionCard.dataset.questionId) : null;
    let focusItemId = section ? section.id : (word ? word.id : (phrase ? phrase.id : ""));

    if (currentLevel === 3) {
      if (action === "add-section" && currentLesson.sections.length < 30) currentLesson.sections.push({ id: newId("section"), title: "New section", text: "Add lesson text.", steps: [] });
      if (action === "remove-section" && section && currentLesson.sections.length > 1) {
        currentLesson.sections = currentLesson.sections.filter(function (item) { return item.id !== section.id; });
        currentLesson.questions = currentLesson.questions.filter(function (item) { return item.sectionId !== section.id; });
      }
      if (action === "add-step" && section && section.steps.length < 12) section.steps.push("New step");
      if (action === "remove-step" && section) section.steps.splice(Number(button.dataset.stepIndex), 1);
      if (action === "add-vocabulary" && currentLesson.vocabulary.length < 60) currentLesson.vocabulary.push({ term: "New word", definition: "Add a definition." });
      if (action === "remove-vocabulary") {
        const vocabularyCard = button.closest("[data-vocabulary-card]");
        if (vocabularyCard) currentLesson.vocabulary.splice(Number(vocabularyCard.dataset.vocabularyIndex), 1);
      }
      if (action === "add-question" && section && currentLesson.questions.length < 60) currentLesson.questions.push(newSentencesQuestion(section.id));
      if (action === "remove-question" && question) currentLesson.questions = currentLesson.questions.filter(function (item) { return item.id !== question.id; });
      if (action === "add-option" && question && question.options.length < 4) question.options.push("New option");
      if (action === "remove-option" && question && question.options.length > 3) updateCorrectIndexAfterRemoval(question, Number(button.dataset.optionIndex));
    }

    if (currentLevel === 1) {
      const level = currentLesson.levels[1];
      if (action === "add-word" && level.words.length < 10) {
        const id = newId("word");
        const distractorWordIds = level.words.slice(0, 2).map(function (item) { return item.id; });
        level.words.push({ id: id, word: "New word", meaning: "Add a short meaning.", emoji: "🌱", pictureDescription: "Describe a picture of this word." });
        level.matching.push({ id: newId("match"), wordId: id, distractorWordIds: distractorWordIds });
        focusItemId = id;
      }
      if (action === "remove-word" && word && level.words.length > 5) {
        level.words = level.words.filter(function (item) { return item.id !== word.id; });
        level.matching = editor.removeWordFromMatching(level.matching, word.id, level.words);
      }
      if (action === "remove-image" && button.dataset.imageKind === "word") {
        const imageWord = findWord(currentLesson, button.dataset.imageId);
        if (imageWord) delete imageWord.imageData;
      }
    }

    if (currentLevel === 2) {
      const level = currentLesson.levels[2];
      if (action === "add-phrase" && level.phrases.length < 10) {
        const id = newId("phrase");
        level.phrases.push({ id: id, text: "Plants use sunlight", keyWord: "sunlight", meaning: "Light from the sun.", emoji: "☀️", pictureDescription: "Sunlight shining on a plant." });
        focusItemId = id;
      }
      if (action === "remove-phrase" && phrase && level.phrases.length > 5) {
        level.phrases = level.phrases.filter(function (item) { return item.id !== phrase.id; });
        level.questions = level.questions.filter(function (item) { return item.phraseId !== phrase.id; });
      }
      if (action === "add-phrase-question" && phrase && level.questions.length < 20) level.questions.push(newPhraseQuestion(phrase.id));
      if (action === "remove-image" && button.dataset.imageKind === "phrase") {
        const imagePhrase = findPhrase(currentLesson, button.dataset.imageId);
        if (imagePhrase) delete imagePhrase.imageData;
      }
      if (action === "add-option" && question && question.options.length < 3) question.options.push("New option");
      if (action === "remove-option" && question && question.options.length > 2) updateCorrectIndexAfterRemoval(question, Number(button.dataset.optionIndex));
    }

    if (action === "remove-question" && question) {
      if (currentLevel === 2) currentLesson.levels[2].questions = currentLesson.levels[2].questions.filter(function (item) { return item.id !== question.id; });
      else currentLesson.questions = currentLesson.questions.filter(function (item) { return item.id !== question.id; });
    }

    const shouldRender = action.startsWith("add-") || action.startsWith("remove-");
    if (shouldRender) {
      renderReviewTabs(false);
      if (focusItemId) {
        const itemCard = editorRoot.querySelector('[data-section-id="' + CSS.escape(focusItemId) + '"], [data-word-id="' + CSS.escape(focusItemId) + '"], [data-phrase-id="' + CSS.escape(focusItemId) + '"]');
        const focusTarget = itemCard && itemCard.querySelector("input, textarea, button");
        if (focusTarget) focusTarget.focus({ preventScroll: true });
      }
      markLessonAsChanged();
    }
  }

  /* Moves a deleted answer index back to the first option or shifts it to the new index. */
  function updateCorrectIndexAfterRemoval(question, removedIndex) {
    question.options.splice(removedIndex, 1);
    if (question.correctIndex === removedIndex) question.correctIndex = 0;
    else if (question.correctIndex > removedIndex) question.correctIndex -= 1;
  }

  /* Activates a generated review tab after collecting the tab that was open. */
  function activateLevel(level, focusTab) {
    if (!generatedLevels().includes(level)) return;
    collectActiveLevel();
    currentLevel = level;
    renderReviewTabs(focusTab);
  }

  /* Handles tab clicks plus Left/Right and Home/End navigation required by the ARIA tabs pattern. */
  function handleLevelTabKeydown(event) {
    const tab = event.target.closest('[role="tab"][data-level-tab]');
    if (!tab) return;
    const tabs = Array.from(tabsRoot.querySelectorAll('[role="tab"]'));
    const currentIndex = tabs.indexOf(tab);
    let nextIndex = currentIndex;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabs.length;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    else return;
    event.preventDefault();
    activateLevel(Number(tabs[nextIndex].dataset.levelTab), true);
  }

  /* Copies the displayed lesson code when clipboard access is available and reports status accessibly. */
  async function copyCode() {
    const code = document.getElementById("lesson-code").textContent;
    const status = document.getElementById("review-status");
    try {
      await navigator.clipboard.writeText(code);
      status.textContent = "Lesson code copied.";
    } catch (error) {
      status.textContent = "Copy is unavailable here. Select the lesson code and copy it manually.";
      document.getElementById("lesson-code").focus();
    }
  }

  /* Opens the selected browser-saved lesson and restores its private key only into the request header. */
  async function openSavedLesson(event) {
    const button = event.target.closest("[data-saved-code]");
    if (!button) return;
    const item = readSavedLessons().find(function (entry) { return entry.code === button.dataset.savedCode; });
    if (item) await loadLessonForEditing(item.code, item.editKey, button);
  }

  /* Normalizes cross-device lesson codes as the teacher types or dictates. */
  function normalizeEditCode() {
    const field = document.getElementById("edit-code");
    field.value = field.value.toUpperCase().replace(/[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]/g, "").slice(0, 6);
    if (CODE_PATTERN.test(field.value)) clearError(field, document.getElementById("edit-code-error"));
  }

  /* Clears the edit-key error when the teacher changes the private key field. */
  function clearEditKeyError() {
    clearError(document.getElementById("edit-key"), document.getElementById("edit-key-error"));
  }

  /* Saves a valid suggested-start change and requires the teacher to review the updated choice again. */
  function handleStartingLevelChange(event) {
    const radio = event.target.closest('input[name="defaultLevel"]');
    if (!radio) return;
    if (currentLesson && currentLesson.levels[radio.value] && currentLesson.levels[radio.value].enabled) currentLesson.defaultLevel = Number(radio.value);
    markLessonAsChanged();
  }

  /* Routes image file selection to local validation and updates no remote image service. */
  function handleEditorChange(event) {
    const input = event.target.closest("[data-image-upload]");
    if (input) {
      handleImageUpload(input);
      return;
    }
    const matchingChoice = event.target.closest("[data-distractor-word-id]");
    if (matchingChoice) {
      handleMatchingChoice(matchingChoice);
      markLessonAsChanged();
      return;
    }
    if (event.target.matches("input, textarea, select")) markLessonAsChanged();
  }

  /* Keeps each word's matching row within the valid one-or-two-choice range and explains blocked clicks. */
  function handleMatchingChoice(input) {
    const card = input.closest("[data-word-card]");
    const errorNode = card && card.querySelector(".matching-error");
    if (!card || !errorNode) return;
    const selectedCount = card.querySelectorAll("[data-distractor-word-id]:checked").length;
    if (editor.hasValidMatchingChoiceCount(selectedCount)) {
      const invalidInput = card.querySelector('[aria-invalid="true"]') || input;
      clearError(invalidInput, errorNode);
      return;
    }
    input.checked = !input.checked;
    showError(input, errorNode, "Choose one or two matching picture choices.");
  }

  /* Prevents edits made in any tab from retaining an earlier accuracy confirmation. */
  function handleEditorInput(event) {
    if (!event.target.matches('input:not([type=file]):not([type="checkbox"]), textarea')) return;
    const card = event.target.closest("[data-word-card], [data-phrase-card]");
    const descriptionField = event.target.matches('[data-word-field="pictureDescription"], [data-phrase-field="pictureDescription"]');
    if (card && descriptionField) {
      const image = card.querySelector("[data-image-preview] img");
      if (image) image.alt = event.target.value.trim() || "Lesson picture";
    }
    markLessonAsChanged();
  }

  /* Synchronizes the publish gate with the teacher's explicit accuracy checkbox. */
  function handleReviewConfirmation() {
    if (this.checked) clearError(this, document.getElementById("review-error"));
    syncPublishButton();
  }

  form.addEventListener("submit", adaptLesson);
  source.addEventListener("input", updateCharacterCount);
  source.addEventListener("change", updateCharacterCount);
  form.querySelectorAll('input[name="selectedLevels"]').forEach(function (control) { control.addEventListener("change", syncStartingLevelChoices); });
  form.querySelectorAll('input[name="defaultLevel"]').forEach(function (control) { control.addEventListener("change", handleStartingLevelChange); });
  document.getElementById("save-draft-button").addEventListener("click", handleSaveDraft);
  document.getElementById("publish-button").addEventListener("click", handlePublish);
  document.getElementById("review-confirmation").addEventListener("change", handleReviewConfirmation);
  document.querySelector(".adapted-pane").addEventListener("click", handleEditorAction);
  editorRoot.addEventListener("change", handleEditorChange);
  editorRoot.addEventListener("input", handleEditorInput);
  tabsRoot.addEventListener("click", function (event) {
    const tab = event.target.closest('[role="tab"][data-level-tab]');
    if (tab) activateLevel(Number(tab.dataset.levelTab), false);
  });
  tabsRoot.addEventListener("keydown", handleLevelTabKeydown);
  document.getElementById("copy-code-button").addEventListener("click", copyCode);
  document.getElementById("saved-lessons-list").addEventListener("click", openSavedLesson);
  document.getElementById("cross-device-form").addEventListener("submit", handleCrossDevice);
  document.getElementById("edit-code").addEventListener("input", normalizeEditCode);
  document.getElementById("edit-key").addEventListener("input", clearEditKeyError);
  renderSavedLessons();
  syncStartingLevelChoices();
  syncPublishButton();
  updateCharacterCount();
})();
