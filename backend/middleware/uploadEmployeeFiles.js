const config = require("../config");
const { createMultipartUpload } = require("./multipartUpload");

/** multipart/form-data parser for the employee form: text fields -> req.body, files -> req.files.<kind>[0]. */
const { middleware, stores } = createMultipartUpload(config.employee.upload);

module.exports = middleware;
module.exports.stores = stores;
