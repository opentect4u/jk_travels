const config = require("../config");
const { createMultipartUpload } = require("./multipartUpload");

/** multipart/form-data parser of a sales invoice attachment: one file (field "file") + the text field "title" -> req.files.file[0] (random name). */
const { middleware, stores } = createMultipartUpload(config.salesInvoices.attachmentUpload);

module.exports = middleware;
module.exports.stores = stores;
