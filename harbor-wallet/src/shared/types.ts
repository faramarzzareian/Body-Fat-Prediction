export interface NetworkConfig {
  chainId: number;
  hexChainId: string;
  name: string;
  rpcUrl: string;
  currency: {
    name: string;
    symbol: string;
    decimals: number;
  };
  explorerUrl: string;
}

export interface AccountInfo {
  address: string;
  index: number;
  name: string;
}

export interface VaultSecrets {
  mnemonic: string;
  accounts: Array<{ privateKey: string; address: string; index: number; name: string }>;
}

export interface StoredVault {
  ciphertext: string;
  iv: string;
  salt: string;
  version: 1;
}

export interface WalletState {
  hasVault: boolean;
  locked: boolean;
  accounts: AccountInfo[];
  selectedAddress: string | null;
  chainId: number;
  balance: string;
  connectedOrigins: string[];
}

export type ProviderRequest = {
  id: string;
  origin: string;
  method: string;
  params?: unknown[];
};

export type PendingRequest =
  | {
      id: string;
      type: "connect";
      origin: string;
    }
  | {
      id: string;
      type: "eth_sendTransaction" | "personal_sign" | "eth_signTypedData_v4";
      origin: string;
      method: string;
      params: unknown[];
    };

export type Message =
  | { type: "GET_STATE" }
  | { type: "CREATE_WALLET"; password: string }
  | { type: "IMPORT_WALLET"; mnemonic: string; password: string }
  | { type: "UNLOCK"; password: string }
  | { type: "LOCK" }
  | { type: "GET_MNEMONIC"; password: string }
  | { type: "SELECT_ACCOUNT"; address: string }
  | { type: "ADD_ACCOUNT" }
  | { type: "SWITCH_NETWORK"; chainId: number }
  | { type: "REFRESH_BALANCE" }
  | { type: "SEND_TRANSACTION"; to: string; valueEth: string }
  | { type: "APPROVE_REQUEST"; requestId: string }
  | { type: "REJECT_REQUEST"; requestId: string }
  | { type: "GET_PENDING" }
  | { type: "PROVIDER_REQUEST"; request: ProviderRequest }
  | { type: "DISCONNECT_ORIGIN"; origin: string };

export type MessageResponse =
  | { ok: true; data?: unknown }
  | { ok: false; error: string };
