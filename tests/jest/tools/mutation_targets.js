/**
 * Mutation testing targets (StrykerJS): name -> source file(s) to mutate and
 * the unit tests which own them. Used by stryker.config.cjs and run_mutation.js.
 *
 * Add one target per source file, with ITS OWN unit tests only: a mutant which
 * only indirect tests kill (e.g. wallet tests) must count as survived.
 *
 * Thresholds (score in %): 'break' = the run fails under it; 'high' and 'low' = colors
 * of the report.
 *
 * Test patterns: same style as 'testMatch' in jest.config.js (starting with '**').
 * NB: '<rootDir>/tests/...' matches no file on Windows (drive letter and
 *     backslashes in <rootDir>): Stryker then stops with "No tests were found".
 */
'use strict';

const MUTATION_TARGETS = {
  bip39_utils: {
    mutate:     ['www/js/crypto/bip39_utils.js'],
    tests:      ['**/tests/jest/unit/crypto/bip39_*.test.js'],
    // NB: to raise after plan 5.4 (dead code removed)
    thresholds: { high: 90, low: 80, break: 80 },
    // Surviving mutants left on purpose (plan 2.8):
    //  - dead code, removed in plan 5.4: test_* functions, translate_ConvertLessThan12Mnemonics,
    //    pad, PrivateKeyToMnemonics and EntropySourceToMnemonics (only called by tests),
    //    CheckMnemonics (its IPC channel is not exported), and the fields of
    //    MnemonicsToEntropyInfoCustom read by no caller (wordCount, isStandard,
    //    checksumBitCount, expectedChecksum, fullBits, entropyBits)
    //  - equivalent mutants (same behavior):
    //    . 'lang = "EN"' when no language: GetBIP39Dictionary(undefined or unknown) is English,
    //      as are its 'case "EN"' and 'default'
    //    . initial values overwritten before any read ('let word = ""', 'let entropy_hex = ""',
    //      'let word_index = -1', 'let current_word = ""', 'word_indexes = []')
    //    . values never read: 'retrieved_word_count' (EntropyToMnemonics), 'checksum_bits'
    //      (WordIndexesToMnemonics)
    //    . "mnemonics === ''" (decodeMnemonics, GuessMnemonicsLang) and "if (!str)" (normalizeBip39):
    //      ''.split(' ') is one empty word, which gives the same result
    //    . 'entropy_hex == undefined' (EntropyToMnemonics): undefined fails just after
    //    . cache test in getNormalizedWordIndexes: recomputing gives the same map
    //    . loop bound 'i <= SUPPORTED_LANGS.length' (GuessMnemonicsLang): no language = English,
    //      already tried
    //    . GetChecksumBitCountCustom and GetChecksumBitCount: both branches give the same count
    //      for the BIP39 sizes; 'entropy_bits.length > 0' (MnemonicsToEntropyInfoCustom): never empty
  },
};

const MUTATION_TARGET_ENV = 'CRYPTOCALC_MUTATION_TARGET';

module.exports = { MUTATION_TARGETS, MUTATION_TARGET_ENV };
