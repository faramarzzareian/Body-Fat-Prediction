/**
 * Smoke test for vault encrypt/decrypt and HD derivation (Node 22+ WebCrypto).
 */
import assert from "node:assert/strict";
import {
  createVaultSecrets,
  decryptVault,
  deriveAccount,
  encryptVault,
  validateMnemonic,
} from "../src/shared/crypto.ts";

const phrase =
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
assert.equal(validateMnemonic(phrase), true);
assert.equal(validateMnemonic("not a real phrase"), false);

const secrets = createVaultSecrets(phrase);
assert.equal(secrets.accounts[0].address.toLowerCase(), "0x9858effd232b4033e47d90003d41ec34ecaeda94");

const second = deriveAccount(phrase, 1);
assert.notEqual(second.address, secrets.accounts[0].address);

const vault = await encryptVault(secrets, "test-password-123");
const unlocked = await decryptVault(vault, "test-password-123");
assert.equal(unlocked.mnemonic, phrase);
assert.equal(unlocked.accounts[0].address, secrets.accounts[0].address);

await assert.rejects(() => decryptVault(vault, "wrong-password"), /Incorrect password/);

console.log("crypto smoke tests passed");
