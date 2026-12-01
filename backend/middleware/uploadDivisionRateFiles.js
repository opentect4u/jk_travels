const config = require("../config");
const { createMultipartUpload } = require("./multipartUpload");

/** multipart/form-data parser for the agreement form: text fields -> req.body, the signed copy -> req.files.agreementCopy[0]. */
const { middleware, stores } = createMultipartUpload(config.divisionRate.upload);

module.exports = middleware;
module.exports.stores = stores;
