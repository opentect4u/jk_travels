const multer = require("multer");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const { createStore } = require("../utils/uploads");
const { AppError, badRequest } = require("../utils/errors");

const fieldError = (field, message, code = "FILE_TYPE") => new AppError(400, code, message, { fields: { [field]: message } });
const mb = (bytes) => `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`;

/**
 * Builds the multipart/form-data parser of a screen that has file fields.
 * `upload` = { dir, groups: { name: [".ext"...] }, kinds: { fieldName: { folder, group, maxBytes, label } } }  (see config.employee.upload)
 * Returns { middleware, stores }: the middleware puts text fields in req.body and files in req.files.<kind>[0] (stored under random names);
 * stores[kind] has fullPath / removeFiles / hasValidSignature / contentTypeOf for that kind's folder.
 */
function createMultipartUpload(upload) {
  const kinds = Object.entries(upload.kinds);
  const stores = Object.fromEntries(kinds.map(([kind, k]) => [kind, createStore(path.join(upload.dir, k.folder))]));

  const parser = multer({
    storage: multer.diskStorage({
      destination: (req, file, cb) => cb(null, stores[file.fieldname].dir),
      filename: (req, file, cb) => cb(null, `${randomBytes(16).toString("hex")}${path.extname(file.originalname).toLowerCase()}`), // never the client's name
    }),
    // the largest allowed file; each kind's own limit is checked right after (multer has no per-field size limit)
    limits: { fileSize: Math.max(...kinds.map(([, k]) => k.maxBytes)), files: kinds.length, fields: 40, fieldSize: 8 * 1024 },
    fileFilter: (req, file, cb) => {
      const k = upload.kinds[file.fieldname];
      if (!k) return cb(fieldError(file.fieldname, "Unexpected file."));
      const allowed = upload.groups[k.group];
      return allowed.includes(path.extname(file.originalname).toLowerCase())
        ? cb(null, true)
        : cb(fieldError(file.fieldname, `${k.label}: only ${allowed.map((e) => e.slice(1).toUpperCase()).join(", ")} files are allowed.`));
    },
  }).fields(kinds.map(([kind]) => ({ name: kind, maxCount: 1 })));

  const middleware = (req, res, next) =>
    parser(req, res, async (err) => {
      if (err) {
        if (err instanceof AppError) return next(err);
        if (err.code === "LIMIT_FILE_SIZE") return next(fieldError(err.field, `File is too large (the limit is ${mb(upload.kinds[err.field]?.maxBytes ?? 0)}).`, "FILE_TOO_LARGE"));
        return next(badRequest("BAD_UPLOAD", "The upload could not be read. Please try again."));
      }
      for (const [kind, k] of kinds) {
        const f = req.files?.[kind]?.[0];
        if (f && f.size > k.maxBytes) {
          await Promise.all(kinds.map(([kk]) => stores[kk].removeFiles(req.files?.[kk]?.[0]?.filename)));
          return next(fieldError(kind, `${k.label} is too large (the limit is ${mb(k.maxBytes)}).`, "FILE_TOO_LARGE"));
        }
      }
      return next();
    });

  return { middleware, stores };
}

module.exports = { createMultipartUpload };
