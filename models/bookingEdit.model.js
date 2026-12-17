const { f_select, f_insert } = require("./MasterModule");

/** Edit Booking: the saved values of one booking (all SQL through f_select / f_insert). */
const find = async (id, scope, tx) =>
  (await f_select(
    `bd.booking_details_id AS id, bd.booking_no AS "bookingNo", bd.status, COALESCE(bd.cancel, '0') AS cancel, bd.booking_type AS "bookingType",
     bd.company_customer_division_details_id AS "divisionId", btrim(c.company_name) AS customer, btrim(d.division_name) AS division,
     bd.name AS "personName", bd.contact_no AS "personPhone", NULLIF(btrim(bd.email), '') AS "personEmail", bd.booking_id AS "personExternalId", bd.company_customer_details_id AS "customerId",
     to_char(bd.start_date, 'YYYY-MM-DD') AS "startDate", to_char(bd.end_date, 'YYYY-MM-DD') AS "endDate",
     bd.reporting_time_id AS "reportingTimeId", bd.esimate_drop_time_id AS "dropTimeId", bd.garage_before_time_id AS "garageBeforeId",
     bd.city_id AS "cityId", bd.vehicle_type_id AS "vehicleTypeId", bd.duty_type_details_id AS "dutyTypeId", bd.bill_to AS "billTo",
     bd.reporting_address AS "reportingAddress", bd.drop_address AS "dropAddress", bd.flight_train_number AS "flightTrainNumber",
     bd.remarks, bd.operator_notes AS "operatorNotes",
     bd.min_hour AS "minHr", bd.min_km AS "minKm", bd.basic_price AS "basicRate", bd.per_extra_hr_rate AS "extraHrRate", bd.per_extra_km_rate AS "extraKmRate",
     bd.over_time_per_hour AS "overTimePerHour", bd.outstation_allowance AS "outstationAllowance", bd.outstation_overnight_allowance AS "outstationOvernightAllowance",
     bd.sunday_allowance AS "sundayAllowance", bd.early_start_allowance AS "earlyStartAllowance", to_char(bd.early_start_time, 'HH24:MI') AS "earlyStartTime",
     bd.night_allowance AS "nightAllowance", to_char(bd.night_allowance_time, 'HH24:MI') AS "nightAllowanceTime", bd.extra_duty_allowance AS "extraDutyAllowance", bd.driver_daily_allowance AS "driverDailyAllowance",
     (SELECT COALESCE(json_agg(p.name ORDER BY p.booking_passengers_details_id), '[]'::json) FROM public.td_booking_passengers_details p WHERE p.booking_details_id = bd.booking_details_id) AS guests,
     (SELECT COALESCE(json_agg(l.labels_details_id ORDER BY l.labels_details_id), '[]'::json) FROM public.td_booking_labels_details l WHERE l.booking_details_id = bd.booking_details_id) AS "labelIds"`,
    `public.td_booking_details bd
       LEFT JOIN public.md_company_customer_details c ON c.company_customer_details_id = bd.company_customer_details_id
       LEFT JOIN public.md_company_customer_division_details d ON d.company_customer_division_details_id = bd.company_customer_division_details_id`,
    `${scope.sql} AND bd.booking_details_id = $${scope.params.length + 1}`, "", [...scope.params, id], tx)).rows[0] || null;

const update = (id, v, tx) =>
  f_insert("public.td_booking_details",
    `start_date = $1, end_date = $2, reporting_time_id = $3, esimate_drop_time_id = $4, garage_before_time_id = $5, city_id = $6, vehicle_type_id = $7, duty_type_details_id = $8,
     bill_to = $9, reporting_address = $10, drop_address = $11, flight_train_number = $12, remarks = $13, operator_notes = $14,
     min_hour = $15, min_km = $16, basic_price = $17, per_extra_hr_rate = $18, per_extra_km_rate = $19,
     over_time_per_hour = $20, outstation_allowance = $21, outstation_overnight_allowance = $22, sunday_allowance = $23, early_start_allowance = $24, early_start_time = $25,
     night_allowance = $26, night_allowance_time = $27, extra_duty_allowance = $28, driver_daily_allowance = $29`,
    "", "booking_details_id = $30", 1,
    [v.startDate, v.endDate, v.reportingTimeId, v.dropTimeId, v.garageBeforeId, v.cityId, v.vehicleTypeId, v.dutyTypeId, v.billTo, v.reportingAddress, v.dropAddress, v.flightTrainNumber, v.remarks, v.operatorNotes,
      v.minHr, v.minKm, v.basicRate, v.extraHrRate, v.extraKmRate,
      v.overTimePerHour, v.outstationAllowance, v.outstationOvernightAllowance, v.sundayAllowance, v.earlyStartAllowance, v.earlyStartTime,
      v.nightAllowance, v.nightAllowanceTime, v.extraDutyAllowance, v.driverDailyAllowance, id], tx);

/** A guest row of the booking changed on the Edit Booking screen (the row keeps its id, so the history of the booking stays). */
const updateGuestRow = (bookingId, rowId, masterId, g, tx) =>
  f_insert("public.td_booking_passengers_details", "booking_passengers_master_details_id = $1, name = $2, contact_no = $3, email = $4, guest_id = $5", "", "booking_details_id = $6 AND booking_passengers_details_id = $7", 1,
    [masterId, g.name, g.phone, g.email, g.externalId, bookingId, rowId], tx);

module.exports = { find, update, updateGuestRow };
