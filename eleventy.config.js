// Eleventy builds cellobjects.com from src/ into public/, which wrangler serves as static assets.
//
//   npm run build     public/ from src/
//   npm run data      refresh src/data/*.json and src/issues/**.md from GitHub (scripts/fetch-data.sh)
//
// The issue pages hold text written by strangers on GitHub, so:
//   - Markdown renders with raw HTML off (markdown-it's html: false); its link check keeps javascript: out;
//   - Markdown is not run through a template engine (markdownTemplateEngine: false), so "{{" in an issue
//     stays text;
//   - Nunjucks escapes every value unless a template says | safe (autoescape).
const markdownIt = require("markdown-it");

const dayFormat = new Intl.DateTimeFormat("en", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

module.exports = function (eleventyConfig) {
  eleventyConfig.setNunjucksEnvironmentOptions({ autoescape: true, throwOnUndefined: false });
  eleventyConfig.setLibrary("md", markdownIt({ html: false, linkify: true, typographer: false }));

  eleventyConfig.addPassthroughCopy({ "src/assets": "assets", "src/data": "data" });
  eleventyConfig.addWatchTarget("src/assets/");

  eleventyConfig.addFilter("num", (value) => (typeof value === "number" ? value.toLocaleString("en") : value ?? "…"));
  eleventyConfig.addFilter("day", (isoText) => {
    const date = isoText ? new Date(isoText) : null;
    return date && !Number.isNaN(date.getTime()) ? dayFormat.format(date) : "";
  });
  eleventyConfig.addFilter("pad2", (number) => String(number).padStart(2, "0"));
  eleventyConfig.addFilter("forkName", (fullName) => String(fullName ?? "").split("/").pop());

  return {
    dir: { input: "src", output: "public", includes: "_includes", data: "_data" },
    templateFormats: ["njk", "md"],
    markdownTemplateEngine: false,
    htmlTemplateEngine: "njk",
  };
};
