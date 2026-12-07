/**
 * ============================================================================
 * Unit Tests - BIP38 with a compressed key (plan 2.4), REAL bip38 library
 * ============================================================================
 * Location: www/js/crypto/bip38_utils.js
 *
 * Bip38Utils.encrypt encrypts the private key as compressed (6PY...), as the
 * address displayed by Cryptocalc. Up to 0.5.36 it was encrypted as
 * uncompressed (6PR...): the address of the decrypted key was another one.
 *
 * NB: bip38_utils.test.js mocks the bip38 library; this file uses the real one.
 *     The official vectors use the scrypt parameters of the BIP38 specification
 *     (N=16384, r=8, p=8: a few seconds per call); the other tests a reduced cost.
 * Reference: https://github.com/bitcoin/bips/blob/master/bip-0038.mediawiki
 * ============================================================================
 */
jest.mock('electron', () => ({ dialog: { showMessageBoxSync: jest.fn() } }));

const Bip38 = require('bip38');
const wif   = require('wif');
const { Bip38Utils } = require('@crypto/bip38_utils.js');
const { PrettyLog, UNIT_TESTS_LOG_MODE } = require('@util/log/log_utils.js');

const BIP38_PASSPHRASE   = 'TestingOneTwoThree';
const SPEC_SCRYPT        = { N: 16384, r: 8, p: 8 };   // BIP38 specification
const REDUCED_SCRYPT     = { N: 16, r: 8, p: 8 };      // reduced cost: the logic, not the strength, is tested
const SPEC_TIMEOUT_MS    = 60000;

// Official BIP38 vectors, "No compression, no EC multiply" #1 and "Compression, no EC multiply" #1
const VECTOR_UNCOMPRESSED = {
  encrypted:   '6PRVWUbkzzsbcVac2qwfssoUJAN1Xhrg6bNk8J7Nzm5H7kxEbn2Nh2ZoGg',
  private_key: 'cbf4b9f70470856bb4f40f80b87edb90865997ffee6df315ab166d713af433a5',
};
const VECTOR_COMPRESSED = {
  encrypted:   '6PYNKZ1EAgYgmQfmNVamxyXVWHzK5s6DGhwP4J5o44cvXdoY7sRzhtpUeo',
  private_key: 'cbf4b9f70470856bb4f40f80b87edb90865997ffee6df315ab166d713af433a5',
  wif:         'L44B5gGEpqEDRS9vVPz7QT35jcBG2r3CZwSwQ4fCewXAhAhqGVpP',
};

const fakeWindow = () => ({ webContents: { send: jest.fn() } });
const DEFAULT_SCRYPT = { ...Bip38Utils.This.scryptParams };

beforeAll(() => { PrettyLog.This.logMode = UNIT_TESTS_LOG_MODE; });
afterEach(() => { Bip38Utils.This.scryptParams = { ...DEFAULT_SCRYPT }; });

describe('BIP38: compressed key (plan 2.4)', () => {
  test('the default scrypt parameters are those of the BIP38 specification', () => {
    expect(DEFAULT_SCRYPT).toEqual(SPEC_SCRYPT);
  });

  test('official vector "Compression, no EC multiply" #1: same encrypted key', async () => {
    const encrypted = await Bip38Utils.This.encrypt(VECTOR_COMPRESSED.private_key, BIP38_PASSPHRASE, fakeWindow());
    expect(encrypted).toBe(VECTOR_COMPRESSED.encrypted);
  }, SPEC_TIMEOUT_MS);

  test('official vector "Compression, no EC multiply" #1: decrypted', async () => {
    const decrypted = await Bip38Utils.This.decrypt(VECTOR_COMPRESSED.encrypted, BIP38_PASSPHRASE, fakeWindow());
    expect(decrypted).toBe(VECTOR_COMPRESSED.private_key);
    expect(wif.encode({ version: 0x80, privateKey: Buffer.from(decrypted, 'hex'), compressed: true }))
      .toBe(VECTOR_COMPRESSED.wif);
  }, SPEC_TIMEOUT_MS);

  test('an old uncompressed key (6PR...) is still decrypted', async () => {
    const decrypted = await Bip38Utils.This.decrypt(VECTOR_UNCOMPRESSED.encrypted, BIP38_PASSPHRASE, fakeWindow());
    expect(decrypted).toBe(VECTOR_UNCOMPRESSED.private_key);
  }, SPEC_TIMEOUT_MS);

  test('reduced scrypt: 6PY prefix, compressed flag and same key after decryption', async () => {
    Bip38Utils.This.scryptParams = REDUCED_SCRYPT;
    const encrypted = await Bip38Utils.This.encrypt(VECTOR_COMPRESSED.private_key, BIP38_PASSPHRASE, fakeWindow());
    expect(encrypted.startsWith('6PY')).toBe(true);

    const decrypted = Bip38.decrypt(encrypted, BIP38_PASSPHRASE, undefined, REDUCED_SCRYPT);
    expect(decrypted.compressed).toBe(true);
    expect(Buffer.from(decrypted.privateKey).toString('hex')).toBe(VECTOR_COMPRESSED.private_key);
  });
});
