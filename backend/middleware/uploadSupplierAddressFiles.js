const config = require("../config");
const { createMultipartUpload } = require("./multipartUpload");

/** multipart/form-data parser for the supplier address form: text fields -> req.body, the GST certificate -> req.files.gstAttach[0]. */
const { middleware, stores } = createMultipartUpload(config.supplierAddress.upload);

module.exports = middleware;
module.exports.stores = stores;
