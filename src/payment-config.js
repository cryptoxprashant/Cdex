export const PAYMENT_CHAINS = Object.freeze({
  ethereum: {
    chainId: 1, rpc: () => process.env.ETH_RPC_URL,
    token: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    receiver: "0xA2526569bEd3969c2fD0f2dC3bf5ec0Ff3255b5E",
    decimals: 6, confirmations: 12, symbol: "USDT"
  },
  bsc: {
    chainId: 56, rpc: () => process.env.BSC_RPC_URL,
    token: "0x55d398326f99059fF775485246999027B3197955",
    receiver: "0xA2526569bEd3969c2fD0f2dC3bf5ec0Ff3255b5E",
    decimals: 18, confirmations: 15, symbol: "BSC-USD"
  },
  polygon: {
    chainId: 137, rpc: () => process.env.POLYGON_RPC_URL || "https://polygon-rpc.com",
    token: "0xc2132D05D31c914a87C6611C10748AEb04B58E8F",
    receiver: "0xA2526569bEd3969c2fD0f2dC3bf5ec0Ff3255b5E",
    decimals: 6, confirmations: 128, symbol: "USDT0"
  },
  solana: {
    rpc: () => process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
    mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
    receiver: "A8jr1iTkWxXTdN6WYv1Unt3J7se27K2FoLGw8JUfg7un",
    decimals: 6, symbol: "USDT"
  },
  avalanche: {
    chainId: 43114, rpc: () => process.env.AVALANCHE_RPC_URL || "https://api.avax.network/ext/bc/C/rpc",
    token: "0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7",
    receiver: "0xA2526569bEd3969c2fD0f2dC3bf5ec0Ff3255b5E",
    decimals: 6, confirmations: 1, symbol: "USDT"
  }
});

export function matchesPaymentConfig(chain, invoice) {
  const config = PAYMENT_CHAINS[chain];
  return Boolean(config &&
    invoice.token_contract === (config.token || config.mint) &&
    invoice.receiver_address === config.receiver);
}
