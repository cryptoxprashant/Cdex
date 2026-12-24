import { beginPaymentTransaction, claimPaymentTransaction, recordVerifiedPayment } from './payment-ownership.js';

import { verifyChainPayment, paymentToleranceAtomic } from './payments.js';

// Unverified submissions are request-local only. Persist an ownership event
// only after chain verification; never mark paid or grant community access here.
export async function submitCommunityPayment({ database, invoiceId, wallet, chain, txHash, verify = verifyChainPayment }) {
  const client = await database.connect();
  try {
    await beginPaymentTransaction(client);
    const found = await client.query(
      `SELECT *, expires_at > NOW() AS unexpired FROM payment_invoices
       WHERE id=$1 AND wallet_address=$2 AND chain=$3 AND purpose='community_membership' FOR UPDATE`,
      [invoiceId, wallet, chain]
    );
    if (!found.rows.length) throw Object.assign(new Error('Invoice not found'), { status: 404 });
    const invoice = found.rows[0];
    if (invoice.status === 'paid') {
      await claimPaymentTransaction(client, invoice, txHash);
      if (!invoice.tx_hash) throw new Error('Paid invoice requires reconciliation');
      await client.query('COMMIT');
      return { status: 'paid', expires_at: invoice.membership_expires_at };
    }
    if (invoice.status !== 'pending' || !invoice.unexpired) {
      throw Object.assign(new Error('Invoice expired or is no longer pending'), { status: 410 });
    }
    // Verify sender, asset, receiver, confirmations, invoice window and tolerance
    // before acquiring transaction ownership. Failure rolls back with no claim.
    const event = await verify(invoice.chain, txHash, invoice, paymentToleranceAtomic(invoice.chain));
    const hash = await claimPaymentTransaction(client, invoice, txHash);
    await recordVerifiedPayment(client, invoice, hash, event);
    await client.query('UPDATE payment_invoices SET tx_hash=$2 WHERE id=$1', [invoice.id, hash]);
    await client.query('COMMIT');
    return { status: 'submitted_for_review', message: 'Transaction submitted. Community access starts only after admin approval.' };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
