-- One payment can only be used for one booking: the same transaction ID or the same receipt screenshot
-- is refused, unless the earlier booking was rejected.
CREATE UNIQUE INDEX "bookings_txn_unique" ON "bookings" (upper("txn_id")) WHERE "txn_id" IS NOT NULL AND "status" <> 'Rejected';
CREATE UNIQUE INDEX "bookings_proof_unique" ON "bookings" ("proof_hash") WHERE "proof_hash" IS NOT NULL AND "status" <> 'Rejected';
-- Stock, seats and stamps can never go below zero.
ALTER TABLE "products" ADD CONSTRAINT "products_stock_ok" CHECK ("stock" >= 0 AND "price" >= 0);
ALTER TABLE "events" ADD CONSTRAINT "events_seats_ok" CHECK ("booked" >= 0 AND "seats" >= 0 AND "price" >= 0);
ALTER TABLE "users" ADD CONSTRAINT "users_stamps_ok" CHECK ("stamps_earned" >= 0 AND "stamps_used" >= 0 AND "stamps_used" <= "stamps_earned");
