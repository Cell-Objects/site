// When each page last changed, for the "Page updated" line at the top of every page:
//   - pages drawn from GitHub data (home, tracker, forks, every issue page): when that data was read;
//   - other pages: their source file's last commit, or now when the file has changes not yet committed.
const { execFileSync } = require("node:child_process");

const builtAt = new Date().toISOString();
const dataRoutes = new Set(["home", "issues-tracker", "librecelld"]);

function lastCommit(file) {
  try {
    if (execFileSync("git", ["status", "--porcelain", "--", file], { encoding: "utf8" }).trim()) return null;
    return execFileSync("git", ["log", "-1", "--format=%cI", "--", file], { encoding: "utf8" }).trim() || null;
  } catch {
    return null;
  }
}

module.exports = {
  eleventyComputed: {
    updatedAt: (data) => {
      const input = data.page?.inputPath ?? "";
      if (input.includes("/issues/") || dataRoutes.has(data.route)) return data.meta?.generated ?? builtAt;
      return lastCommit(input) ?? builtAt;
    },
  },
};
