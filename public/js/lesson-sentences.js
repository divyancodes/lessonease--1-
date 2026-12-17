/* Renders the existing Sentences experience as a level module without duplicating its reading or scoring rules. */
(function () {
  "use strict";

  const common = window.LessonEaseCommon;
  let lesson = null;
  let sectionIndex = 0;
  let firstAttempts = Object.create(null);
  let selectedAnswers = Object.create(null);
  let checkedAnswers = Object.create(null);
  let finished = false;

  if (!common) return;

  /* Creates a safe text node for lesson content that must never be parsed as HTML. */
  function textNode(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = String(value || "");
    return node;
  }

  /* Finds vocabulary terms mentioned by the visible section so definitions stay locally relevant. */
  function vocabularyForSection(section) {
    const searchable = (section.title + " " + section.text).toLocaleLowerCase();
    return lesson.vocabulary.filter(function (entry) {
      return entry && typeof entry.term === "string" && searchable.includes(entry.term.toLocaleLowerCase());
    });
  }

  /* Renders collapsible definitions, numbered steps, and section copy using safe DOM APIs. */
  function renderSectionContent(section) {
    const textRoot = document.getElementById("section-text");
    textRoot.replaceChildren();
    section.text.split(/\n\s*\n/).filter(Boolean).forEach(function (paragraph) {
      textRoot.appendChild(textNode("p", "", paragraph));
    });

    const stepsPanel = document.getElementById("steps-panel");
    const steps = document.getElementById("section-steps");
    steps.replaceChildren();
    (Array.isArray(section.steps) ? section.steps : []).forEach(function (step) { steps.appendChild(textNode("li", "", step)); });
    stepsPanel.hidden = steps.children.length === 0;

    const vocabularyPanel = document.getElementById("vocabulary-panel");
    const vocabularyRoot = document.getElementById("section-vocabulary");
    vocabularyRoot.replaceChildren();
    const entries = vocabularyForSection(section);
    entries.forEach(function (entry) {
      const disclosure = document.createElement("details");
      disclosure.className = "vocabulary-disclosure";
      disclosure.appendChild(textNode("summary", "", entry.term));
      disclosure.appendChild(textNode("p", "vocabulary-definition", entry.definition));
      vocabularyRoot.appendChild(disclosure);
    });
    if (!entries.length && lesson.vocabulary.length) {
      vocabularyRoot.appendChild(textNode("p", "small-note", "No key words are listed for this section."));
    }
    vocabularyPanel.hidden = lesson.vocabulary.length === 0;
  }

  /* Builds one accessible multiple-choice practice card for a lesson question. */
  function renderQuestion(question, questionNumber) {
    const card = document.createElement("article");
    card.className = "practice-question-card";
    card.dataset.questionId = question.id;
    const headingId = "question-heading-" + question.id;
    const fieldset = document.createElement("fieldset");
    fieldset.className = "practice-question-fieldset";
    fieldset.setAttribute("aria-labelledby", headingId);
    const legend = textNode("legend", "practice-question-prompt", "Question " + questionNumber + ": " + question.question);
    legend.id = headingId;
    fieldset.appendChild(legend);

    question.options.forEach(function (optionText, optionIndex) {
      const label = document.createElement("label");
      label.className = "practice-option";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "answer-" + question.id;
      input.value = String(optionIndex);
      input.dataset.questionId = question.id;
      input.checked = selectedAnswers[question.id] === optionIndex;
      const span = textNode("span", "", optionText);
      const stateLabel = textNode("span", "answer-state-label", "");
      label.append(input, span, stateLabel);
      fieldset.appendChild(label);
    });
    card.appendChild(fieldset);
    if (Object.hasOwn(checkedAnswers, question.id)) {
      updateOptionAnswerStates(card, question, checkedAnswers[question.id]);
    }

    const error = textNode("p", "inline-error question-error", "");
    error.id = "question-error-" + question.id;
    error.setAttribute("role", "alert");
    error.setAttribute("aria-live", "assertive");
    error.setAttribute("aria-atomic", "true");
    error.hidden = true;
    card.appendChild(error);

    const check = document.createElement("button");
    check.type = "button";
    check.className = "button button-quiet check-answer-button";
    check.dataset.checkQuestion = question.id;
    check.textContent = "Check answer";
    card.appendChild(check);

    const feedback = textNode("p", "answer-feedback", "");
    feedback.dataset.feedbackQuestion = question.id;
    feedback.setAttribute("role", "status");
    feedback.setAttribute("aria-live", "polite");
    card.appendChild(feedback);
    if (Object.hasOwn(checkedAnswers, question.id)) updateAnswerFeedback(feedback, question, checkedAnswers[question.id]);
    return card;
  }

  /* Renders the current section, its practice items, and the section navigation state. */
  function renderCurrentSection(shouldFocus) {
    const section = lesson.sections[sectionIndex];
    document.getElementById("section-progress").textContent = "Section " + (sectionIndex + 1) + " of " + lesson.sections.length;
    document.getElementById("section-title").textContent = section.title;
    renderSectionContent(section);

    const questionsRoot = document.getElementById("questions-list");
    questionsRoot.replaceChildren();
    const questions = lesson.questions.filter(function (question) { return question.sectionId === section.id; });
    questions.forEach(function (question, index) { questionsRoot.appendChild(renderQuestion(question, index + 1)); });
    if (questions.length === 0) questionsRoot.appendChild(textNode("p", "small-note", "There are no practice questions for this section."));
    document.getElementById("section-view").hidden = false;
    document.getElementById("practice-view").hidden = false;
    document.getElementById("results-view").hidden = true;
    const previous = document.getElementById("previous-section");
    previous.disabled = sectionIndex === 0;
    const next = document.getElementById("next-section");
    next.textContent = sectionIndex === lesson.sections.length - 1 ? "See your results" : "Next section";
    document.getElementById("practice-error").hidden = true;
    if (shouldFocus) document.getElementById("section-title").focus();
  }

  /* Counts a question's selected answer once so later retries cannot change the first-try score. */
  function recordFirstAttempt(question, selectedIndex) {
    if (!Object.hasOwn(firstAttempts, question.id)) {
      firstAttempts[question.id] = { sectionId: question.sectionId, correct: selectedIndex === question.correctIndex };
    }
  }

  /* Maps a checked radio option to a clear semantic state without relying on its colour. */
  function getOptionAnswerState(optionIndex, selectedIndex, correctIndex) {
    if (!Number.isInteger(selectedIndex)) return "neutral";
    if (optionIndex === correctIndex) return "correct";
    return optionIndex === selectedIndex ? "incorrect" : "neutral";
  }

  /* Applies visible labels and state classes to answer options after a check or recorded attempt. */
  function updateOptionAnswerStates(card, question, selectedIndex) {
    card.querySelectorAll('input[name="answer-' + CSS.escape(question.id) + '"]').forEach(function (input) {
      const label = input.closest("label");
      const state = getOptionAnswerState(Number(input.value), selectedIndex, question.correctIndex);
      label.classList.toggle("is-correct-answer", state === "correct");
      label.classList.toggle("is-incorrect-answer", state === "incorrect");
      const stateLabel = label.querySelector(".answer-state-label");
      stateLabel.textContent = state === "correct" ? "Correct answer" : (state === "incorrect" ? "Your answer — incorrect" : "");
    });
  }

  /* Announces the checked choice, explains any error, and notes that only the first check affects scoring. */
  function updateAnswerFeedback(feedback, question, selectedIndex) {
    const isCorrect = selectedIndex === question.correctIndex;
    feedback.classList.toggle("answer-correct", isCorrect);
    feedback.classList.toggle("answer-retry", !isCorrect);
    feedback.textContent = isCorrect
      ? "That's right. " + question.explanation
      : "Not quite. Your answer, “" + question.options[selectedIndex] + "”, is incorrect. " + question.explanation + " Correct answer: “" + question.options[question.correctIndex] + "”.";
    if (Object.hasOwn(firstAttempts, question.id)) feedback.textContent += " Your first checked answer is the one used for your score.";
  }

  /* Checks the selected option, gives gentle explanation, and preserves its first attempt for scoring. */
  function checkAnswer(button) {
    const questionId = button.dataset.checkQuestion;
    const question = lesson.questions.find(function (item) { return item.id === questionId; });
    const card = button.closest(".practice-question-card");
    const selected = card.querySelector('input[name="answer-' + CSS.escape(questionId) + '"]:checked');
    const error = card.querySelector(".question-error");
    if (!selected) {
      common.showValidationError(card.querySelector('input[type="radio"]'), error, common.validationMessages.emptyAnswer);
      return;
    }
    const selectedIndex = Number(selected.value);
    selectedAnswers[question.id] = selectedIndex;
    recordFirstAttempt(question, selectedIndex);
    checkedAnswers[question.id] = selectedIndex;
    common.clearValidationError(card.querySelector('input[type="radio"]'), error);
    const feedback = card.querySelector("[data-feedback-question]");
    updateOptionAnswerStates(card, question, selectedIndex);
    updateAnswerFeedback(feedback, question, selectedIndex);
  }

  /* Ensures every question in this section has an answer before advancing and records unanswered checks once. */
  function moveToNextSection() {
    const section = lesson.sections[sectionIndex];
    const questions = lesson.questions.filter(function (question) { return question.sectionId === section.id; });
    for (const question of questions) {
      const card = document.querySelector('[data-question-id="' + CSS.escape(question.id) + '"]');
      const selected = card.querySelector('input[name="answer-' + CSS.escape(question.id) + '"]:checked');
      if (!selected) {
        common.showValidationError(card.querySelector('input[type="radio"]'), card.querySelector(".question-error"), common.validationMessages.unansweredNext);
        return;
      }
      const selectedIndex = Number(selected.value);
      selectedAnswers[question.id] = selectedIndex;
      checkedAnswers[question.id] = selectedIndex;
      recordFirstAttempt(question, selectedIndex);
    }
    if (sectionIndex < lesson.sections.length - 1) {
      sectionIndex += 1;
      renderCurrentSection(true);
    } else {
      showResults();
    }
  }

  /* Displays the existing first-try score and review shortcuts for sections with missed answers. */
  function showResults() {
    finished = true;
    document.getElementById("section-view").hidden = true;
    document.getElementById("practice-view").hidden = true;
    document.getElementById("results-view").hidden = false;
    const allQuestions = lesson.questions;
    const firstTryCorrect = allQuestions.reduce(function (total, question) {
      return total + (firstAttempts[question.id] && firstAttempts[question.id].correct ? 1 : 0);
    }, 0);
    document.getElementById("score-summary").textContent = "You answered " + firstTryCorrect + " of " + allQuestions.length + " questions on the first try.";

    const missedSections = new Set();
    allQuestions.forEach(function (question) {
      const attempt = firstAttempts[question.id];
      if (attempt && !attempt.correct) missedSections.add(question.sectionId);
    });
    const missed = lesson.sections.filter(function (section) { return missedSections.has(section.id); });
    const revisit = document.getElementById("revisit-panel");
    const list = document.getElementById("revisit-list");
    list.replaceChildren();
    missed.forEach(function (section) {
      const row = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button-quiet revisit-button";
      button.dataset.reviewSection = section.id;
      button.textContent = "Review Section " + (lesson.sections.indexOf(section) + 1) + ": " + section.title;
      row.appendChild(button);
      list.appendChild(row);
    });
    revisit.hidden = missed.length === 0;
    document.getElementById("all-correct-message").hidden = missed.length > 0;
    document.getElementById("results-heading").focus();
  }

  /* Returns from the results screen to the selected section while preserving first-attempt scoring. */
  function revisitSection(event) {
    const button = event.target.closest("[data-review-section]");
    if (!button) return;
    const nextIndex = lesson.sections.findIndex(function (section) { return section.id === button.dataset.reviewSection; });
    if (nextIndex < 0) return;
    sectionIndex = nextIndex;
    finished = false;
    renderCurrentSection(true);
  }

  /* Resets section navigation and first-attempt score for a fresh run through this lesson. */
  function startAgain() {
    firstAttempts = Object.create(null);
    selectedAnswers = Object.create(null);
    checkedAnswers = Object.create(null);
    sectionIndex = 0;
    finished = false;
    renderCurrentSection(true);
  }

  /* Reads the current section aloud only after a deliberate click, keeping the existing speed control. */
  function listenToSection() {
    const status = document.getElementById("speech-status");
    if (!window.LessonEaseAccess || typeof window.LessonEaseAccess.speakText !== "function" || !("speechSynthesis" in window) || typeof window.SpeechSynthesisUtterance !== "function") {
      status.textContent = "Read-aloud is not available in this browser. You can read the section on screen.";
      return;
    }
    const section = lesson.sections[sectionIndex];
    const words = vocabularyForSection(section).map(function (item) { return item.term + ". " + item.definition; }).join(". ");
    const steps = Array.isArray(section.steps) ? section.steps.join(". ") : "";
    window.LessonEaseAccess.speakText(section.title + ". " + section.text + ". " + steps + ". " + words);
    status.textContent = "Reading this section aloud.";
  }

  /* Keeps selected radio answers in page memory and removes resolved question errors. */
  function rememberSelectedAnswer(event) {
    const input = event.target;
    if (!input.matches("input[type=radio][data-question-id]")) return;
    selectedAnswers[input.dataset.questionId] = Number(input.value);
    delete checkedAnswers[input.dataset.questionId];
    const card = input.closest(".practice-question-card");
    const question = lesson.questions.find(function (item) { return item.id === input.dataset.questionId; });
    if (question) updateOptionAnswerStates(card, question, null);
    const feedback = card.querySelector("[data-feedback-question]");
    feedback.classList.remove("answer-correct", "answer-retry");
    feedback.textContent = "";
    common.clearValidationError(card.querySelector('input[type="radio"]'), card.querySelector(".question-error"));
  }

  /* Starts a validated lesson in Sentences mode and preserves progress if the student returns to it. */
  function start(nextLesson) {
    if (!nextLesson || !Array.isArray(nextLesson.sections) || !nextLesson.sections.length) return;
    if (lesson !== nextLesson) {
      lesson = nextLesson;
      sectionIndex = 0;
      firstAttempts = Object.create(null);
      selectedAnswers = Object.create(null);
      checkedAnswers = Object.create(null);
      finished = false;
    }
    if (window.LessonEaseAccess && typeof window.LessonEaseAccess.setPageSpeechDefault === "function") {
      window.LessonEaseAccess.setPageSpeechDefault(null);
    }
    if (finished) showResults();
    else renderCurrentSection(false);
  }

  /* Stops current read-aloud when the learner changes how they are learning. */
  function stopSpeech() {
    if (window.LessonEaseAccess) window.LessonEaseAccess.stopSpeech();
  }

  document.getElementById("questions-list").addEventListener("click", function (event) {
    const button = event.target.closest("[data-check-question]");
    if (button) checkAnswer(button);
  });
  document.getElementById("questions-list").addEventListener("change", rememberSelectedAnswer);
  document.getElementById("next-section").addEventListener("click", moveToNextSection);
  document.getElementById("previous-section").addEventListener("click", function () {
    if (lesson && sectionIndex > 0) {
      sectionIndex -= 1;
      finished = false;
      renderCurrentSection(true);
    }
  });
  document.getElementById("listen-section").addEventListener("click", listenToSection);
  document.getElementById("start-again").addEventListener("click", startAgain);
  document.getElementById("revisit-list").addEventListener("click", revisitSection);

  window.LessonEaseSentences = Object.freeze({ start: start, stopSpeech: stopSpeech, getOptionAnswerState: getOptionAnswerState });
})();
