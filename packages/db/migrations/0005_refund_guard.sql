-- Money guard in the database: refunds on an order can never add up to more than what was paid, even if two refunds race.
CREATE TRIGGER trg_payments_no_over_refund BEFORE INSERT ON payments
WHEN NEW.kind = 'refund'
BEGIN
  SELECT RAISE(ABORT, 'over_refund')
  WHERE NEW.amount_cents + (SELECT coalesce(sum(amount_cents), 0) FROM payments WHERE order_id = NEW.order_id AND kind = 'refund')
      > (SELECT coalesce(sum(amount_cents), 0) FROM payments WHERE order_id = NEW.order_id AND kind = 'payment');
END;
