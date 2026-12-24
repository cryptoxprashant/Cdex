import test from "node:test";
import assert from "node:assert/strict";
import { COMMERCE_PRODUCTS, atomicAmount, placementDuration, approvalGuardError, activateOrderPlacements } from "../src/commerce.js";
import { PAYMENT_CHAINS } from "../src/payment-config.js";
import { findSolanaUsdtTransfer, findEvmUsdtTransfer } from "../src/payments.js";
import { Interface } from "ethers";
import { NETWORKS } from "../src/scanner.js";

test("CDEX commerce catalog keeps approved prices", () => {
  const expected = {
    test_banner_10: 10,
    banner_standard_1d: 99,
    banner_standard_3d: 199,
    banner_premium_15d: 599,
    front_featured_1d: 199,
    front_featured_3d: 399,
    front_featured_7d: 799,
    lifetime_featured: 5999,
    extended_featured_1d: 49,
    extended_featured_3d: 99,
    extended_featured_7d: 199,
    booster_1d: 20,
    booster_3d: 50,
    booster_7d: 100,
    booster_30d: 250,
    premium_info_1: 299,
    premium_info_2: 499,
    premium_info_3: 699
  };
  assert.deepEqual(
    Object.fromEntries(Object.entries(COMMERCE_PRODUCTS).map(([key, item]) => [key, item.amount])),
    expected
  );
});

test("USDT invoice amounts convert to exact base units", () => {
  assert.equal(atomicAmount("99.000000", 6), "99000000");
  assert.equal(atomicAmount("200.000000", 6), "200000000");
  assert.equal(atomicAmount("20.000000", 18), "20000000000000000000");
  assert.equal(atomicAmount("250.000000", 18), "250000000000000000000");
  assert.throws(() => atomicAmount("1.1234567", 6));
  assert.throws(() => atomicAmount("-1", 6));
  assert.throws(() => atomicAmount("-1.25", 6));
  assert.throws(() => atomicAmount("0", 6));
  assert.throws(() => atomicAmount("1e3", 6));
  assert.throws(() => atomicAmount("1.2.3", 6));
  assert.throws(() => atomicAmount("", 6));
  assert.throws(() => atomicAmount("1", -1));
  assert.throws(() => atomicAmount("1", 37));
  assert.throws(() => atomicAmount("1", 1.5));
  assert.equal(atomicAmount("0.000001", 6), "1");
  assert.equal(atomicAmount("1.2", 6), "1200000");
});

test("only the five approved payment rails are configured", () => {
  assert.deepEqual(Object.keys(PAYMENT_CHAINS).sort(), ["bsc", "ethereum", "polygon", "solana", "tron"]);
  assert.equal(PAYMENT_CHAINS.ethereum.token, "0xdAC17F958D2ee523a2206206994597C13D831ec7");
  assert.equal(PAYMENT_CHAINS.bsc.symbol, "USDT");
  assert.equal(PAYMENT_CHAINS.polygon.symbol, "USDT");
  assert.equal(PAYMENT_CHAINS.solana.mint, "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB");
  assert.equal(PAYMENT_CHAINS.tron.decimals, 6);
  assert.equal(PAYMENT_CHAINS.tron.receiver, "TYU6y6NLK47q72RDjx8R8u1Rq2bqA4Muw8");
  for (const [name, chain] of Object.entries(PAYMENT_CHAINS)) {
    assert.equal(chain.receiver, name === "solana"
      ? "A8jr1iTkWxXTdN6WYv1Unt3J7se27K2FoLGw8JUfg7un"
      : name === "tron" ? "TYU6y6NLK47q72RDjx8R8u1Rq2bqA4Muw8" : "0xA2526569bEd3969c2fD0f2dC3bf5ec0Ff3255b5E");
  }
});

test("approved paid placements receive the configured campaign durations", () => {
  assert.equal(placementDuration("banner_standard_1d"), 1);
  assert.equal(placementDuration("banner_standard_3d"), 3);
  assert.equal(placementDuration("banner_premium_15d"), 15);
  assert.equal(placementDuration("booster_7d"), 7);
  assert.equal(placementDuration("booster_30d"), 30);
  assert.equal(placementDuration("premium_info_3"), null);
});

test("scanner configuration includes the full 20-network target list", () => {
  assert.equal(NETWORKS.length, 20);
  assert.equal(NETWORKS.find(network => network.name === "Sonic")?.id, "fantom");
  assert.equal(NETWORKS.find(network => network.name === "Robinhood Chain")?.id, "robinhood");
});


test("Solana payment matcher accepts only exact SPL USDT transfer from the invoice wallet", () => {
  const key = value => ({ toBase58: () => value });
  const invoice = {
    wallet_address: "SourceWallet111111111111111111111111111111",
    amount_atomic: "200000000",
  };
  const validTx = () => ({
    transaction: {
      message: {
        accountKeys: [key(invoice.wallet_address), key("SourceTokenAccount"), key("CDEXTokenAccount")],
        instructions: [{
          programId: key("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"),
          parsed: {
            type: "transfer",
            info: {
              source: "SourceTokenAccount",
              destination: "CDEXTokenAccount",
              authority: invoice.wallet_address,
              amount: "200000000"
            }
          }
        }]
      }
    },
    meta: {
      preTokenBalances: [{
        accountIndex: 1,
        mint: PAYMENT_CHAINS.solana.mint,
        owner: invoice.wallet_address
      }],
      postTokenBalances: [{
        accountIndex: 2,
        mint: PAYMENT_CHAINS.solana.mint,
        owner: PAYMENT_CHAINS.solana.receiver
      }],
      innerInstructions: []
    }
  });

  const match = findSolanaUsdtTransfer(validTx(), invoice);
  assert.deepEqual(match, { eventIndex: 0, amountAtomic: "200000000" });

  const wrongOwner = validTx();
  wrongOwner.meta.preTokenBalances[0].owner = "SomeoneElse";
  assert.equal(findSolanaUsdtTransfer(wrongOwner, invoice), null);

  const delegatedAuthority = validTx();
  delegatedAuthority.transaction.message.instructions[0].parsed.info.authority = "DelegatedAuthority";
  assert.equal(findSolanaUsdtTransfer(delegatedAuthority, invoice), null);

  const wrongProgram = validTx();
  wrongProgram.transaction.message.instructions[0].programId = key("11111111111111111111111111111111");
  assert.equal(findSolanaUsdtTransfer(wrongProgram, invoice), null);

  const wrongAmount = validTx();
  wrongAmount.transaction.message.instructions[0].parsed.info.amount = "199999999";
  assert.equal(findSolanaUsdtTransfer(wrongAmount, invoice), null);

  const wrongMint = validTx();
  wrongMint.meta.postTokenBalances[0].mint = "NotUSDT";
  assert.equal(findSolanaUsdtTransfer(wrongMint, invoice), null);
});



test("Solana payment matcher validates transferChecked inside inner instructions", () => {
  const key = value => ({ toBase58: () => value });
  const invoice = {
    wallet_address: "SourceWallet111111111111111111111111111111",
    amount_atomic: "200000000"
  };
  const tx = {
    transaction: {
      message: {
        accountKeys: [
          key(invoice.wallet_address),
          key("SourceTokenAccount"),
          key("CDEXTokenAccount")
        ],
        instructions: [],
      }
    },
    meta: {
      preTokenBalances: [{
        accountIndex: 1,
        mint: PAYMENT_CHAINS.solana.mint,
        owner: invoice.wallet_address
      }],
      postTokenBalances: [{
        accountIndex: 2,
        mint: PAYMENT_CHAINS.solana.mint,
        owner: PAYMENT_CHAINS.solana.receiver
      }],
      innerInstructions: [{
        index: 0,
        instructions: [{
          programId: key("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"),
          parsed: {
            type: "transferChecked",
            info: {
              source: "SourceTokenAccount",
              destination: "CDEXTokenAccount",
              mint: PAYMENT_CHAINS.solana.mint,
              authority: invoice.wallet_address,
              tokenAmount: { amount: "200000000", decimals: 6, uiAmount: 200 }
            }
          }
        }]
      }]
    }
  };

  assert.deepEqual(
    findSolanaUsdtTransfer(tx, invoice),
    { eventIndex: 0, amountAtomic: "200000000" }
  );

  tx.meta.innerInstructions[0].instructions[0].parsed.info.tokenAmount.amount = "199999999";
  assert.equal(findSolanaUsdtTransfer(tx, invoice), null);
});

test("EVM payment matcher accepts only an exact Transfer from the invoice wallet", () => {
  const iface = new Interface(["event Transfer(address indexed from,address indexed to,uint256 value)"]);
  const wallet = "0x0000000000000000000000000000000000000001";
  const receiver = "0x0000000000000000000000000000000000000002";
  const wrongReceiver = "0x0000000000000000000000000000000000000004";
  const invoice = { wallet_address: wallet, amount_atomic: "200000000" };
  const token = PAYMENT_CHAINS.ethereum.token;
  const makeLog = (from, to, amount, address = token) => ({
    address,
    ...iface.encodeEventLog(iface.getEvent("Transfer"), [from, to, BigInt(amount)])
  });

  const logs = [
    makeLog(wallet, receiver, "200000000", "0x0000000000000000000000000000000000000003"),
    makeLog(wallet, receiver, "200000000")
  ];
  assert.deepEqual(
    findEvmUsdtTransfer(logs, invoice, token, receiver),
    { eventIndex: 1, amountAtomic: "200000000" }
  );
  assert.equal(findEvmUsdtTransfer([makeLog(wallet, receiver, "199999999")], invoice, token, receiver), null);
  assert.equal(findEvmUsdtTransfer([makeLog(wrongReceiver, receiver, "200000000")], invoice, token, receiver), null);
  assert.equal(findEvmUsdtTransfer([makeLog(wallet, wrongReceiver, "200000000")], invoice, token, receiver), null);
});


test("EVM commerce matcher accepts inclusive +/-0.05 USDT tolerance", () => {
  const iface = new Interface(["event Transfer(address indexed from,address indexed to,uint256 value)"]);
  const wallet = "0x0000000000000000000000000000000000000001";
  const receiver = "0x0000000000000000000000000000000000000002";
  const invoice = { wallet_address: wallet, amount_atomic: "10000000" };
  const token = PAYMENT_CHAINS.ethereum.token;
  const tolerance = atomicAmount("0.05", 6);
  const makeLog = amount => ({
    address: token,
    ...iface.encodeEventLog(iface.getEvent("Transfer"), [wallet, receiver, BigInt(amount)])
  });

  for (const amount of ["9950000", "9990000", "10000000", "10050000"]) {
    assert.ok(findEvmUsdtTransfer([makeLog(amount)], invoice, token, receiver, BigInt(tolerance)), amount);
  }
  for (const amount of ["9949999", "10050001"]) {
    assert.equal(findEvmUsdtTransfer([makeLog(amount)], invoice, token, receiver, BigInt(tolerance)), null, amount);
  }
  assert.ok(findEvmUsdtTransfer([makeLog("10000000")], invoice, token, receiver));
});

test("Solana commerce matcher accepts inclusive +/-0.05 USDT tolerance", () => {
  const key = value => ({ toBase58: () => value });
  const invoice = {
    wallet_address: "SourceWallet111111111111111111111111111111",
    amount_atomic: "10000000"
  };
  const tolerance = BigInt(atomicAmount("0.05", 6));
  const makeTx = amount => ({
    transaction: {
      message: {
        accountKeys: [
          key(invoice.wallet_address),
          key("SourceTokenAccount"),
          key("CDEXTokenAccount")
        ],
        instructions: [{
          programId: key("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"),
          parsed: {
            type: "transfer",
            info: {
              source: "SourceTokenAccount",
              destination: "CDEXTokenAccount",
              authority: invoice.wallet_address,
              amount
            }
          }
        }]
      }
    },
    meta: {
      preTokenBalances: [{
        accountIndex: 1,
        mint: PAYMENT_CHAINS.solana.mint,
        owner: invoice.wallet_address
      }],
      postTokenBalances: [{
        accountIndex: 2,
        mint: PAYMENT_CHAINS.solana.mint,
        owner: PAYMENT_CHAINS.solana.receiver
      }],
      innerInstructions: []
    }
  });

  for (const amount of ["9950000", "9990000", "10000000", "10050000"]) {
    assert.ok(findSolanaUsdtTransfer(makeTx(amount), invoice, tolerance), amount);
  }
  for (const amount of ["9949999", "10050001"]) {
    assert.equal(findSolanaUsdtTransfer(makeTx(amount), invoice, tolerance), null, amount);
  }
  assert.ok(findSolanaUsdtTransfer(makeTx("10000000"), invoice));
});

test("payment invoices must retain the configured token and receiver", async () => {
  const { matchesPaymentConfig } = await import("../src/payment-config.js");
  for (const [chain, config] of Object.entries(PAYMENT_CHAINS)) {
    const invoice = { token_contract: config.token || config.mint, receiver_address: config.receiver };
    assert.equal(matchesPaymentConfig(chain, invoice), true);
    assert.equal(matchesPaymentConfig(chain, { ...invoice, receiver_address: "wrong receiver" }), false);
    assert.equal(matchesPaymentConfig(chain, { ...invoice, token_contract: "wrong token" }), false);
  }
});


test("Solana matcher normalizes string account keys and accepts verified receiver token account", () => {
  const wallet = "SourceWallet111111111111111111111111111111";
  const receiver = PAYMENT_CHAINS.solana.receiver;
  const invoice = { wallet_address: wallet, amount_atomic: "10000000" };
  const tx = {
    transaction: {
      message: {
        accountKeys: [wallet, "SourceTokenAccount", receiver],
        instructions: [{
          programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
          parsed: {
            type: "transfer",
            info: {
              source: "SourceTokenAccount",
              destination: receiver,
              authority: wallet,
              amount: "10000000"
            }
          }
        }]
      }
    },
    meta: {
      preTokenBalances: [{ accountIndex: 1, mint: PAYMENT_CHAINS.solana.mint, owner: wallet }],
      postTokenBalances: [{ accountIndex: 2, mint: PAYMENT_CHAINS.solana.mint, owner: receiver }],
      innerInstructions: []
    }
  };
  assert.deepEqual(findSolanaUsdtTransfer(tx, invoice), { eventIndex: 0, amountAtomic: "10000000" });
});


test("invoice window permits a narrowly bounded 2-minute pre-creation transfer", async () => {
  const { isWithinInvoiceWindow, PRE_INVOICE_GRACE_MS } = await import("../src/payments.js");
  const invoice = { created_at: "2026-12-21T09:26:14.000Z", expires_at: "2026-12-21T09:56:14.000Z" };
  assert.equal(PRE_INVOICE_GRACE_MS, 120000);
  assert.equal(isWithinInvoiceWindow(Date.parse("2026-12-21T09:26:00.000Z"), invoice), true);
  assert.equal(isWithinInvoiceWindow(Date.parse("2026-12-21T09:24:13.999Z"), invoice), false);
  assert.equal(isWithinInvoiceWindow(Date.parse("2026-12-21T09:56:14.001Z"), invoice), false);
});


test("unpaid commerce orders cannot be approved", () => {
  const unpaidOrder = { payment_status: "unpaid" };
  const paidOrder = { payment_status: "paid" };

  assert.equal(
    approvalGuardError(unpaidOrder, "approved"),
    "Only paid orders can be approved"
  );
  assert.equal(approvalGuardError(paidOrder, "approved"), null);
  assert.equal(approvalGuardError(unpaidOrder, "rejected"), null);
  assert.equal(approvalGuardError(unpaidOrder, "pending"), null);
});


test("banner activation creates the correct placement types and campaign durations", async () => {
  const cases = [
    ["banner_standard_1d", "banner", 1],
    ["banner_standard_3d", "banner", 3],
    ["banner_premium_15d", "premium_banner", 15]
  ];
  for (const [product_code, placement_type, days] of cases) {
    const calls = [];
    const client = { query: async (sql, params) => { calls.push({ sql, params }); } };
    const startedAt = Date.now();
    await activateOrderPlacements(client, {
      id: "order-test",
      product_code,
      details: { project_name: "Example", ad_text: "Launch", website_url: "https://example.com" }
    });
    assert.equal(calls.length, 1);
    assert.match(calls[0].sql, /INSERT INTO commerce_placements/);
    assert.equal(calls[0].params[1], "order-test");
    assert.equal(calls[0].params[2], placement_type);
    assert.ok(calls[0].params[6].getTime() >= startedAt + days * 86400000);
    assert.ok(calls[0].params[6].getTime() <= Date.now() + days * 86400000);
    assert.deepEqual(JSON.parse(calls[0].params[5]), {
      project_name: "Example", token_name: "", ad_text: "Launch", project_description: "",
      website_url: "https://example.com", destination_url: "", x_url: "", telegram_url: "",
      discord_url: "", token_symbol: "", instagram_url: "", facebook_url: "", youtube_url: "",
      medium_url: "", github_url: "", reddit_url: "", tiktok_url: "", other_links: "", artwork_url: ""
    });
  }
});

test("booster activation creates one token placement with the configured duration", async () => {
  for (const [product_code, days] of [["booster_1d", 1], ["booster_3d", 3], ["booster_7d", 7], ["booster_30d", 30]]) {
    const calls = [];
    const client = { query: async (sql, params) => { calls.push({ sql, params }); } };
    const startedAt = Date.now();
    await activateOrderPlacements(client, {
      id: "booster-order",
      product_code,
      details: { tokens: [{ chain: "solana", address: "TokenAddress123" }] }
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].params[2], "token_booster");
    assert.equal(calls[0].params[3], "solana");
    assert.equal(calls[0].params[4], "TokenAddress123");
    assert.ok(calls[0].params[6].getTime() >= startedAt + days * 86400000);
    assert.ok(calls[0].params[6].getTime() <= Date.now() + days * 86400000);
  }
});

test("premium information activation creates one permanent placement per submitted token", async () => {
  const calls = [];
  const client = { query: async (sql, params) => { calls.push({ sql, params }); } };
  await activateOrderPlacements(client, {
    id: "premium-order",
    product_code: "premium_info_3",
    details: { project_name: "Project", tokens: [
      { chain: "solana", address: "TokenOne" },
      { chain: "ethereum", address: "0xTokenTwo" },
      { chain: "base", address: "0xTokenThree" }
    ] }
  });
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map(call => [call.params[2], call.params[3], call.params[4]]), [
    ["premium_information", "solana", "TokenOne"],
    ["premium_information", "ethereum", "0xTokenTwo"],
    ["premium_information", "base", "0xTokenThree"]
  ]);
  assert.ok(calls.every(call => call.params[6] === null));
});

test("unknown legacy test checkout product creates no placement", async () => {
  const calls = [];
  const client = { query: async (sql, params) => { calls.push({ sql, params }); } };
  await activateOrderPlacements(client, {
    id: "test-payment-order",
    product_code: "unknown_legacy_product",
    details: {}
  });
  assert.equal(calls.length, 0);
});

test("booster and premium activation reject missing token references", async () => {
  const client = { query: async () => { throw new Error("Should not insert"); } };
  await assert.rejects(
    activateOrderPlacements(client, { id: "x", product_code: "booster_7d", details: {} }),
    /missing its token reference/
  );
  await assert.rejects(
    activateOrderPlacements(client, { id: "y", product_code: "premium_info_1", details: { tokens: [] } }),
    /missing token references/
  );
});
