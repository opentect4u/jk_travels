-- Vehicle master (public.vehicle_details): a registration number can belong to one vehicle only
-- (the legacy form only checked this in the browser).
CREATE UNIQUE INDEX IF NOT EXISTS vehicle_details_car_no_uq ON public.vehicle_details (upper(btrim(car_no))) WHERE btrim(car_no) <> '';
