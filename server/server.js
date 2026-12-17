'use strict';

const path = require('node:path');
const { timingSafeEqual } = require('node:crypto');
const express = require('express');
const storage = require('./storage');
const { generateAdaptedLesson, generateOverview, AI_FRIENDLY_ERROR } = require('./ai');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const SUPPORT_IDS = new Set(['simpler-words', 'define-key-words', 'numbered-steps', 'short-summary', 'shorter-sections']);
const EMPTY_LESSON_MESSAGE = 'Please paste your lesson text before continuing.';
const LONG_LESSON_MESSAGE = 'This lesson is a little long. Please shorten it to 6000 characters or fewer.';
const REVIEW_MESSAGE = 'Please confirm you have reviewed this lesson before publishing.';
const EMPTY_CODE_MESSAGE = 'Please enter your lesson code.';
const UNKNOWN_CODE_MESSAGE = "We couldn't find that lesson. Please check the code and try again.";
const UNPUBLISHED_MESSAGE = "This lesson isn't available yet. Ask your teacher.";
const SUPPORT_LEVELS = new Set([1, 2, 3]);

/* Creates a small in-memory rate limiter that returns a friendly JSON message without extra dependencies. */
function createRateLimiter(maxRequests, windowMilliseconds) {
  const buckets = new Map();
  return function rateLimitRequest(req, res, next) {
    const client = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    let bucket = buckets.get(client);
    if (!bucket || now - bucket.start >= windowMilliseconds) {
      bucket = { start: now, count: 0 };
      buckets.set(client, bucket);
    }
    bucket.count += 1;
    if (buckets.size > 2000) {
      for (const [key, value] of buckets) {
        if (now - value.start >= windowMilliseconds) buckets.delete(key);
      }
    }
    res.setHeader('RateLimit-Limit', String(maxRequests));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, maxRequests - bucket.count)));
    if (bucket.count > maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil((windowMilliseconds - (now - bucket.start)) / 1000)));
      return res.status(429).json({ error: 'Please pause for a moment, then try again.' });
    }
    next();
  };
}

/* Sends a predictable, user-safe JSON error without exposing provider, filesystem, or stack details. */
function sendError(res, status, message) {
  res.status(status).json({ error: message });
}

/* Compares the teacher's supplied edit key without leaking a byte-by-byte timing comparison. */
function editKeyMatches(expected, provided) {
  if (typeof expected !== 'string' || typeof provided !== 'string') return false;
  const expectedBytes = Buffer.from(expected);
  const providedBytes = Buffer.from(provided);
  return expectedBytes.length === providedBytes.length && timingSafeEqual(expectedBytes, providedBytes);
}

/* Normalizes a path code and confirms it follows the six-character confusion-safe alphabet. */
function normalizeCode(value) {
  const code = String(value || '').trim().toUpperCase();
  return storage.CODE_PATTERN.test(code) ? code : '';
}

/* Validates lesson-source text and optional support selections before any AI request is attempted. */
function validateAiText(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.text !== 'string' || !body.text.trim()) {
    return { error: EMPTY_LESSON_MESSAGE };
  }
  if (body.text.length > 6000) return { error: LONG_LESSON_MESSAGE };
  const supports = body.supports === undefined ? [] : body.supports;
  if (!Array.isArray(supports) || supports.length > 5 || supports.some(function (support) { return !SUPPORT_IDS.has(support); })) {
    return { error: 'Please choose from the available lesson supports.' };
  }
  let selectedLevels;
  let defaultLevel;
  if (body.selectedLevels !== undefined) {
    if (!Array.isArray(body.selectedLevels) || body.selectedLevels.length < 1 || body.selectedLevels.length > 3 || body.selectedLevels.some(function (level) { return !SUPPORT_LEVELS.has(level); })) {
      return { error: 'Please choose at least one support level.' };
    }
    selectedLevels = Array.from(new Set(body.selectedLevels));
    if (selectedLevels.length !== body.selectedLevels.length) return { error: 'Please choose each support level only once.' };
    defaultLevel = body.defaultLevel === undefined ? selectedLevels[0] : body.defaultLevel;
    if (!selectedLevels.includes(defaultLevel)) return { error: 'Please choose a suggested starting level from the selected levels.' };
  }
  return { text: body.text, supports: Array.from(new Set(supports)), selectedLevels: selectedLevels, defaultLevel: defaultLevel };
}

/* Validates topic or source limits for the unsaved quick-overview API endpoint. */
function validateOverviewInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Please paste some text or type a topic first.' };
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
  if (!text && !topic) return { error: 'Please paste some text or type a topic first.' };
  if (text.length > 6000) return { error: LONG_LESSON_MESSAGE };
  if (topic.length > 160) return { error: 'Please keep the topic to 160 characters or fewer.' };
  return { text: text, topic: topic };
}

/* Loads and confirms an existing lesson and its private edit key for teacher-only route handlers. */
async function findEditableLesson(req, res) {
  const code = normalizeCode(req.params.code);
  if (!code) {
    sendError(res, 404, UNKNOWN_CODE_MESSAGE);
    return null;
  }
  const lesson = await storage.getLessonByCode(code);
  const key = req.get('x-edit-key') || '';
  if (!lesson || !editKeyMatches(lesson.editKey, key)) {
    sendError(res, 403, 'We could not confirm this edit key. Please check the code and key, then try again.');
    return null;
  }
  return lesson;
}

/* Creates the complete Express application so production, Preview, and API tests share identical routes. */
function createApp() {
  const app = express();
  const adaptLimiter = createRateLimiter(12, 60 * 1000);
  const overviewLimiter = createRateLimiter(12, 60 * 1000);
  const writeLimiter = createRateLimiter(40, 60 * 1000);
  const readLimiter = createRateLimiter(90, 60 * 1000);

  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb', strict: true }));
  app.use('/api', function noStoreApiResponses(req, res, next) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  /* Reports a minimal unauthenticated success for managed readiness checks. */
  app.get('/api/health', function healthCheck(req, res) {
    res.status(200).json({ ok: true });
  });

  /* Returns an unsaved adapted lesson and a visible sample-mode flag when the provider key is absent. */
  app.post('/api/adapt', adaptLimiter, async function adaptLesson(req, res) {
    const input = validateAiText(req.body);
    if (input.error) return sendError(res, 400, input.error);
    try {
      const result = await generateAdaptedLesson(input.text, input.supports, input.selectedLevels, input.defaultLevel);
      return res.status(200).json(result);
    } catch (error) {
      return sendError(res, 502, AI_FRIENDLY_ERROR);
    }
  });

  /* Returns an unsaved quick-overview lesson without creating a code or storing student input. */
  app.post('/api/overview', overviewLimiter, async function createOverview(req, res) {
    const input = validateOverviewInput(req.body);
    if (input.error) return sendError(res, 400, input.error);
    try {
      const result = await generateOverview(input.text, input.topic);
      return res.status(200).json(Object.assign({}, result, { aiMode: true }));
    } catch (error) {
      return sendError(res, 502, AI_FRIENDLY_ERROR);
    }
  });

  /* Creates a draft and returns the code and edit key only to the teacher who submitted it. */
  app.post('/api/lessons', writeLimiter, async function createDraft(req, res) {
    try {
      const candidate = req.body && req.body.lesson;
      const lesson = await storage.createLesson(candidate);
      return res.status(201).json({ code: lesson.code, editKey: lesson.editKey });
    } catch (error) {
      return sendError(res, 400, 'Please check the lesson details and try saving again.');
    }
  });

  /* Saves teacher edits as a draft, preserving the server key and requiring a later publish action. */
  app.put('/api/lessons/:code', writeLimiter, async function updateDraft(req, res) {
    const existing = await findEditableLesson(req, res);
    if (!existing) return;
    try {
      const candidate = req.body && req.body.lesson;
      const updated = await storage.updateLesson(existing.code, candidate);
      if (!updated) return sendError(res, 404, UNKNOWN_CODE_MESSAGE);
      return res.status(200).json({ lesson: storage.withoutEditKey(updated) });
    } catch (error) {
      return sendError(res, 400, 'Please check the lesson details and try saving again.');
    }
  });

  /* Publishes a saved lesson only when the teacher has confirmed the accuracy review in the UI. */
  app.post('/api/lessons/:code/publish', writeLimiter, async function publishDraft(req, res) {
    const existing = await findEditableLesson(req, res);
    if (!existing) return;
    if (!req.body || req.body.reviewed !== true) return sendError(res, 400, REVIEW_MESSAGE);
    try {
      const published = await storage.publishLesson(existing.code);
      if (!published) return sendError(res, 404, UNKNOWN_CODE_MESSAGE);
      return res.status(200).json({ published: true, lesson: storage.withoutEditKey(published) });
    } catch (error) {
      if (error && error.code === 'NO_ENABLED_LEVEL') return sendError(res, 400, 'Please choose at least one way to present this lesson.');
      return sendError(res, 500, 'We could not publish this lesson just now. Please try again.');
    }
  });

  /* Returns only published lessons to students and omits every teacher edit key. */
  app.get('/api/lessons/:code', readLimiter, async function getPublishedLesson(req, res) {
    const code = normalizeCode(req.params.code);
    if (!code) return sendError(res, 404, UNKNOWN_CODE_MESSAGE);
    try {
      const lesson = await storage.getLessonByCode(code);
      if (!lesson) return sendError(res, 404, UNKNOWN_CODE_MESSAGE);
      if (lesson.status !== 'published') return sendError(res, 403, UNPUBLISHED_MESSAGE);
      return res.status(200).json({ lesson: storage.withoutEditKey(lesson) });
    } catch (error) {
      return sendError(res, 500, 'We could not open this lesson just now. Please try again.');
    }
  });

  /* Returns a teacher's saved lesson after edit-key verification, without echoing that key in JSON. */
  app.get('/api/lessons/:code/edit', readLimiter, async function getEditableLesson(req, res) {
    const lesson = await findEditableLesson(req, res);
    if (!lesson) return;
    return res.status(200).json({ lesson: storage.withoutEditKey(lesson) });
  });

  app.use(express.static(PUBLIC_DIR, { index: 'index.html', fallthrough: true }));

  /* Returns consistent JSON for missing API paths and a small text response for missing pages. */
  app.use(function handleNotFound(req, res) {
    if (req.path.startsWith('/api/')) return sendError(res, 404, 'This LessonEase request is not available.');
    return res.status(404).type('text/plain').send('Page not found.');
  });

  /* Translates malformed or oversized JSON requests into friendly messages without leaking details. */
  app.use(function handleRequestErrors(error, req, res, next) {
    if (res.headersSent) return next(error);
    if (error && (error.type === 'entity.too.large' || error.status === 413)) {
      return sendError(res, 413, 'This request is a little too large. Please shorten the lesson and try again.');
    }
    if (error && (error.type === 'entity.parse.failed' || error.status === 400)) {
      return sendError(res, 400, 'Please check the request details and try again.');
    }
    console.error('A LessonEase request could not be completed.');
    return sendError(res, 500, 'We could not complete this request just now. Please try again.');
  });

  return app;
}

/* Starts the server on the configured port for the managed Preview or container runtime. */
function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const app = createApp();
  return app.listen(port, '0.0.0.0', function onServerReady() {
    console.log('LessonEase is ready on port ' + port + '.');
  });
}

if (require.main === module) startServer();

module.exports = { createApp, createRateLimiter, editKeyMatches, normalizeCode };
