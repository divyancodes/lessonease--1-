/* Shared accessibility behavior: every page gets the same saved preferences and user-controlled speech tools. */
(function () {
  "use strict";

  const SETTINGS_KEY = "lessonease.accessibilitySettings";
  const DEFAULT_SETTINGS = Object.freeze({
    textSize: 100,
    highContrast: false,
    readableFont: false,
    lineSpacing: false,
    readAloud: false,
    voiceInput: false,
    speechRate: "normal",
    speechRateCustomized: false,
    setupComplete: false
  });
  let settings = Object.assign({}, DEFAULT_SETTINGS);
  let activeRecognition = null;
  let pageSpeechDefault = null;
  let currentUtterance = null;
  let speechState = "idle";

  /* Calculates a safe next text-size value while allowing users to go below the default. */
  function getNextTextSize(currentSize, adjustment) {
    const numericSize = Number(currentSize);
    const safeSize = Number.isFinite(numericSize) && numericSize !== 0 ? numericSize : 100;
    return Math.min(200, Math.max(80, safeSize + adjustment));
  }

  /* Reads browser preferences safely so blocked storage never prevents the page from loading. */
  function readSettings() {
    try {
      const saved = window.localStorage.getItem(SETTINGS_KEY);
      if (!saved) return Object.assign({}, DEFAULT_SETTINGS);
      const parsed = JSON.parse(saved);
      return {
        textSize: getNextTextSize(parsed.textSize, 0),
        highContrast: Boolean(parsed.highContrast),
        readableFont: Boolean(parsed.readableFont),
        lineSpacing: Boolean(parsed.lineSpacing),
        readAloud: Boolean(parsed.readAloud),
        voiceInput: Boolean(parsed.voiceInput),
        speechRate: ["slow", "normal", "fast"].includes(parsed.speechRate) ? parsed.speechRate : "normal",
        speechRateCustomized: typeof parsed.speechRateCustomized === "boolean" ? parsed.speechRateCustomized : Object.hasOwn(parsed, "speechRate"),
        setupComplete: Boolean(parsed.setupComplete)
      };
    } catch (error) {
      return Object.assign({}, DEFAULT_SETTINGS);
    }
  }

  /* Saves the current accessibility choices safely, leaving the site usable if storage is unavailable. */
  function saveSettings() {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (error) {
      announce("Your settings will work for this page, but this browser could not save them.");
    }
  }

  /* Announces a short status through the toolbar's polite live region when it is available. */
  function announce(message) {
    const status = document.querySelector("[data-a11y-status]");
    if (status) status.textContent = message;
  }

  /* Applies saved preferences to the document and updates toggle labels for screen readers. */
  function applySettings() {
    document.documentElement.style.fontSize = settings.textSize + "%";
    document.body.classList.toggle("high-contrast", settings.highContrast);
    document.body.classList.toggle("readable-font", settings.readableFont);
    document.body.classList.toggle("more-line-spacing", settings.lineSpacing);
    updateToolbar();
  }

  /* Keeps every toolbar control in sync with the current stored preference values. */
  function updateToolbar() {
    const textSize = document.querySelector("[data-text-size]");
    if (textSize) textSize.textContent = settings.textSize + "%";

    const toggles = {
      highContrast: settings.highContrast,
      readableFont: settings.readableFont,
      lineSpacing: settings.lineSpacing,
      readAloud: settings.readAloud,
      voiceInput: settings.voiceInput
    };
    /* Updates each toggle's pressed state so the visual control matches the saved setting. */
    Object.keys(toggles).forEach(function (key) {
      const button = document.querySelector('[data-toggle="' + key + '"]');
      if (button) button.setAttribute("aria-pressed", String(toggles[key]));
    });

    const speed = document.querySelector("[data-speech-rate]");
    if (speed) speed.value = settings.speechRateCustomized ? settings.speechRate : (pageSpeechDefault || settings.speechRate);
    updateSpeechControls();
  }

  /* Inserts one reusable toolbar into this page's placeholder using trusted, static interface markup. */
  function injectToolbar() {
    const host = document.querySelector("[data-accessibility-toolbar]");
    if (!host || host.dataset.mounted === "true") return;

    host.innerHTML =
      '<section class="accessibility-toolbar" aria-label="Accessibility tools">' +
        '<button class="a11y-launcher" type="button" data-action="toggle-toolbar" data-toolbar-toggle aria-expanded="false" aria-controls="a11y-panel" aria-label="Open accessibility tools" title="Accessibility tools"><span aria-hidden="true">A</span></button>' +
        '<div class="a11y-panel" id="a11y-panel" hidden>' +
          '<div class="a11y-panel-header"><h2>Accessibility tools</h2><button class="a11y-close" type="button" data-action="close-toolbar" aria-label="Close accessibility tools">×</button></div>' +
          '<div class="a11y-controls">' +
            '<section class="a11y-section" aria-labelledby="a11y-text-heading"><h3 id="a11y-text-heading">Text size</h3>' +
              '<div class="a11y-size-controls">' +
                '<button class="a11y-button" type="button" data-action="smaller-text" aria-label="Decrease text size" title="Smaller text"><span class="a11y-icon" aria-hidden="true">A−</span><span>Smaller</span></button>' +
                '<span class="a11y-size-label" data-text-size aria-live="polite">100%</span>' +
                '<button class="a11y-button" type="button" data-action="larger-text" aria-label="Increase text size" title="Larger text"><span class="a11y-icon" aria-hidden="true">A+</span><span>Larger</span></button>' +
              '</div>' +
            '</section>' +
            '<section class="a11y-section" aria-labelledby="a11y-display-heading"><h3 id="a11y-display-heading">Display</h3>' +
              '<div class="a11y-control-group" role="group" aria-label="Display preferences">' +
                '<button class="a11y-button" type="button" data-toggle="highContrast" aria-pressed="false"><span class="a11y-icon" aria-hidden="true">◐</span><span>High contrast</span></button>' +
                '<button class="a11y-button" type="button" data-toggle="readableFont" aria-pressed="false"><span class="a11y-icon" aria-hidden="true">Aa</span><span>Readable font</span></button>' +
                '<button class="a11y-button" type="button" data-toggle="lineSpacing" aria-pressed="false"><span class="a11y-icon" aria-hidden="true">↕</span><span>More spacing</span></button>' +
              '</div>' +
            '</section>' +
            '<section class="a11y-section" aria-labelledby="a11y-speech-heading"><h3 id="a11y-speech-heading">Read aloud</h3>' +
              '<div class="a11y-control-group" role="group" aria-label="Read-aloud controls">' +
                '<button class="a11y-button" type="button" data-toggle="readAloud" aria-pressed="false"><span class="a11y-icon" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M4 10v4h4l5 4V6l-5 4H4z"></path><path d="M16 9a4 4 0 0 1 0 6m2.5-8.5a7.5 7.5 0 0 1 0 11"></path></svg></span><span>Read-aloud support</span></button>' +
                '<button class="a11y-button" type="button" data-action="listen"><span class="a11y-icon" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M4 10v4h4l5 4V6l-5 4H4z"></path><path d="M16 9a4 4 0 0 1 0 6m2.5-8.5a7.5 7.5 0 0 1 0 11"></path></svg></span><span>Listen to this page</span></button>' +
                '<button class="a11y-button" type="button" data-action="pause" disabled><span class="a11y-icon" aria-hidden="true">Ⅱ</span><span>Pause</span></button>' +
                '<button class="a11y-button" type="button" data-action="resume" disabled><span class="a11y-icon" aria-hidden="true">▶</span><span>Resume</span></button>' +
                '<button class="a11y-button" type="button" data-action="stop" disabled><span class="a11y-icon" aria-hidden="true">■</span><span>Stop</span></button>' +
              '</div>' +
              '<label class="a11y-select-row" for="speech-rate"><span>Speech speed</span><select class="a11y-select" id="speech-rate" data-speech-rate><option value="slow">Slow</option><option value="normal">Normal</option><option value="fast">Fast</option></select></label>' +
            '</section>' +
            '<section class="a11y-section" aria-labelledby="a11y-voice-heading"><h3 id="a11y-voice-heading">Voice input</h3>' +
              '<div class="a11y-control-group" role="group" aria-label="Voice input preference"><button class="a11y-button" type="button" data-toggle="voiceInput" aria-pressed="false"><span class="a11y-icon" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><rect x="9" y="3" width="6" height="12" rx="3"></rect><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3m-4 0h8"></path></svg></span><span>Dictation support</span></button></div>' +
            '</section>' +
            '<button class="a11y-button a11y-reset" type="button" data-action="reset"><span class="a11y-icon" aria-hidden="true">↻</span><span>Reset accessibility settings</span></button>' +
          '</div>' +
        '</div>' +
        '<p class="a11y-status visually-hidden" data-a11y-status role="status" aria-live="polite" aria-atomic="true"></p>' +
      '</section>';
    host.dataset.mounted = "true";
  }

  /* Opens the right-side toolbar panel and manages its keyboard focus and disclosure state. */
  function setToolbarOpen(open, restoreFocus) {
    const host = document.querySelector("[data-accessibility-toolbar]");
    if (!host) return;
    const panel = host.querySelector(".a11y-panel");
    const launcher = host.querySelector("[data-toolbar-toggle]");
    if (!panel || !launcher) return;

    panel.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));
    launcher.setAttribute("aria-label", open ? "Close accessibility tools" : "Open accessibility tools");
    if (!open && restoreFocus) {
      launcher.focus();
    }
  }

  /* Reads the main page content without speaking navigation, toolbar controls, or hidden decorative material. */
  function getMainText() {
    const main = document.querySelector("main");
    if (!main) return "";
    const copy = main.cloneNode(true);
    /* Leaves visible lesson content to read while excluding interactive controls and decoration. */
    copy.querySelectorAll("button, script, style, [hidden], [aria-hidden='true'], .accessibility-toolbar").forEach(function (element) {
      element.remove();
    });
    /* Keeps a closed Sentences definition private when the shared Listen button reads the visible page. */
    copy.querySelectorAll("details:not([open])").forEach(function (details) {
      const summary = details.querySelector("summary");
      details.replaceWith(summary ? summary.cloneNode(true) : document.createTextNode(""));
    });
    return (copy.textContent || "").replace(/\s+/g, " ").trim();
  }

  /* Enables pause, resume, and stop only while those actions are meaningful. */
  function updateSpeechControls() {
    const pause = document.querySelector('[data-action="pause"]');
    const resume = document.querySelector('[data-action="resume"]');
    const stop = document.querySelector('[data-action="stop"]');
    const supported = "speechSynthesis" in window;
    if (pause) pause.disabled = !supported || speechState !== "speaking";
    if (resume) resume.disabled = !supported || speechState !== "paused";
    if (stop) stop.disabled = !supported || speechState === "idle";
  }

  /* Starts speech only after an explicit user action and reports browser support in a friendly way. */
  function speakText(text, defaultRate) {
    const cleanText = String(text || "").trim();
    if (!cleanText) {
      announce("There is no page text ready to read yet.");
      return;
    }
    if (!("speechSynthesis" in window) || typeof window.SpeechSynthesisUtterance !== "function") {
      announce("Read-aloud isn't available in this browser. You can read the text on the page.");
      return;
    }

    window.speechSynthesis.cancel();
    currentUtterance = null;
    speechState = "idle";
    const utterance = new window.SpeechSynthesisUtterance(cleanText);
    currentUtterance = utterance;
    const rates = { slow: 0.82, normal: 1, fast: 1.18 };
    const rate = settings.speechRateCustomized ? settings.speechRate : (["slow", "normal", "fast"].includes(defaultRate) ? defaultRate : (pageSpeechDefault || settings.speechRate));
    utterance.rate = rates[rate] || 1;
    /* Announces when speech starts so people using assistive technology know the action took effect. */
    utterance.onstart = function () {
      if (currentUtterance !== utterance) return;
      speechState = "speaking";
      updateSpeechControls();
      announce("Reading aloud.");
    };
    /* Updates pause and resume availability when browser speech pauses. */
    utterance.onpause = function () {
      if (currentUtterance !== utterance) return;
      const changed = speechState !== "paused";
      speechState = "paused";
      updateSpeechControls();
      if (changed) announce("Reading paused. Select Resume to continue.");
    };
    /* Keeps the toolbar in sync when the browser resumes a paused utterance. */
    utterance.onresume = function () {
      if (currentUtterance !== utterance) return;
      speechState = "speaking";
      updateSpeechControls();
    };
    /* Announces a calm completion message after the browser finishes speaking. */
    utterance.onend = function () {
      if (currentUtterance !== utterance) return;
      currentUtterance = null;
      speechState = "idle";
      updateSpeechControls();
      announce("Finished reading.");
    };
    /* Gives a friendly fallback message if the browser cannot complete speech. */
    utterance.onerror = function () {
      if (currentUtterance !== utterance) return;
      currentUtterance = null;
      speechState = "idle";
      updateSpeechControls();
      announce("Read-aloud stopped. You can try again or read the text on the page.");
    };
    updateSpeechControls();
    window.speechSynthesis.speak(utterance);
  }

  /* Pauses the current utterance so it can be resumed at the same spoken position. */
  function pauseSpeech() {
    if (!currentUtterance || speechState !== "speaking" || !("speechSynthesis" in window) || typeof window.speechSynthesis.pause !== "function") return;
    window.speechSynthesis.pause();
    speechState = "paused";
    updateSpeechControls();
    announce("Reading paused. Select Resume to continue from here.");
  }

  /* Resumes the paused utterance without restarting it from the beginning. */
  function resumeSpeech() {
    if (!currentUtterance || speechState !== "paused" || !("speechSynthesis" in window) || typeof window.speechSynthesis.resume !== "function") return;
    window.speechSynthesis.resume();
    speechState = "speaking";
    updateSpeechControls();
    announce("Reading resumed.");
  }

  /* Cancels speech completely; unlike Pause, Stop cannot resume the abandoned utterance. */
  function stopSpeech() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    currentUtterance = null;
    speechState = "idle";
    updateSpeechControls();
    announce("Reading stopped. Select Listen to start again.");
  }

  /* Applies a page-specific speech default only when the learner has not chosen a speed explicitly. */
  function setPageSpeechDefault(rate) {
    pageSpeechDefault = ["slow", "normal", "fast"].includes(rate) ? rate : null;
    updateToolbar();
  }

  /* Starts browser speech recognition for a specific field and appends the spoken words to its value. */
  function startDictation(field) {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      announce("Voice input isn't available in this browser. You can type instead.");
      return;
    }
    if (!settings.voiceInput) {
      announce("Turn on Voice input in the accessibility tools before using dictation.");
      return;
    }
    if (!field) {
      announce("Choose a text field first, then use its Speak button.");
      return;
    }

    if (activeRecognition) activeRecognition.abort();
    const recognition = new Recognition();
    activeRecognition = recognition;
    recognition.lang = document.documentElement.lang || "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    /* Lets the user know the microphone is listening after they press its button. */
    recognition.onstart = function () { announce("Listening. Speak when you are ready."); };
    /* Adds recognized words to the field and dispatches input so normal form helpers can respond. */
    recognition.onresult = function (event) {
      const phrase = event.results[0][0].transcript.trim();
      const existing = field.value.trim();
      field.value = existing ? existing + " " + phrase : phrase;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.focus();
      announce("Your words have been added. You can edit them if you like.");
    };
    /* Translates browser permission and microphone errors into friendly, non-technical guidance. */
    recognition.onerror = function (event) {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        announce("Voice input isn't available in this browser. You can type instead.");
      } else if (event.error === "no-speech") {
        announce("No speech was heard. You can try again or type instead.");
      } else {
        announce("Voice input isn't available right now. You can type instead.");
      }
    };
    /* Clears the active recognition reference when the browser ends dictation. */
    recognition.onend = function () { activeRecognition = null; };

    try {
      recognition.start();
    } catch (error) {
      activeRecognition = null;
      announce("Voice input isn't available right now. You can type instead.");
    }
  }

  /* Adds a labelled dictation button beside each field that opts into voice input, without duplicating controls. */
  function addVoiceInputButtons(root) {
    const container = root || document;
    /* Adds one dictation button only to text fields that explicitly request voice support. */
    container.querySelectorAll("input[data-voice-input], textarea[data-voice-input]").forEach(function (field) {
      if (field.dataset.voiceButtonAdded === "true") return;
      const button = document.createElement("button");
      const fieldLabel = field.getAttribute("aria-label") || field.labels && field.labels[0] && field.labels[0].textContent.trim() || "this field";
      button.type = "button";
      button.className = "voice-input-button";
      button.textContent = "Speak";
      button.setAttribute("aria-label", "Dictate into " + fieldLabel);
      /* Starts dictation only after the user activates the button beside this field. */
      button.addEventListener("click", function () { startDictation(field); });
      field.insertAdjacentElement("afterend", button);
      field.dataset.voiceButtonAdded = "true";
    });
  }

  /* Builds the accessible first-visit setup dialog using text nodes rather than user-content HTML. */
  function createSetupDialog() {
    let dialog = document.getElementById("setup-dialog");
    if (dialog) return dialog;

    dialog = document.createElement("dialog");
    dialog.id = "setup-dialog";
    dialog.className = "setup-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "setup-dialog-title");
    dialog.setAttribute("aria-describedby", "setup-dialog-description");

    const inner = document.createElement("div");
    inner.className = "setup-dialog-inner";
    const heading = document.createElement("h2");
    heading.id = "setup-dialog-title";
    heading.textContent = "Would you like to set up any accessibility features?";
    const description = document.createElement("p");
    description.id = "setup-dialog-description";
    description.textContent = "Choose any supports that would feel helpful. You can change them at any time in the accessibility tools.";
    const fieldset = document.createElement("fieldset");
    fieldset.className = "setup-options";
    const legend = document.createElement("legend");
    legend.textContent = "Choose the supports you would like to try";
    fieldset.appendChild(legend);

    const setupOptions = [
      ["bigger-text", "Bigger text", "textSize"],
      ["high-contrast", "More contrast", "highContrast"],
      ["read-aloud", "Read aloud", "readAloud"],
      ["voice-input", "Voice input", "voiceInput"]
    ];

    /* Creates a labelled checkbox for one optional accessibility preference. */
    setupOptions.forEach(function (option) {
      const label = document.createElement("label");
      label.className = "setup-option";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.id = "setup-" + option[0];
      checkbox.dataset.setupPreference = option[2];
      label.append(checkbox, document.createTextNode(option[1]));
      fieldset.appendChild(label);
    });

    const listen = document.createElement("button");
    listen.className = "button button-quiet setup-listen";
    listen.type = "button";
    listen.dataset.action = "listen-to-setup";
    listen.textContent = "Listen to this";
    const actions = document.createElement("div");
    actions.className = "setup-dialog-actions";
    const skip = document.createElement("button");
    skip.className = "button button-quiet";
    skip.type = "button";
    skip.dataset.action = "skip-setup";
    skip.textContent = "Skip for now";
    const save = document.createElement("button");
    save.className = "button button-primary";
    save.type = "button";
    save.dataset.action = "save-setup";
    save.textContent = "Save my choices";
    actions.append(skip, save);
    inner.append(heading, description, fieldset, listen, actions);
    dialog.appendChild(inner);
    document.body.appendChild(dialog);
    return dialog;
  }

  /* Opens the setup dialog only until a first choice, skip, or Escape dismissal has been recorded. */
  function openFirstVisitDialog() {
    const dialog = createSetupDialog();
    if (settings.setupComplete || dialog.open) return;

    /* Restores saved choices if the setup dialog is revisited before it is completed. */
    dialog.querySelectorAll("[data-setup-preference]").forEach(function (checkbox) {
      const key = checkbox.dataset.setupPreference;
      checkbox.checked = key === "textSize" ? settings.textSize > 100 : Boolean(settings[key]);
    });
    dialog.dataset.previousFocus = document.activeElement && document.activeElement.id || "";

    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    const firstOption = dialog.querySelector("input[type='checkbox']");
    if (firstOption) firstOption.focus();

    /* Returns keyboard focus to the control that opened the dialog after it closes. */
    dialog.addEventListener("close", function restoreFocus() {
      const priorId = dialog.dataset.previousFocus;
      const priorElement = priorId ? document.getElementById(priorId) : null;
      if (priorElement) priorElement.focus();
    }, { once: true });

    /* Treats Escape as a gentle skip and remembers that the first-visit prompt was dismissed. */
    dialog.addEventListener("cancel", function () {
      settings.setupComplete = true;
      saveSettings();
    }, { once: true });

    /* Keeps Tab and Shift+Tab cycling inside the modal while it is open. */
    dialog.addEventListener("keydown", function (event) {
      if (event.key !== "Tab") return;
      const focusable = Array.from(dialog.querySelectorAll("button, input:not([disabled]), select, textarea, a[href], [tabindex]:not([tabindex='-1'])"));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
  }

  /* Saves the selected setup options and applies them immediately across this and future pages. */
  function saveSetupChoices(dialog) {
    /* Copies each checkbox choice into the shared settings object before saving it. */
    dialog.querySelectorAll("[data-setup-preference]").forEach(function (checkbox) {
      const key = checkbox.dataset.setupPreference;
      if (key === "textSize") settings.textSize = checkbox.checked ? 120 : 100;
      else settings[key] = checkbox.checked;
    });
    settings.setupComplete = true;
    saveSettings();
    applySettings();
    announce("Your accessibility choices are saved. You can change them any time.");
    if (dialog.open && typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }

  /* Wires toolbar buttons to saved preferences, read-aloud, dictation state, and reset behavior. */
  function bindToolbarEvents() {
    const host = document.querySelector("[data-accessibility-toolbar]");
    if (!host || host.dataset.eventsBound === "true") return;

    /* Responds to toolbar actions while keeping all accessibility behavior in one shared script. */
    host.addEventListener("click", function (event) {
      const button = event.target.closest("button");
      if (!button) return;
      const action = button.dataset.action;
      const toggle = button.dataset.toggle;

      if (action === "toggle-toolbar") {
        const panel = host.querySelector(".a11y-panel");
        setToolbarOpen(Boolean(panel && panel.hidden));
        return;
      }
      if (action === "close-toolbar") {
        setToolbarOpen(false, true);
        return;
      }
      if (action === "smaller-text") settings.textSize = getNextTextSize(settings.textSize, -10);
      else if (action === "larger-text") settings.textSize = getNextTextSize(settings.textSize, 10);
      else if (action === "listen") speakText(getMainText());
      else if (action === "pause") pauseSpeech();
      else if (action === "resume") resumeSpeech();
      else if (action === "stop") stopSpeech();
      else if (action === "reset") {
        settings = Object.assign({}, DEFAULT_SETTINGS, { setupComplete: true });
        saveSettings();
        applySettings();
        announce("Accessibility settings are back to their defaults.");
        return;
      } else if (toggle) {
        settings[toggle] = !settings[toggle];
        if (toggle === "readAloud" && !settings.readAloud) stopSpeech();
        if (toggle === "voiceInput") announce(settings.voiceInput ? "Voice input is on. Use a Speak button beside a text field." : "Voice input is off.");
      }

      saveSettings();
      applySettings();
    });

    /* Closes the non-modal toolbar on Escape and returns focus to its launcher. */
    host.addEventListener("keydown", function (event) {
      const panel = host.querySelector(".a11y-panel");
      if (event.key !== "Escape" || !panel || panel.hidden) return;
      event.preventDefault();
      setToolbarOpen(false, true);
    });

    /* Closes the expanded panel after an outside click without stealing the clicked element's focus. */
    document.addEventListener("click", function (event) {
      const panel = host.querySelector(".a11y-panel");
      if (panel && !panel.hidden && !host.contains(event.target)) setToolbarOpen(false, false);
    });

    const speed = host.querySelector("[data-speech-rate]");
    /* Saves a selected speech rate so it carries over to other pages. */
    if (speed) speed.addEventListener("change", function () {
      settings.speechRate = ["slow", "normal", "fast"].includes(speed.value) ? speed.value : "normal";
      settings.speechRateCustomized = true;
      saveSettings();
      announce("Speech speed set to " + settings.speechRate + ".");
    });
    host.dataset.eventsBound = "true";
  }

  /* Connects page-specific read-aloud buttons and all dialog actions after the shared interface exists. */
  function bindPageEvents() {
    /* Reads only the heading named by each page-specific read-aloud button. */
    document.querySelectorAll("[data-speak-target]").forEach(function (button) {
      /* Starts reading the selected heading only after a deliberate click. */
      button.addEventListener("click", function () {
        const target = document.querySelector(button.dataset.speakTarget);
        speakText(target ? target.textContent : "");
      });
    });

    const dialog = createSetupDialog();
    /* Handles the setup dialog's listen, skip, and save buttons without inline HTML handlers. */
    dialog.addEventListener("click", function (event) {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.dataset.action === "listen-to-setup") {
        const text = dialog.querySelector("#setup-dialog-title").textContent + ". " + dialog.querySelector("#setup-dialog-description").textContent;
        speakText(text);
      } else if (button.dataset.action === "skip-setup") {
        settings.setupComplete = true;
        saveSettings();
        dialog.close();
      } else if (button.dataset.action === "save-setup") {
        saveSetupChoices(dialog);
      }
    });

    addVoiceInputButtons(document);
    if ("MutationObserver" in window) {
      /* Watches future form fields so dynamically added text areas can also get dictation buttons. */
      const observer = new MutationObserver(function (records) {
        /* Checks each DOM update for newly inserted form controls. */
        records.forEach(function (record) {
          /* Adds voice buttons to newly inserted elements without changing unrelated page content. */
          record.addedNodes.forEach(function (node) {
            if (node.nodeType === 1) addVoiceInputButtons(node);
          });
        });
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  /* Initializes the shared preferences after each page has loaded its toolbar placeholder. */
  function initializeAccessibility() {
    settings = readSettings();
    injectToolbar();
    applySettings();
    bindToolbarEvents();
    bindPageEvents();
    openFirstVisitDialog();
  }

  window.LessonEaseAccess = Object.freeze({
    /* Returns a copy so other scripts can inspect settings without changing the saved object directly. */
    getSettings: function () { return Object.assign({}, settings); },
    getNextTextSize: getNextTextSize,
    readMainContent: getMainText,
    speakText: speakText,
    pauseSpeech: pauseSpeech,
    resumeSpeech: resumeSpeech,
    stopSpeech: stopSpeech,
    setPageSpeechDefault: setPageSpeechDefault,
    startDictation: startDictation,
    announce: announce
  });

  if (document.readyState === "loading") {
    /* Waits until the page is parsed before looking for the toolbar and main content. */
    document.addEventListener("DOMContentLoaded", initializeAccessibility, { once: true });
  } else {
    initializeAccessibility();
  }
})();
