const config = require("../config");
const { createMultipartUpload } = require("./multipartUpload");

/** multipart/form-data parser for the vehicle form: text fields -> req.body, files -> req.files.<kind>[0]. */
const { middleware, stores } = createMultipartUpload(config.vehicle.upload);

module.exports = middleware;
module.exports.stores = stores;
