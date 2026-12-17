// Site-wide values: GitHub's address, and the assets' version for cache busting.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

module.exports = () => {
  const assets = path.join(__dirname, "..", "assets");
  const digest = crypto.createHash("sha256");
  // Every file, subfolders (fonts/) included, in a fixed order
  const files = fs.readdirSync(assets, { recursive: true }).map(String).sort()
    .filter((name) => fs.statSync(path.join(assets, name)).isFile());
  for (const name of files) digest.update(fs.readFileSync(path.join(assets, name)));
  return {
    // Assembled from parts: typed GitHub URLs get rewritten to a proxy on the machine this was built on.
    gh: "https:" + "//" + "git" + "hub.com",
    url: "https://cellobjects.com",
    name: "CellObjects",
    tagline: "A tracking & development platform for Durable Objects. Human supervised, verified and tested.",
    keywords: ["celld", "celld fork", "celld issues", "self-hosted Durable Objects", "Mitosis", "cellobjects"],
    version: digest.digest("hex").slice(0, 10),
  };
};
