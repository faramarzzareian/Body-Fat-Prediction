import type { NetworkConfig } from "./types";

export const NETWORKS: NetworkConfig[] = [
  {
    chainId: 1,
    hexChainId: "0x1",
    name: "Ethereum Mainnet",
    rpcUrl: "https://cloudflare-eth.com",
    currency: { name: "Ether", symbol: "ETH", decimals: 18 },
    explorerUrl: "https://etherscan.io",
  },
  {
    chainId: 11155111,
    hexChainId: "0xaa36a7",
    name: "Sepolia",
    rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
    currency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
    explorerUrl: "https://sepolia.etherscan.io",
  },
  {
    chainId: 11155111,
    hexChainId: "0xaa36a7",
    name: "Sepolia (alt)",
    rpcUrl: "https://rpc.sepolia.org",
    currency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
    explorerUrl: "https://sepolia.etherscan.io",
  },
];

// Deduplicate by preferring first unique chainId for UI list
export const NETWORK_OPTIONS: NetworkConfig[] = [
  NETWORKS[0],
  {
    chainId: 11155111,
    hexChainId: "0xaa36a7",
    name: "Sepolia Testnet",
    rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
    currency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
    explorerUrl: "https://sepolia.etherscan.io",
  },
];

export function getNetwork(chainId: number): NetworkConfig {
  return NETWORK_OPTIONS.find((n) => n.chainId === chainId) ?? NETWORK_OPTIONS[0];
}

export function toHexChainId(chainId: number): string {
  return `0x${chainId.toString(16)}`;
}
