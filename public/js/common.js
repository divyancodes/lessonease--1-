/* Shared page helpers: changing the greeting is session-aware, while form errors stay inline and accessible. */
(function () {
  "use strict";

  const GREETINGS = [
    "Let's learn one small step at a time.",
    "Good to see you. We can take this gently.",
    "A new lesson can begin at your own pace.",
    "Ready when you are. There's no need to hurry.",
    "Let's make room for one clear next step.",
    "Every lesson can feel a little more manageable.",
    "Take a breath. Your next step is here.",
    "Curiosity can start with one small question.",
    "Welcome back. Let's find a comfortable pace.",
    "You can explore this lesson in your own way.",
    "Let's make today's learning a little clearer.",
    "One thoughtful step is a lovely place to start.",
    "There's time to pause, read, and keep going.",
    "Let's begin with what feels comfortable.",
    "A clear next step can make a big difference.",
    "Your learning journey can start right here."
  ];

  const VALIDATION_MESSAGES = Object.freeze({
    emptyLesson: "Please paste your lesson text before continuing.",
    lessonTooLong: "This lesson is a little long. Please shorten it to 6000 characters or fewer.",
    notReviewed: "Please confirm you have reviewed this lesson before publishing.",
    unansweredNext: "Please choose an answer before moving on.",
    emptyAnswer: "Please choose an answer first.",
    emptyCode: "Please enter your lesson code.",
    unknownCode: "We couldn't find that lesson. Please check the code and try again.",
    unpublished: "This lesson isn't available yet. Ask your teacher.",
    aiFailure: "Something went wrong while preparing the lesson. Please try again in a moment.",
    emptyAiInput: "Please paste some text or type a topic first."
  });

  /* Picks a friendly heading and remembers the last one for this browser tab so it will not repeat on reload. */
  function showFreshGreeting() {
    const heading = document.querySelector("[data-greeting]");
    if (!heading) return;

    let previousGreeting = "";
    try {
      previousGreeting = window.sessionStorage.getItem("lessonease.previousGreeting") || "";
    } catch (error) {
      previousGreeting = "";
    }

    /* Removes the previous greeting so the next page load starts with a different friendly line. */
    const choices = GREETINGS.filter(function (greeting) {
      return greeting !== previousGreeting;
    });
    const pool = choices.length > 0 ? choices : GREETINGS;
    const greeting = pool[Math.floor(Math.random() * pool.length)];
    heading.textContent = greeting;

    try {
      window.sessionStorage.setItem("lessonease.previousGreeting", greeting);
    } catch (error) {
      /* The page still works when browser storage is unavailable or disabled. */
    }
  }

  /* Shows a friendly validation message beside a field and moves keyboard focus to that field. */
  function showValidationError(field, errorElement, message) {
    if (!field || !errorElement) return;
    errorElement.textContent = message;
    if (!errorElement.hasAttribute("role") && !errorElement.hasAttribute("aria-live")) errorElement.setAttribute("role", "alert");
    errorElement.setAttribute("aria-atomic", "true");
    errorElement.hidden = false;
    field.setAttribute("aria-invalid", "true");

    if (errorElement.id) {
      const describedBy = (field.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
      if (!describedBy.includes(errorElement.id)) describedBy.push(errorElement.id);
      field.setAttribute("aria-describedby", describedBy.join(" "));
    }
    field.focus();
  }

  /* Hides a resolved inline message and removes only its own invalid-state description from the field. */
  function clearValidationError(field, errorElement) {
    if (!field || !errorElement) return;
    errorElement.textContent = "";
    errorElement.hidden = true;
    field.removeAttribute("aria-invalid");

    if (errorElement.id) {
      const describedBy = (field.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
      /* Keeps any other helpful descriptions linked to the field while removing this error. */
      const remaining = describedBy.filter(function (id) {
        return id !== errorElement.id;
      });
      if (remaining.length) field.setAttribute("aria-describedby", remaining.join(" "));
      else field.removeAttribute("aria-describedby");
    }
  }

  /* Clears a field's error only when a caller-provided check says the edited value is now acceptable. */
  function bindValidationClear(field, errorElement, isValid) {
    if (!field || !errorElement) return;
    let acceptsValue = isValid;
    if (typeof acceptsValue !== "function") {
      /* Uses a simple non-empty check unless a page supplies a more specific validation rule. */
      acceptsValue = function (value) {
        return String(value || "").trim().length > 0;
      };
    }

    /* Clears the message after an edit only when the field's current value meets its rule. */
    field.addEventListener("input", function () {
      if (acceptsValue(field.value, field)) clearValidationError(field, errorElement);
    });
    /* Also checks fields changed with a keyboard picker or other non-typing control. */
    field.addEventListener("change", function () {
      if (acceptsValue(field.value, field)) clearValidationError(field, errorElement);
    });
  }

  showFreshGreeting();
  window.LessonEaseCommon = Object.freeze({
    greetings: GREETINGS.slice(),
    validationMessages: VALIDATION_MESSAGES,
    showValidationError: showValidationError,
    clearValidationError: clearValidationError,
    bindValidationClear: bindValidationClear
  });
})();
