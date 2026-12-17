'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomBytes, randomInt, randomUUID } = require('node:crypto');

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const SUPPORT_IDS = new Set(['simpler-words', 'define-key-words', 'numbered-steps', 'short-summary', 'shorter-sections']);
const MAX_IMAGE_BYTES = 300 * 1024;
const DATA_FILE = process.env.LESSONEASE_DATA_FILE || path.join(__dirname, '..', 'data', 'lessons.json');
let writeQueue = Promise.resolve();

/* Checks that a value is a plain data object rather than an array or primitive. */
function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/* Ensures required text fields are trimmed, non-empty, and within their field-specific size limit. */
function cleanText(value, limit, allowEmpty) {
  if (typeof value !== 'string') throw new Error('Invalid lesson content.');
  const clean = value.trim();
  if ((!allowEmpty && clean.length === 0) || clean.length > limit) throw new Error('Invalid lesson content.');
  return clean;
}

/* Validates one stable lesson item id and rejects duplicates inside the Levels 1 and 2 data. */
function cleanLevelId(value, usedIds) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(value) || usedIds.has(value)) {
    throw new Error('Invalid lesson content.');
  }
  usedIds.add(value);
  return value;
}

/* Checks that an optional image is an allowed base64 data URL within the original-file size limit. */
function cleanImageData(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw new Error('Invalid lesson content.');
  const match = value.match(/^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/]*={0,2})$/i);
  if (!match || !match[2]) throw new Error('Invalid lesson image.');
  const bytes = Buffer.from(match[2], 'base64');
  const normalizedInput = match[2].replace(/=+$/, '');
  const normalizedOutput = bytes.toString('base64').replace(/=+$/, '');
  const mime = match[1].toLowerCase();
  const isPng = mime === 'png' && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isJpeg = (mime === 'jpg' || mime === 'jpeg') && bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const isWebp = mime === 'webp' && bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (normalizedInput !== normalizedOutput || bytes.length > MAX_IMAGE_BYTES || !(isPng || isJpeg || isWebp)) throw new Error('Invalid lesson image.');
  return value;
}

/* Returns the Level 3-only interpretation used for records created before the levels field existed. */
function legacyLevels() {
  return {
    levels: {
      1: { enabled: false, words: [], matching: [] },
      2: { enabled: false, phrases: [], questions: [] },
      3: { enabled: true }
    },
    defaultLevel: 3
  };
}

/* Validates word cards and their matching rows, including all ids, short meanings, and image data. */
function validateLevelOne(value, usedIds) {
  if (!isRecord(value) || typeof value.enabled !== 'boolean' || !Array.isArray(value.words) || !Array.isArray(value.matching)) {
    throw new Error('Invalid lesson content.');
  }
  if (value.enabled && (value.words.length < 5 || value.words.length > 10)) throw new Error('Invalid lesson content.');
  if (value.words.length > 10 || value.matching.length > 10) throw new Error('Invalid lesson content.');

  const wordIds = new Set();
  const words = value.words.map(function (entry) {
    if (!isRecord(entry)) throw new Error('Invalid lesson content.');
    const id = cleanLevelId(entry.id, usedIds);
    const word = cleanText(entry.word, 80, false);
    const meaning = cleanText(entry.meaning, 240, false);
    if (meaning.split(/\s+/).length > 8) throw new Error('Invalid lesson content.');
    const emoji = cleanText(entry.emoji, 32, false);
    const pictureDescription = cleanText(entry.pictureDescription, 240, false);
    const imageData = cleanImageData(entry.imageData);
    const wordRecord = { id: id, word: word, meaning: meaning, emoji: emoji, pictureDescription: pictureDescription };
    if (imageData) wordRecord.imageData = imageData;
    if (entry.teacherNote !== undefined && entry.teacherNote !== null) wordRecord.teacherNote = cleanText(entry.teacherNote, 500, true);
    wordIds.add(id);
    return wordRecord;
  });

  const matchingWordIds = new Set();
  const matching = value.matching.map(function (entry) {
    if (!isRecord(entry) || !Array.isArray(entry.distractorWordIds)) throw new Error('Invalid lesson content.');
    const id = cleanLevelId(entry.id, usedIds);
    if (typeof entry.wordId !== 'string' || !wordIds.has(entry.wordId) || matchingWordIds.has(entry.wordId)) throw new Error('Invalid lesson content.');
    if (entry.distractorWordIds.length < 1 || entry.distractorWordIds.length > 2) throw new Error('Invalid lesson content.');
    const distractorWordIds = entry.distractorWordIds.map(function (wordId) {
      if (typeof wordId !== 'string' || !wordIds.has(wordId) || wordId === entry.wordId) throw new Error('Invalid lesson content.');
      return wordId;
    });
    if (new Set(distractorWordIds).size !== distractorWordIds.length) throw new Error('Invalid lesson content.');
    matchingWordIds.add(entry.wordId);
    return { id: id, wordId: entry.wordId, distractorWordIds: distractorWordIds };
  });
  if (value.enabled && (matching.length !== words.length || matchingWordIds.size !== words.length)) throw new Error('Invalid lesson content.');
  return { enabled: value.enabled, words: words, matching: matching };
}

/* Validates phrase cards and their choice questions, including phrase length and answer references. */
function validateLevelTwo(value, usedIds) {
  if (!isRecord(value) || typeof value.enabled !== 'boolean' || !Array.isArray(value.phrases) || !Array.isArray(value.questions)) {
    throw new Error('Invalid lesson content.');
  }
  if (value.enabled && (value.phrases.length < 5 || value.phrases.length > 10)) throw new Error('Invalid lesson content.');
  if (value.phrases.length > 10 || value.questions.length > 20) throw new Error('Invalid lesson content.');

  const phraseIds = new Set();
  const phrases = value.phrases.map(function (entry) {
    if (!isRecord(entry)) throw new Error('Invalid lesson content.');
    const id = cleanLevelId(entry.id, usedIds);
    const text = cleanText(entry.text, 240, false);
    const wordCount = text.split(/\s+/).length;
    if (wordCount < 3 || wordCount > 6) throw new Error('Invalid lesson content.');
    const keyWord = cleanText(entry.keyWord, 80, false);
    if (!text.toLocaleLowerCase().includes(keyWord.toLocaleLowerCase())) throw new Error('Invalid lesson content.');
    const meaning = cleanText(entry.meaning, 240, false);
    if (meaning.split(/\s+/).length > 8) throw new Error('Invalid lesson content.');
    const emoji = cleanText(entry.emoji, 32, false);
    const pictureDescription = cleanText(entry.pictureDescription, 240, false);
    const imageData = cleanImageData(entry.imageData);
    const phraseRecord = { id: id, text: text, keyWord: keyWord, meaning: meaning, emoji: emoji, pictureDescription: pictureDescription };
    if (imageData) phraseRecord.imageData = imageData;
    phraseIds.add(id);
    return phraseRecord;
  });

  const questions = value.questions.map(function (entry) {
    if (!isRecord(entry) || !Array.isArray(entry.options) || typeof entry.phraseId !== 'string' || !phraseIds.has(entry.phraseId)) {
      throw new Error('Invalid lesson content.');
    }
    const id = cleanLevelId(entry.id, usedIds);
    if (entry.options.length < 2 || entry.options.length > 3) throw new Error('Invalid lesson content.');
    const options = entry.options.map(function (option) { return cleanText(option, 240, false); });
    if (!Number.isInteger(entry.correctIndex) || entry.correctIndex < 0 || entry.correctIndex >= options.length) throw new Error('Invalid lesson content.');
    return {
      id: id,
      phraseId: entry.phraseId,
      question: cleanText(entry.question, 600, false),
      options: options,
      correctIndex: entry.correctIndex,
      explanation: cleanText(entry.explanation, 800, false)
    };
  });
  if (value.enabled) {
    for (let phraseIndex = 0; phraseIndex < phrases.length; phraseIndex += 2) {
      const groupIds = new Set(phrases.slice(phraseIndex, phraseIndex + 2).map(function (phrase) { return phrase.id; }));
      if (!questions.some(function (question) { return groupIds.has(question.phraseId); })) throw new Error('Invalid lesson content.');
    }
  }
  return { enabled: value.enabled, phrases: phrases, questions: questions };
}

/* Validates level metadata, unique ids across the lesson, and an enabled starting level when one is chosen. */
function validateLevels(candidate, existingIds) {
  if (!Object.hasOwn(candidate, 'levels')) return legacyLevels();
  const levels = candidate.levels;
  if (!isRecord(levels) || !isRecord(levels[1]) || !isRecord(levels[2]) || !isRecord(levels[3]) || typeof levels[3].enabled !== 'boolean') {
    throw new Error('Invalid lesson content.');
  }
  const usedIds = new Set(existingIds || []);
  const first = validateLevelOne(levels[1], usedIds);
  const second = validateLevelTwo(levels[2], usedIds);
  const third = { enabled: levels[3].enabled };
  const defaultLevel = candidate.defaultLevel;
  if (![1, 2, 3].includes(defaultLevel)) throw new Error('Invalid lesson content.');
  const enabled = { 1: first.enabled, 2: second.enabled, 3: third.enabled };
  if (Object.values(enabled).some(Boolean) && !enabled[defaultLevel]) throw new Error('Invalid lesson content.');
  return { levels: { 1: first, 2: second, 3: third }, defaultLevel: defaultLevel };
}

/* Validates and copies lesson content while excluding all server-generated secret and timestamp fields. */
function validateLessonContent(candidate) {
  if (!isRecord(candidate)) throw new Error('Invalid lesson content.');

  const title = cleanText(candidate.title || 'Untitled lesson', 120, false);
  const original = cleanText(candidate.original, 6000, false);
  const summary = cleanText(candidate.summary, 1600, false);
  if (!Array.isArray(candidate.supports) || candidate.supports.length > 5) throw new Error('Invalid lesson content.');
  const supports = candidate.supports.map(function (support) {
    if (typeof support !== 'string' || !SUPPORT_IDS.has(support)) throw new Error('Invalid lesson content.');
    return support;
  });
  if (new Set(supports).size !== supports.length) throw new Error('Invalid lesson content.');

  if (!Array.isArray(candidate.sections) || candidate.sections.length < 1 || candidate.sections.length > 30) {
    throw new Error('Invalid lesson content.');
  }
  const sectionIds = new Set();
  const sections = candidate.sections.map(function (section) {
    if (!isRecord(section) || typeof section.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(section.id)) throw new Error('Invalid lesson content.');
    if (sectionIds.has(section.id)) throw new Error('Invalid lesson content.');
    sectionIds.add(section.id);
    if (!Array.isArray(section.steps) || section.steps.length > 12) throw new Error('Invalid lesson content.');
    const steps = section.steps.map(function (step) { return cleanText(step, 600, false); });
    return {
      id: section.id,
      title: cleanText(section.title, 140, false),
      text: cleanText(section.text, 6000, false),
      steps: steps
    };
  });

  if (!Array.isArray(candidate.vocabulary) || candidate.vocabulary.length > 60) throw new Error('Invalid lesson content.');
  const vocabulary = candidate.vocabulary.map(function (entry) {
    if (!isRecord(entry)) throw new Error('Invalid lesson content.');
    return {
      term: cleanText(entry.term, 120, false),
      definition: cleanText(entry.definition, 700, false)
    };
  });

  if (!Array.isArray(candidate.questions) || candidate.questions.length > 60) throw new Error('Invalid lesson content.');
  const questionIds = new Set();
  const questions = candidate.questions.map(function (item) {
    if (!isRecord(item) || typeof item.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(item.id)) throw new Error('Invalid lesson content.');
    if (questionIds.has(item.id) || !sectionIds.has(item.sectionId)) throw new Error('Invalid lesson content.');
    questionIds.add(item.id);
    if (!Array.isArray(item.options) || item.options.length < 3 || item.options.length > 4) throw new Error('Invalid lesson content.');
    const options = item.options.map(function (option) { return cleanText(option, 300, false); });
    if (!Number.isInteger(item.correctIndex) || item.correctIndex < 0 || item.correctIndex >= options.length) throw new Error('Invalid lesson content.');
    return {
      id: item.id,
      sectionId: item.sectionId,
      question: cleanText(item.question, 600, false),
      options: options,
      correctIndex: item.correctIndex,
      explanation: cleanText(item.explanation, 800, false)
    };
  });

  const levelData = validateLevels(candidate, Array.from(sectionIds).concat(Array.from(questionIds)));
  return Object.assign({
    status: candidate.status === 'published' ? 'published' : 'draft',
    title: title,
    original: original,
    supports: supports,
    summary: summary,
    vocabulary: vocabulary,
    sections: sections,
    questions: questions
  }, levelData);
}

/* Adds the implicit Level 3-only metadata to an older saved record without mutating storage. */
function withLegacyLevels(lesson) {
  const result = copyLesson(lesson);
  if (!Object.hasOwn(result, 'levels')) Object.assign(result, legacyLevels());
  return result;
}

/* Reads the JSON lesson collection and refuses to silently overwrite malformed data. */
async function readLessons() {
  const text = await fs.readFile(DATA_FILE, 'utf8');
  const lessons = JSON.parse(text);
  if (!Array.isArray(lessons)) throw new Error('Lesson storage is unavailable.');
  return lessons;
}

/* Writes a full JSON snapshot through a temporary file so readers never see a partial write. */
async function writeLessons(lessons) {
  const directory = path.dirname(DATA_FILE);
  const temporaryFile = DATA_FILE + '.tmp-' + randomUUID();
  await fs.mkdir(directory, { recursive: true });
  try {
    await fs.writeFile(temporaryFile, JSON.stringify(lessons, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    await fs.rename(temporaryFile, DATA_FILE);
  } catch (error) {
    await fs.rm(temporaryFile, { force: true }).catch(function () {});
    throw error;
  }
}

/* Queues JSON writes so simultaneous lesson saves cannot overwrite one another. */
function serializeWrite(operation) {
  const pending = writeQueue.then(operation, operation);
  writeQueue = pending.catch(function () {});
  return pending;
}

/* Generates a six-character lesson code from an alphabet that omits easily confused characters. */
function generateLessonCode() {
  let code = '';
  for (let index = 0; index < 6; index += 1) code += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
  return code;
}

/* Generates an unguessable URL-safe edit key that is shown only to the teacher. */
function generateEditKey() {
  return randomBytes(32).toString('base64url');
}

/* Clones a stored lesson so route handlers cannot mutate the in-memory read result by accident. */
function copyLesson(lesson) {
  return JSON.parse(JSON.stringify(lesson));
}

/* Creates a draft with a unique code and server-generated private key, then atomically persists it. */
async function createLesson(candidate) {
  const content = validateLessonContent(candidate);
  return serializeWrite(async function () {
    const lessons = await readLessons();
    let code = '';
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const suggestion = generateLessonCode();
      if (!lessons.some(function (lesson) { return lesson.code === suggestion; })) {
        code = suggestion;
        break;
      }
    }
    if (!code) throw new Error('A new lesson code could not be created.');
    const now = new Date().toISOString();
    const lesson = Object.assign({}, content, { code: code, editKey: generateEditKey(), status: 'draft', createdAt: now, updatedAt: now });
    lessons.push(lesson);
    await writeLessons(lessons);
    return copyLesson(lesson);
  });
}

/* Looks up a lesson by its normalized code and supplies legacy Level 3 metadata when needed. */
async function getLessonByCode(code) {
  const lessons = await readLessons();
  const lesson = lessons.find(function (entry) { return entry.code === code; });
  return lesson ? withLegacyLevels(lesson) : null;
}

/* Replaces teacher-editable content and returns the item to draft until a separate publish action. */
async function updateLesson(code, candidate) {
  const content = validateLessonContent(candidate);
  return serializeWrite(async function () {
    const lessons = await readLessons();
    const index = lessons.findIndex(function (entry) { return entry.code === code; });
    if (index < 0) return null;
    const existing = lessons[index];
    const lesson = Object.assign({}, content, {
      code: existing.code,
      editKey: existing.editKey,
      status: 'draft',
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString()
    });
    lessons[index] = lesson;
    await writeLessons(lessons);
    return copyLesson(lesson);
  });
}

/* Marks a lesson published only when validated metadata enables at least one support level. */
async function publishLesson(code) {
  return serializeWrite(async function () {
    const lessons = await readLessons();
    const index = lessons.findIndex(function (entry) { return entry.code === code; });
    if (index < 0) return null;
    const content = validateLessonContent(lessons[index]);
    if (!content.levels[1].enabled && !content.levels[2].enabled && !content.levels[3].enabled) {
      const error = new Error('At least one support level must be enabled before publishing.');
      error.code = 'NO_ENABLED_LEVEL';
      throw error;
    }
    lessons[index] = Object.assign({}, lessons[index], content, { status: 'published', updatedAt: new Date().toISOString() });
    await writeLessons(lessons);
    return withLegacyLevels(lessons[index]);
  });
}

/* Removes the server-only key and supplies a Level 3-only view for legacy records. */
function withoutEditKey(lesson) {
  if (!lesson) return null;
  const result = withLegacyLevels(lesson);
  delete result.editKey;
  return result;
}

module.exports = {
  CODE_ALPHABET,
  CODE_PATTERN,
  MAX_IMAGE_BYTES,
  validateLessonContent,
  createLesson,
  getLessonByCode,
  updateLesson,
  publishLesson,
  withoutEditKey
};
