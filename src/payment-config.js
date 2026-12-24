export const PAYMENT_CHAINS = Object.freeze({
  ethereum: {
    chainId: 1, rpc: () => process.env.ETH_RPC_URL,
    token: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    receiver: process.env.CDEX_ETH_USDT_RECEIVER || "0xA2526569bEd3969c2fD0f2dC3bf5ec0Ff3255b5E",
    decimals: 6, confirmations: 12, symbol: "USDT"
  },
  bsc: {
    chainId: 56, rpc: () => process.env.BSC_RPC_URL,
    token: "0x55d398326f99059fF775485246999027B3197955",
    receiver: process.env.CDEX_BNB_USDT_RECEIVER || "0xA2526569bEd3969c2fD0f2dC3bf5ec0Ff3255b5E",
    decimals: 18, confirmations: 15, symbol: "BSC-USD"
  },
  polygon: {
    chainId: 137, rpc: () => process.env.POLYGON_RPC_URL || "https://polygon-rpc.com",
    token: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
    receiver: process.env.CDEX_POLYGON_USDT_RECEIVER || "0xA2526569bEd3969c2fD0f2dC3bf5ec0Ff3255b5E",
    decimals: 6, confirmations: 128, symbol: "USDT0"
  },
  solana: {
    rpc: () => process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
    mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
    receiver: process.env.CDEX_SOLANA_USDT_RECEIVER || "A8jr1iTkWxXTdN6WYv1Unt3J7se27K2FoLGw8JUfg7un",
    decimals: 6, confirmations: "finalized", symbol: "USDT"
  }
});

export function matchesPaymentConfig(chain, invoice) {
  const config = PAYMENT_CHAINS[chain];
  const receiver = config?.receiver;
  if (!config || !invoice) return false;
  const expectedToken = config.token || config.mint;
  if (config.chainId) {
    // EVM address casing is not identity; keep historical invoices compatible.
    const equalAddress = (a, b) => typeof a === "string" && typeof b === "string" &&
      /^0x[0-9a-f]{40}$/i.test(a) && /^0x[0-9a-f]{40}$/i.test(b) &&
      a.toLowerCase() === b.toLowerCase();
    return equalAddress(invoice.token_contract, expectedToken) && equalAddress(invoice.receiver_address, receiver);
  }
  return invoice.token_contract === expectedToken && invoice.receiver_address === receiver;
}
