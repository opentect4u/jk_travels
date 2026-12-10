-- Close sales duty (Operations > Sales - Duties) writes td_booking_sales and its extra billing items: bring the two tables back from the `archive` schema.
-- Nothing else moves; the invoice / payment / settlement tables stay archived until those modules are built.
ALTER TABLE IF EXISTS archive.td_booking_sales SET SCHEMA public;
ALTER TABLE IF EXISTS archive.td_booking_sales_billing_item SET SCHEMA public;
