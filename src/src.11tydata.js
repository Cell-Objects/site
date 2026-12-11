// Values every page computes from its own data:
//   updatedAt  when the page last changed, for the "Page updated" line;
//   schema     its schema.org description (JSON-LD) for search engines.
const { execFileSync } = require("node:child_process");

const builtAt = new Date().toISOString();
const dataRoutes = new Set(["home", "issues-tracker", "librecelld"]);
const GITHUB = "https:" + "//" + "git" + "hub.com";   // assembled: typed GitHub URLs get rewritten on the build machine
const SITE = "https://cellobjects.com";

function lastCommit(file) {
  try {
    if (execFileSync("git", ["status", "--porcelain", "--", file], { encoding: "utf8" }).trim()) return null;
    return execFileSync("git", ["log", "-1", "--format=%cI", "--", file], { encoding: "utf8" }).trim() || null;
  } catch {
    return null;
  }
}

function updatedAt(data) {
  const input = data.page?.inputPath ?? "";
  if (input.includes("/issues/") || dataRoutes.has(data.route)) return data.meta?.generated ?? builtAt;
  return lastCommit(input) ?? builtAt;
}

// JSON for a <script> element: "<" and the two Unicode line separators escaped, so text from GitHub cannot
// end the element or break the script. (The separators are built from their code points on purpose.)
const LINE_SEPARATOR = String.fromCharCode(0x2028);
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029);
function scriptJson(value) {
  return JSON.stringify(value)
    .split("<").join("\\u" + "003c")
    .split(LINE_SEPARATOR).join("\\u" + "2028")
    .split(PARAGRAPH_SEPARATOR).join("\\u" + "2029");
}

function isIssuePage(data) {
  return Boolean(data.page?.inputPath?.includes("/issues/"));
}

// The <title>: issue pages name their repository and number, celld's own as "celld #n".
function documentTitle(data) {
  if (!isIssuePage(data)) return data.title;
  const where = data.repo === "denoland/celld" ? `celld #${data.number}` : `${data.repo} #${data.number}`;
  return `${data.title} \u00b7 ${where} \u00b7 CellObjects`;
}

// Keywords: a page's own list, or for an issue page its repository, number, notes and labels.
function keywordList(data) {
  if (!isIssuePage(data)) return data.keywords ?? data.site?.keywords ?? [];
  const words = data.repo === "denoland/celld"
    ? ["celld", `celld issue ${data.number}`, "celld bug", "celld issues"]
    : [data.repo, `${data.repo} issue ${data.number}`, "celld fork", "celld issues"];
  if ((data.notes ?? []).length) words.push("celld fix", ...data.notes.map((note) => `${note.fork.split("/").pop()} fix`));
  return [...new Set([...words, ...(data.labels ?? []), "self-hosted Durable Objects"])];
}

function person(login) {
  return { "@type": "Person", name: login, url: `${GITHUB}/${encodeURIComponent(login)}` };
}

function schema(data) {
  const url = SITE + (data.page?.url ?? "/");
  const organization = {
    "@type": "Organization", "@id": `${SITE}/#organization`, name: "CellObjects", url: `${SITE}/`,
    logo: { "@type": "ImageObject", url: `${SITE}/assets/logo.png`, width: 512, height: 512 },
    sameAs: [`${GITHUB}/Cell-Objects`],
  };
  const website = {
    "@type": "WebSite", "@id": `${SITE}/#website`, name: "CellObjects", url: `${SITE}/`, inLanguage: "en",
    description: "A tracking & development platform for Durable Objects. Human supervised, verified and tested.",
    publisher: { "@id": `${SITE}/#organization` },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${SITE}/issues-tracker/?state=all&query={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
  const isIssue = Boolean(data.page?.inputPath?.includes("/issues/"));
  const collection = !isIssue && ["issues-tracker", "librecelld"].includes(data.route);
  const webpage = {
    "@type": collection ? "CollectionPage" : "WebPage", "@id": `${url}#webpage`, url, name: data.title,
    description: data.description, inLanguage: "en", isPartOf: { "@id": `${SITE}/#website` },
    dateModified: updatedAt(data), primaryImageOfPage: { "@type": "ImageObject", url: `${SITE}/assets/og.png` },
    keywords: keywordList(data).join(", "),
  };
  const graph = [organization, website, webpage];

  if (data.route === "mitosis") {
    graph.push({
      "@type": "SoftwareSourceCode", "@id": `${SITE}/mitosis/#software`, name: "Mitosis",
      alternateName: "cellobjects", description: data.description, url: `${SITE}/mitosis/`,
      codeRepository: `${GITHUB}/Cell-Objects/mitosis`, programmingLanguage: "Rust",
      license: "https://www.apache.org/licenses/LICENSE-2.0", isBasedOn: `${GITHUB}/denoland/celld`,
      publisher: { "@id": `${SITE}/#organization` },
    });
  }

  if (isIssue) {
    graph.push({
      "@type": "DiscussionForumPosting", "@id": `${url}#posting`, mainEntityOfPage: { "@id": `${url}#webpage` },
      headline: data.title, text: data.excerpt || data.title, url, sameAs: data.url, isBasedOn: data.url,
      datePublished: data.created, ...(data.closed ? { dateModified: data.closed } : {}),
      author: person(data.author), commentCount: data.commentCount,
      interactionStatistic: { "@type": "InteractionCounter", interactionType: "https://schema.org/CommentAction", userInteractionCount: data.commentCount },
      comment: (data.posts ?? []).map((post) => ({ "@type": "Comment", author: person(post.login), datePublished: post.date, url: post.url })),
    });
    graph.push({
      "@type": "BreadcrumbList", "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "CellObjects", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "Issue tracker", item: `${SITE}/issues-tracker/` },
        { "@type": "ListItem", position: 3, name: `${data.repo} #${data.number}`, item: url },
      ],
    });
    webpage.breadcrumb = { "@id": `${url}#breadcrumb` };
  }
  return scriptJson({ "@context": "https://schema.org", "@graph": graph });
}

module.exports = {
  eleventyComputed: {
    updatedAt,
    documentTitle,
    keywordList,
    schema,
  },
};
