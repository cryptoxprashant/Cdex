import test from "node:test";
import assert from "node:assert/strict";
import { isCommunityMembershipActive } from "../src/payments.js";

test("community membership access requires paid and unexpired membership", () => {
  const now = Date.parse("2026-12-22T00:00:00.000Z");
  assert.equal(isCommunityMembershipActive({ payment_status: "paid", review_status: "approved", expires_at: "2026-12-23T00:00:00.000Z" }, now), true);
  assert.equal(isCommunityMembershipActive({ payment_status: "pending", expires_at: "2026-12-23T00:00:00.000Z" }, now), false);
  assert.equal(isCommunityMembershipActive({ payment_status: "paid", expires_at: "2026-12-21T23:59:59.000Z" }, now), false);
  assert.equal(isCommunityMembershipActive(null, now), false);
});
