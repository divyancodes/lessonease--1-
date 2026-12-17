/* Validates student lesson codes and opens the section-by-section Phase 3 lesson viewer. */
(function () {
  "use strict";

  const common = window.LessonEaseCommon;
  const form = document.getElementById("lesson-code-form");
  const field = document.getElementById("lesson-code-input");
  const error = document.getElementById("lesson-code-error");
  const status = document.getElementById("lesson-code-status");
  const codePattern = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

  if (!common || !form || !field || !error || !status) return;

  /* Normalizes typed or dictated codes and clears the inline error once the six-character value is valid. */
  function normalizeCodeInput() {
    field.value = field.value.toUpperCase().replace(/[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]/g, "").slice(0, 6);
    if (codePattern.test(field.value)) common.clearValidationError(field, error);
  }

  /* Validates the code locally and opens the lesson viewer with only the code in its URL. */
  function openLesson(event) {
    event.preventDefault();
    status.textContent = "";
    const code = field.value.trim().toUpperCase();
    if (!code) {
      common.showValidationError(field, error, common.validationMessages.emptyCode);
      return;
    }
    if (!codePattern.test(code)) {
      common.showValidationError(field, error, common.validationMessages.unknownCode);
      return;
    }
    common.clearValidationError(field, error);
    status.textContent = "Opening your lesson.";
    window.location.href = "/lesson.html?code=" + encodeURIComponent(code);
  }

  field.addEventListener("input", normalizeCodeInput);
  field.addEventListener("change", normalizeCodeInput);
  form.addEventListener("submit", openLesson);

  /* Prefills a valid code carried by the teacher's share link without accepting arbitrary query text. */
  const sharedCode = new URLSearchParams(window.location.search).get("code") || "";
  if (sharedCode) {
    field.value = sharedCode;
    normalizeCodeInput();
  }
})();
