/**
 * ============================================================================
 * Unit tests - Secret phrase validation (plan 2.2)
 * ============================================================================
 * Bip39Utils.ValidateMnemonics( mnemonics, lang ) -> { valid, reason, word, position }
 * Bip39Utils.MnemonicsToEntropyInfo throws if the phrase is invalid
 * Bip39Utils.CheckMnemonics relies on the same validation
 *
 * Up to 0.5.34 the checksum was never checked, an unknown word gave the index -1
 * (wrong entropy), an index above 2047 shifted the following bits, an undefined
 * phrase was replaced by a hard-coded phrase, and 2 Cryptocalc wordlists lost data:
 *   - Greek: 10 pairs of words only differ by their accents (first one found won)
 *   - Latin: 2 words ended with a space
 * ============================================================================
 */
const crypto = require('crypto');
const bip39  = require('bip39');

const { PrettyLog, UNIT_TESTS_LOG_MODE } = require('@util/log/log_utils.js');
const { Bip39Utils, MNEMONICS_ERROR, ENTROPY_ERROR } = require('@crypto/bip39_utils.js');
const { ENTROPY_HEX, BIP39_WORD_COUNTS, BIP39_SIZES } = require('@crypto/const_wallet.js');
const { LANG }                           = require('@www/js/const_keywords.js');

const SUPPORTED_LANGS = ['EN', 'DE', 'FR', 'ES', 'IT', 'CS', 'PT', 'JP', 'KO', 'SC', 'TC',
                         'EO', 'RU', 'LA', 'EL', 'HI', 'GU', 'BN'];
const WORDLIST_SIZE      = 2048;
const BITS_PER_HEX_DIGIT = 4;
const BITS_PER_BYTE      = 8;
const RANDOM_PHRASES_PER_LANG = 20;
const ALTERED_PHRASES_COUNT   = 1000;

// Official BIP39 test vectors (English)
const OFFICIAL_VECTORS = [
  { entropy: '00000000000000000000000000000000',
    mnemonics: 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about' },
  { entropy: '7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f',
    mnemonics: 'legal winner thank year wave sausage worth useful legal winner thank yellow' },
  { entropy: '80808080808080808080808080808080',
    mnemonics: 'letter advice cage absurd amount doctor acoustic avoid letter advice cage above' },
  { entropy: 'ffffffffffffffffffffffffffffffff',
    mnemonics: 'zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo wrong' },
  { entropy: '000000000000000000000000000000000000000000000000',
    mnemonics: 'abandon '.repeat(17) + 'agent' },
  { entropy: '0000000000000000000000000000000000000000000000000000000000000000',
    mnemonics: 'abandon '.repeat(23) + 'art' },
  { entropy: 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
    mnemonics: 'zoo '.repeat(23) + 'vote' },
];
const ABANDON_ABOUT   = OFFICIAL_VECTORS[0].mnemonics;
const ABANDON_ZOO     = 'abandon '.repeat(11) + 'zoo';                       // wrong checksum
const UNKNOWN_WORD    = 'abuot';
const UNKNOWN_PHRASE  = ABANDON_ABOUT.replace(/ about$/, ' ' + UNKNOWN_WORD); // 12th word unknown
const ABANDON_ABOUT_INDEXES = '0 0 0 0 0 0 0 0 0 0 0 3';                     // 'about' = index 3

// Greek words which only differ by their accents (index in the Cryptocalc Greek wordlist)
const GREEK_POTE = { accented_1: 'ποτέ', index_1: 1468, accented_2: 'πότε', index_2: 1535, unaccented: 'ποτε' };

const randomEntropy  = (bits) => crypto.randomBytes(bits / BITS_PER_BYTE).toString('hex');
const entropyBitsOf  = (word_count) => BIP39_SIZES[word_count].entropy_bits;
const wordIndexes    = (phrase, lang) => phrase.split(' ').map((word) => Bip39Utils.LookupWordIndex(word, lang).index);
const removeAccents  = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '');

// Same entropy, last word with its lowest bit flipped: the lowest bit is always a checksum bit
const withWrongChecksum = (phrase, lang) => {
  const words = phrase.split(' ');
  const last  = Bip39Utils.LookupWordIndex(words[words.length - 1], lang).index;
  words[words.length - 1] = Bip39Utils.GetBIP39Dictionary(lang)[last ^ 1];
  return words.join(' ');
};

beforeAll(() => { PrettyLog.This.logMode = UNIT_TESTS_LOG_MODE; });

describe('ValidateMnemonics - official BIP39 vectors', () => {
  test.each(OFFICIAL_VECTORS)('$mnemonics', ({ entropy, mnemonics }) => {
    expect(bip39.entropyToMnemonic(entropy)).toBe(mnemonics); // the vector itself
    expect(Bip39Utils.ValidateMnemonics(mnemonics, 'EN')).toEqual({ valid: true });
    expect(Bip39Utils.MnemonicsToEntropyInfo(mnemonics, 'EN')[ENTROPY_HEX]).toBe(entropy);
  });

  test('a phrase given as word indexes is valid and gives the same entropy', () => {
    expect(Bip39Utils.ValidateMnemonics(ABANDON_ABOUT_INDEXES, 'EN')).toEqual({ valid: true });
    expect(Bip39Utils.MnemonicsToEntropyInfo(ABANDON_ABOUT_INDEXES, 'EN')[ENTROPY_HEX])
      .toBe(OFFICIAL_VECTORS[0].entropy);
  });
});

describe('ValidateMnemonics - reasons', () => {
  test("'abandon x11 zoo': CHECKSUM", () => {
    expect(Bip39Utils.ValidateMnemonics(ABANDON_ZOO, 'EN')).toEqual({ valid: false, reason: MNEMONICS_ERROR.CHECKSUM });
  });

  test('unknown word: UNKNOWN_WORD, with the word and its position (1 = first word)', () => {
    expect(Bip39Utils.ValidateMnemonics(UNKNOWN_PHRASE, 'EN'))
      .toEqual({ valid: false, reason: MNEMONICS_ERROR.UNKNOWN_WORD, word: UNKNOWN_WORD, position: 12 });
  });

  test.each(['2048', '5000'])('index %s: INDEX_OUT_OF_RANGE', (index) => {
    const phrase = ABANDON_ABOUT_INDEXES.replace(/^0 /, index + ' ');
    expect(Bip39Utils.ValidateMnemonics(phrase, 'EN'))
      .toEqual({ valid: false, reason: MNEMONICS_ERROR.INDEX_OUT_OF_RANGE, word: index, position: 1 });
  });

  test.each([1, 11, 13, 23, 25])('%i words: WORD_COUNT', (count) => {
    const phrase = Array(count).fill('abandon').join(' ');
    expect(Bip39Utils.ValidateMnemonics(phrase, 'EN')).toEqual({ valid: false, reason: MNEMONICS_ERROR.WORD_COUNT });
  });

  test.each([[''], [undefined], [null]])('no phrase (%p): WORD_COUNT', (phrase) => {
    expect(Bip39Utils.ValidateMnemonics(phrase, 'EN')).toEqual({ valid: false, reason: MNEMONICS_ERROR.WORD_COUNT });
  });

  test('the language defaults to English', () => {
    expect(Bip39Utils.ValidateMnemonics(ABANDON_ABOUT)).toEqual({ valid: true });
  });
});

describe('Every language', () => {
  // Guard of the Greek and Latin wordlists: every word gives back its own index
  test.each(SUPPORTED_LANGS)('%s: each of the 2048 words gives its own index', (lang) => {
    const wordlist = Bip39Utils.GetBIP39Dictionary(lang);
    expect(wordlist).toHaveLength(WORDLIST_SIZE);
    const wrong = wordlist.filter((word, index) => Bip39Utils.LookupWordIndex(word, lang).index !== index);
    expect(wrong).toEqual([]);
  });

  test.each(SUPPORTED_LANGS)('%s: no word contains a whitespace', (lang) => {
    expect(Bip39Utils.GetBIP39Dictionary(lang).filter((word) => /\s/.test(word))).toEqual([]);
  });

  test.each(SUPPORTED_LANGS)('%s: random entropy -> phrase -> valid, same entropy; wrong checksum detected', (lang) => {
    for (let i = 0; i < RANDOM_PHRASES_PER_LANG; i++) {
      const word_count = BIP39_WORD_COUNTS[i % BIP39_WORD_COUNTS.length];
      const entropy    = randomEntropy(entropyBitsOf(word_count));
      const phrase     = Bip39Utils.EntropyToMnemonics(entropy, lang);
      expect({ lang, entropy, result: Bip39Utils.ValidateMnemonics(phrase, lang) })
        .toEqual({ lang, entropy, result: { valid: true } });
      expect(Bip39Utils.MnemonicsToEntropyInfo(phrase, lang)[ENTROPY_HEX]).toBe(entropy);
      expect(Bip39Utils.ValidateMnemonics(withWrongChecksum(phrase, lang), lang).reason).toBe(MNEMONICS_ERROR.CHECKSUM);
    }
  });
});

describe('Accents', () => {
  test.each(['FR', 'ES'])('%s: phrases with and without accents are valid and give the same entropy', (lang) => {
    const accented = Bip39Utils.GetBIP39Dictionary(lang).filter((word) => removeAccents(word) !== word);
    expect(accented.length).toBeGreaterThan(0);
    accented.forEach((word) => {
      expect({ word, index: Bip39Utils.LookupWordIndex(removeAccents(word), lang).index })
        .toEqual({ word, index: Bip39Utils.GetBIP39Dictionary(lang).indexOf(word) });
    });
    for (let i = 0; i < RANDOM_PHRASES_PER_LANG; i++) {
      const entropy = randomEntropy(entropyBitsOf(24));
      const phrase  = removeAccents(Bip39Utils.EntropyToMnemonics(entropy, lang));
      expect(Bip39Utils.MnemonicsToEntropyInfo(phrase, lang)[ENTROPY_HEX]).toBe(entropy);
    }
  });

  test('Greek: words which only differ by their accents are found with their accents', () => {
    expect(Bip39Utils.LookupWordIndex(GREEK_POTE.accented_1, 'EL')).toEqual({ index: GREEK_POTE.index_1 });
    expect(Bip39Utils.LookupWordIndex(GREEK_POTE.accented_2, 'EL')).toEqual({ index: GREEK_POTE.index_2 });
  });

  test('Greek: such a word typed without accents is AMBIGUOUS_WORD', () => {
    expect(Bip39Utils.LookupWordIndex(GREEK_POTE.unaccented, 'EL')).toEqual({ reason: MNEMONICS_ERROR.AMBIGUOUS_WORD });
  });
});

describe('Agreement with the bip39 library', () => {
  test(`${ALTERED_PHRASES_COUNT} random English phrases with one word replaced`, () => {
    const english = bip39.wordlists.english;
    let invalid_count = 0;
    for (let i = 0; i < ALTERED_PHRASES_COUNT; i++) {
      const word_count = BIP39_WORD_COUNTS[i % BIP39_WORD_COUNTS.length];
      const words = bip39.entropyToMnemonic(randomEntropy(entropyBitsOf(word_count))).split(' ');
      words[crypto.randomInt(word_count)] = english[crypto.randomInt(WORDLIST_SIZE)];
      const phrase = words.join(' ');
      const valid  = Bip39Utils.ValidateMnemonics(phrase, 'EN').valid;
      expect({ phrase, valid }).toEqual({ phrase, valid: bip39.validateMnemonic(phrase) });
      if (! valid) invalid_count++;
    }
    expect(invalid_count).toBeGreaterThan(0); // the alterations do produce invalid phrases
  });
});

describe('MnemonicsToEntropyInfo throws if the phrase is invalid', () => {
  test('error with the reason and the position, the word is NOT in the message (secret)', () => {
    let error;
    try { Bip39Utils.MnemonicsToEntropyInfo(UNKNOWN_PHRASE, 'EN'); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(Error);
    expect({ reason: error.reason, position: error.position })
      .toEqual({ reason: MNEMONICS_ERROR.UNKNOWN_WORD, position: 12 });
    expect(error.message).toContain(MNEMONICS_ERROR.UNKNOWN_WORD);
    expect(error.message).not.toContain(UNKNOWN_WORD);
    UNKNOWN_PHRASE.split(' ').forEach((word) => expect(error.message).not.toContain(word));
  });

  test('wrong checksum: CHECKSUM', () => {
    expect(() => Bip39Utils.MnemonicsToEntropyInfo(ABANDON_ZOO, 'EN'))
      .toThrow(expect.objectContaining({ reason: MNEMONICS_ERROR.CHECKSUM }));
  });

  test('no phrase: throws (formerly replaced by a hard-coded phrase)', () => {
    expect(() => Bip39Utils.MnemonicsToEntropyInfo(undefined, 'EN'))
      .toThrow(expect.objectContaining({ reason: MNEMONICS_ERROR.WORD_COUNT }));
  });
});

describe('CheckMnemonics relies on the same validation', () => {
  const options = (word_count) => ({ [LANG]: 'EN', word_count });

  test('valid phrase with the expected word count: true', () => {
    expect(Bip39Utils.CheckMnemonics(ABANDON_ABOUT, options(12))).toBe(true);
  });

  test('wrong checksum: false (formerly true: only the words were checked)', () => {
    expect(Bip39Utils.CheckMnemonics(ABANDON_ZOO, options(12))).toBe(false);
  });

  test('unknown word or other word count: false', () => {
    expect(Bip39Utils.CheckMnemonics(UNKNOWN_PHRASE, options(12))).toBe(false);
    expect(Bip39Utils.CheckMnemonics(ABANDON_ABOUT, options(24))).toBe(false);
  });

  test('word indexes of the phrase are those of the reference wordlist (EN)', () => {
    expect(wordIndexes(ABANDON_ABOUT, 'EN')).toEqual(ABANDON_ABOUT_INDEXES.split(' ').map(Number));
  });
});

// Plan 2.3: words looked up like in ValidateMnemonics; '' when no language matches
// NB: up to 0.5.36 the accents were compared and the last language tried (BN) was returned
describe('GuessMnemonicsLang (plan 2.3)', () => {
  // Deterministic entropies (no flaky test): SHA256 of '<lang>-<i>', 128 bits
  const GUESS_PHRASES_PER_LANG = 5;
  const fixedEntropy = (lang, i) => crypto.createHash('sha256').update(`${lang}-${i}`).digest('hex').slice(0, 32);
  // Traditional Chinese: a phrase whose characters are all in the Simplified Chinese wordlist
  // is guessed 'SC' (first in SUPPORTED_LANGS): the main window validates in its own language first
  const GUESSABLE_LANGS = SUPPORTED_LANGS.filter((lang) => lang !== 'TC');

  test.each(GUESSABLE_LANGS)('%s: phrases with and without accents are guessed in their language', (lang) => {
    for (let i = 0; i < GUESS_PHRASES_PER_LANG; i++) {
      const phrase = Bip39Utils.EntropyToMnemonics(fixedEntropy(lang, i), lang);
      expect({ i, lang: Bip39Utils.GuessMnemonicsLang(phrase) }).toEqual({ i, lang });
      expect({ i, lang: Bip39Utils.GuessMnemonicsLang(removeAccents(phrase)) }).toEqual({ i, lang });
    }
  });

  test('French phrase without its accents: FR (formerly BN)', () => {
    const phrase = removeAccents(Bip39Utils.EntropyToMnemonics(fixedEntropy('FR-accents', 0), 'FR'));
    expect(Bip39Utils.GuessMnemonicsLang(phrase)).toBe('FR');
  });

  test('Greek word ambiguous without its accents: still EL', () => {
    const words = Bip39Utils.EntropyToMnemonics(OFFICIAL_VECTORS[0].entropy, 'EL').split(' ');
    words[0] = GREEK_POTE.unaccented;
    expect(Bip39Utils.GuessMnemonicsLang(words.join(' '))).toBe('EL');
  });

  test('no language matches: empty string (formerly BN)', () => {
    expect(Bip39Utils.GuessMnemonicsLang(UNKNOWN_PHRASE)).toBe('');
  });

  test('word indexes belong to no language', () => {
    expect(Bip39Utils.GuessMnemonicsLang(ABANDON_ABOUT_INDEXES)).toBe('');
  });

  test('no phrase: empty string', () => {
    expect(Bip39Utils.GuessMnemonicsLang('')).toBe('');
    expect(Bip39Utils.GuessMnemonicsLang(undefined)).toBe('');
  });
});

// Plan 2.3: the Entropy Converter decodes a phrase with MnemonicsToEntropyInfoCustom
// NB: up to 0.5.36 its trailing zeros were removed: an entropy ending with a '0' hex digit
//     (1 phrase out of 16) gave a shorter entropy and a wrong expected checksum
describe('MnemonicsToEntropyInfoCustom keeps the trailing zeros (plan 2.3)', () => {
  // Deterministic entropies (SHA256 of '<bits>-<i>') whose last hex digits are forced to '0'
  const TRAILING_ZEROS = [1, 2, 5];
  const entropyEndingWithZeros = (bits, zeros) =>
    crypto.createHash('sha256').update(`${bits}-${zeros}`).digest('hex').slice(0, bits / BITS_PER_HEX_DIGIT - zeros) + '0'.repeat(zeros);

  test.each(BIP39_WORD_COUNTS)('%i words: entropy ending with zeros decoded unchanged, checksum valid', (word_count) => {
    TRAILING_ZEROS.forEach((zeros) => {
      const entropy = entropyEndingWithZeros(entropyBitsOf(word_count), zeros);
      const info    = Bip39Utils.MnemonicsToEntropyInfoCustom(Bip39Utils.EntropyToMnemonics(entropy, 'EN'), 'EN');
      expect({ zeros, entropy: info[ENTROPY_HEX], valid: info.isValid }).toEqual({ zeros, entropy, valid: true });
    });
  });

  test('official vector "abandon ... about": 32 zeros (formerly "0")', () => {
    const info = Bip39Utils.MnemonicsToEntropyInfoCustom(ABANDON_ABOUT, 'EN');
    expect({ entropy: info[ENTROPY_HEX], valid: info.isValid }).toEqual({ entropy: OFFICIAL_VECTORS[0].entropy, valid: true });
  });
});

// ============================================================================
// Plan 2.8 - surviving mutants of bip39_utils.js (npm run test:mutation -- bip39_utils)
// ============================================================================

// Errors of an invalid phrase: the reason and the position, never the word (a part of a secret):
// Electron logs the errors of the IPC handlers
const errorOf = (fn) => { try { fn(); } catch (error) { return error; } return undefined; };

describe('MNEMONICS_ERROR: values shared with the Renderer (plan 2.8)', () => {
  test('exact values (a copy is in const_gui.js)', () => {
    expect({ ...MNEMONICS_ERROR }).toEqual({
      WORD_COUNT: 'WORD_COUNT', UNKNOWN_WORD: 'UNKNOWN_WORD', AMBIGUOUS_WORD: 'AMBIGUOUS_WORD',
      INDEX_OUT_OF_RANGE: 'INDEX_OUT_OF_RANGE', CHECKSUM: 'CHECKSUM',
    });
  });
});

describe('Word index: a decimal number only (plan 2.8)', () => {
  test.each(['abc12', '12abc'])('"%s" is not a word index', (word) => {
    expect(Bip39Utils.LookupWordIndex(word, 'EN').reason).toBe(MNEMONICS_ERROR.UNKNOWN_WORD);
  });
});

describe('No phrase (plan 2.8)', () => {
  test.each([undefined, ''])('ValidateMnemonics(%p): WORD_COUNT, no exception', (mnemonics) => {
    expect(Bip39Utils.ValidateMnemonics(mnemonics, 'EN')).toEqual({ valid: false, reason: MNEMONICS_ERROR.WORD_COUNT });
  });
});

describe('MnemonicsToEntropyInfo: error message (plan 2.8)', () => {
  test('unknown word: reason and position, never the word', () => {
    const error = errorOf(() => Bip39Utils.MnemonicsToEntropyInfo(UNKNOWN_PHRASE, 'EN'));
    expect(error.message).toBe('Invalid secret phrase (EN): UNKNOWN_WORD at word 12');
    expect(error.message).not.toContain(UNKNOWN_WORD);
  });

  test('wrong checksum: reason, no position', () => {
    const error = errorOf(() => Bip39Utils.MnemonicsToEntropyInfo(ABANDON_ZOO, 'EN'));
    expect(error.message).toBe('Invalid secret phrase (EN): CHECKSUM');
  });

  test('no language: English', () => {
    expect(errorOf(() => Bip39Utils.MnemonicsToEntropyInfo(ABANDON_ZOO)).message)
      .toBe('Invalid secret phrase (EN): CHECKSUM');
  });
});

describe('MnemonicsToEntropyInfoCustom: 1 to 24 words (plan 2.8)', () => {
  test('word indexes are accepted', () => {
    const info = Bip39Utils.MnemonicsToEntropyInfoCustom(ABANDON_ABOUT_INDEXES, 'EN');
    expect({ entropy: info[ENTROPY_HEX], valid: info.isValid }).toEqual({ entropy: OFFICIAL_VECTORS[0].entropy, valid: true });
  });

  test('words separated by several spaces or ideographic spaces (U+3000)', () => {
    const expected = OFFICIAL_VECTORS[0].entropy;
    expect(Bip39Utils.MnemonicsToEntropyInfoCustom('  ' + ABANDON_ABOUT.replaceAll(' ', '   ') + ' ', 'EN')[ENTROPY_HEX]).toBe(expected);
    expect(Bip39Utils.MnemonicsToEntropyInfoCustom(ABANDON_ABOUT.replaceAll(' ', '　'), 'EN')[ENTROPY_HEX]).toBe(expected);
  });

  test('no language: guessed from the words', () => {
    const phrase = Bip39Utils.EntropyToMnemonics(OFFICIAL_VECTORS[0].entropy, 'FR');
    expect(Bip39Utils.MnemonicsToEntropyInfoCustom(phrase)[ENTROPY_HEX]).toBe(OFFICIAL_VECTORS[0].entropy);
  });

  test('wrong checksum: decoded, isValid false', () => {
    expect(Bip39Utils.MnemonicsToEntropyInfoCustom(ABANDON_ZOO, 'EN').isValid).toBe(false);
  });

  // Entropy bits not a multiple of 4: the last hex digit is padded with zeros on the right
  test.each([
    ['zoo',                 'ffc'],              // 1 word: 10 bits of entropy + 1 checksum bit
    ['zoo zoo zoo zoo zoo', 'fffffffffffffc'],   // 5 words: 54 bits + 1
  ])('"%s": entropy %s', (phrase, entropy) => {
    expect(Bip39Utils.MnemonicsToEntropyInfoCustom(phrase, 'EN')[ENTROPY_HEX]).toBe(entropy);
  });

  test('unknown word: error with the reason and the position, never the word', () => {
    const error = errorOf(() => Bip39Utils.MnemonicsToEntropyInfoCustom(UNKNOWN_PHRASE, 'EN'));
    expect({ reason: error.reason, position: error.position }).toEqual({ reason: MNEMONICS_ERROR.UNKNOWN_WORD, position: 12 });
    expect(error.message).not.toContain(UNKNOWN_WORD);
  });

  // NB: up to 0.5.36 an index over 2047 gave a wrong entropy
  test('index over 2047: INDEX_OUT_OF_RANGE with its position', () => {
    const error = errorOf(() => Bip39Utils.MnemonicsToEntropyInfoCustom('0 '.repeat(11) + WORDLIST_SIZE, 'EN'));
    expect({ reason: error.reason, position: error.position }).toEqual({ reason: MNEMONICS_ERROR.INDEX_OUT_OF_RANGE, position: 12 });
  });

  test.each([[25, MNEMONICS_ERROR.WORD_COUNT], [0, MNEMONICS_ERROR.UNKNOWN_WORD]])('%i words: %s', (word_count, reason) => {
    const phrase = Array(word_count).fill('abandon').join(' ');
    expect(errorOf(() => Bip39Utils.MnemonicsToEntropyInfoCustom(phrase, 'EN')).reason).toBe(reason);
  });

  test('not a string: WORD_COUNT', () => {
    expect(errorOf(() => Bip39Utils.MnemonicsToEntropyInfoCustom(undefined, 'EN')).reason).toBe(MNEMONICS_ERROR.WORD_COUNT);
  });
});

describe('Custom checksum (plan 2.8)', () => {
  test('checksum bits of 1 to 24 words', () => {
    const counts = Array.from({ length: 24 }, (_, i) => Bip39Utils.GetChecksumBitCountCustom(i + 1));
    expect(counts).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8]);
  });

  // Reference: first bits of SHA256 of the bytes of the entropy, with a leading '0' when its length is odd
  test('odd number of hex digits: checksum of the entropy with a leading zero', () => {
    const word_count = 24;
    const bits       = Bip39Utils.GetChecksumBitCountCustom(word_count);
    const entropy    = OFFICIAL_VECTORS[1].entropy.slice(0, 31); // 31 hex digits (odd)
    const sha256     = crypto.createHash('sha256').update(Buffer.from('0' + entropy, 'hex')).digest();
    const expected   = [...sha256].map((byte) => byte.toString(2).padStart(BITS_PER_BYTE, '0')).join('').slice(0, bits);
    expect(Bip39Utils.EntropyToChecksumCustom(entropy, word_count)).toBe(expected);
  });
});

describe('Other surviving mutants (plan 2.8)', () => {
  const sha256Hex = (data) => crypto.createHash('sha256').update(data).digest('hex');
  const firstBits = (hex, bits) => [...Buffer.from(hex, 'hex')].map((byte) => byte.toString(2).padStart(BITS_PER_BYTE, '0')).join('').slice(0, bits);

  test('EntropyToMnemonics: no entropy, no phrase and no exception (plan 2.7)', () => {
    expect(Bip39Utils.EntropyToMnemonics('', 'EN')).toBe('');
    expect(Bip39Utils.EntropyToMnemonics(undefined, 'EN')).toBe('');
  });

  test('MnemonicsToEntropyInfoCustom: index 2047 is accepted', () => {
    expect(Bip39Utils.MnemonicsToEntropyInfoCustom('0 '.repeat(11) + (WORDLIST_SIZE - 1), 'EN')[ENTROPY_HEX])
      .toBe('0'.repeat(30) + '7f');
  });

  // 'abandon' is in the French wordlist too (index 1): the given language wins over the guessed one (EN)
  test('MnemonicsToEntropyInfoCustom: the given language is used, not guessed', () => {
    const phrase = Array(12).fill('abandon').join(' ');
    expect(Bip39Utils.MnemonicsToEntropyInfoCustom(phrase, 'FR')[ENTROPY_HEX]).toBe('00200400801002004008010020040080');
  });

  // 773 words of the Traditional Chinese wordlist are not in the Simplified Chinese one
  test('GuessMnemonicsLang: phrase with Traditional Chinese only words', () => {
    const simplified = new Set(Bip39Utils.GetBIP39Dictionary('SC'));
    const words = Bip39Utils.GetBIP39Dictionary('TC').filter((word) => ! simplified.has(word)).slice(0, 12);
    expect(words.length).toBe(12);
    expect(Bip39Utils.GuessMnemonicsLang(words.join(' '))).toBe('TC');
  });

  test('GetChecksumBitCountCustom: no word count = 12 words (4 bits)', () => {
    expect(Bip39Utils.GetChecksumBitCountCustom(undefined)).toBe(4);
  });

  test('WordIndexesToMnemonics: phrase in the given language', () => {
    expect(Bip39Utils.WordIndexesToMnemonics(ABANDON_ABOUT_INDEXES.split(' '), 'FR'))
      .toBe(Bip39Utils.EntropyToMnemonics(OFFICIAL_VECTORS[0].entropy, 'FR'));
  });

  test('GetWordIndexes: the exact (accented) word wins over its unaccented form', () => {
    expect(Bip39Utils.GetWordIndexes(GREEK_POTE.accented_2, { [LANG]: 'EL' })).toEqual([String(GREEK_POTE.index_2)]);
  });

  test('GetWordIndexes: an unknown base gives no index', () => {
    expect(Bip39Utils.GetWordIndexes('zoo', { word_index_base: 'Octal' })).toEqual([]);
  });

  // Hexadecimal source of another size: the entropy is SHA256 of its bytes, truncated
  test('EntropySourceToEntropy: hex source longer than the entropy', () => {
    const source = 'ab'.repeat(32);
    expect(Bip39Utils.EntropySourceToEntropy(source, { word_count: 12 }))
      .toBe(sha256Hex(Buffer.from(source, 'hex')).slice(0, entropyBitsOf(12) / BITS_PER_HEX_DIGIT));
  });

  // Not hexadecimal: SHA256 of the text (8 bits: not a BIP39 entropy size)
  test('EntropyToChecksum: text which is not hexadecimal', () => {
    expect(Bip39Utils.EntropyToChecksum('xyz')).toBe(firstBits(sha256Hex('xyz'), BITS_PER_BYTE));
  });

  // Invalid hexadecimal: checksum of a single zero byte (fallback)
  test('EntropyToChecksumCustom: invalid hexadecimal', () => {
    expect(Bip39Utils.EntropyToChecksumCustom('zz', 24)).toBe(firstBits(sha256Hex(Buffer.from([0])), BITS_PER_BYTE));
  });
});

// ============================================================================
// Plan 2.5 - spaces of a typed or pasted phrase, errors of word indexes
// ============================================================================
describe('Spaces of a typed or pasted phrase (plan 2.5)', () => {
  const ABANDON_ABOUT_WORDS = ABANDON_ABOUT.split(' ');
  const SPACED_PHRASES = [
    ['several spaces',            ABANDON_ABOUT_WORDS.join('   ')],
    ['spaces at both ends',       '  ' + ABANDON_ABOUT + ' \t'],
    ['tabs',                      ABANDON_ABOUT_WORDS.join('\t')],
    ['line breaks',               ABANDON_ABOUT_WORDS.join('\r\n')],
    ['ideographic spaces U+3000', ABANDON_ABOUT_WORDS.join('　')],
  ];

  test.each(SPACED_PHRASES)('%s: valid phrase, same entropy', (label, phrase) => {
    expect(Bip39Utils.ValidateMnemonics(phrase, 'EN')).toEqual({ valid: true });
    expect(Bip39Utils.MnemonicsToEntropyInfo(phrase, 'EN')[ENTROPY_HEX]).toBe(OFFICIAL_VECTORS[0].entropy);
  });

  test.each(SPACED_PHRASES)('%s: NormalizeMnemonics gives one space between words', (label, phrase) => {
    expect(Bip39Utils.NormalizeMnemonics(phrase)).toBe(ABANDON_ABOUT);
  });

  // NB: phrase of the bip39 package (official reference), whose Japanese words are separated by U+3000
  test('Japanese phrase separated by U+3000 (official reference): valid, same entropy', () => {
    const phrase = bip39.entropyToMnemonic(OFFICIAL_VECTORS[1].entropy, bip39.wordlists.japanese);
    expect(phrase).toContain('　');
    expect(Bip39Utils.ValidateMnemonics(phrase, 'JP')).toEqual({ valid: true });
    expect(Bip39Utils.MnemonicsToEntropyInfo(phrase, 'JP')[ENTROPY_HEX]).toBe(OFFICIAL_VECTORS[1].entropy);
  });

  test('GuessMnemonicsLang and GetWordIndexes ignore the extra spaces', () => {
    const phrase = '  ' + ABANDON_ABOUT_WORDS.join('  ');
    expect(Bip39Utils.GuessMnemonicsLang(phrase)).toBe('EN');
    expect(Bip39Utils.GetWordIndexes(phrase)).toEqual(ABANDON_ABOUT_INDEXES.split(' '));
  });

  test('NormalizeMnemonics: not a string is returned as is, only spaces give an empty phrase', () => {
    expect(Bip39Utils.NormalizeMnemonics(undefined)).toBeUndefined();
    expect(Bip39Utils.NormalizeMnemonics(' \t　 ')).toBe('');
    expect(Bip39Utils.ValidateMnemonics(' \t ', 'EN')).toEqual({ valid: false, reason: MNEMONICS_ERROR.WORD_COUNT });
  });
});

describe('WordIndexesToMnemonics: invalid word index (plan 2.5)', () => {
  // NB: up to 0.5.36 both gave '**ERROR** in hex_utils.binaryToHex'
  test.each([
    ['index over 2047',   String(WORDLIST_SIZE + 7951), MNEMONICS_ERROR.INDEX_OUT_OF_RANGE],
    ['not a number',      'abc',                        MNEMONICS_ERROR.UNKNOWN_WORD],
    ['negative number',   '-1',                         MNEMONICS_ERROR.UNKNOWN_WORD],
  ])('%s: error with the reason and the position, never binaryToHex', (label, last_index, reason) => {
    const word_indexes = [...Array(11).fill('0'), last_index];
    const error = errorOf(() => Bip39Utils.WordIndexesToMnemonics(word_indexes, 'EN'));
    expect({ reason: error.reason, position: error.position }).toEqual({ reason, position: 12 });
    expect(error.message).not.toContain('binaryToHex');
    expect(error.message).not.toContain(last_index);
  });

  test('valid indexes: the phrase', () => {
    expect(Bip39Utils.WordIndexesToMnemonics(ABANDON_ABOUT_INDEXES.split(' '), 'EN')).toBe(ABANDON_ABOUT);
  });
});

// ============================================================================
// Plan 2.7 - hexadecimal entropy: '0x' prefix and lengths
// ============================================================================
describe('ValidateEntropy (plan 2.7): errors, never an exception', () => {
  const HEX64 = OFFICIAL_VECTORS[1].entropy + OFFICIAL_VECTORS[1].entropy; // 64 hex digits

  test.each([32, 40, 48, 56, 64])('%i hex digits, with or without 0x: valid', (digits) => {
    const expected = { valid: true, bits: digits * BITS_PER_HEX_DIGIT };
    expect(Bip39Utils.ValidateEntropy(HEX64.slice(0, digits))).toEqual(expected);
    expect(Bip39Utils.ValidateEntropy('0x' + HEX64.slice(0, digits))).toEqual(expected);
  });

  test.each([30, 34, 66, 0])('%i hex digits: ENTROPY_LENGTH with the length', (digits) => {
    const entropy = (HEX64 + 'ab').slice(0, digits);
    expect(Bip39Utils.ValidateEntropy(entropy)).toEqual({ valid: false, reason: ENTROPY_ERROR.ENTROPY_LENGTH, digits });
  });

  test.each([['not hexadecimal', 'xyz'], ['undefined', undefined], ['a number', 1234]])('%s: NOT_HEX', (label, entropy) => {
    expect(Bip39Utils.ValidateEntropy(entropy)).toEqual({ valid: false, reason: ENTROPY_ERROR.NOT_HEX });
  });
});

describe('EntropyToMnemonics: 0x prefix and invalid lengths (plan 2.7)', () => {
  const HEX64 = OFFICIAL_VECTORS[1].entropy + OFFICIAL_VECTORS[1].entropy;

  test.each([32, 64])('0x + %i digits: same phrase as without the prefix', (digits) => {
    const entropy = HEX64.slice(0, digits);
    expect(Bip39Utils.EntropyToMnemonics('0x' + entropy, 'EN')).toBe(Bip39Utils.EntropyToMnemonics(entropy, 'EN'));
    expect(Bip39Utils.EntropyToChecksum('0x' + entropy)).toBe(Bip39Utils.EntropyToChecksum(entropy));
  });

  // NB: up to 0.5.36 30, 34 and 66 digits gave a phrase of 12, 14 and 25 words
  test.each([30, 34, 66])('%i hex digits: no phrase, no exception', (digits) => {
    expect(Bip39Utils.EntropyToMnemonics((HEX64 + 'ab').slice(0, digits), 'EN')).toBe('');
  });
});
