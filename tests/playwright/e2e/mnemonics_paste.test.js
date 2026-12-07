/**
 * ============================================================================
 * E2E Tests - secret phrase pasted in the main window (plan 2.3)
 * ============================================================================
 * The pasted phrase is validated BEFORE any computation:
 *   - invalid phrase (wrong checksum, unknown word): the status bar shows the
 *     message of the reason (with the wrong word and its position), the
 *     entropy is unchanged
 *   - a French phrase pasted without its accents is accepted in French
 *   - a phrase with several spaces, tabs or ideographic spaces is accepted (plan 2.5)
 *   - Tools / Secret phrase Translator: an invalid word index gives the message of
 *     its reason, not '**ERROR** in hex_utils.binaryToHex' (plan 2.5)
 *   - Tools / Entropy Converter: the pasted text is a whole phrase (never a part
 *     of the phrase), validated; if it is invalid (e.g. a single word), an error
 *     dialog (iziToast) gives the reason and the phrase and the other fields keep
 *     their previous values
 *
 * Up to 0.5.36 an invalid phrase was ignored without any message, and a phrase
 * without its accents was rejected as "not the same language".
 * Messages are matched in any language of the application (gui-msg-xx.json).
 *
 * NB: after the entropy is pasted, the fields are computed asynchronously; until
 *     then a paste in the phrase field is ignored and the status bar is cleared
 *     at the end: the paste is repeated until the expected result ('toPass').
 * ============================================================================
 */
const fs    = require('fs');
const path  = require('path');
const bip39 = require('bip39');
const { test, expect, waitForAppReady } = require('../setup.js');
const { ENTROPY } = require('./helpers/bip39_references.js');
const { IDS, readValue, pasteInField, selectWordCount, selectSecretPhraseLang, pasteEntropy,
        clickMenuItem, localizedLabelRegex, POLL_TIMEOUT, UI_DELAY } = require('./helpers/gui_actions.js');

const L10N_DIR   = path.join(__dirname, '../../../www/js/L10n');
const STATUS_BAR = '#SB_item_message_id';
const MNEMONICS  = 'mnemonics_id';

const WORDS         = 12;
const UNKNOWN_WORD  = 'abuot';
const ABANDON_ZOO   = 'abandon '.repeat(11) + 'zoo';            // wrong checksum
const UNKNOWN_PHRASE = 'abandon '.repeat(11) + UNKNOWN_WORD;    // 12th word unknown in every language
const ABANDON_ABOUT_ENTROPY = '0'.repeat(32);

const CONVERTER = {
  HEX:           '#econverter_hexadecimal_input_id',
  SECRET_PHRASE: 'econverter_secret_phrase_input_id',
};
const ERROR_DIALOG = { MESSAGE: '.iziToast-message', OK: '.iziToast-buttons button' };

// Pastes 'text' in the field 'id': all its text selected, or the caret in the middle ('inside')
const pasteOverField = (page, id, text, inside = false) => page.evaluate(({ id, text, inside }) => {
  const field = document.getElementById(id);
  field.focus();
  if (inside) field.setSelectionRange(field.value.length / 2, field.value.length / 2);
  else        field.select();
  const clipboard = new DataTransfer();
  clipboard.setData('text', text);
  field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true }));
}, { id, text, inside });

// Pastes 'text' in the phrase field until 'check' succeeds
const pasteUntil = (page, text, check) => expect(async () => {
  await pasteInField(page, MNEMONICS, text);
  await check();
}).toPass({ timeout: POLL_TIMEOUT });

const removeAccents = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '');

// Regex matching the message 'msg_id' in any language, its '{fields}' replaced by 'args'
const localizedMessageRegex = (msg_id, args = {}) => {
  const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const messages = fs.readdirSync(L10N_DIR)
    .filter((file) => /^gui-msg-[a-z]+\.json$/.test(file))
    .map((file) => JSON.parse(fs.readFileSync(path.join(L10N_DIR, file), 'utf8'))[msg_id])
    .filter((message) => typeof message === 'string')
    .map((message) => message.replace(/\{(\w+)\}/g, (field, name) => (name in args) ? String(args[name]) : field));
  if (messages.length === 0) throw new Error(`No localized message for '${msg_id}' in ${L10N_DIR}`);
  return new RegExp('^(' + messages.map((message) => escape(message.trim())).join('|') + ')$');
};

test.describe('Secret phrase pasted in the main window', () => {
  test('invalid phrase: message of the reason, entropy unchanged', async ({ page }) => {
    await waitForAppReady(page);
    await selectWordCount(page, WORDS);
    await selectSecretPhraseLang(page, 'EN');
    await pasteEntropy(page, ENTROPY[WORDS]);

    await pasteUntil(page, ABANDON_ZOO, async () =>
      expect(await readValue(page, STATUS_BAR)).toMatch(localizedMessageRegex('SEEDPHRASE_CHECKSUM_MSGID')));
    expect(await readValue(page, '#' + IDS.ENTROPY)).toBe(ENTROPY[WORDS]);

    await pasteUntil(page, UNKNOWN_PHRASE, async () =>
      expect(await readValue(page, STATUS_BAR))
        .toMatch(localizedMessageRegex('SEEDPHRASE_UNKNOWN_WORD_MSGID', { word: UNKNOWN_WORD, position: WORDS })));
    expect(await readValue(page, '#' + IDS.ENTROPY)).toBe(ENTROPY[WORDS]);
  });

  test('French phrase pasted without its accents: accepted in French', async ({ page }) => {
    const phrase = removeAccents(bip39.entropyToMnemonic(ENTROPY[WORDS], bip39.wordlists.french));

    await waitForAppReady(page);
    await selectWordCount(page, WORDS);
    await selectSecretPhraseLang(page, 'FR');
    await pasteEntropy(page, ABANDON_ABOUT_ENTROPY);

    await pasteUntil(page, phrase, async () =>
      expect(await readValue(page, '#' + IDS.ENTROPY)).toBe(ENTROPY[WORDS]));
  });

  test('Entropy Converter: invalid phrase -> error dialog, previous values kept', async ({ page, electronApp }) => {
    const hex    = ENTROPY[WORDS];
    const phrase = bip39.entropyToMnemonic(hex);

    await waitForAppReady(page);
    expect(await clickMenuItem(electronApp, localizedLabelRegex('EntropyConverterTool'))).toBeTruthy();
    await page.waitForTimeout(UI_DELAY);
    await page.fill(CONVERTER.HEX, hex);
    await expect.poll(() => readValue(page, '#' + CONVERTER.SECRET_PHRASE), { timeout: POLL_TIMEOUT }).toBe(phrase);

    const invalid_cases = [
      { text: ABANDON_ZOO,    message: localizedMessageRegex('SEEDPHRASE_CHECKSUM_MSGID') },
      { text: UNKNOWN_PHRASE, message: localizedMessageRegex('SEEDPHRASE_UNKNOWN_WORD_MSGID', { word: UNKNOWN_WORD, position: WORDS }) },
      // No partial paste: a single word pasted inside the phrase is a phrase of 1 word
      { text: 'abandon',      message: localizedMessageRegex('INVALID_WORD_COUNT_MSGID'), inside: true },
    ];
    for (const { text, message, inside } of invalid_cases) {
      await pasteOverField(page, CONVERTER.SECRET_PHRASE, text, inside);
      await expect(page.locator(ERROR_DIALOG.MESSAGE)).toHaveText(message, { timeout: POLL_TIMEOUT });
      await page.click(ERROR_DIALOG.OK);
      await expect(page.locator(ERROR_DIALOG.MESSAGE)).toHaveCount(0, { timeout: POLL_TIMEOUT });
      expect(await readValue(page, '#' + CONVERTER.SECRET_PHRASE)).toBe(phrase);
      expect(await readValue(page, CONVERTER.HEX)).toBe(hex);
    }

    // Valid phrase: replaces the phrase, the hexadecimal entropy is computed
    await pasteOverField(page, CONVERTER.SECRET_PHRASE, 'abandon '.repeat(11) + 'about');
    await expect.poll(() => readValue(page, CONVERTER.HEX), { timeout: POLL_TIMEOUT }).toBe(ABANDON_ABOUT_ENTROPY);
    await expect(page.locator(ERROR_DIALOG.MESSAGE)).toHaveCount(0);
  });

  test('phrase with several spaces, tabs and ideographic spaces: accepted (plan 2.5)', async ({ page }) => {
    const words  = bip39.entropyToMnemonic(ENTROPY[WORDS]).split(' ');
    const spaced = '  ' + words.slice(0, 4).join('   ') + '\t' + words.slice(4, 8).join('\t') + '\u3000' + words.slice(8).join('\u3000') + ' ';

    await waitForAppReady(page);
    await selectWordCount(page, WORDS);
    await selectSecretPhraseLang(page, 'EN');
    await pasteEntropy(page, ABANDON_ABOUT_ENTROPY);

    await pasteUntil(page, spaced, async () =>
      expect(await readValue(page, '#' + IDS.ENTROPY)).toBe(ENTROPY[WORDS]));
  });

  test('Secret phrase Translator: word index over 2047 -> message of the reason (plan 2.5)', async ({ page, electronApp }) => {
    const TRANSLATOR = { INPUT: 'translator_input_id', OUTPUT_LANG: '#translator_output_lang_select_id', ERROR: '#translator_error_msg_id' };
    const INDEX_OUT_OF_RANGE = '9999';

    await waitForAppReady(page);
    expect(await clickMenuItem(electronApp, localizedLabelRegex('SecretPhraseTranslatorTool'))).toBeTruthy();
    await page.waitForTimeout(UI_DELAY);
    await pasteInField(page, TRANSLATOR.INPUT, '0 '.repeat(WORDS - 1) + INDEX_OUT_OF_RANGE);
    await page.selectOption(TRANSLATOR.OUTPUT_LANG, 'FR');

    await expect.poll(() => readValue(page, TRANSLATOR.ERROR), { timeout: POLL_TIMEOUT })
      .toMatch(localizedMessageRegex('SEEDPHRASE_INDEX_OUT_OF_RANGE_MSGID', { word: INDEX_OUT_OF_RANGE, position: WORDS }));
  });
});
