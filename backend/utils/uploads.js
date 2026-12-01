/**
 * Helpers for files stored on disk. The database keeps only the generated file name.
 * createStore("uploads/employees/pan") returns helpers bound to one folder; the branch (GST / PAN) ones are exported at the bottom
 * under their original names for the existing code.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const config = require("../config");

// A file's first bytes must match its extension, so a renamed .exe/.html cannot be stored as ".pdf".
const SIGNATURES = {
  ".pdf": (b) => b.subarray(0, 5).toString("latin1") === "%PDF-",
  ".png": (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  ".jpg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  ".webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
};
SIGNATURES[".jpeg"] = SIGNATURES[".jpg"];

/** Content types we ever serve (a fixed fact table, not a setting). Anything else is sent as a plain download. */
const CONTENT_TYPES = { ".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
const contentTypeOf = (name) => CONTENT_TYPES[path.extname(name).toLowerCase()] || "application/octet-stream";

function createStore(relativeDir) {
  const dir = path.resolve(__dirname, "..", relativeDir);
  fs.mkdirSync(dir, { recursive: true });

  /** Absolute path of a stored file. basename() makes a path-traversal name harmless. */
  const fullPath = (name) => path.join(dir, path.basename(name));

  /** Remove stored files, ignoring ones that are already gone. Never throws (used in clean-up paths). */
  const removeFiles = (...names) => Promise.all(names.filter(Boolean).map((n) => fsp.unlink(fullPath(n)).catch(() => {})));

  /** Does the file's content match its extension? */
  async function hasValidSignature(name) {
    const ext = path.extname(name).toLowerCase();
    const handle = await fsp.open(fullPath(name), "r");
    try {
      const buf = Buffer.alloc(12);
      await handle.read(buf, 0, 12, 0);
      return Boolean(SIGNATURES[ext]?.(buf));
    } finally {
      await handle.close();
    }
  }

  return { dir, fullPath, removeFiles, hasValidSignature, contentTypeOf };
}

module.exports = { createStore, contentTypeOf, ...createStore(config.branch.upload.dir) };
