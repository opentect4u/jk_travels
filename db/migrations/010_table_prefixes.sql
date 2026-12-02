-- Naming convention: master-data tables start with md_, transactional tables with td_ (public schema).
-- Only the table NAMES change: columns, primary keys, foreign keys, indexes, triggers and sequences keep working (PostgreSQL follows a renamed table).
-- Legacy misspellings (billing_patern, esimate_drop_time, booking_vehicle_allotement, polution ...) are kept on purpose.
-- public.roles (the legacy per-employee PERMISSION matrix) becomes md_employee_permissions because md_roles is already the role master.
-- Not renamed: schema "auth" and public.schema_migrations.

ALTER TABLE IF EXISTS public.bank_account_type RENAME TO md_bank_account_type;
ALTER TABLE IF EXISTS public.bank_details RENAME TO md_bank_details;
ALTER TABLE IF EXISTS public.billing_item RENAME TO md_billing_item;
ALTER TABLE IF EXISTS public.billing_patern RENAME TO md_billing_patern;
ALTER TABLE IF EXISTS public.city RENAME TO md_city;
ALTER TABLE IF EXISTS public.company_customer_details RENAME TO md_company_customer_details;
ALTER TABLE IF EXISTS public.company_customer_division_address_details RENAME TO md_company_customer_division_address_details;
ALTER TABLE IF EXISTS public.company_customer_division_details RENAME TO md_company_customer_division_details;
ALTER TABLE IF EXISTS public.company_details RENAME TO md_company_details;
ALTER TABLE IF EXISTS public.dispatch_center RENAME TO md_dispatch_center;
ALTER TABLE IF EXISTS public.division_car_fuel_rate_details RENAME TO md_division_car_fuel_rate_details;
ALTER TABLE IF EXISTS public.division_car_rate_agreement RENAME TO md_division_car_rate_agreement;
ALTER TABLE IF EXISTS public.division_car_rate_chart_details RENAME TO md_division_car_rate_chart_details;
ALTER TABLE IF EXISTS public.division_car_rate_details RENAME TO md_division_car_rate_details;
ALTER TABLE IF EXISTS public.driver_details RENAME TO md_driver_details;
ALTER TABLE IF EXISTS public.duty_type_category RENAME TO md_duty_type_category;
ALTER TABLE IF EXISTS public.duty_type_details RENAME TO md_duty_type_details;
ALTER TABLE IF EXISTS public.employee_branch_details RENAME TO md_employee_branch_details;
ALTER TABLE IF EXISTS public.employee_details RENAME TO md_employee_details;
ALTER TABLE IF EXISTS public.esimate_drop_time RENAME TO md_esimate_drop_time;
ALTER TABLE IF EXISTS public.expense_head_details RENAME TO md_expense_head_details;
ALTER TABLE IF EXISTS public.fuel_type RENAME TO md_fuel_type;
ALTER TABLE IF EXISTS public.garage_before_time RENAME TO md_garage_before_time;
ALTER TABLE IF EXISTS public.gst RENAME TO md_gst;
ALTER TABLE IF EXISTS public.hour RENAME TO md_hour;
ALTER TABLE IF EXISTS public.labels_color RENAME TO md_labels_color;
ALTER TABLE IF EXISTS public.labels_details RENAME TO md_labels_details;
ALTER TABLE IF EXISTS public.minute RENAME TO md_minute;
ALTER TABLE IF EXISTS public.payment_mode RENAME TO md_payment_mode;
ALTER TABLE IF EXISTS public.payment_type RENAME TO md_payment_type;
ALTER TABLE IF EXISTS public.rate_type RENAME TO md_rate_type;
ALTER TABLE IF EXISTS public.reporting_time RENAME TO md_reporting_time;
ALTER TABLE IF EXISTS public.service_type_details RENAME TO md_service_type_details;
ALTER TABLE IF EXISTS public.state RENAME TO md_state;
ALTER TABLE IF EXISTS public.vehicle_details RENAME TO md_vehicle_details;
ALTER TABLE IF EXISTS public.vehicle_document RENAME TO md_vehicle_document;
ALTER TABLE IF EXISTS public.vehicle_type RENAME TO md_vehicle_type;
ALTER TABLE IF EXISTS public.vendor_address_details RENAME TO md_vendor_address_details;
ALTER TABLE IF EXISTS public.vendor_car_details RENAME TO md_vendor_car_details;
ALTER TABLE IF EXISTS public.vendor_car_fuel_rate_details RENAME TO md_vendor_car_fuel_rate_details;
ALTER TABLE IF EXISTS public.vendor_car_rate_agreement RENAME TO md_vendor_car_rate_agreement;
ALTER TABLE IF EXISTS public.vendor_car_rate_chart_details RENAME TO md_vendor_car_rate_chart_details;
ALTER TABLE IF EXISTS public.vendor_car_rate_details RENAME TO md_vendor_car_rate_details;
ALTER TABLE IF EXISTS public.vendor_city_details RENAME TO md_vendor_city_details;
ALTER TABLE IF EXISTS public.vendor_details RENAME TO md_vendor_details;
ALTER TABLE IF EXISTS public.vendor_driver_details RENAME TO md_vendor_driver_details;
ALTER TABLE IF EXISTS public.vendor_rate_details RENAME TO md_vendor_rate_details;
ALTER TABLE IF EXISTS public.booking_person_details RENAME TO md_booking_person_details;
ALTER TABLE IF EXISTS public.booking_billing_guest_master_details RENAME TO md_booking_billing_guest_master_details;
ALTER TABLE IF EXISTS public.booking_passengers_master_details RENAME TO md_booking_passengers_master_details;
ALTER TABLE IF EXISTS public.booking_activity RENAME TO td_booking_activity;
ALTER TABLE IF EXISTS public.booking_billing_guest_details RENAME TO td_booking_billing_guest_details;
ALTER TABLE IF EXISTS public.booking_details RENAME TO td_booking_details;
ALTER TABLE IF EXISTS public.booking_driver_details RENAME TO td_booking_driver_details;
ALTER TABLE IF EXISTS public.booking_duty_slip RENAME TO td_booking_duty_slip;
ALTER TABLE IF EXISTS public.booking_group_activity_details RENAME TO td_booking_group_activity_details;
ALTER TABLE IF EXISTS public.booking_group_details RENAME TO td_booking_group_details;
ALTER TABLE IF EXISTS public.booking_labels_details RENAME TO td_booking_labels_details;
ALTER TABLE IF EXISTS public.booking_passengers_details RENAME TO td_booking_passengers_details;
ALTER TABLE IF EXISTS public.booking_purchase RENAME TO td_booking_purchase;
ALTER TABLE IF EXISTS public.booking_purchase_billing_item RENAME TO td_booking_purchase_billing_item;
ALTER TABLE IF EXISTS public.booking_purchase_invoice RENAME TO td_booking_purchase_invoice;
ALTER TABLE IF EXISTS public.booking_purchase_invoice_activity RENAME TO td_booking_purchase_invoice_activity;
ALTER TABLE IF EXISTS public.booking_purchase_payment RENAME TO td_booking_purchase_payment;
ALTER TABLE IF EXISTS public.booking_purchase_payment_activity RENAME TO td_booking_purchase_payment_activity;
ALTER TABLE IF EXISTS public.booking_purchase_settlement RENAME TO td_booking_purchase_settlement;
ALTER TABLE IF EXISTS public.booking_purchase_settlement_activity RENAME TO td_booking_purchase_settlement_activity;
ALTER TABLE IF EXISTS public.booking_sales RENAME TO td_booking_sales;
ALTER TABLE IF EXISTS public.booking_sales_billing_item RENAME TO td_booking_sales_billing_item;
ALTER TABLE IF EXISTS public.booking_sales_invoice RENAME TO td_booking_sales_invoice;
ALTER TABLE IF EXISTS public.booking_sales_invoice_activity RENAME TO td_booking_sales_invoice_activity;
ALTER TABLE IF EXISTS public.booking_sales_payment RENAME TO td_booking_sales_payment;
ALTER TABLE IF EXISTS public.booking_sales_payment_activity RENAME TO td_booking_sales_payment_activity;
ALTER TABLE IF EXISTS public.booking_sales_settlement RENAME TO td_booking_sales_settlement;
ALTER TABLE IF EXISTS public.booking_sales_settlement_activity RENAME TO td_booking_sales_settlement_activity;
ALTER TABLE IF EXISTS public.booking_vehicle_allotement RENAME TO td_booking_vehicle_allotement;
ALTER TABLE IF EXISTS public.expense_details RENAME TO td_expense_details;
ALTER TABLE IF EXISTS public.roles RENAME TO md_employee_permissions;

-- The trigger function names the table inside its body, so it must be recreated.
CREATE OR REPLACE FUNCTION public.employee_assign_code() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW.emp_code IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('employee.code'));
    SELECT GREATEST(COALESCE(MAX(emp_code), 99) + 1, 100) INTO NEW.emp_code FROM public.md_employee_details;
  END IF;
  RETURN NEW;
END;
$fn$;
