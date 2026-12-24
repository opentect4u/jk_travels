const multer = require("multer");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const config = require("../config");
const { dir } = require("../utils/uploads");
const { AppError, badRequest } = require("../utils/errors");

const { upload: U } = config.branch;

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, dir),
  filename: (req, file, cb) => cb(null, `${randomBytes(16).toString("hex")}${path.extname(file.originalname).toLowerCase()}`), // never the client's name
});

const parser = multer({
  storage,
  limits: { fileSize: U.maxFileBytes, files: 3, fields: 30, fieldSize: 4 * 1024 },
  fileFilter: (req, file, cb) => (U.types[path.extname(file.originalname).toLowerCase()] ? cb(null, true) : cb(new AppError(400, "FILE_TYPE", `${file.fieldname === "gstAttach" ? "GST" : file.fieldname === "msmeAttach" ? "MSME" : "PAN"} attachment must be a PDF, JPG, PNG or WEBP file.`, { fields: { [file.fieldname]: "Only PDF, JPG, PNG or WEBP files are allowed." } }))),
}).fields([{ name: "gstAttach", maxCount: 1 }, { name: "panAttach", maxCount: 1 }, { name: "msmeAttach", maxCount: 1 }]);

/** multipart/form-data parser for the branch form: text fields -> req.body, files -> req.files.{gstAttach,panAttach}[0]. */
module.exports = (req, res, next) =>
  parser(req, res, (err) => {
    if (!err) return next();
    if (err instanceof AppError) return next(err);
    if (err.code === "LIMIT_FILE_SIZE") {
      const mb = Math.round(U.maxFileBytes / 1024 / 1024);
      return next(new AppError(400, "FILE_TOO_LARGE", `Attachments can be at most ${mb} MB.`, { fields: { [err.field]: `File is larger than ${mb} MB.` } }));
    }
    return next(badRequest("BAD_UPLOAD", "The upload could not be read. Please try again."));
  });
