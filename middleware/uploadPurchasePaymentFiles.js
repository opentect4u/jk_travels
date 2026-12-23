const config = require("../config");
const { createMultipartUpload } = require("./multipartUpload");

/** multipart/form-data parser of a purchase payment: the optional transaction attachment -> req.files.attachment[0] (random name). */
const { middleware, stores } = createMultipartUpload(config.purchasePayments.attachmentUpload);

module.exports = middleware;
module.exports.stores = stores;
