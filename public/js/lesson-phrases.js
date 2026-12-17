/* Renders the Phrases learning view separately so the page controller and existing level modules stay small. */
(function () {
  "use strict";

  let lesson = null;
  let stage = "cards";
  let phraseIndex = 0;
  let questionIndex = 0;
  let revisitMode = false;
  let meaningVisible = Object.create(null);
  let selectedAnswers = Object.create(null);
  let firstAttempts = Object.create(null);

  /* Orders phrase questions by their linked cards so each activity follows the lesson's phrase order. */
  function getOrderedQuestions(level) {
    if (!level || !Array.isArray(level.phrases) || !Array.isArray(level.questions)) return [];
    return level.phrases.reduce(function (ordered, phrase) {
      return ordered.concat(level.questions.filter(function (question) { return question.phraseId === phrase.id; }));
    }, []);
  }

  /* Summarizes first answers and returns the phrase cards linked to missed or unanswered questions. */
  function summarizeFirstAttempts(phrases, questions, attempts) {
    const safePhrases = Array.isArray(phrases) ? phrases : [];
    const safeQuestions = Array.isArray(questions) ? questions : [];
    const safeAttempts = attempts || Object.create(null);
    const correct = safeQuestions.reduce(function (total, question) {
      return total + (safeAttempts[question.id] && safeAttempts[question.id].correct ? 1 : 0);
    }, 0);
    const revisitIds = new Set(safeQuestions.filter(function (question) {
      return !safeAttempts[question.id] || safeAttempts[question.id].correct !== true;
    }).map(function (question) { return question.phraseId; }));
    return {
      correct: correct,
      total: safeQuestions.length,
      revisit: safePhrases.filter(function (phrase) { return revisitIds.has(phrase.id); })
    };
  }

  /* Maps an answered multiple-choice option to a textual answer state for accessible rendering. */
  function getOptionAnswerState(optionIndex, selectedIndex, correctIndex) {
    if (!Number.isInteger(selectedIndex)) return "neutral";
    if (optionIndex === correctIndex) return "correct";
    return optionIndex === selectedIndex ? "incorrect" : "neutral";
  }

  /* Creates a text node for lesson content without parsing it as markup. */
  function textNode(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = String(value || "");
    return node;
  }

  /* Reuses the Words picture builder so uploaded images and emoji share the same safe alt-text behavior. */
  function createPicture(phrase) {
    if (window.LessonEaseWords && typeof window.LessonEaseWords.createPicture === "function") {
      return window.LessonEaseWords.createPicture(phrase, "phrase-picture");
    }
    const figure = document.createElement("figure");
    figure.className = "phrase-picture";
    const imageData = typeof phrase.imageData === "string" && /^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(phrase.imageData);
    if (imageData) {
      const image = document.createElement("img");
      image.src = phrase.imageData;
      image.alt = phrase.pictureDescription;
      figure.appendChild(image);
    } else {
      const emoji = textNode("span", "word-emoji", phrase.emoji);
      emoji.setAttribute("role", "img");
      emoji.setAttribute("aria-label", phrase.pictureDescription);
      figure.appendChild(emoji);
    }
    return figure;
  }

  /* Creates a focusable heading for the current Phrases screen. */
  function setScreenHeading(root, title) {
    const heading = textNode("h2", "phrases-screen-heading", title);
    heading.id = "phrases-mode-heading";
    heading.tabIndex = -1;
    root.appendChild(heading);
    return heading;
  }

  /* Replaces the current screen and restores keyboard focus to its new heading. */
  function replaceScreen(root, screen) {
    const shouldRestoreFocus = root.contains(document.activeElement);
    root.replaceChildren(screen);
    const heading = root.querySelector("#phrases-mode-heading");
    if (shouldRestoreFocus && heading) heading.focus();
  }

  /* Adds the selected keyword as a bold, underlined control while keeping all phrase text safe. */
  function appendHighlightedPhrase(parent, phrase) {
    const text = String(phrase.text || "");
    const key = String(phrase.keyWord || "");
    const start = text.toLocaleLowerCase().indexOf(key.toLocaleLowerCase());
    if (start < 0 || !key) {
      parent.appendChild(document.createTextNode(text));
      return;
    }
    parent.appendChild(document.createTextNode(text.slice(0, start)));
    const keywordButton = document.createElement("button");
    keywordButton.type = "button";
    keywordButton.className = "phrase-keyword-button";
    keywordButton.dataset.togglePhraseMeaning = phrase.id;
    keywordButton.setAttribute("aria-expanded", String(Boolean(meaningVisible[phrase.id])));
    keywordButton.setAttribute("aria-controls", "phrase-meaning-" + phrase.id);
    keywordButton.setAttribute("aria-label", (meaningVisible[phrase.id] ? "Hide" : "Show") + " meaning for " + key);
    const bold = document.createElement("strong");
    const underline = document.createElement("u");
    underline.textContent = text.slice(start, start + key.length);
    bold.appendChild(underline);
    keywordButton.appendChild(bold);
    parent.appendChild(keywordButton);
    parent.appendChild(document.createTextNode(text.slice(start + key.length)));

    const meaning = textNode("span", "phrase-keyword-meaning", phrase.meaning);
    meaning.id = "phrase-meaning-" + phrase.id;
    meaning.hidden = !meaningVisible[phrase.id];
    meaning.setAttribute("role", "status");
    meaning.setAttribute("aria-live", "polite");
    parent.appendChild(document.createTextNode(" "));
    parent.appendChild(meaning);
  }

  /* Builds one picture-and-phrase card with a private key-word meaning and deliberate read-aloud. */
  function renderCard(root) {
    const level = lesson.levels[2];
    const phrase = level.phrases[phraseIndex];
    const screen = document.createElement("section");
    screen.className = "phrases-card-screen";
    screen.setAttribute("aria-labelledby", "phrases-mode-heading");
    setScreenHeading(screen, "Phrases");
    screen.appendChild(textNode("p", "phrases-progress", "Phrase " + (phraseIndex + 1) + " of " + level.phrases.length));

    const card = document.createElement("article");
    card.className = "phrase-learning-card";
    card.appendChild(createPicture(phrase));
    const phraseText = document.createElement("p");
    phraseText.className = "phrase-card-text";
    appendHighlightedPhrase(phraseText, phrase);
    card.appendChild(phraseText);

    const listen = document.createElement("button");
    listen.type = "button";
    listen.className = "button button-primary phrase-listen-button";
    listen.dataset.phraseListen = phrase.id;
    listen.textContent = "Listen to this phrase";
    card.appendChild(listen);
    const speechStatus = textNode("p", "form-status phrase-speech-status", "");
    speechStatus.setAttribute("role", "status");
    speechStatus.setAttribute("aria-live", "polite");
    card.appendChild(speechStatus);
    screen.appendChild(card);

    const navigation = document.createElement("div");
    navigation.className = "phrases-navigation";
    const previous = document.createElement("button");
    previous.type = "button";
    previous.className = "button button-quiet";
    previous.dataset.phrasePrevious = "true";
    previous.textContent = "Previous";
    previous.disabled = phraseIndex === 0;
    const next = document.createElement("button");
    next.type = "button";
    next.className = "button button-primary";
    next.dataset.phraseNext = "true";
    next.textContent = revisitMode ? "Next" : (phraseIndex === level.phrases.length - 1 ? "Start activities" : "Next");
    navigation.append(previous, next);
    screen.appendChild(navigation);

    if (revisitMode) {
      const returnButton = document.createElement("button");
      returnButton.type = "button";
      returnButton.className = "button button-quiet phrase-return-button";
      returnButton.dataset.phraseReturnResults = "true";
      returnButton.textContent = "Back to your results";
      screen.appendChild(returnButton);
    }
    replaceScreen(root, screen);
  }

  /* Shows one phrase-linked multiple-choice activity with validation, first-try feedback, and keyboard radio choices. */
  function renderQuestion(root) {
    const level = lesson.levels[2];
    const questions = getOrderedQuestions(level);
    const question = questions[questionIndex];
    const screen = document.createElement("section");
    screen.className = "phrases-question-screen";
    screen.setAttribute("aria-labelledby", "phrases-mode-heading");
    setScreenHeading(screen, "Phrases activity");
    screen.appendChild(textNode("p", "phrases-progress", "Question " + (questionIndex + 1) + " of " + questions.length));

    const relatedPhrase = level.phrases.find(function (phrase) { return phrase.id === question.phraseId; });
    if (relatedPhrase) {
      const context = document.createElement("article");
      context.className = "phrase-question-context";
      context.appendChild(createPicture(relatedPhrase));
      const contextText = document.createElement("p");
      contextText.className = "phrase-card-text";
      appendHighlightedPhrase(contextText, relatedPhrase);
      context.appendChild(contextText);
      screen.appendChild(context);
    }

    const form = document.createElement("div");
    form.className = "phrase-question-card";
    const fieldset = document.createElement("fieldset");
    fieldset.className = "phrase-question-fieldset";
    const legend = textNode("legend", "phrase-question-prompt", question.question);
    fieldset.appendChild(legend);
    question.options.forEach(function (optionText, optionIndex) {
      const label = document.createElement("label");
      label.className = "phrase-answer-option";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "phrase-answer-" + question.id;
      input.value = String(optionIndex);
      input.dataset.phraseAnswer = question.id;
      input.checked = selectedAnswers[question.id] === optionIndex;
      input.disabled = Object.hasOwn(firstAttempts, question.id);
      const attempt = firstAttempts[question.id];
      const state = attempt ? getOptionAnswerState(optionIndex, attempt.selectedIndex, question.correctIndex) : "neutral";
      label.classList.toggle("is-correct-answer", state === "correct");
      label.classList.toggle("is-incorrect-answer", state === "incorrect");
      const labelText = textNode("span", "", optionText);
      const stateLabel = textNode("span", "answer-state-label", state === "correct" ? "Correct answer" : (state === "incorrect" ? "Your answer — incorrect" : ""));
      label.append(input, labelText, stateLabel);
      fieldset.appendChild(label);
    });
    form.appendChild(fieldset);

    const error = textNode("p", "inline-error phrase-question-error", "");
    error.id = "phrase-question-error-" + question.id;
    error.setAttribute("role", "alert");
    error.setAttribute("aria-live", "assertive");
    error.setAttribute("aria-atomic", "true");
    error.hidden = true;
    form.appendChild(error);

    const feedback = textNode("p", "phrase-answer-feedback", "");
    feedback.setAttribute("role", "status");
    feedback.setAttribute("aria-live", "polite");
    feedback.setAttribute("aria-atomic", "true");
    feedback.tabIndex = -1;
    if (Object.hasOwn(firstAttempts, question.id)) {
      const attempt = firstAttempts[question.id];
      feedback.classList.toggle("answer-correct", attempt.correct);
      feedback.classList.toggle("answer-retry", !attempt.correct);
      if (attempt.correct) feedback.textContent = "Nice choice! " + question.explanation;
      else feedback.textContent = "Not quite. Your selected answer is incorrect. The correct answer is “" + question.options[question.correctIndex] + "”. " + question.explanation;
      form.appendChild(feedback);
    }
    screen.appendChild(form);

    const navigation = document.createElement("div");
    navigation.className = "phrases-navigation";
    const previous = document.createElement("button");
    previous.type = "button";
    previous.className = "button button-quiet";
    previous.dataset.questionPrevious = "true";
    previous.textContent = "Previous question";
    previous.disabled = questionIndex === 0;
    const next = document.createElement("button");
    next.type = "button";
    next.className = "button button-primary";
    next.dataset.questionNext = "true";
    next.textContent = Object.hasOwn(firstAttempts, question.id)
      ? (questionIndex === questions.length - 1 ? "See your results" : "Next question")
      : "Next";
    navigation.append(previous, next);
    screen.appendChild(navigation);
    replaceScreen(root, screen);
  }

  /* Displays a first-try summary and direct links to phrase cards connected to missed answers. */
  function renderResults(root) {
    const level = lesson.levels[2];
    const questions = getOrderedQuestions(level);
    const result = summarizeFirstAttempts(level.phrases, questions, firstAttempts);
    const screen = document.createElement("section");
    screen.className = "phrases-results-screen results-panel";
    screen.setAttribute("aria-labelledby", "phrases-mode-heading");
    setScreenHeading(screen, "Your Phrases result");
    screen.appendChild(textNode("p", "score-summary", "You answered " + result.correct + " of " + result.total + " questions on the first try."));

    if (result.revisit.length) {
      const revisit = document.createElement("section");
      revisit.setAttribute("aria-labelledby", "phrases-revisit-heading");
      const heading = textNode("h3", "", "Phrases to look at again");
      heading.id = "phrases-revisit-heading";
      revisit.appendChild(heading);
      const list = document.createElement("ul");
      list.className = "phrases-revisit-list";
      result.revisit.forEach(function (phrase) {
        const row = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button button-quiet revisit-button";
        button.dataset.revisitPhrase = phrase.id;
        button.textContent = "Look at “" + phrase.text + "”";
        row.appendChild(button);
        list.appendChild(row);
      });
      revisit.appendChild(list);
      screen.appendChild(revisit);
    } else {
      screen.appendChild(textNode("p", "all-correct-message", "Great work. You answered every question on the first try."));
    }

    const restart = document.createElement("button");
    restart.type = "button";
    restart.className = "button button-primary";
    restart.dataset.phrasesRestart = "true";
    restart.textContent = "Start again";
    screen.appendChild(restart);
    replaceScreen(root, screen);
  }

  /* Re-renders whichever Phrases stage the learner is on without discarding answers or progress. */
  function render() {
    const root = document.getElementById("phrases-mode");
    if (!root || !lesson || !lesson.levels || !lesson.levels[2]) return;
    if (stage === "cards") renderCard(root);
    else if (stage === "questions") renderQuestion(root);
    else renderResults(root);
  }

  /* Starts a new Phrases lesson or restores the learner's in-memory progress when switching levels. */
  function start(nextLesson) {
    if (!nextLesson || !nextLesson.levels || !nextLesson.levels[2] || !Array.isArray(nextLesson.levels[2].phrases) || !Array.isArray(nextLesson.levels[2].questions)) return;
    if (lesson !== nextLesson) {
      lesson = nextLesson;
      stage = "cards";
      phraseIndex = 0;
      questionIndex = 0;
      revisitMode = false;
      meaningVisible = Object.create(null);
      selectedAnswers = Object.create(null);
      firstAttempts = Object.create(null);
    }
    if (window.LessonEaseAccess && typeof window.LessonEaseAccess.setPageSpeechDefault === "function") {
      window.LessonEaseAccess.setPageSpeechDefault("slow");
    }
    render();
  }

  /* Speaks the current phrase only after the learner presses Listen, using their saved speed preference. */
  function listenToPhrase(phraseId) {
    const phrase = lesson.levels[2].phrases.find(function (item) { return item.id === phraseId; });
    if (!phrase) return;
    if (window.LessonEaseAccess && typeof window.LessonEaseAccess.speakText === "function") {
      window.LessonEaseAccess.speakText(phrase.text, "slow");
      const status = document.querySelector("#phrases-mode .phrase-speech-status");
      if (status) status.textContent = "Reading this phrase aloud.";
    }
  }

  /* Opens or closes one word meaning without moving the card or changing activity results. */
  function toggleMeaning(phraseId) {
    meaningVisible[phraseId] = !meaningVisible[phraseId];
    render();
    const button = document.querySelector('[data-toggle-phrase-meaning="' + CSS.escape(phraseId) + '"]');
    if (button) button.focus();
  }

  /* Moves between phrase cards and opens the activities after the last card. */
  function moveCard(direction) {
    const phrases = lesson.levels[2].phrases;
    const nextIndex = Math.min(phrases.length - 1, Math.max(0, phraseIndex + direction));
    if (nextIndex === phraseIndex && direction < 0) return;
    if (nextIndex === phraseIndex && direction > 0 && phraseIndex === phrases.length - 1) {
      if (revisitMode) stage = "results";
      else {
        stage = "questions";
        questionIndex = 0;
      }
    } else phraseIndex = nextIndex;
    render();
  }

  /* Checks that a choice exists before recording the first answer and showing gentle feedback. */
  function advanceQuestion() {
    const level = lesson.levels[2];
    const questions = getOrderedQuestions(level);
    const question = questions[questionIndex];
    if (!Object.hasOwn(firstAttempts, question.id)) {
      const radios = Array.from(document.querySelectorAll('#phrases-mode input[data-phrase-answer]'))
        .filter(function (radio) { return radio.dataset.phraseAnswer === question.id; });
      const selected = radios.find(function (radio) { return radio.checked; });
      const error = document.getElementById("phrase-question-error-" + question.id);
      if (!selected) {
        if (window.LessonEaseCommon) window.LessonEaseCommon.showValidationError(radios[0], error, window.LessonEaseCommon.validationMessages.unansweredNext);
        else {
          error.textContent = "Please choose an answer before moving on.";
          error.hidden = false;
          if (radios[0]) radios[0].focus();
        }
        return;
      }
      const selectedIndex = Number(selected.value);
      selectedAnswers[question.id] = selectedIndex;
      firstAttempts[question.id] = { correct: selectedIndex === question.correctIndex, selectedIndex: selectedIndex };
      render();
      const feedback = document.querySelector("#phrases-mode .phrase-answer-feedback");
      if (feedback) feedback.focus();
      return;
    }
    if (questionIndex < questions.length - 1) {
      questionIndex += 1;
      render();
    } else {
      stage = "results";
      render();
    }
  }

  /* Returns to a linked phrase card while preserving all activity answers and first-try scoring. */
  function revisitPhrase(phraseId) {
    const index = lesson.levels[2].phrases.findIndex(function (phrase) { return phrase.id === phraseId; });
    if (index < 0) return;
    phraseIndex = index;
    meaningVisible[phraseId] = false;
    revisitMode = true;
    stage = "cards";
    render();
  }

  /* Resets Phrases progress only when the learner deliberately chooses Start again. */
  function restart() {
    stage = "cards";
    phraseIndex = 0;
    questionIndex = 0;
    revisitMode = false;
    meaningVisible = Object.create(null);
    selectedAnswers = Object.create(null);
    firstAttempts = Object.create(null);
    render();
  }

  /* Stops read-aloud when the learner switches away from Phrases. */
  function stopSpeech() {
    if (window.LessonEaseAccess) window.LessonEaseAccess.stopSpeech();
  }

  /* Clears the unanswered message when a keyboard or pointer selection is made. */
  function rememberChoice(event) {
    const input = event.target;
    if (!input.matches("input[data-phrase-answer]")) return;
    selectedAnswers[input.dataset.phraseAnswer] = Number(input.value);
    const error = document.getElementById("phrase-question-error-" + input.dataset.phraseAnswer);
    const radios = Array.from(document.querySelectorAll('#phrases-mode input[data-phrase-answer]'))
      .filter(function (radio) { return radio.dataset.phraseAnswer === input.dataset.phraseAnswer; });
    if (window.LessonEaseCommon) radios.forEach(function (radio) { window.LessonEaseCommon.clearValidationError(radio, error); });
  }

  /* Routes button actions for cards, questions, result review, and restart using safe event delegation. */
  function handleClick(event) {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.togglePhraseMeaning) toggleMeaning(button.dataset.togglePhraseMeaning);
    else if (button.dataset.phraseListen) listenToPhrase(button.dataset.phraseListen);
    else if (button.dataset.phrasePrevious) moveCard(-1);
    else if (button.dataset.phraseNext) moveCard(1);
    else if (button.dataset.questionPrevious && questionIndex > 0) {
      questionIndex -= 1;
      render();
    } else if (button.dataset.questionNext) advanceQuestion();
    else if (button.dataset.phraseReturnResults) {
      stage = "results";
      revisitMode = false;
      render();
    } else if (button.dataset.revisitPhrase) revisitPhrase(button.dataset.revisitPhrase);
    else if (button.dataset.phrasesRestart) restart();
  }

  /* Binds one click/change handler to the stable Phrases container for all of its screens. */
  function bindEvents() {
    const root = document.getElementById("phrases-mode");
    if (!root || root.dataset.eventsBound === "true") return;
    root.addEventListener("click", handleClick);
    root.addEventListener("change", rememberChoice);
    root.dataset.eventsBound = "true";
  }

  if (typeof document !== "undefined") bindEvents();
  window.LessonEasePhrases = Object.freeze({
    start: start,
    stopSpeech: stopSpeech,
    getOrderedQuestions: getOrderedQuestions,
    summarizeFirstAttempts: summarizeFirstAttempts,
    getOptionAnswerState: getOptionAnswerState,
    rememberChoice: rememberChoice
  });
})();
