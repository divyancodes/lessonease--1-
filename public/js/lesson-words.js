/* Implements the Words experience independently so the page controller stays small and Sentences remains separate. */
(function () {
  "use strict";

  let lesson = null;
  let stage = "cards";
  let wordIndex = 0;
  let matchIndex = 0;
  let revisitMode = false;
  let meaningVisible = Object.create(null);
  let firstAttempts = Object.create(null);
  let currentChoices = [];
  let currentAnswer = null;

  /* Makes a shuffled target-plus-distractors set without changing the source lesson data. */
  function createMatchingChoices(level, wordId, randomValue) {
    if (!level || !Array.isArray(level.words) || !Array.isArray(level.matching)) return [];
    const target = level.words.find(function (item) { return item.id === wordId; });
    const row = level.matching.find(function (item) { return item.wordId === wordId; });
    if (!target || !row || !Array.isArray(row.distractorWordIds)) return [];
    const distractors = row.distractorWordIds.map(function (id) {
      return level.words.find(function (item) { return item.id === id; });
    });
    if (distractors.some(function (item) { return !item; }) || distractors.length < 1 || distractors.length > 2) return [];
    const choices = [target].concat(distractors);
    const random = typeof randomValue === "function" ? randomValue : Math.random;
    for (let index = choices.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(random() * (index + 1));
      const item = choices[index];
      choices[index] = choices[swapIndex];
      choices[swapIndex] = item;
    }
    return choices;
  }

  /* Summarizes first answers only and returns the words that need another look. */
  function summarizeFirstAttempts(words, attempts) {
    const safeWords = Array.isArray(words) ? words : [];
    const safeAttempts = attempts || Object.create(null);
    const revisit = safeWords.filter(function (word) { return safeAttempts[word.id] !== true; });
    return { correct: safeWords.length - revisit.length, total: safeWords.length, revisit: revisit };
  }

  /* Maps each matching picture to a visible and accessible state after the learner chooses one. */
  function getPictureChoiceState(choiceId, targetId, selectedChoiceId) {
    if (!selectedChoiceId) return "neutral";
    if (choiceId === targetId) return "correct";
    return choiceId === selectedChoiceId ? "incorrect" : "neutral";
  }

  /* Turns plain lesson content into a safe text node with an optional CSS class. */
  function textNode(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = String(value || "");
    return node;
  }

  /* Uses only uploaded image data with a supported image media type. */
  function safeImageData(value) {
    return typeof value === "string" && /^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(value);
  }

  /* Builds a picture that always exposes the teacher's screen-reader description. */
  function createPicture(item, className) {
    const figure = document.createElement("figure");
    figure.className = className || "word-picture";
    if (safeImageData(item.imageData)) {
      const image = document.createElement("img");
      image.src = item.imageData;
      image.alt = item.pictureDescription;
      figure.appendChild(image);
    } else {
      const symbol = document.createElement("span");
      symbol.className = "word-emoji";
      symbol.setAttribute("role", "img");
      symbol.setAttribute("aria-label", item.pictureDescription);
      symbol.textContent = item.emoji;
      figure.appendChild(symbol);
    }
    return figure;
  }

  /* Creates a screen-reader-named heading for the current Words screen. */
  function setScreenHeading(root, title) {
    const heading = textNode("h2", "words-screen-heading", title);
    heading.tabIndex = -1;
    root.appendChild(heading);
    return heading;
  }

  /* Replaces one Words screen and returns focus to its heading when the previous control was removed. */
  function replaceWordsScreen(root, screen) {
    const shouldRestoreFocus = root.contains(document.activeElement);
    root.replaceChildren(screen);
    const heading = root.querySelector("#words-mode-heading");
    if (shouldRestoreFocus && heading) heading.focus();
  }

  /* Builds one Words picture card and deliberately hides its meaning until requested. */
  function renderCard(root) {
    const level = lesson.levels[1];
    const word = level.words[wordIndex];
    const section = document.createElement("section");
    section.className = "words-card-screen";
    section.setAttribute("aria-labelledby", "words-mode-heading");
    const heading = setScreenHeading(section, "Words");
    heading.id = "words-mode-heading";
    section.appendChild(textNode("p", "words-progress", "Word " + (wordIndex + 1) + " of " + level.words.length));

    const card = document.createElement("article");
    card.className = "word-learning-card";
    card.appendChild(createPicture(word, "word-picture"));
    card.appendChild(textNode("h3", "word-card-title", word.word));
    const listen = document.createElement("button");
    listen.type = "button";
    listen.className = "button button-primary word-listen-button";
    listen.dataset.wordListen = word.id;
    listen.textContent = "Listen to “" + word.word + "”";
    card.appendChild(listen);

    const meaningButton = document.createElement("button");
    meaningButton.type = "button";
    meaningButton.className = "button button-quiet word-meaning-button";
    meaningButton.dataset.showMeaning = word.id;
    meaningButton.setAttribute("aria-expanded", String(Boolean(meaningVisible[word.id])));
    meaningButton.setAttribute("aria-controls", "word-meaning-" + word.id);
    meaningButton.textContent = meaningVisible[word.id] ? "Hide meaning" : "Show meaning";
    if (meaningVisible[word.id]) meaningButton.setAttribute("aria-describedby", "word-meaning-" + word.id);
    card.appendChild(meaningButton);
    if (meaningVisible[word.id]) {
      const meaning = textNode("p", "word-meaning", word.meaning);
      meaning.id = "word-meaning-" + word.id;
      meaning.setAttribute("role", "status");
      meaning.setAttribute("aria-live", "polite");
      card.appendChild(meaning);
      if (word.teacherNote) {
        const note = document.createElement("p");
        note.className = "word-teacher-note";
        note.appendChild(textNode("strong", "", "Teacher note: "));
        note.appendChild(document.createTextNode(word.teacherNote));
        card.appendChild(note);
      }
    }
    section.appendChild(card);

    const navigation = document.createElement("div");
    navigation.className = "words-navigation";
    const previous = document.createElement("button");
    previous.type = "button";
    previous.className = "button button-quiet";
    previous.dataset.wordPrevious = "true";
    previous.textContent = "Previous";
    previous.disabled = wordIndex === 0;
    const next = document.createElement("button");
    next.type = "button";
    next.className = "button button-primary";
    next.dataset.wordNext = "true";
    next.textContent = revisitMode ? "Next" : (wordIndex === level.words.length - 1 ? "Start matching" : "Next");
    next.disabled = revisitMode && wordIndex === level.words.length - 1;
    navigation.append(previous, next);
    section.appendChild(navigation);

    if (revisitMode) {
      const returnButton = document.createElement("button");
      returnButton.type = "button";
      returnButton.className = "button button-quiet words-return-button";
      returnButton.dataset.returnResults = "true";
      returnButton.textContent = "Back to your results";
      section.appendChild(returnButton);
    }
    replaceWordsScreen(root, section);
  }

  /* Renders a single word and two or three picture buttons for the matching activity. */
  function renderMatching(root) {
    const level = lesson.levels[1];
    const word = level.words[matchIndex];
    const section = document.createElement("section");
    section.className = "words-matching-screen";
    section.setAttribute("aria-labelledby", "words-mode-heading");
    const heading = setScreenHeading(section, "Match the word to a picture");
    heading.id = "words-mode-heading";
    section.appendChild(textNode("p", "words-progress", "Match " + (matchIndex + 1) + " of " + level.words.length));
    section.appendChild(textNode("p", "matching-prompt", "Choose the picture for this word:"));
    section.appendChild(textNode("p", "matching-target-word", word.word));

    const choices = document.createElement("div");
    choices.className = "word-picture-choices";
    choices.setAttribute("role", "group");
    choices.setAttribute("aria-label", "Pictures for " + word.word);
    currentChoices.forEach(function (choice) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "picture-choice-button";
      button.dataset.pictureChoice = choice.id;
      const state = getPictureChoiceState(choice.id, word.id, currentAnswer && currentAnswer.choiceId);
      const stateText = state === "correct" ? "Correct picture" : (state === "incorrect" ? "Your choice — incorrect" : "");
      button.setAttribute("aria-label", "Picture choice: " + choice.pictureDescription + (stateText ? ". " + stateText : ""));
      button.setAttribute("aria-pressed", String(Boolean(currentAnswer && currentAnswer.choiceId === choice.id)));
      if (currentAnswer) button.disabled = true;
      if (state === "correct") button.classList.add("is-correct-picture");
      if (state === "incorrect") button.classList.add("is-incorrect-picture");
      button.appendChild(createPicture(choice, "picture-choice-image"));
      button.appendChild(textNode("span", "picture-choice-word", stateText || "Picture choice"));
      choices.appendChild(button);
    });
    section.appendChild(choices);

    const feedback = textNode("p", "matching-feedback", "");
    feedback.setAttribute("role", "status");
    feedback.setAttribute("aria-live", "polite");
    feedback.setAttribute("aria-atomic", "true");
    feedback.tabIndex = -1;
    if (currentAnswer) {
      feedback.classList.toggle("answer-correct", currentAnswer.correct);
      feedback.classList.toggle("answer-retry", !currentAnswer.correct);
      feedback.textContent = currentAnswer.correct
        ? "Nice choice! This picture matches “" + word.word + "”."
        : "Not quite. Your selected picture does not match “" + word.word + "”. The correct picture is highlighted and labelled “Correct picture”.";
      section.appendChild(feedback);
      const pair = document.createElement("div");
      pair.className = "correct-word-pair";
      pair.setAttribute("aria-label", "The word " + word.word + " matches its picture");
      pair.appendChild(createPicture(word, "correct-pair-picture"));
      pair.appendChild(textNode("p", "correct-pair-word", word.word));
      section.appendChild(pair);
    } else {
      section.appendChild(feedback);
    }

    const navigation = document.createElement("div");
    navigation.className = "words-navigation";
    const continueButton = document.createElement("button");
    continueButton.type = "button";
    continueButton.className = "button button-primary";
    continueButton.dataset.nextMatch = "true";
    continueButton.hidden = !currentAnswer;
    continueButton.textContent = matchIndex === level.words.length - 1 ? "See your results" : "Next word";
    navigation.appendChild(continueButton);
    section.appendChild(navigation);
    replaceWordsScreen(root, section);
  }

  /* Shows the first-try summary and safe, direct links back to the Words that need another look. */
  function renderResults(root) {
    const level = lesson.levels[1];
    const result = summarizeFirstAttempts(level.words, firstAttempts);
    const section = document.createElement("section");
    section.className = "words-results-screen results-panel";
    section.setAttribute("aria-labelledby", "words-mode-heading");
    const heading = setScreenHeading(section, "Your Words result");
    heading.id = "words-mode-heading";
    section.appendChild(textNode("p", "score-summary", "You matched " + result.correct + " of " + result.total + " words on the first try."));

    if (result.revisit.length) {
      const revisitSection = document.createElement("section");
      revisitSection.setAttribute("aria-labelledby", "words-revisit-heading");
      revisitSection.appendChild(textNode("h3", "", "Words to look at again"));
      revisitSection.lastChild.id = "words-revisit-heading";
      const list = document.createElement("ul");
      list.className = "words-revisit-list";
      result.revisit.forEach(function (word) {
        const row = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button button-quiet revisit-button";
        button.dataset.revisitWord = word.id;
        button.textContent = "Look at “" + word.word + "”";
        row.appendChild(button);
        list.appendChild(row);
      });
      revisitSection.appendChild(list);
      section.appendChild(revisitSection);
    } else {
      section.appendChild(textNode("p", "all-correct-message", "Great work. You matched every word on the first try."));
    }

    const restart = document.createElement("button");
    restart.type = "button";
    restart.className = "button button-primary";
    restart.dataset.wordsRestart = "true";
    restart.textContent = "Start again";
    section.appendChild(restart);
    replaceWordsScreen(root, section);
  }

  /* Renders the current stage again after a button action, without replacing lesson data or attempt history. */
  function render() {
    const root = document.getElementById("words-mode");
    if (!root || !lesson || !lesson.levels || !lesson.levels[1]) return;
    if (stage === "cards") renderCard(root);
    else if (stage === "matching") renderMatching(root);
    else renderResults(root);
  }

  /* Starts a new Words lesson, or restores its in-memory stage and score when the learner returns to it. */
  function start(nextLesson) {
    if (!nextLesson || !nextLesson.levels || !nextLesson.levels[1] || !Array.isArray(nextLesson.levels[1].words)) return;
    if (lesson !== nextLesson) {
      lesson = nextLesson;
      stage = "cards";
      wordIndex = 0;
      matchIndex = 0;
      revisitMode = false;
      meaningVisible = Object.create(null);
      firstAttempts = Object.create(null);
      currentChoices = [];
      currentAnswer = null;
    }
    if (window.LessonEaseAccess && typeof window.LessonEaseAccess.setPageSpeechDefault === "function") {
      window.LessonEaseAccess.setPageSpeechDefault("slow");
    }
    render();
  }

  /* Uses shared browser speech and the existing speed control, with a slower Words default for first-time visitors. */
  function listenToWord(wordId) {
    const word = lesson.levels[1].words.find(function (item) { return item.id === wordId; });
    if (!word) return;
    if (window.LessonEaseAccess && typeof window.LessonEaseAccess.speakText === "function") {
      window.LessonEaseAccess.speakText(word.word, "slow");
    }
  }

  /* Opens or closes one meaning without changing the card, score, or progress. */
  function toggleMeaning(wordId) {
    meaningVisible[wordId] = !meaningVisible[wordId];
    render();
    const button = document.querySelector('[data-show-meaning="' + CSS.escape(wordId) + '"]');
    if (button) button.focus();
  }

  /* Moves between Words cards, or begins matching after the last card when not revisiting. */
  function moveCard(direction) {
    const words = lesson.levels[1].words;
    const nextIndex = Math.min(words.length - 1, Math.max(0, wordIndex + direction));
    if (nextIndex === wordIndex && direction < 0) return;
    if (nextIndex === wordIndex && direction > 0 && wordIndex === words.length - 1) {
      if (revisitMode) {
        stage = "results";
      } else {
        stage = "matching";
        matchIndex = 0;
        currentAnswer = null;
        currentChoices = createMatchingChoices(lesson.levels[1], words[matchIndex].id);
      }
    } else {
      wordIndex = nextIndex;
    }
    render();
  }

  /* Records only the first choice and reveals the correct picture pair after either kind of answer. */
  function choosePicture(wordId) {
    if (currentAnswer || stage !== "matching") return;
    const target = lesson.levels[1].words[matchIndex];
    const chosen = currentChoices.find(function (item) { return item.id === wordId; });
    if (!chosen) return;
    const correct = chosen.id === target.id;
    if (!Object.hasOwn(firstAttempts, target.id)) firstAttempts[target.id] = correct;
    currentAnswer = { choiceId: chosen.id, correct: correct };
    render();
    const feedback = document.querySelector("#words-mode .matching-feedback");
    if (feedback) feedback.focus();
  }

  /* Advances one resolved matching item, preparing a fresh shuffled set without altering prior first tries. */
  function moveToNextMatch() {
    const words = lesson.levels[1].words;
    if (!currentAnswer) return;
    if (matchIndex >= words.length - 1) {
      stage = "results";
      render();
      return;
    }
    matchIndex += 1;
    currentAnswer = null;
    currentChoices = createMatchingChoices(lesson.levels[1], words[matchIndex].id);
    render();
  }

  /* Returns from a matching result to the selected card without restarting or rescoring the activity. */
  function revisitWord(wordId) {
    const index = lesson.levels[1].words.findIndex(function (word) { return word.id === wordId; });
    if (index < 0) return;
    wordIndex = index;
    revisitMode = true;
    meaningVisible[wordId] = false;
    stage = "cards";
    render();
  }

  /* Resets all Words progress after an explicit restart request. */
  function restart() {
    stage = "cards";
    wordIndex = 0;
    matchIndex = 0;
    revisitMode = false;
    meaningVisible = Object.create(null);
    firstAttempts = Object.create(null);
    currentChoices = [];
    currentAnswer = null;
    render();
  }

  /* Stops speech when the learner leaves Words for another enabled level. */
  function stopSpeech() {
    if (window.LessonEaseAccess) window.LessonEaseAccess.stopSpeech();
  }

  /* Routes delegated button actions to the corresponding card, matching, or results behavior. */
  function handleClick(event) {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.wordListen) listenToWord(button.dataset.wordListen);
    else if (button.dataset.showMeaning) toggleMeaning(button.dataset.showMeaning);
    else if (button.dataset.wordPrevious) moveCard(-1);
    else if (button.dataset.wordNext) moveCard(1);
    else if (button.dataset.returnResults) {
      stage = "results";
      revisitMode = false;
      render();
    } else if (button.dataset.pictureChoice) choosePicture(button.dataset.pictureChoice);
    else if (button.dataset.nextMatch) moveToNextMatch();
    else if (button.dataset.revisitWord) revisitWord(button.dataset.revisitWord);
    else if (button.dataset.wordsRestart) restart();
  }

  /* Attaches one delegated event handler to the level container, which is reused across its rendered screens. */
  function bindEvents() {
    const root = document.getElementById("words-mode");
    if (root && root.dataset.eventsBound !== "true") {
      root.addEventListener("click", handleClick);
      root.dataset.eventsBound = "true";
    }
  }

  if (typeof document !== "undefined") bindEvents();
  window.LessonEaseWords = Object.freeze({
    start: start,
    stopSpeech: stopSpeech,
    createMatchingChoices: createMatchingChoices,
    summarizeFirstAttempts: summarizeFirstAttempts,
    getPictureChoiceState: getPictureChoiceState,
    createPicture: createPicture
  });
})();
