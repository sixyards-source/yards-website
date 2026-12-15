-- An order is paid once. Stops a double "Confirm payment" (two staff, or a double click) from recording two payments and two invoices.
CREATE UNIQUE INDEX ux_payments_one_per_order ON payments(order_id) WHERE kind = 'payment';
