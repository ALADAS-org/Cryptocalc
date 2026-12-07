/**
 * ============================================================================
 * E2E Tests - secret phrase pasted in the main window (plan 2.3)
 * ============================================================================
 * The pasted phrase is validated BEFORE any computation:
 *   - invalid phrase (wrong checksum, unknown word): the status bar shows the
 *     message of the reason (with the wrong word and its position), the
 *     entropy is unchanged
 *   - a French phrase pasted without its accents is accepted in French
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
        POLL_TIMEOUT } = require('./helpers/gui_actions.js');

const L10N_DIR   = path.join(__dirname, '../../../www/js/L10n');
const STATUS_BAR = '#SB_item_message_id';
const MNEMONICS  = 'mnemonics_id';

const WORDS         = 12;
const UNKNOWN_WORD  = 'abuot';
const ABANDON_ZOO   = 'abandon '.repeat(11) + 'zoo';            // wrong checksum
const UNKNOWN_PHRASE = 'abandon '.repeat(11) + UNKNOWN_WORD;    // 12th word unknown in every language
const ABANDON_ABOUT_ENTROPY = '0'.repeat(32);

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
});
