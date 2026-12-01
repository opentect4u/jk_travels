const config = require("../config");
const { createMultipartUpload } = require("./multipartUpload");

/** multipart/form-data parser for the driver form: text fields -> req.body, files -> req.files.<kind>[0]. */
const { middleware, stores } = createMultipartUpload(config.driver.upload);

module.exports = middleware;
module.exports.stores = stores;
