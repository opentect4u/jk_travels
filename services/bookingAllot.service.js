/**
 * Allot a Booked booking: to one of the branch's own vehicles (with a driver) or to a supplier (optionally with the supplier's vehicle and driver, existing or new).
 * The booking becomes Allotted (status 3); an old allotment, if any, is replaced. Every step is one transaction and ends with a line in the booking history.
 */
const config = require("../config");
const Allot = require("../models/bookingAllot.model");
const Booking = require("../models/booking.model");
const Vehicle = require("../models/supplierVehicle.model");
const Driver = require("../models/supplierDriver.model");
const { withTransaction } = require("../models/MasterModule");
const { AppError, badRequest } = require("../utils/errors");
const { scopeFilter } = require("../utils/scope");

const { min: MIN, max: MAX } = config.supplierVehicle.numberLength;
const NAME_MAX = config.supplierDriver.maxLength.name;
const A = config.upcomingBookings.activity;
const bookingScope = (req) => scopeFilter(req, "bd.company_details_id");
const employeeOf = (req) => req.auth.user.employeeId ?? 0;
const posInt = (v) => { const n = Number.parseInt(v, 10); return Number.isInteger(n) && n > 0 ? n : 0; };
const str = (v) => (typeof v === "string" ? v.trim() : "");
const fieldsError = (fields) => badRequest("VALIDATION_ERROR", "Please correct the highlighted fields.", { fields });

/** The booking the caller may allot (404 when unknown / out of scope, 409 when it cannot be allotted now). */
const wantsRe = (req) => req.query?.reallot === "1" || req.body?.reallot === true;
/** `re` = a re-allotment: an Allotted booking may be allotted again (the old allotment is replaced); without it an Allotted booking is refused, so a stale screen cannot overwrite someone else's allotment. */
async function allottable(req, id) {
  const re = wantsRe(req);
  const b = await Allot.source(id, bookingScope(req));
  if (!b) throw new AppError(404, "NOT_FOUND", "Booking not found.");
  if (b.cancel !== "0" || b.status === "8") throw new AppError(409, "BOOKING_CLOSED", "This booking is cancelled, so it cannot be allotted.");
  if (b.status === "3" && !re) throw new AppError(409, "ALREADY_ALLOTTED", "This booking is already allotted. Use Re-allot to change it.");
  if (b.status === "3") { b.re = true; return b; }
  if (b.status !== "2") throw new AppError(409, "BOOKING_CLOSED", "Only a Booked booking can be allotted.");
  if (b.bookingType !== "1") throw new AppError(409, "UNCONFIRMED", "Confirm the booking before allotting it.");
  return b;
}

/** Everything the dialog lists: the branch's own vehicles and drivers, and the suppliers (those serving the booking's city first). */
async function options(req, id) {
  const b = await allottable(req, id);
  const [vehicles, drivers, suppliers] = await Promise.all([Allot.ownVehicles(b), Allot.ownDrivers(b), Allot.suppliers(b.branchId, b.cityId)]);
  return { vehicleTypeId: b.vehicleTypeId, cityId: b.cityId, vehicles, drivers, suppliers };
}

/** The vehicles and drivers a supplier has (for the second half of the supplier tab). */
async function supplierDetails(req, id, supplierId) {
  const b = await allottable(req, id);
  const s = await Allot.supplier(supplierId, b.branchId);
  if (!s) throw new AppError(404, "NOT_FOUND", "Supplier not found.");
  const [vehicles, drivers] = await Promise.all([Allot.supplierVehicles(s.id, b.vehicleTypeId), Allot.supplierDrivers(s.id)]);
  return { vehicles, drivers };
}

/** Own vehicle + own driver. Body: { vehicleId, driverId }. The chosen driver always becomes the vehicle's regular driver in the vehicle master (when it is a change). */
async function allotOwn(req, id) {
  const b = await allottable(req, id);
  const f = {};
  const vehicle = posInt(req.body?.vehicleId) ? await Allot.ownVehicle(posInt(req.body.vehicleId), b.branchId) : null;
  if (!vehicle) f.vehicleId = "Choose one of your vehicles.";
  const driver = posInt(req.body?.driverId) ? await Allot.ownDriver(posInt(req.body.driverId), b.branchId) : null;
  if (!driver) f.driverId = "Choose a driver.";
  if (Object.keys(f).length) throw fieldsError(f);

  await withTransaction(async (tx) => {
    await Allot.markAllotted(b, { carType: 1, allotTypeId: vehicle.typeId, vendorId: 0 }, tx);
    const driverChanged = vehicle.driverId !== driver.id;
    if (driverChanged) await Allot.setVehicleDriver(vehicle.id, driver.id, tx);
    await Allot.insertVehicleRow(b, { own: true, vehicleId: vehicle.id, vendorCarId: 0 }, tx);
    await Allot.insertDriverRow(b, { own: true, driverId: driver.id, vendorDriverId: 0, vehicleNo: vehicle.carNo, name: driver.name, phone: driver.phone, phone2: driver.phone2 }, tx);
    const driverOnly = req.body?.driverOnly === true && b.re;
    await Booking.insertActivity(b.id, `${driverOnly ? A.changeDriver : b.re ? A.reallotOwn : A.allotOwn} ${vehicle.carNo} - ${driver.name} (${driver.phone})${driverChanged ? `; ${driver.name} is now the regular driver of ${vehicle.carNo}` : ""}`.slice(0, 250), employeeOf(req), tx);
  });
  return { id: b.id };
}

/** The vehicle and driver part of a supplier allotment: each an existing one of the supplier, a new one (validated), or none. Throws field errors named "vehicle.*" / "driver.*". */
async function pickParts(supplier, body) {
  const f = {};

  // vehicle: an existing one of this supplier, a new one, or none
  let vehicle = null, newVehicle = null;
  const v = body.vehicle && typeof body.vehicle === "object" ? body.vehicle : null;
  if (v && posInt(v.id)) {
    vehicle = await Allot.supplierVehicle(posInt(v.id), supplier.id);
    if (!vehicle) f["vehicle.id"] = "Choose one of this supplier's vehicles.";
  } else if (v && (v.typeId || v.vehicleNo)) {
    const typeId = posInt(v.typeId), no = str(v.vehicleNo).toUpperCase().replace(/\s+/g, "");
    if (!typeId || !(await Vehicle.vehicleTypeActive(typeId))) f["vehicle.typeId"] = "Select the vehicle type.";
    if (!no) f["vehicle.vehicleNo"] = "Vehicle number is required.";
    else if (no.length < MIN || no.length > MAX) f["vehicle.vehicleNo"] = `Vehicle number must be ${MIN}-${MAX} characters.`;
    else if (!/^[A-Z0-9-]+$/.test(no)) f["vehicle.vehicleNo"] = "Use letters and digits only.";
    else if (typeId && !f["vehicle.typeId"] && (await Vehicle.isDuplicate(supplier.id, typeId, no, 0))) f["vehicle.vehicleNo"] = `This supplier already has a vehicle of this type ending in ${no.slice(-config.supplierVehicle.duplicateSuffix)}. Pick it from the list.`;
    newVehicle = { vehicleTypeId: typeId, vehicleNo: no, active: true };
  }

  // driver: an existing one of this supplier, a new one, or none
  let driver = null, newDriver = null;
  const d = body.driver && typeof body.driver === "object" ? body.driver : null;
  if (d && posInt(d.id)) {
    driver = await Allot.supplierDriver(posInt(d.id), supplier.id);
    if (!driver) f["driver.id"] = "Choose one of this supplier's drivers.";
  } else if (d && (d.name || d.mobile || d.mobile2)) {
    const name = str(d.name), mobile = str(d.mobile), mobile2 = str(d.mobile2);
    if (!name) f["driver.name"] = "Driver name is required.";
    else if (name.length > NAME_MAX) f["driver.name"] = `Driver name must be at most ${NAME_MAX} characters.`;
    if (!/^\d{10}$/.test(mobile)) f["driver.mobile"] = "Enter a 10-digit mobile number.";
    else if (await Driver.mobileTaken(supplier.id, mobile, 0)) f["driver.mobile"] = "This supplier already has a driver with this contact number. Pick the driver from the list.";
    if (mobile2 && !/^\d{10}$/.test(mobile2)) f["driver.mobile2"] = "Enter a 10-digit mobile number.";
    else if (mobile2 && mobile2 === mobile) f["driver.mobile2"] = "Contact number 2 must be different from number 1.";
    newDriver = { name, mobile, mobile2, active: true };
  }
  if (Object.keys(f).length) throw fieldsError(f);
  return { vehicle, newVehicle, driver, newDriver };
}

/**
 * Supplier, optionally with its vehicle and driver (they can be added later). Body:
 *   { supplierId, vehicle?: { id } | { typeId, vehicleNo }, driver?: { id } | { name, mobile, mobile2 } }
 * A new vehicle or driver is saved to the supplier's own lists, so it can be picked next time.
 */
async function allotSupplier(req, id) {
  const b = await allottable(req, id);
  const body = req.body || {};
  const supplier = posInt(body.supplierId) ? await Allot.supplier(posInt(body.supplierId), b.branchId) : null;
  if (!supplier) throw fieldsError({ supplierId: "Choose a supplier." });
  const { vehicle, newVehicle, driver, newDriver } = await pickParts(supplier, body);

  const sup = { id: supplier.id, branchId: b.branchId };
  await withTransaction(async (tx) => {
    const vendorCarId = vehicle ? vehicle.id : newVehicle ? await Vehicle.insert(sup, newVehicle, tx) : 0;
    const vehicleNo = vehicle ? vehicle.vehicleNo : newVehicle ? newVehicle.vehicleNo : "";
    const typeId = vehicle ? vehicle.typeId : newVehicle ? newVehicle.vehicleTypeId : 0;
    const vendorDriverId = driver ? driver.id : newDriver ? await Driver.insert(sup, newDriver, tx) : 0;
    const person = driver ?? (newDriver ? { name: newDriver.name, phone: newDriver.mobile, phone2: newDriver.mobile2 } : null);

    await Allot.markAllotted(b, { carType: 2, allotTypeId: typeId, vendorId: supplier.id }, tx);
    if (vendorCarId) await Allot.insertVehicleRow(b, { own: false, vehicleId: 0, vendorCarId }, tx);
    if (person) await Allot.insertDriverRow(b, { own: false, driverId: 0, vendorDriverId, vehicleNo, name: person.name, phone: person.phone, phone2: person.phone2 }, tx);

    const parts = [vendorCarId ? `vehicle ${vehicleNo}` : "", person ? `driver ${person.name} (${person.phone})` : ""].filter(Boolean);
    await Booking.insertActivity(b.id, `${b.re ? A.reallotSupplier : A.allotSupplier} ${supplier.name}${parts.length ? ` with ${parts.join(" and ")}` : `. ${A.detailsNeeded}`}`.slice(0, 250), employeeOf(req), tx);
  });
  return { id: b.id };
}

/** The booking whose supplier needs its vehicle and driver (null-safe 404 / 409 otherwise). */
async function supplierAllotted(req, id) {
  const b = await Allot.source(id, bookingScope(req));
  if (!b) throw new AppError(404, "NOT_FOUND", "Booking not found.");
  if (b.cancel !== "0" || b.status !== "3" || b.carType !== "2" || !b.vendorId) throw new AppError(409, "NOT_SUPPLIER_ALLOTTED", "This booking is not allotted to a supplier.");
  const supplier = await Allot.supplier(b.vendorId, b.branchId);
  if (!supplier) throw new AppError(409, "SUPPLIER_INACTIVE", "The supplier of this booking is no longer active.");
  return { b, supplier };
}

/** What the "Allot vehicle & driver" dialog needs: the booking's supplier, its vehicles and drivers, and what is on the booking now. */
async function supplierPartsOptions(req, id) {
  const { b, supplier } = await supplierAllotted(req, id);
  const [vehicles, drivers, current] = await Promise.all([Allot.supplierVehicles(supplier.id, b.vehicleTypeId), Allot.supplierDrivers(supplier.id), Allot.currentSupplierParts(b.id)]);
  return { supplier: { id: supplier.id, name: supplier.name }, vehicleTypeId: b.vehicleTypeId, vehicles, drivers, currentVehicleId: current.vendorCarId, currentDriverId: current.vendorDriverId };
}

/**
 * Sets (or changes) the vehicle and driver of a booking that is already allotted to a supplier. Body: { vehicle?, driver? } as in allotSupplier.
 * Both the vehicle and the driver are required (existing ones of the supplier or new ones).
 */
async function setSupplierParts(req, id) {
  const { b, supplier } = await supplierAllotted(req, id);
  const { vehicle, newVehicle, driver, newDriver } = await pickParts(supplier, req.body || {});
  // the vehicle and the driver are both required here, in one go (an allotment to a supplier may start without them, a dispatch may not)
  const missing = {};
  if (!vehicle && !newVehicle) missing["vehicle.id"] = "Choose the vehicle.";
  if (!driver && !newDriver) missing["driver.id"] = "Choose the driver.";
  if (Object.keys(missing).length) throw fieldsError(missing);
  const sup = { id: supplier.id, branchId: b.branchId };
  await withTransaction(async (tx) => {
    const vendorCarId = vehicle ? vehicle.id : newVehicle ? await Vehicle.insert(sup, newVehicle, tx) : 0;
    const vehicleNo = vehicle ? vehicle.vehicleNo : newVehicle ? newVehicle.vehicleNo : "";
    const typeId = vehicle ? vehicle.typeId : newVehicle ? newVehicle.vehicleTypeId : 0;
    const vendorDriverId = driver ? driver.id : newDriver ? await Driver.insert(sup, newDriver, tx) : 0;
    const person = driver ?? (newDriver ? { name: newDriver.name, phone: newDriver.mobile, phone2: newDriver.mobile2 } : null);

    await Allot.markAllotted(b, { carType: 2, allotTypeId: typeId, vendorId: supplier.id }, tx);
    if (vendorCarId) await Allot.insertVehicleRow(b, { own: false, vehicleId: 0, vendorCarId }, tx);
    if (person) await Allot.insertDriverRow(b, { own: false, driverId: 0, vendorDriverId, vehicleNo, name: person.name, phone: person.phone, phone2: person.phone2 }, tx);
    const parts = [vendorCarId ? `vehicle ${vehicleNo}` : "", person ? `driver ${person.name} (${person.phone})` : ""].filter(Boolean);
    await Booking.insertActivity(b.id, `${A.supplierParts} ${supplier.name}: ${parts.join(" and ")}`.slice(0, 250), employeeOf(req), tx);
  });
  return { id: b.id };
}

/** Takes the allotment away: the booking goes back to Booked and its vehicle / driver rows are dropped. */
async function clearAllotment(req, id) {
  const b = await Allot.source(id, bookingScope(req));
  if (!b) throw new AppError(404, "NOT_FOUND", "Booking not found.");
  if (b.cancel !== "0" || b.status !== "3") throw new AppError(409, "NOT_ALLOTTED", "Only an Allotted booking has an allotment to clear.");
  await withTransaction(async (tx) => {
    await Allot.clearAllotment(b, tx);
    await Booking.insertActivity(b.id, A.allotCleared, employeeOf(req), tx);
  });
  return { id: b.id };
}

module.exports = { options, supplierDetails, allotOwn, allotSupplier, clearAllotment, supplierPartsOptions, setSupplierParts };
