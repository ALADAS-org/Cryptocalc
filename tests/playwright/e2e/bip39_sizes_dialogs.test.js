/**
 * ============================================================================
 * E2E Tests - BIP39 sizes in the Tools dialogs and the Entropy source
 * ============================================================================
 * These are the places where the BIP39 sizes (12..24 words, 128..256 bits)
 * were hard-coded in the Renderer:
 *   - Tools / Entropy Converter: hexadecimal entropy -> secret phrase + size,
 *     only for the 5 BIP39 sizes
 *   - Tools / Secret phrase Translator: translation EN -> FR, and rejection of
 *     a word count which is not a BIP39 word count
 *   - Entropy tab (D6 dices source): the generated entropy has the size of
 *     the selected word count
 *   - Invalid secret phrase (unknown word, wrong checksum, plan 2.2): rejected
 *     by the Translator; the Entropy Converter stays usable
 * ============================================================================
 */
const { test, expect, waitForAppReady } = require('../setup.js');
const bip39 = require('bip39');
const { HEX64 } = require('./helpers/bip39_references.js');
const { readValue, pasteInField, selectWordCount, openSeedTab, clickMenuItem, localizedLabelRegex,
        POLL_TIMEOUT, UI_DELAY } = require('./helpers/gui_actions.js');

const BIP39_SIZES = [
  { words: 12, bits: 128 }, { words: 15, bits: 160 }, { words: 18, bits: 192 },
  { words: 21, bits: 224 }, { words: 24, bits: 256 },
];
const INVALID_HEX_DIGITS_LIST = [30, 34, 66]; // not a BIP39 entropy size (66: over 256 bits)
const ERROR_DIALOG = { MESSAGE: '.iziToast-message', OK: '.iziToast-buttons button' };
const INVALID_WORD_COUNTS  = [11, 13, 23];
// Menu items, found by their label in any language of the application (keys of gui-msg-xx.json)
const MENU = {
  ENTROPY_CONVERTER: localizedLabelRegex('EntropyConverterTool'),
  TRANSLATOR:        localizedLabelRegex('SecretPhraseTranslatorTool'),
};

const CONVERTER = {
  HEX:          '#econverter_hexadecimal_input_id',
  SECRET_PHRASE:'#econverter_secret_phrase_input_id',
  SIZE:         '#econverter_entropy_size_select_id',
  BASE64:       '#econverter_base64_input_id',
  LANG:         '#econverter_lang_select_id',
};
const TRANSLATOR = {
  INPUT:      'translator_input_id',
  OUTPUT_LANG:'#translator_output_lang_select_id',
  TRANSLATED: '#translator_translated_id',
  TRANSLATE:  '#translator_translate_btn_id',
  CLEAR:      '#translator_dialog_clear_btn_id',
  ERROR:      '#translator_error_msg_id',
};
const INVALID_COUNT_MSG = (count) => `Invalid mnemonics count: ${count}`;
const INVALID_PHRASE_MSG = 'Invalid secret phrase';
const ABANDON_ABOUT      = 'abandon '.repeat(11) + 'about';
const ABANDON_ABOUT_ENTROPY = '0'.repeat(32);
const INVALID_PHRASES    = {
  'unknown word':   'abandon '.repeat(11) + 'abuot',
  'wrong checksum': 'abandon '.repeat(11) + 'zoo',
};

const hexOfBits   = (bits) => HEX64.slice(0, bits / 4);
const phraseOf    = (words, wordlist = bip39.wordlists.english) =>
  bip39.entropyToMnemonic(hexOfBits(BIP39_SIZES.find((s) => s.words === words).bits), wordlist);
const wordsOfCount = (count) => phraseOf(24).split(' ').concat(phraseOf(24).split(' ')).slice(0, count).join(' ');

test.describe('BIP39 sizes - Tools dialogs and Entropy source', () => {
  test.beforeEach(async ({ page }) => {
    await waitForAppReady(page);
  });

  test('Entropy Converter: hexadecimal -> secret phrase and size, for the 5 BIP39 sizes only', async ({ page, electronApp }) => {
    expect(await clickMenuItem(electronApp, MENU.ENTROPY_CONVERTER)).toBeTruthy();
    await page.waitForTimeout(UI_DELAY);

    for (const { words, bits } of BIP39_SIZES) {
      await page.fill(CONVERTER.HEX, hexOfBits(bits));
      await expect.poll(() => readValue(page, CONVERTER.SECRET_PHRASE), { timeout: POLL_TIMEOUT }).toBe(phraseOf(words));
      expect(await readValue(page, CONVERTER.SIZE)).toBe(String(bits));
    }

    // Not a BIP39 size (plan 2.7): error dialog with the length, the previous values are kept
    // NB: up to 0.5.36 the other fields were cleared without any message
    const previous_base64 = await readValue(page, CONVERTER.BASE64);
    for (const digits of INVALID_HEX_DIGITS_LIST) {
      await page.fill(CONVERTER.HEX, (HEX64 + 'ab').slice(0, digits));
      await expect(page.locator(ERROR_DIALOG.MESSAGE)).toContainText(String(digits), { timeout: POLL_TIMEOUT });
      await page.click(ERROR_DIALOG.OK);
      await expect(page.locator(ERROR_DIALOG.MESSAGE)).toHaveCount(0, { timeout: POLL_TIMEOUT });
      expect(await readValue(page, CONVERTER.HEX)).toBe(HEX64);
      expect(await readValue(page, CONVERTER.SECRET_PHRASE)).toBe(phraseOf(24));
      expect(await readValue(page, CONVERTER.BASE64)).toBe(previous_base64);
    }

    // '0x' prefix (plan 2.7): removed, not counted (up to 0.5.36 its '0' was kept as a digit)
    await page.fill(CONVERTER.HEX, '0x' + hexOfBits(128));
    await expect.poll(() => readValue(page, CONVERTER.SECRET_PHRASE), { timeout: POLL_TIMEOUT }).toBe(phraseOf(12));
    expect(await readValue(page, CONVERTER.HEX)).toBe(hexOfBits(128));
  });

  test('Secret phrase Translator: EN -> FR, and only BIP39 word counts are accepted', async ({ page, electronApp }) => {
    expect(await clickMenuItem(electronApp, MENU.TRANSLATOR)).toBeTruthy();
    await page.waitForTimeout(UI_DELAY);

    // Paste (real gesture) then change the output language
    for (const { words } of BIP39_SIZES) {
      await page.click(TRANSLATOR.CLEAR);
      await pasteInField(page, TRANSLATOR.INPUT, phraseOf(words));
      await page.selectOption(TRANSLATOR.OUTPUT_LANG, 'FR');
      await expect.poll(() => readValue(page, TRANSLATOR.TRANSLATED), { timeout: POLL_TIMEOUT })
        .toBe(phraseOf(words, bip39.wordlists.french));
      expect(await readValue(page, TRANSLATOR.ERROR)).toBe('');
      await page.selectOption(TRANSLATOR.OUTPUT_LANG, 'EN');
    }

    // Word counts which are not BIP39 word counts: rejected, both when pasting and with [Translate]
    for (const count of INVALID_WORD_COUNTS) {
      await page.click(TRANSLATOR.CLEAR);
      await pasteInField(page, TRANSLATOR.INPUT, wordsOfCount(count));
      await expect.poll(() => readValue(page, TRANSLATOR.ERROR), { timeout: POLL_TIMEOUT }).toContain(INVALID_COUNT_MSG(count));

      await page.click(TRANSLATOR.CLEAR);
      await page.fill('#' + TRANSLATOR.INPUT, wordsOfCount(count));
      await page.click(TRANSLATOR.TRANSLATE);
      await expect.poll(() => readValue(page, TRANSLATOR.ERROR), { timeout: POLL_TIMEOUT }).toContain(INVALID_COUNT_MSG(count));
    }
  });

  test('Secret phrase Translator: an invalid phrase (unknown word, wrong checksum) is rejected', async ({ page, electronApp }) => {
    expect(await clickMenuItem(electronApp, MENU.TRANSLATOR)).toBeTruthy();
    await page.waitForTimeout(UI_DELAY);

    for (const [label, phrase] of Object.entries(INVALID_PHRASES)) {
      await page.click(TRANSLATOR.CLEAR);
      await page.fill('#' + TRANSLATOR.INPUT, phrase);
      await page.selectOption(TRANSLATOR.OUTPUT_LANG, 'FR');
      await page.click(TRANSLATOR.TRANSLATE);
      await expect.poll(() => readValue(page, TRANSLATOR.ERROR), { timeout: POLL_TIMEOUT, message: label })
        .toContain(INVALID_PHRASE_MSG);
      expect(await readValue(page, TRANSLATOR.TRANSLATED)).toBe('');
      await page.selectOption(TRANSLATOR.OUTPUT_LANG, 'EN');
    }

    // A valid phrase is still translated
    await page.click(TRANSLATOR.CLEAR);
    await pasteInField(page, TRANSLATOR.INPUT, ABANDON_ABOUT);
    await page.selectOption(TRANSLATOR.OUTPUT_LANG, 'FR');
    await expect.poll(() => readValue(page, TRANSLATOR.TRANSLATED), { timeout: POLL_TIMEOUT })
      .toBe(bip39.entropyToMnemonic(ABANDON_ABOUT_ENTROPY, bip39.wordlists.french));
  });

  test('Entropy Converter: changing the language of an invalid phrase leaves the dialog usable', async ({ page, electronApp }) => {
    expect(await clickMenuItem(electronApp, MENU.ENTROPY_CONVERTER)).toBeTruthy();
    await page.waitForTimeout(UI_DELAY);
    const initial_lang = await readValue(page, CONVERTER.LANG);

    await page.fill(CONVERTER.SECRET_PHRASE, INVALID_PHRASES['wrong checksum']);
    await page.selectOption(CONVERTER.LANG, 'FR');
    // Phrase and language unchanged
    await expect.poll(() => readValue(page, CONVERTER.LANG), { timeout: POLL_TIMEOUT }).toBe(initial_lang);
    expect(await readValue(page, CONVERTER.SECRET_PHRASE)).toBe(INVALID_PHRASES['wrong checksum']);

    // Still usable: hexadecimal -> secret phrase
    await page.fill(CONVERTER.HEX, hexOfBits(128));
    await expect.poll(() => readValue(page, CONVERTER.SECRET_PHRASE), { timeout: POLL_TIMEOUT }).toBe(phraseOf(12));
  });

  test('Entropy source (D6 dices): the entropy size follows the selected word count', async ({ page }) => {
    for (const { words, bits } of BIP39_SIZES) {
      await selectWordCount(page, words);
      await openSeedTab(page);
      await expect.poll(async () => (await readValue(page, '#entropy_id')).length, { timeout: POLL_TIMEOUT }).toBe(bits / 4);
      expect((await readValue(page, '#mnemonics_id')).split(' ')).toHaveLength(words);
    }
  });
});
