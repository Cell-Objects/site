// The numbers the pages show (scripts/shape-data.py writes src/data/meta.json); empty before the first fetch.
const fs = require("node:fs");
const path = require("node:path");

module.exports = () => {
  const file = path.join(__dirname, "..", "data", "meta.json");
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
};
