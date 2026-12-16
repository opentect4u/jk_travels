const config = require("../config");
const { createMultipartUpload } = require("./multipartUpload");

/** multipart/form-data parser of a sales receipt: the optional transaction attachment -> req.files.attachment[0] (random name). */
const { middleware, stores } = createMultipartUpload(config.salesReceipts.attachmentUpload);

module.exports = middleware;
module.exports.stores = stores;
