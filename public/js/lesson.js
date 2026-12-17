/* Loads a lesson, offers its enabled ways to learn, and delegates content to level-specific modules. */
(function () {
  "use strict";

  const common = window.LessonEaseCommon;
  const codePattern = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
  const aiTransferKey = "lessonease.ai.overview.v1";
  const lessonView = document.getElementById("lesson-view");
  let lesson = null;
  let aiMode = false;
  let topicOnly = false;
  let enabledLevels = [];
  let selectedLevel = null;
  let activeLevel = null;

  if (!common || !lessonView) return;

  /* Writes a short loading or completion message to the existing live status. */
  function setStatus(message) {
    document.getElementById("load-status").textContent = message;
  }

  /* Shows an inline load error and moves keyboard focus to its announcement. */
  function showLoadError(message) {
    const error = document.getElementById("load-error");
    error.textContent = message;
    error.hidden = false;
    error.focus();
    setStatus("");
  }

  /* Fetches a published lesson without credentials and returns only a friendly server error on failure. */
  async function fetchPublishedLesson(code) {
    let response;
    try {
      response = await fetch("/api/lessons/" + encodeURIComponent(code), { headers: { Accept: "application/json" }, cache: "no-store" });
    } catch (error) {
      throw new Error("We could not open this lesson just now. Please try again.");
    }
    let payload = {};
    try { payload = await response.json(); } catch (error) { payload = {}; }
    if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : "We could not open this lesson just now. Please try again.");
    return payload.lesson;
  }

  /* Reads and removes an AI overview transferred for this tab session only. */
  function takeAiOverview() {
    try {
      const raw = window.sessionStorage.getItem(aiTransferKey);
      window.sessionStorage.removeItem(aiTransferKey);
      if (!raw) return null;
      const transfer = JSON.parse(raw);
      if (!transfer || !transfer.lesson || !Array.isArray(transfer.lesson.sections)) return null;
      return transfer;
    } catch (error) { return null; }
  }

  /* Creates a lesson-content text node using safe text assignment, never HTML parsing. */
  function textNode(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = String(value || "");
    return node;
  }

  /* Returns enabled levels, mapping only older lessons without the level model to Sentences. */
  function getEnabledLevels(value) {
    if (!value.levels || typeof value.levels !== "object") return [3];
    return [1, 2, 3].filter(function (level) {
      return Boolean(value.levels[level] && value.levels[level].enabled === true);
    });
  }

  /* Names the ways to learn without presenting them as a ranking or ability label. */
  function levelDetails(level) {
    const details = {
      1: { name: "Words", icon: "📖" },
      2: { name: "Phrases", icon: "💬" },
      3: { name: "Sentences", icon: "📝" }
    };
    return details[level];
  }

  /* Builds the enabled level buttons and marks the teacher's suggested starting choice. */
  function renderLevelPicker() {
    const choices = document.getElementById("level-choices");
    choices.replaceChildren();
    enabledLevels.forEach(function (level) {
      const details = levelDetails(level);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "level-choice-button";
      button.dataset.chooseLevel = String(level);
      button.setAttribute("aria-pressed", String(selectedLevel === level));
      if (lesson.defaultLevel === level) button.classList.add("is-suggested-level");
      const icon = textNode("span", "level-choice-icon", details.icon);
      icon.setAttribute("aria-hidden", "true");
      button.appendChild(icon);
      button.appendChild(textNode("span", "level-choice-name", details.name));
      choices.appendChild(button);
    });
    updateLevelPickerStatus();
  }

  /* Announces the selected level and updates the primary action without starting it unexpectedly. */
  function updateLevelPickerStatus() {
    const details = levelDetails(selectedLevel);
    const intro = document.getElementById("level-picker-intro");
    const status = document.getElementById("level-picker-status");
    const start = document.getElementById("start-learning-button");
    intro.textContent = aiMode
      ? "This overview suggests " + levelDetails(lesson.defaultLevel).name + " as a starting point. You can choose any enabled way to learn."
      : "Your teacher suggested " + levelDetails(lesson.defaultLevel).name + " as a starting point. You can choose any enabled way to learn.";
    status.textContent = "Selected: " + details.name + ".";
    start.textContent = "Start learning with " + details.name;
  }

  /* Reveals the selected learning module and hands the same in-memory lesson to its independent renderer. */
  function startSelectedLevel() {
    if (!selectedLevel || !enabledLevels.includes(selectedLevel)) return;
    activeLevel = selectedLevel;
    document.getElementById("level-picker").hidden = true;
    document.getElementById("active-learning").hidden = false;
    document.getElementById("sentences-mode").hidden = true;
    document.getElementById("words-mode").hidden = true;
    document.getElementById("phrases-mode").hidden = true;
    const changeButton = document.getElementById("change-level-button");
    changeButton.hidden = enabledLevels.length < 2;

    const details = levelDetails(selectedLevel);
    document.getElementById("learning-mode-label").textContent = "Learning with " + details.name;
    if (selectedLevel === 1) {
      document.getElementById("active-learning").hidden = false;
      document.getElementById("words-mode").hidden = false;
      if (!window.LessonEaseWords) {
        showLoadError("This Words view is not available right now. Please try again.");
        return;
      }
      window.LessonEaseWords.start(lesson);
      const heading = document.querySelector("#words-mode h2");
      if (heading) heading.focus();
    } else if (selectedLevel === 3) {
      document.getElementById("active-learning").hidden = false;
      document.getElementById("sentences-mode").hidden = false;
      if (!window.LessonEaseSentences) {
        showLoadError("This Sentences view is not available right now. Please try again.");
        return;
      }
      window.LessonEaseSentences.start(lesson);
      document.getElementById("section-title").focus();
    } else if (selectedLevel === 2) {
      document.getElementById("phrases-mode").hidden = false;
      if (!window.LessonEasePhrases) {
        showLoadError("This Phrases view is not available right now. Please try again.");
        return;
      }
      window.LessonEasePhrases.start(lesson);
      const heading = document.querySelector("#phrases-mode h2");
      if (heading) heading.focus();
    } else {
      showLoadError("This learning view is not available right now. Please try again.");
      return;
    }
    setStatus("");
  }

  /* Opens the level picker again without discarding either module's current progress. */
  function changeLevel() {
    if (enabledLevels.length < 2) return;
    if (activeLevel === 1 && window.LessonEaseWords) window.LessonEaseWords.stopSpeech();
    if (activeLevel === 2 && window.LessonEasePhrases) window.LessonEasePhrases.stopSpeech();
    if (activeLevel === 3 && window.LessonEaseSentences) window.LessonEaseSentences.stopSpeech();
    selectedLevel = activeLevel;
    document.getElementById("active-learning").hidden = true;
    document.getElementById("level-picker").hidden = false;
    renderLevelPicker();
    document.getElementById("level-picker-heading").focus();
  }

  /* Shows the original lesson in a shared location that remains available regardless of the selected level. */
  function toggleOriginalLesson() {
    const button = document.getElementById("comparison-toggle");
    const content = document.getElementById("original-content");
    const expanded = button.getAttribute("aria-expanded") === "true";
    button.setAttribute("aria-expanded", String(!expanded));
    content.hidden = expanded;
    button.textContent = expanded ? "Show the original lesson" : "Hide the original lesson";
  }

  /* Prepares the shared title, summary, warnings, original reading, and enabled level selection. */
  function displayLesson(transfer) {
    aiMode = Boolean(transfer && transfer.aiMode);
    topicOnly = Boolean(transfer && transfer.topicOnly);
    lesson = transfer && transfer.lesson ? transfer.lesson : transfer;
    if (!lesson || !Array.isArray(lesson.sections) || !lesson.sections.length) {
      showLoadError("This lesson is not ready to open. Please return to the lesson page and try again.");
      return;
    }
    enabledLevels = getEnabledLevels(lesson);
    if (!enabledLevels.length) {
      showLoadError("This lesson has no learning view ready to open. Ask your teacher to check the lesson.");
      return;
    }
    if (!enabledLevels.some(function (level) { return level === lesson.defaultLevel; })) lesson.defaultLevel = enabledLevels[0];
    selectedLevel = lesson.defaultLevel;
    document.getElementById("load-error").hidden = true;
    document.getElementById("lesson-title").textContent = lesson.title || "Your lesson";
    document.getElementById("lesson-summary").textContent = lesson.summary || "Take your time with each section.";
    document.getElementById("sample-mode-label").hidden = !(transfer && transfer.sampleMode);

    const caution = document.getElementById("ai-caution");
    caution.hidden = !aiMode;
    if (aiMode) {
      caution.replaceChildren();
      caution.appendChild(textNode("strong", "", "AI-generated. Not reviewed by a teacher. It may contain mistakes."));
      if (topicOnly) caution.appendChild(textNode("span", "", " This overview was made from a topic, not source lesson text. Because there is no text to compare, please check every detail with a trusted source."));
    }

    const originalPanel = document.getElementById("original-lesson-panel");
    const showOriginal = !(aiMode && topicOnly) && typeof lesson.original === "string" && lesson.original.length > 0;
    originalPanel.hidden = !showOriginal;
    document.getElementById("original-text").textContent = showOriginal ? lesson.original : "";
    const originalButton = document.getElementById("comparison-toggle");
    const originalContent = document.getElementById("original-content");
    originalContent.hidden = true;
    originalButton.textContent = "Show the original lesson";
    originalButton.setAttribute("aria-expanded", "false");

    lessonView.hidden = false;
    document.getElementById("active-learning").hidden = true;
    setStatus("");
    if (enabledLevels.length > 1) {
      document.getElementById("level-picker").hidden = false;
      renderLevelPicker();
      document.getElementById("level-picker-heading").focus();
    } else {
      document.getElementById("level-picker").hidden = true;
      startSelectedLevel();
    }
  }

  /* Chooses one enabled level in the picker and updates its accessible pressed state. */
  function selectLevel(event) {
    const button = event.target.closest("[data-choose-level]");
    if (!button) return;
    const level = Number(button.dataset.chooseLevel);
    if (!enabledLevels.includes(level)) return;
    selectedLevel = level;
    document.querySelectorAll("[data-choose-level]").forEach(function (choice) {
      choice.setAttribute("aria-pressed", String(Number(choice.dataset.chooseLevel) === selectedLevel));
    });
    updateLevelPickerStatus();
  }

  /* Loads the AI transfer or fetches a published lesson from the validated code in the page URL. */
  async function initializeLesson() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "ai") {
      const transfer = takeAiOverview();
      if (!transfer) {
        showLoadError("This overview is no longer available. Return to Quick AI overview and try again.");
        return;
      }
      displayLesson(transfer);
      return;
    }
    const code = (params.get("code") || "").trim().toUpperCase();
    if (!code) {
      showLoadError(common.validationMessages.emptyCode);
      return;
    }
    if (!codePattern.test(code)) {
      showLoadError(common.validationMessages.unknownCode);
      return;
    }
    setStatus("Opening your teacher-approved lesson.");
    try {
      const publishedLesson = await fetchPublishedLesson(code);
      displayLesson({ lesson: publishedLesson, sampleMode: false, aiMode: false });
    } catch (error) { showLoadError(error.message || "We could not open this lesson just now. Please try again."); }
  }

  document.getElementById("level-choices").addEventListener("click", selectLevel);
  document.getElementById("start-learning-button").addEventListener("click", startSelectedLevel);
  document.getElementById("change-level-button").addEventListener("click", changeLevel);
  document.getElementById("comparison-toggle").addEventListener("click", toggleOriginalLesson);
  initializeLesson();
})();
