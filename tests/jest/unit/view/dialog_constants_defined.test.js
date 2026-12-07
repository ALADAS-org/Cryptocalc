/**
 * ============================================================================
 * Unit Tests - every dialog constant used is defined (plan 2.3)
 * ============================================================================
 * The dialogs are Renderer scripts loaded by '<script>' tags: a constant used
 * but never defined is only detected when the code runs (ReferenceError).
 *
 * Up to 0.5.36 'EntropyConverterDialog.onPasteText' (never called: a copy of
 * the translator's handler) used ECONVERTER_DIALOG_ERROR_MSG_ID,
 * ECONVERTER_DIALOG_INPUT_ID and ECONVERTER_DIALOG_INPUT_LANG_SELECT_ID,
 * which were never defined.
 * ============================================================================
 */
const fs   = require('fs');
const path = require('path');

const VIZJETS_DIR = path.join(__dirname, '../../../../www/vizjets');

// Dialog script and prefix of its own constants
const DIALOGS = [
  { file: 'entropy_converter_dialog/entropy_converter_dialog.js',               prefix: 'ECONVERTER_' },
  { file: 'secret_phrase_translator_dialog/secret_phrase_translator_dialog.js', prefix: 'TRANSLATOR_' },
];

const withoutComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('Dialog constants', () => {
  test.each(DIALOGS)('$file: every $prefix constant used is defined in the file', ({ file, prefix }) => {
    const source  = withoutComments(fs.readFileSync(path.join(VIZJETS_DIR, file), 'utf8'));
    const used    = new Set(source.match(new RegExp(`\\b${prefix}[A-Z0-9_]+\\b`, 'g')) || []);
    const defined = new Set([...source.matchAll(new RegExp(`\\bconst\\s+(${prefix}[A-Z0-9_]+)\\s*=`, 'g'))]
                              .map((match) => match[1]));

    expect(used.size).toBeGreaterThan(0);
    expect([...used].filter((name) => ! defined.has(name))).toEqual([]);
  });
});
