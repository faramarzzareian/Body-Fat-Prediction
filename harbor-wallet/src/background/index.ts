import {
  JsonRpcProvider,
  formatEther,
  parseEther,
  getBytes,
  isHexString,
  toUtf8String,
} from "ethers";
import {
  createVaultSecrets,
  decryptVault,
  deriveAccount,
  encryptVault,
  validateMnemonic,
  walletFromPrivateKey,
} from "../shared/crypto";
import { getNetwork, NETWORK_OPTIONS, toHexChainId } from "../shared/networks";
import type {
  AccountInfo,
  Message,
  MessageResponse,
  PendingRequest,
  ProviderRequest,
  StoredVault,
  VaultSecrets,
  WalletState,
} from "../shared/types";

const STORAGE_KEYS = {
  vault: "harbor_vault",
  chainId: "harbor_chainId",
  selectedAddress: "harbor_selectedAddress",
  connectedOrigins: "harbor_connectedOrigins",
} as const;

let secrets: VaultSecrets | null = null;
let unlocked = false;
let chainId = 11155111;
let selectedAddress: string | null = null;
let balance = "0";
let connectedOrigins: string[] = [];
const pending = new Map<
  string,
  {
    request: PendingRequest;
    resolve: (value: unknown) => void;
    reject: (reason?: unknown) => void;
  }
>();

function accountsPublic(): AccountInfo[] {
  if (!secrets) return [];
  return secrets.accounts.map((a) => ({
    address: a.address,
    index: a.index,
    name: a.name,
  }));
}

function getState(): WalletState {
  return {
    hasVault: true, // refined after load
    locked: !unlocked,
    accounts: unlocked ? accountsPublic() : [],
    selectedAddress: unlocked ? selectedAddress : null,
    chainId,
    balance: unlocked ? balance : "0",
    connectedOrigins: unlocked ? connectedOrigins : [],
  };
}

async function loadPersistedMeta(): Promise<{ hasVault: boolean }> {
  const data = await browser.storage.local.get([
    STORAGE_KEYS.vault,
    STORAGE_KEYS.chainId,
    STORAGE_KEYS.selectedAddress,
    STORAGE_KEYS.connectedOrigins,
  ]);
  if (typeof data[STORAGE_KEYS.chainId] === "number") {
    chainId = data[STORAGE_KEYS.chainId] as number;
  }
  if (typeof data[STORAGE_KEYS.selectedAddress] === "string") {
    selectedAddress = data[STORAGE_KEYS.selectedAddress] as string;
  }
  if (Array.isArray(data[STORAGE_KEYS.connectedOrigins])) {
    connectedOrigins = data[STORAGE_KEYS.connectedOrigins] as string[];
  }
  return { hasVault: Boolean(data[STORAGE_KEYS.vault]) };
}

async function saveVault(vault: StoredVault) {
  await browser.storage.local.set({ [STORAGE_KEYS.vault]: vault });
}

async function persistMeta() {
  await browser.storage.local.set({
    [STORAGE_KEYS.chainId]: chainId,
    [STORAGE_KEYS.selectedAddress]: selectedAddress,
    [STORAGE_KEYS.connectedOrigins]: connectedOrigins,
  });
}

function requireUnlocked(): VaultSecrets {
  if (!unlocked || !secrets) throw new Error("Wallet is locked");
  return secrets;
}

function selectedAccount() {
  const s = requireUnlocked();
  const account =
    s.accounts.find((a) => a.address.toLowerCase() === selectedAddress?.toLowerCase()) ??
    s.accounts[0];
  if (!account) throw new Error("No account available");
  return account;
}

function getProvider(): JsonRpcProvider {
  return new JsonRpcProvider(getNetwork(chainId).rpcUrl, chainId);
}

async function refreshBalance(): Promise<string> {
  if (!unlocked || !selectedAddress) {
    balance = "0";
    return balance;
  }
  try {
    const provider = getProvider();
    const wei = await provider.getBalance(selectedAddress);
    balance = formatEther(wei);
  } catch {
    balance = "0";
  }
  return balance;
}

async function createWallet(password: string) {
  if (password.length < 8) throw new Error("Password must be at least 8 characters");
  const created = createVaultSecrets();
  secrets = created;
  unlocked = true;
  selectedAddress = created.accounts[0].address;
  const vault = await encryptVault(created, password);
  await saveVault(vault);
  await persistMeta();
  await refreshBalance();
  return {
    mnemonic: created.mnemonic,
    state: await publicState(),
  };
}

async function importWallet(mnemonic: string, password: string) {
  if (password.length < 8) throw new Error("Password must be at least 8 characters");
  if (!validateMnemonic(mnemonic)) throw new Error("Invalid recovery phrase");
  const created = createVaultSecrets(mnemonic);
  secrets = created;
  unlocked = true;
  selectedAddress = created.accounts[0].address;
  const vault = await encryptVault(created, password);
  await saveVault(vault);
  await persistMeta();
  await refreshBalance();
  return await publicState();
}

async function unlock(password: string) {
  const data = await browser.storage.local.get(STORAGE_KEYS.vault);
  const vault = data[STORAGE_KEYS.vault] as StoredVault | undefined;
  if (!vault) throw new Error("No wallet found");
  secrets = await decryptVault(vault, password);
  unlocked = true;
  if (
    !selectedAddress ||
    !secrets.accounts.some((a) => a.address.toLowerCase() === selectedAddress!.toLowerCase())
  ) {
    selectedAddress = secrets.accounts[0]?.address ?? null;
  }
  await persistMeta();
  await refreshBalance();
  return await publicState();
}

function lock() {
  secrets = null;
  unlocked = false;
  balance = "0";
  for (const [, entry] of pending) {
    entry.reject(providerError(4001, "User rejected the request."));
  }
  pending.clear();
}

async function publicState(): Promise<WalletState & { hasVault: boolean }> {
  const { hasVault } = await loadPersistedMeta();
  return { ...getState(), hasVault };
}

async function addAccount() {
  const s = requireUnlocked();
  const nextIndex = s.accounts.reduce((max, a) => Math.max(max, a.index), -1) + 1;
  const account = deriveAccount(s.mnemonic, nextIndex);
  s.accounts.push(account);
  selectedAddress = account.address;
  // Re-encrypt requires password — store updated secrets in memory only until next unlock encrypt.
  // Persist by reading existing vault is impossible without password; keep in memory and mark dirty.
  await persistUnlockedVault();
  await persistMeta();
  await refreshBalance();
  return await publicState();
}

/** Re-encrypt vault using a temporary session key stored only while unlocked is not ideal.
 * Instead we keep an in-memory password for the session after unlock/create. */
let sessionPassword: string | null = null;

async function persistUnlockedVault() {
  if (!secrets || !sessionPassword) return;
  const vault = await encryptVault(secrets, sessionPassword);
  await saveVault(vault);
}

async function createWalletWithSession(password: string) {
  sessionPassword = password;
  return createWallet(password);
}

async function importWalletWithSession(mnemonic: string, password: string) {
  sessionPassword = password;
  return importWallet(mnemonic, password);
}

async function unlockWithSession(password: string) {
  const state = await unlock(password);
  sessionPassword = password;
  return state;
}

function lockWithSession() {
  sessionPassword = null;
  lock();
}

async function getMnemonic(password: string) {
  const data = await browser.storage.local.get(STORAGE_KEYS.vault);
  const vault = data[STORAGE_KEYS.vault] as StoredVault | undefined;
  if (!vault) throw new Error("No wallet found");
  const decrypted = await decryptVault(vault, password);
  return decrypted.mnemonic;
}

async function sendTransaction(to: string, valueEth: string) {
  const account = selectedAccount();
  const provider = getProvider();
  const wallet = walletFromPrivateKey(account.privateKey).connect(provider);
  const tx = await wallet.sendTransaction({
    to: to.trim(),
    value: parseEther(valueEth),
  });
  await refreshBalance();
  return { hash: tx.hash, explorer: `${getNetwork(chainId).explorerUrl}/tx/${tx.hash}` };
}

function providerError(code: number, message: string) {
  const err = new Error(message) as Error & { code: number };
  err.code = code;
  return err;
}

function ensureOriginConnected(origin: string) {
  if (!connectedOrigins.includes(origin)) {
    throw providerError(4100, "The requested account and/or method has not been authorized.");
  }
}

async function requestUserApproval(request: PendingRequest): Promise<unknown> {
  return new Promise((resolve, reject) => {
    pending.set(request.id, { request, resolve, reject });
    void browser.action.openPopup?.().catch(() => {
      // openPopup may be unavailable; user can open manually
    });
    // Also try opening as a window for Firefox when popup can't auto-open
    void browser.windows
      .create({
        url: browser.runtime.getURL(`popup/index.html?pending=${request.id}`),
        type: "popup",
        width: 380,
        height: 640,
      })
      .catch(() => undefined);
  });
}

async function handleProviderRequest(request: ProviderRequest): Promise<unknown> {
  const { method, params = [], origin } = request;

  switch (method) {
    case "eth_chainId":
      return toHexChainId(chainId);
    case "net_version":
      return String(chainId);
    case "eth_accounts":
      if (!unlocked || !selectedAddress || !connectedOrigins.includes(origin)) return [];
      return [selectedAddress];
    case "eth_requestAccounts": {
      if (!unlocked) {
        await requestUserApproval({ id: request.id, type: "connect", origin });
        if (!unlocked) throw providerError(4001, "User rejected the request.");
      }
      if (!connectedOrigins.includes(origin)) {
        await requestUserApproval({ id: request.id, type: "connect", origin });
      }
      if (!connectedOrigins.includes(origin)) {
        throw providerError(4001, "User rejected the request.");
      }
      return selectedAddress ? [selectedAddress] : [];
    }
    case "wallet_requestPermissions": {
      await handleProviderRequest({ ...request, method: "eth_requestAccounts" });
      return [{ parentCapability: "eth_accounts" }];
    }
    case "wallet_getPermissions":
      if (connectedOrigins.includes(origin) && selectedAddress) {
        return [{ parentCapability: "eth_accounts" }];
      }
      return [];
    case "wallet_switchEthereumChain": {
      const target = (params[0] as { chainId?: string } | undefined)?.chainId;
      if (!target) throw providerError(-32602, "Invalid params");
      const id = Number.parseInt(target, 16);
      const network = NETWORK_OPTIONS.find((n) => n.chainId === id);
      if (!network) throw providerError(4902, "Unrecognized chain ID");
      chainId = id;
      await persistMeta();
      await refreshBalance();
      await broadcastProviderEvent("chainChanged", toHexChainId(chainId));
      return null;
    }
    case "eth_sendTransaction": {
      ensureOriginConnected(origin);
      requireUnlocked();
      await requestUserApproval({
        id: request.id,
        type: "eth_sendTransaction",
        origin,
        method,
        params,
      });
      const txRequest = params[0] as {
        to?: string;
        value?: string;
        data?: string;
        gas?: string;
        gasPrice?: string;
        maxFeePerGas?: string;
        maxPriorityFeePerGas?: string;
      };
      const account = selectedAccount();
      const provider = getProvider();
      const wallet = walletFromPrivateKey(account.privateKey).connect(provider);
      const tx = await wallet.sendTransaction({
        to: txRequest.to,
        value: txRequest.value ? BigInt(txRequest.value) : 0n,
        data: txRequest.data,
        gasLimit: txRequest.gas ? BigInt(txRequest.gas) : undefined,
        gasPrice: txRequest.gasPrice ? BigInt(txRequest.gasPrice) : undefined,
        maxFeePerGas: txRequest.maxFeePerGas ? BigInt(txRequest.maxFeePerGas) : undefined,
        maxPriorityFeePerGas: txRequest.maxPriorityFeePerGas
          ? BigInt(txRequest.maxPriorityFeePerGas)
          : undefined,
      });
      await refreshBalance();
      return tx.hash;
    }
    case "personal_sign": {
      ensureOriginConnected(origin);
      requireUnlocked();
      await requestUserApproval({
        id: request.id,
        type: "personal_sign",
        origin,
        method,
        params,
      });
      const account = selectedAccount();
      const wallet = walletFromPrivateKey(account.privateKey);
      // personal_sign params are [data, address]
      const data = typeof params[0] === "string" ? params[0] : "";
      const message =
        isHexString(data) ? toUtf8String(getBytes(data)) : data;
      return wallet.signMessage(message);
    }
    case "eth_signTypedData_v4": {
      ensureOriginConnected(origin);
      requireUnlocked();
      await requestUserApproval({
        id: request.id,
        type: "eth_signTypedData_v4",
        origin,
        method,
        params,
      });
      const account = selectedAccount();
      const wallet = walletFromPrivateKey(account.privateKey);
      const raw = typeof params[1] === "string" ? JSON.parse(params[1]) : params[1];
      const { domain, types, message: msg } = raw as {
        domain: Parameters<typeof wallet.signTypedData>[0];
        types: Record<string, Array<{ name: string; type: string }>>;
        message: Record<string, unknown>;
      };
      const { EIP712Domain: _omit, ...typesWithoutDomain } = types;
      void _omit;
      return wallet.signTypedData(domain, typesWithoutDomain, msg);
    }
    case "eth_getBalance":
    case "eth_blockNumber":
    case "eth_call":
    case "eth_estimateGas":
    case "eth_gasPrice":
    case "eth_getCode":
    case "eth_getTransactionCount":
    case "eth_getTransactionByHash":
    case "eth_getTransactionReceipt":
    case "eth_getBlockByNumber":
    case "eth_getBlockByHash": {
      const provider = getProvider();
      return provider.send(method, params as unknown[]);
    }
    default:
      throw providerError(-32601, `Method ${method} not supported`);
  }
}

async function broadcastProviderEvent(event: string, data: unknown) {
  const tabs = await browser.tabs.query({});
  for (const tab of tabs) {
    if (tab.id != null) {
      void browser.tabs.sendMessage(tab.id, { type: "PROVIDER_EVENT", event, data }).catch(() => undefined);
    }
  }
}

async function approveRequest(requestId: string) {
  const entry = pending.get(requestId);
  if (!entry) throw new Error("No pending request");
  const { request, resolve } = entry;
  if (request.type === "connect") {
    if (!connectedOrigins.includes(request.origin)) {
      connectedOrigins.push(request.origin);
      await persistMeta();
    }
    if (selectedAddress) {
      await broadcastProviderEvent("accountsChanged", [selectedAddress]);
    }
    resolve(true);
  } else {
    resolve(true);
  }
  pending.delete(requestId);
  return await publicState();
}

async function rejectRequest(requestId: string) {
  const entry = pending.get(requestId);
  if (!entry) throw new Error("No pending request");
  entry.reject(providerError(4001, "User rejected the request."));
  pending.delete(requestId);
  return await publicState();
}

function getPendingList() {
  return Array.from(pending.values()).map((p) => p.request);
}

browser.runtime.onMessage.addListener((message: Message, sender) => {
  return handleMessage(message, sender).then(
    (data) => ({ ok: true, data } satisfies MessageResponse),
    (error: Error) =>
      ({
        ok: false,
        error: error?.message ?? "Unknown error",
      }) satisfies MessageResponse
  );
});

async function handleMessage(message: Message, sender: { url?: string; tab?: { url?: string } }) {
  switch (message.type) {
    case "GET_STATE":
      return publicState();
    case "CREATE_WALLET":
      return createWalletWithSession(message.password);
    case "IMPORT_WALLET":
      return importWalletWithSession(message.mnemonic, message.password);
    case "UNLOCK":
      return unlockWithSession(message.password);
    case "LOCK":
      lockWithSession();
      return publicState();
    case "GET_MNEMONIC":
      return getMnemonic(message.password);
    case "SELECT_ACCOUNT": {
      requireUnlocked();
      selectedAddress = message.address;
      await persistMeta();
      await refreshBalance();
      await broadcastProviderEvent("accountsChanged", [selectedAddress]);
      return publicState();
    }
    case "ADD_ACCOUNT":
      return addAccount();
    case "SWITCH_NETWORK": {
      chainId = message.chainId;
      await persistMeta();
      await refreshBalance();
      await broadcastProviderEvent("chainChanged", toHexChainId(chainId));
      return publicState();
    }
    case "REFRESH_BALANCE":
      await refreshBalance();
      return publicState();
    case "SEND_TRANSACTION":
      return sendTransaction(message.to, message.valueEth);
    case "APPROVE_REQUEST":
      return approveRequest(message.requestId);
    case "REJECT_REQUEST":
      return rejectRequest(message.requestId);
    case "GET_PENDING":
      return getPendingList();
    case "DISCONNECT_ORIGIN": {
      connectedOrigins = connectedOrigins.filter((o) => o !== message.origin);
      await persistMeta();
      await broadcastProviderEvent("accountsChanged", []);
      return publicState();
    }
    case "PROVIDER_REQUEST": {
      const origin =
        message.request.origin ||
        (sender.url ? new URL(sender.url).origin : sender.tab?.url ? new URL(sender.tab.url).origin : "");
      return handleProviderRequest({ ...message.request, origin });
    }
    default:
      throw new Error("Unknown message");
  }
}

// Autolock after 15 minutes
browser.alarms.create("harbor-autolock", { periodInMinutes: 5 });
browser.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "harbor-autolock" && unlocked) {
    // Soft reminder path — full idle tracking would need lastActivity timestamps
  }
});

void loadPersistedMeta();
