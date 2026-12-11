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
const markdownItContainer = require("markdown-it-container");

const dayFormat = new Intl.DateTimeFormat("en", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

// An avatar without asking GitHub for a picture: the login's first letter on a colour taken from the login.
function avatarHue(login) {
  let hash = 0;
  for (const character of String(login ?? "")) hash = (hash * 31 + character.codePointAt(0)) % 360;
  return hash;
}
function avatarInitial(login) {
  return (String(login ?? "?").match(/[A-Za-z0-9]/) ?? ["?"])[0].toUpperCase();
}
function formatDay(isoText) {
  const date = isoText ? new Date(isoText) : null;
  return date && !Number.isNaN(date.getTime()) ? dayFormat.format(date) : "";
}

// A post on an issue page, as GitHub draws it: avatar on the timeline, a box with a header bar and the
// body. scripts/shape-data.py writes each post as a block whose opening line carries its details,
// URL-encoded:  :::::::::::: comment login=…&date=…&kind=opened|commented&url=…[&author=1][&fork=…]
function renderComment(markdown) {
  const escape = markdown.utils.escapeHtml;
  return (tokens, index) => {
    const token = tokens[index];
    if (token.nesting !== 1) return "</div></div></article>\n";
    const details = new URLSearchParams(token.info.trim().replace(/^comment\s*/, ""));
    const login = details.get("login") || "ghost";
    const url = details.get("url") || "";
    const safeUrl = /^https:\/\//.test(url) ? url : "";
    const kind = details.get("kind") === "opened" ? "opened this issue" : "commented";
    const isAuthor = details.get("author") === "1";
    const fork = details.get("fork");
    const badges = [isAuthor ? '<span class="gh-badge">Author</span>' : "", fork ? `<span class="gh-badge">Maintains ${escape(fork.split("/").pop())}</span>` : ""].join("");
    const date = details.get("date") || "";
    return `<article class="gh-comment${isAuthor ? " gh-by-author" : ""}">`
      + `<span class="gh-avatar" style="--hue: ${avatarHue(login)}" aria-hidden="true">${escape(avatarInitial(login))}</span>`
      + `<div class="gh-box"><header class="gh-head"><strong>${escape(login)}</strong> <span>${kind} on <time datetime="${escape(date)}">${escape(formatDay(date))}</time></span>`
      + (badges ? ` <span class="gh-badges">${badges}</span>` : "")
      + (safeUrl ? `<a class="gh-link" href="${escape(safeUrl)}">GitHub <span aria-hidden="true">\u2197</span></a>` : "")
      + `</header><div class="gh-body">\n`;
  };
}

module.exports = function (eleventyConfig) {
  eleventyConfig.setNunjucksEnvironmentOptions({ autoescape: true, throwOnUndefined: false });
  const markdown = markdownIt({ html: false, linkify: true, typographer: false });
  markdown.use(markdownItContainer, "comment", {
    marker: ":",
    validate: (params) => /^comment(\s|$)/.test(params.trim()),
    render: renderComment(markdown),
  });
  eleventyConfig.setLibrary("md", markdown);

  eleventyConfig.addPassthroughCopy({ "src/assets": "assets", "src/data": "data" });
  // Matrix discovery for the community chat (chat.cellobjects.com), and its headers.
  eleventyConfig.addPassthroughCopy({ "src/well-known": ".well-known", "src/static/_headers": "_headers" });
  eleventyConfig.addWatchTarget("src/assets/");

  eleventyConfig.addFilter("num", (value) => (typeof value === "number" ? value.toLocaleString("en") : value ?? "…"));
  eleventyConfig.addFilter("day", formatDay);
  eleventyConfig.addFilter("stamp", (isoText) => {
    const date = isoText ? new Date(isoText) : null;
    if (!date || Number.isNaN(date.getTime())) return "";
    const time = date.toISOString().slice(11, 16);
    return `${dayFormat.format(date)}, ${time} UTC`;
  });
  eleventyConfig.addFilter("avatarHue", avatarHue);
  eleventyConfig.addFilter("avatarInitial", avatarInitial);
  eleventyConfig.addFilter("pad2", (number) => String(number).padStart(2, "0"));
  eleventyConfig.addFilter("forkName", (fullName) => String(fullName ?? "").split("/").pop());

  return {
    dir: { input: "src", output: "public", includes: "_includes", data: "_data" },
    templateFormats: ["njk", "md"],
    markdownTemplateEngine: false,
    htmlTemplateEngine: "njk",
  };
};
