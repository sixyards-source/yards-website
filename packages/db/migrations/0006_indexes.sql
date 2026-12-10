-- Indexes for queries that would otherwise scan whole tables (D1 free plan counts rows read).
CREATE INDEX ix_reviews_saree ON reviews(saree_id, status, created_at);
CREATE INDEX ix_returns_order ON returns(order_id);
CREATE INDEX ix_enquiries_status ON enquiries(status, created_at);
CREATE INDEX ix_rate_limits_expiry ON rate_limits(expires_at);
CREATE INDEX ix_outbox_pending ON outbox(id) WHERE sent_at IS NULL;
CREATE INDEX ix_auth_challenges_expiry ON auth_challenges(expires_at);
