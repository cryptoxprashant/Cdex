import { beginPaymentTransaction, claimPaymentTransaction, recordVerifiedPayment } from './payment-ownership.js';

// Dependency-injected to exercise the real manual path against disposable SQL
// with a mocked chain verifier, without app startup or customer/provider access.
export async function verifyCommerceInvoice({ database, orderId, wallet, chain, txHash, verify, assertEnabled }) {
  const client = await database.connect();
  try {
    await beginPaymentTransaction(client);
    const found = await client.query(
      `SELECT i.*, o.product_code, o.payment_status AS order_payment_status
       FROM payment_invoices i JOIN commerce_orders o ON o.id=i.commerce_order_id
       WHERE o.id=$1 AND o.wallet_address=$2 AND o.wallet_chain=$3
         AND i.status IN ('pending','paid')
         AND (i.status='paid' OR i.expires_at > NOW() OR i.tx_hash=$4
           OR (i.chain IN ('ethereum','bsc','polygon','avalanche') AND lower(i.tx_hash)=lower($4)))
       ORDER BY i.created_at DESC LIMIT 1 FOR UPDATE OF i`,
      [orderId, wallet, chain, txHash]
    );
    if (!found.rows.length) throw new Error('Active payment invoice not found');
    const invoice = found.rows[0];
    assertEnabled(invoice);
    const hash = await claimPaymentTransaction(client, invoice, txHash);
    const order = await client.query('SELECT payment_status FROM commerce_orders WHERE id=$1 FOR UPDATE', [invoice.commerce_order_id]);
    if (order.rows.length !== 1) throw new Error('Order no longer exists');
    invoice.order_payment_status = order.rows[0].payment_status;
    if (invoice.status === 'paid') {
      if (!invoice.tx_hash || invoice.order_payment_status !== 'paid') throw new Error('Payment state requires reconciliation');
      await client.query('COMMIT');
      return { orderId: invoice.commerce_order_id, alreadyPaid: true };
    }
    if (invoice.order_payment_status !== 'unpaid') throw new Error('Order cannot accept another payment');
    // Verification failure aborts before any event/status is committed.
    const event = await verify(invoice, hash);
    await recordVerifiedPayment(client, invoice, hash, event);
    await client.query("UPDATE payment_invoices SET tx_hash=$2, status='paid', paid_at=NOW() WHERE id=$1", [invoice.id, hash]);
    const updated = await client.query(
      "UPDATE commerce_orders SET payment_status='paid', paid_at=NOW() WHERE id=$1 AND payment_status='unpaid' RETURNING id", [invoice.commerce_order_id]
    );
    if (updated.rows.length !== 1) throw new Error('Order payment state changed');
    await client.query('COMMIT');
    return { orderId: invoice.commerce_order_id, alreadyPaid: false };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
