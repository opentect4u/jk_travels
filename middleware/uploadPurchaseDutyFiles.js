const config = require("../config");
const { createMultipartUpload } = require("./multipartUpload");

/** multipart/form-data parser of "Close purchase duty": the parking, toll and scanned-slip files and one file per extra billing item -> req.files.<kind>[0] (random names). */
const { middleware, stores } = createMultipartUpload(config.purchaseDuties.closeUpload);

module.exports = middleware;
module.exports.stores = stores;
