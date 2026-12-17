/* Creates an unsaved overview and transfers it to the lesson viewer for this tab session only. */
(function () {
  "use strict";

  const common = window.LessonEaseCommon;
  const form = document.getElementById("overview-form");
  const textField = document.getElementById("overview-text");
  const topicField = document.getElementById("overview-topic");
  const transferKey = "lessonease.ai.overview.v1";

  if (!common || !form || !textField || !topicField) return;

  /* Shows a message next to the relevant field and moves keyboard focus to it. */
  function showFieldError(field, errorNode, message) {
    common.showValidationError(field, errorNode, message);
  }

  /* Clears one resolved inline field error while preserving any other helpful descriptions. */
  function clearFieldError(field, errorNode) {
    common.clearValidationError(field, errorNode);
  }

  /* Updates the live source character count and enforces the accepted 6000-character browser limit. */
  function updateCount() {
    if (textField.value.length > 6000) textField.value = textField.value.slice(0, 6000);
    document.getElementById("overview-character-count").textContent = String(textField.value.length);
    if (textField.value.trim()) clearFieldError(textField, document.getElementById("overview-text-error"));
    clearFieldError(topicField, document.getElementById("overview-input-error"));
  }

  /* Sends text or a topic to the server and returns a friendly message for failed requests. */
  async function requestOverview(text, topic) {
    let response;
    try {
      response = await fetch("/api/overview", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        cache: "no-store",
        body: JSON.stringify({ text: text, topic: topic })
      });
    } catch (error) {
      throw new Error(common.validationMessages.aiFailure);
    }
    let payload = {};
    try { payload = await response.json(); } catch (error) { payload = {}; }
    if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : common.validationMessages.aiFailure);
    return payload;
  }

  /* Announces an AI error inline without exposing network, provider, or server implementation details. */
  function showRequestError(error, field) {
    const message = error && error.message ? error.message : common.validationMessages.aiFailure;
    const errorNode = document.getElementById("overview-input-error");
    showFieldError(field, errorNode, message);
  }

  /* Validates input, requests the unsaved overview, and stores only a one-session handoff payload. */
  async function createOverview(event) {
    event.preventDefault();
    const text = textField.value.trim();
    const topic = topicField.value.trim();
    const textError = document.getElementById("overview-text-error");
    const topicError = document.getElementById("overview-topic-error");
    const inputError = document.getElementById("overview-input-error");
    const status = document.getElementById("overview-status");
    const button = document.getElementById("overview-submit");
    status.textContent = "";
    clearFieldError(textField, textError);
    clearFieldError(topicField, topicError);
    clearFieldError(textField, inputError);
    clearFieldError(topicField, inputError);

    if (!text && !topic) {
      showFieldError(textField, inputError, common.validationMessages.emptyAiInput);
      return;
    }
    if (text.length > 6000) {
      showFieldError(textField, textError, common.validationMessages.lessonTooLong);
      return;
    }
    if (topic.length > 160) {
      showFieldError(topicField, topicError, "Please keep the topic to 160 characters or fewer.");
      return;
    }

    button.disabled = true;
    status.textContent = "Preparing your quick overview. This may take a moment.";
    try {
      const result = await requestOverview(text, topic);
      const transfer = {
        lesson: result.lesson,
        aiMode: true,
        topicOnly: !text,
        sampleMode: result.sampleMode === true
      };
      try {
        window.sessionStorage.setItem(transferKey, JSON.stringify(transfer));
      } catch (error) {
        throw new Error("This browser could not hold the temporary overview. Please allow session storage and try again.");
      }
      status.textContent = "Your overview is ready. Opening it now.";
      window.location.href = "/lesson.html?mode=ai";
    } catch (error) {
      showRequestError(error, text ? textField : topicField);
      status.textContent = "";
    } finally { button.disabled = false; }
  }

  /* Clears empty-input and topic validation once a meaningful value is entered. */
  function clearEmptyInputError() {
    if (textField.value.trim() || topicField.value.trim()) {
      clearFieldError(textField, document.getElementById("overview-input-error"));
      clearFieldError(topicField, document.getElementById("overview-input-error"));
    }
  }

  form.addEventListener("submit", createOverview);
  textField.addEventListener("input", function () { updateCount(); clearEmptyInputError(); });
  textField.addEventListener("change", updateCount);
  topicField.addEventListener("input", function () {
    clearFieldError(topicField, document.getElementById("overview-topic-error"));
    clearFieldError(textField, document.getElementById("overview-input-error"));
    clearEmptyInputError();
  });
})();
