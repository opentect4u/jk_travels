const config = require("../config");
const { createMultipartUpload } = require("./multipartUpload");

/** multipart/form-data parser of a purchase invoice: the optional supplier invoice file -> req.files.attachment[0] (random name). */
const { middleware, stores } = createMultipartUpload(config.purchaseInvoices.attachmentUpload);

module.exports = middleware;
module.exports.stores = stores;
