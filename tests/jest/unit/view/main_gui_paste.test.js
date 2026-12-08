/**
 * ============================================================================
 * Unit Tests - MainGUI: secret phrase pasted in the main window (plan 2.3)
 * ============================================================================
 * Location: www/js/view/main_gui.js (Renderer script), MainGUI.onMnemonicsPaste
 *
 * The pasted phrase is validated (Bip39Utils.ValidateMnemonics, through IPC)
 * in the language chosen by the user BEFORE any computation:
 *   - valid phrase: 'updateFields' is called with its entropy
 *   - invalid phrase: 'updateFields' is never called and the status bar shows
 *     one message per reason, with the wrong word and its position
 *   - the wrong word is a part of a secret: it is never traced
 *
 * Up to 0.5.36 an invalid phrase was ignored without any message, and a phrase
 * typed without its accents was rejected as "not the same language".
 *
 * The message of an invalid phrase (GuiUtils.GetInvalidMnemonicsMsg) is shared
 * with the error dialog of the Entropy Converter.
 *
 * The REAL 'main_gui.js' is loaded in a 'vm' sandbox (helpers/main_gui_sandbox.js),
 * the IPC calls use the REAL Bip39Utils and the REAL 'gui-msg-en.json'.
 * A new sandbox is created in each test (no shared state, no 'beforeAll').
 * ============================================================================
 */

// ============================================================================
// IMPORTS
// ============================================================================

const fs   = require('fs');
const path = require('path');

const { createMainGuiSandbox }        = require('./helpers/main_gui_sandbox.js');
const { PrettyLog, UNIT_TESTS_LOG_MODE } = require('@util/log/log_utils.js');
const { Bip39Utils, MNEMONICS_ERROR } = require('@crypto/bip39_utils.js');

// ============================================================================
// TEST FIXTURES
// ============================================================================

const L10N_DIR  = path.join(__dirname, '../../../../www/js/L10n');
const GUI_LANGS = ['en', 'fr'];

const WORD_COUNT_12 = 12;
const WORD_COUNT_15 = 15;
const SB_MSG_ID     = 'SB_item_message_id';

// Official BIP39 vector: entropy 00..00
const ABANDON_ABOUT         = 'abandon '.repeat(11) + 'about';
const ABANDON_ABOUT_ENTROPY = '0'.repeat(32);
const ABANDON_ABOUT_INDEXES = '0 '.repeat(11) + '3';               // 'about' = index 3
const WRONG_CHECKSUM_INDEXES = '0 '.repeat(11) + '2';              // same entropy, wrong checksum bits
const ABANDON_ZOO           = 'abandon '.repeat(11) + 'zoo';       // wrong checksum
const UNKNOWN_WORD          = 'abuot';
const UNKNOWN_PHRASE        = 'abandon '.repeat(11) + UNKNOWN_WORD; // 12th word unknown in every language
const INDEX_OUT_OF_RANGE    = '2048';
const OUT_OF_RANGE_PHRASE   = '0 '.repeat(11) + INDEX_OUT_OF_RANGE;
const ABANDON_15_WORDS      = 'abandon '.repeat(14) + 'address';

// Greek word which, without its accents, matches 2 words ('ποτέ' / 'πότε')
const GREEK_AMBIGUOUS_WORD = 'ποτε';

// French phrase with accented words (entropy chosen so that the phrase contains accents)
const FR_ENTROPY = 'e7a3c1f09b4d2e6a8c5f7b9d1e3a5c70';

const removeAccents = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '');

// ============================================================================
// HELPERS
// ============================================================================

// Sandbox with a word count and a phrase language, spies on 'updateFields' and the status bar
const createPasteSandbox = (lang, word_count = WORD_COUNT_12) => {
  const sandbox = createMainGuiSandbox();
  const { gui, K, el, attributes } = sandbox;

  attributes[K.WORD_COUNT]    = word_count;
  el(K.LANG_SELECT_ID).value  = lang;
  el(K.MNEMONICS_ID).value    = '';

  const update_calls = [];
  gui.updateFields = async (entropy) => { update_calls.push(entropy); };
  gui.setEntropySourceIsUserInput = async () => {};

  const statusbar_calls = [];
  const displayMessageInStatusbar = gui.displayMessageInStatusbar.bind(gui);
  gui.displayMessageInStatusbar = async (msg_id, args) => {
    statusbar_calls.push(msg_id);
    await displayMessageInStatusbar(msg_id, args);
  };

  const paste = (text) => gui.onMnemonicsPaste({
    preventDefault() {},
    clipboardData: { getData: () => text },
  });

  return {
    ...sandbox, update_calls, statusbar_calls, paste,
    statusbarText: () => el(SB_MSG_ID).value,
  };
};

const readGuiMessages = (gui_lang) =>
  JSON.parse(fs.readFileSync(path.join(L10N_DIR, `gui-msg-${gui_lang}.json`), 'utf8'));

const fieldsOf = (message) => (message.match(/\{\w+\}/g) || []).sort();

beforeAll(() => { PrettyLog.This.logMode = UNIT_TESTS_LOG_MODE; });

// ============================================================================
// VALID PHRASE
// ============================================================================

describe('onMnemonicsPaste - valid phrase', () => {
  test('official vector: updateFields called with its entropy, no error message', async () => {
    const sandbox = createPasteSandbox('EN');
    await sandbox.paste(ABANDON_ABOUT);

    expect(sandbox.update_calls).toEqual([ABANDON_ABOUT_ENTROPY]);
    expect(sandbox.gui.Entropy).toBe(ABANDON_ABOUT_ENTROPY);
    expect(sandbox.statusbar_calls).toEqual([]);
  });

  test('French phrase pasted without its accents: accepted in French', async () => {
    const phrase = Bip39Utils.EntropyToMnemonics(FR_ENTROPY, 'FR');
    expect(removeAccents(phrase)).not.toBe(phrase); // the fixture really has accents

    const sandbox = createPasteSandbox('FR');
    await sandbox.paste(removeAccents(phrase));

    expect(sandbox.update_calls).toEqual([FR_ENTROPY]);
    expect(sandbox.statusbar_calls).toEqual([]);
  });

  test('word indexes (decimal) are accepted, like in ValidateMnemonics', async () => {
    const sandbox = createPasteSandbox('EN');
    await sandbox.paste(ABANDON_ABOUT_INDEXES);

    expect(sandbox.update_calls).toEqual([ABANDON_ABOUT_ENTROPY]);
  });
});

// ============================================================================
// INVALID PHRASE
// ============================================================================

describe('onMnemonicsPaste - invalid phrase: updateFields never called', () => {
  test('wrong checksum: CHECKSUM message', async () => {
    const sandbox = createPasteSandbox('EN');
    await sandbox.paste(ABANDON_ZOO);

    expect(sandbox.update_calls).toEqual([]);
    console.warn('DBG', sandbox.statusbar_calls.length, String(sandbox.K.SEEDPHRASE_CHECKSUM_MSGID));
    expect(sandbox.statusbar_calls).toStrictEqual([sandbox.K.SEEDPHRASE_CHECKSUM_MSGID]);
  });

  test('word indexes with a wrong last index (checksum): CHECKSUM message', async () => {
    const sandbox = createPasteSandbox('EN');
    await sandbox.paste(WRONG_CHECKSUM_INDEXES);

    expect(sandbox.update_calls).toEqual([]);
    expect(sandbox.statusbar_calls).toStrictEqual([sandbox.K.SEEDPHRASE_CHECKSUM_MSGID]);
  });

  test('unknown word: message with the word and its position', async () => {
    const sandbox = createPasteSandbox('EN');
    await sandbox.paste(UNKNOWN_PHRASE);

    expect(sandbox.update_calls).toEqual([]);
    expect(sandbox.statusbar_calls).toStrictEqual([sandbox.K.SEEDPHRASE_UNKNOWN_WORD_MSGID]);
    expect(sandbox.statusbarText()).toContain(UNKNOWN_WORD);
    expect(sandbox.statusbarText()).toContain(String(WORD_COUNT_12));
  });

  test('index out of range: message with the index and its position', async () => {
    const sandbox = createPasteSandbox('EN');
    await sandbox.paste(OUT_OF_RANGE_PHRASE);

    expect(sandbox.update_calls).toEqual([]);
    expect(sandbox.statusbar_calls).toStrictEqual([sandbox.K.SEEDPHRASE_INDEX_OUT_OF_RANGE_MSGID]);
    expect(sandbox.statusbarText()).toContain(INDEX_OUT_OF_RANGE);
  });

  test('Greek word ambiguous without its accents: AMBIGUOUS_WORD message', async () => {
    const words = Bip39Utils.EntropyToMnemonics(ABANDON_ABOUT_ENTROPY, 'EL').split(' ');
    words[0] = GREEK_AMBIGUOUS_WORD;

    const sandbox = createPasteSandbox('EL');
    await sandbox.paste(words.join(' '));

    expect(sandbox.update_calls).toEqual([]);
    expect(sandbox.statusbar_calls).toStrictEqual([sandbox.K.SEEDPHRASE_AMBIGUOUS_WORD_MSGID]);
    expect(sandbox.statusbarText()).toContain(GREEK_AMBIGUOUS_WORD);
  });

  test('phrase of another language: NOT_SAME_LANG message', async () => {
    const sandbox = createPasteSandbox('EN');
    await sandbox.paste(Bip39Utils.EntropyToMnemonics(FR_ENTROPY, 'FR'));

    expect(sandbox.update_calls).toEqual([]);
    expect(sandbox.statusbar_calls).toStrictEqual([sandbox.K.NOT_SAME_LANG_MSGID]);
  });

  test('word count different from the current one: INVALID_WORD_COUNT message', async () => {
    const sandbox = createPasteSandbox('EN', WORD_COUNT_12);
    await sandbox.paste(ABANDON_15_WORDS);

    expect(sandbox.update_calls).toEqual([]);
    expect(sandbox.statusbar_calls).toStrictEqual([sandbox.K.INVALID_WORD_COUNT_MSGID]);
  });

  test('the wrong word is displayed but never traced', async () => {
    const sandbox = createPasteSandbox('EN');
    await sandbox.paste(UNKNOWN_PHRASE);

    expect(sandbox.statusbarText()).toContain(UNKNOWN_WORD);
    expect(sandbox.traces.length).toBeGreaterThan(0);
    sandbox.traces.forEach((trace) => expect(trace).not.toContain(UNKNOWN_WORD));
  });

  test('a valid paste after an invalid one is accepted', async () => {
    const sandbox = createPasteSandbox('EN');
    await sandbox.paste(ABANDON_ZOO);
    await sandbox.paste(ABANDON_ABOUT);

    expect(sandbox.update_calls).toEqual([ABANDON_ABOUT_ENTROPY]);
  });
});

// ============================================================================
// MESSAGES
// ============================================================================

describe('Status bar messages of an invalid phrase', () => {
  test('MNEMONICS_ERROR_REASON (Renderer) has the values of MNEMONICS_ERROR (bip39_utils.js)', () => {
    const { K } = createMainGuiSandbox();
    expect({ ...K.MNEMONICS_ERROR_REASON }).toEqual({ ...MNEMONICS_ERROR });
  });

  test('each reason has a message id', () => {
    const { K } = createMainGuiSandbox();
    Object.values(MNEMONICS_ERROR).forEach((reason) => {
      expect({ reason, msg_id: typeof K.MNEMONICS_ERROR_MSGIDS[reason] }).toEqual({ reason, msg_id: 'string' });
    });
  });

  test.each(GUI_LANGS)('gui-msg-%s.json: each message id exists, with the same {fields} as in English', (gui_lang) => {
    const { K } = createMainGuiSandbox();
    const messages    = readGuiMessages(gui_lang);
    const messages_en = readGuiMessages('en');
    const msg_ids     = [...new Set([...Object.values(K.MNEMONICS_ERROR_MSGIDS), K.NOT_SAME_LANG_MSGID])];

    msg_ids.forEach((msg_id) => {
      expect({ msg_id, type: typeof messages[msg_id] }).toEqual({ msg_id, type: 'string' });
      expect(messages[msg_id].trim()).not.toBe('');
      expect({ msg_id, fields: fieldsOf(messages[msg_id]) }).toEqual({ msg_id, fields: fieldsOf(messages_en[msg_id]) });
    });
  });
});

// ============================================================================
// GuiUtils: shared with the Entropy Converter (error dialog)
// ============================================================================

describe('GuiUtils - message of an invalid phrase', () => {
  test('FormatMessage replaces the {fields} given, keeps the others', () => {
    const { GuiUtils } = createMainGuiSandbox();
    expect(GuiUtils.FormatMessage("word {position}: '{word}' {other}", { word: 'abuot', position: 12 }))
      .toBe("word 12: 'abuot' {other}");
    expect(GuiUtils.FormatMessage('no field', undefined)).toBe('no field');
  });

  test.each([
    ['wrong checksum',          ABANDON_ZOO,         'SEEDPHRASE_CHECKSUM_MSGID'],
    ['unknown word',            UNKNOWN_PHRASE,      'SEEDPHRASE_UNKNOWN_WORD_MSGID'],
    ['index out of range',      OUT_OF_RANGE_PHRASE, 'SEEDPHRASE_INDEX_OUT_OF_RANGE_MSGID'],
  ])('%s: message id of the reason, with the word and its position', async (label, phrase, msg_id) => {
    const { GuiUtils, K } = createMainGuiSandbox();
    const validation = Bip39Utils.ValidateMnemonics(phrase, 'EN');
    const msg = await GuiUtils.GetInvalidMnemonicsMsg(phrase, validation);

    expect(msg.msg_id).toBe(K[msg_id]);
    expect({ ...msg.args }).toEqual({ word: validation.word, position: validation.position });
  });

  test('phrase of another language: NOT_SAME_LANG message id', async () => {
    const { GuiUtils, K } = createMainGuiSandbox();
    const phrase = Bip39Utils.EntropyToMnemonics(FR_ENTROPY, 'FR');
    const msg = await GuiUtils.GetInvalidMnemonicsMsg(phrase, Bip39Utils.ValidateMnemonics(phrase, 'EN'));

    expect(msg.msg_id).toBe(K.NOT_SAME_LANG_MSGID);
  });
});

// ============================================================================
// Plan 2.5: spaces of the pasted phrase
// ============================================================================

describe('onMnemonicsPaste - spaces (plan 2.5)', () => {
  const SPACED = [
    '  ' + ABANDON_ABOUT.split(' ').join('   ') + ' ',
    ABANDON_ABOUT.split(' ').join('\t'),
    ABANDON_ABOUT.split(' ').join('　'),
  ];

  test.each(SPACED)('phrase %j: accepted, same entropy', async (phrase) => {
    const sandbox = createPasteSandbox('EN');
    await sandbox.paste(phrase);

    expect(sandbox.update_calls).toEqual([ABANDON_ABOUT_ENTROPY]);
    expect(sandbox.statusbar_calls).toEqual([]);
  });

  test.each([...SPACED, ' \t ', '', 'abandon', undefined])(
    'GuiUtils.NormalizeMnemonics(%j) = Bip39Utils.NormalizeMnemonics (same rule in the Renderer)', (phrase) => {
      const { GuiUtils } = createMainGuiSandbox();
      expect(GuiUtils.NormalizeMnemonics(phrase)).toBe(Bip39Utils.NormalizeMnemonics(phrase));
    });
});

// ============================================================================
// Plan 2.7: entropy pasted with a '0x' prefix
// ============================================================================

describe('onEntropyPaste - 0x prefix (plan 2.7)', () => {
  // NB: up to 0.5.36 the 2 characters of the prefix made a full entropy too long: the paste was refused
  test('0x + the expected digits: accepted without the prefix', async () => {
    const sandbox = createPasteSandbox('EN');
    const { gui, K, attributes } = sandbox;
    const entropy = FR_ENTROPY; // 32 hex digits (12 words)
    attributes[K.EXPECTED_ENTROPY_DIGITS] = entropy.length;
    gui.Entropy = ABANDON_ABOUT_ENTROPY;

    await gui.onEntropyPaste({ preventDefault() {}, clipboardData: { getData: () => ' 0x' + entropy + ' ' } });

    expect(sandbox.update_calls).toEqual([entropy]);
  });
});
