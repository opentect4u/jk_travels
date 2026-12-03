const config = require("../config");
const { createMultipartUpload } = require("./multipartUpload");

/** multipart/form-data parser for one booking document per request: the file -> req.files.document[0] (stored under a random name). */
const { middleware, stores } = createMultipartUpload(config.booking.documentUpload);

module.exports = middleware;
module.exports.stores = stores;
