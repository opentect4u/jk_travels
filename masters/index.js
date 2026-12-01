const definitions = require("./definitions");

/** slug -> definition (the URL part /api/masters/<slug>). Add a master by adding its definition and listing it here. */
module.exports = Object.fromEntries(Object.values(definitions).map((d) => [d.slug, d]));
