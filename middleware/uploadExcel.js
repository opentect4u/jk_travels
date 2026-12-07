const multer = require("multer");
const path = require("node:path");
const config = require("../config");
const { AppError, badRequest } = require("../utils/errors");

const U = config.groupBooking.upload;
const parser = multer({
  storage: multer.memoryStorage(), // read once and thrown away: nothing from the sheet is kept on disk
  limits: { fileSize: U.maxBytes, files: 1, fields: 5 },
  fileFilter: (req, file, cb) => (U.extensions.includes(path.extname(file.originalname).toLowerCase()) ? cb(null, true) : cb(new AppError(400, "FILE_TYPE", "Only .xlsx Excel files are allowed.", { fields: { file: "Only .xlsx Excel files are allowed." } }))),
}).single("file");

/** multipart/form-data with ONE Excel sheet in the field "file" -> req.file.buffer. */
module.exports = (req, res, next) =>
  parser(req, res, (err) => {
    if (!err) {
      // an .xlsx is a zip: it starts with "PK"
      if (req.file && req.file.buffer.subarray(0, 2).toString("latin1") !== "PK") return next(new AppError(400, "FILE_TYPE", "This is not a valid Excel (.xlsx) file.", { fields: { file: "This is not a valid Excel (.xlsx) file." } }));
      return next();
    }
    if (err instanceof AppError) return next(err);
    if (err.code === "LIMIT_FILE_SIZE") return next(new AppError(400, "FILE_TOO_LARGE", `The file is too large (the limit is ${Math.round(U.maxBytes / 1024 / 1024)} MB).`, { fields: { file: "The file is too large." } }));
    return next(badRequest("BAD_UPLOAD", "The upload could not be read. Please try again."));
  });
