import { HDNodeWallet, Mnemonic, Wallet, getBytes, hexlify, randomBytes } from "ethers";
import type { StoredVault, VaultSecrets } from "./types";

const PBKDF2_ITERATIONS = 310_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export function generateMnemonic(): string {
  const entropy = randomBytes(16);
  return Mnemonic.fromEntropy(entropy).phrase;
}

export function validateMnemonic(phrase: string): boolean {
  try {
    Mnemonic.fromPhrase(phrase.trim().toLowerCase().replace(/\s+/g, " "));
    return true;
  } catch {
    return false;
  }
}

export function deriveAccount(mnemonic: string, index: number, name?: string) {
  const normalized = mnemonic.trim().toLowerCase().replace(/\s+/g, " ");
  const path = `m/44'/60'/0'/0/${index}`;
  const wallet = HDNodeWallet.fromPhrase(normalized, undefined, path);
  return {
    privateKey: wallet.privateKey,
    address: wallet.address,
    index,
    name: name ?? `Account ${index + 1}`,
  };
}

export function createVaultSecrets(mnemonic?: string): VaultSecrets {
  const phrase = mnemonic?.trim().toLowerCase().replace(/\s+/g, " ") ?? generateMnemonic();
  if (!validateMnemonic(phrase)) {
    throw new Error("Invalid recovery phrase");
  }
  const account = deriveAccount(phrase, 0);
  return {
    mnemonic: phrase,
    accounts: [account],
  };
}

export async function encryptVault(secrets: VaultSecrets, password: string): Promise<StoredVault> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await deriveKey(password, getBytes(salt));
  const plaintext = new TextEncoder().encode(JSON.stringify(secrets));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: getBytes(iv) as BufferSource },
    key,
    plaintext
  );
  return {
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
    iv: bytesToBase64(getBytes(iv)),
    salt: bytesToBase64(getBytes(salt)),
    version: 1,
  };
}

export async function decryptVault(stored: StoredVault, password: string): Promise<VaultSecrets> {
  const salt = base64ToBytes(stored.salt);
  const iv = base64ToBytes(stored.iv);
  const ciphertext = base64ToBytes(stored.ciphertext);
  const key = await deriveKey(password, salt);
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    return JSON.parse(new TextDecoder().decode(plaintext)) as VaultSecrets;
  } catch {
    throw new Error("Incorrect password");
  }
}

export function walletFromPrivateKey(privateKey: string): Wallet {
  return new Wallet(privateKey);
}

export function shortAddress(address: string): string {
  if (!address) return "";
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function isAddressLike(value: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(value.trim());
}

export { hexlify, getBytes };
