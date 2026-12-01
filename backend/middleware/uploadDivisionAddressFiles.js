const config = require("../config");
const { createMultipartUpload } = require("./multipartUpload");

/** multipart/form-data parser for the division address form: text fields -> req.body, the GST certificate -> req.files.gstAttach[0]. */
const { middleware, stores } = createMultipartUpload(config.divisionAddress.upload);

module.exports = middleware;
module.exports.stores = stores;
