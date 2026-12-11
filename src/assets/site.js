// CellObjects site: the page shell (after tryzigzag.chat's js/shell.js and js/grid.js), the live
// numbers, the issue tracker and the fork list. Everything from /data/*.json is GitHub data written by
// strangers: it goes into the page as text (textContent), and only https links are followed.

class Format {
  static #date = new Intl.DateTimeFormat("en", { year: "numeric", month: "short", day: "numeric" });
  static #number = new Intl.NumberFormat("en");

  static date(isoText) {
    if (!isoText) return "";
    const date = new Date(isoText);
    return Number.isNaN(date.getTime()) ? "" : Format.#date.format(date);
  }

  static number(value) {
    return typeof value === "number" ? Format.#number.format(value) : String(value ?? "");
  }

  static safeUrl(text) {
    try {
      const url = new URL(text, location.origin);
      return url.protocol === "https:" || url.origin === location.origin ? url.href : null;
    } catch {
      return null;
    }
  }

  static normalize(text) {
    return String(text ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  }
}

class Dom {
  // Builds an element with text, attributes and children; never parses HTML.
  static make(tag, { className, text, attributes = {}, children = [] } = {}) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    for (const [name, value] of Object.entries(attributes)) {
      if (value !== null && value !== undefined && value !== false) element.setAttribute(name, value === true ? "" : value);
    }
    element.append(...children.filter(Boolean));
    return element;
  }

  static link(text, href, className) {
    const url = Format.safeUrl(href);
    if (!url) return Dom.make("span", { className, text });
    return Dom.make("a", { className, text, attributes: { href: url } });
  }
}

class DataSource {
  static #cache = new Map();

  static load(name) {
    if (!DataSource.#cache.has(name)) {
      const request = fetch(`/data/${name}.json`, { headers: { Accept: "application/json" } }).then((response) => {
        if (!response.ok) throw new Error(`${name}.json: HTTP ${response.status}`);
        return response.json();
      });
      DataSource.#cache.set(name, request);
    }
    return DataSource.#cache.get(name);
  }
}

class ThemeSwitch {
  // Dark by default, whatever the browser prefers; light only when the reader picks it, kept in localStorage.
  constructor(root = document.documentElement) {
    this.root = root;
    this.buttons = [...document.querySelectorAll("[data-theme-toggle]")];
    this.saved = ThemeSwitch.#read();
    this.apply(this.saved === "light" ? "light" : "dark");
    this.buttons.forEach((button) => button.addEventListener("click", () => this.toggle()));
  }

  toggle() {
    this.saved = this.root.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("theme", this.saved); } catch { /* private mode: the pick lasts for this page */ }
    this.apply(this.saved);
  }

  apply(theme) {
    this.root.dataset.theme = theme;
    const next = theme === "dark" ? "light" : "dark";
    this.buttons.forEach((button) => button.setAttribute("aria-label", `Switch to ${next} mode`));
  }

  static #read() {
    try { return localStorage.getItem("theme"); } catch { return null; }
  }
}

class ShellMenu {
  // Tablets and phones: the menu button slides the left column in over a dimmed page. A link, a tap on
  // the dimmed page, Escape or a wider screen closes it.
  constructor(header) {
    this.header = header;
    this.button = document.querySelector(".shell-menu");
    this.phone = window.matchMedia("(max-width: 1023px)");
    this.backdrop = Dom.make("div", { className: "shell-backdrop" });
    header.append(this.backdrop);
    this.button?.addEventListener("click", () => this.setOpen(!this.isOpen));
    this.backdrop.addEventListener("click", () => this.setOpen(false));
    header.querySelectorAll(".shell-nav nav a").forEach((link) => link.addEventListener("click", () => this.setOpen(false)));
    this.phone.addEventListener("change", () => this.setOpen(false));
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !this.isOpen) return;
      this.setOpen(false);
      this.button?.focus();
    });
  }

  get isOpen() { return this.header.classList.contains("is-menu-open"); }

  setOpen(open) {
    this.header.classList.toggle("is-menu-open", open);
    this.button?.setAttribute("aria-expanded", String(open));
    this.button?.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  }
}

class PageSearch {
  // The left column's search: each letter hides the links whose name (or data-keywords) does not match,
  // and the groups left empty. Enter opens the first link left; Escape clears. Ctrl+K (\u2318K) or / jumps here.
  constructor(nav, menu) {
    this.nav = nav;
    this.menu = menu;
    this.input = nav.querySelector(".shell-search input");
    this.empty = nav.querySelector(".shell-empty");
    this.links = [...nav.querySelectorAll("nav a")];
    this.groups = [...nav.querySelectorAll("nav .shell-list")];
    if (!this.input) return;
    const kbd = nav.querySelector(".shell-search kbd");
    if (kbd) kbd.textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? "\u2318K" : "Ctrl K";
    this.input.addEventListener("input", () => this.filter());
    this.input.addEventListener("keydown", (event) => this.#onKey(event));
    document.addEventListener("keydown", (event) => this.#onShortcut(event));
  }

  filter() {
    const words = Format.normalize(this.input.value).split(/\s+/).filter(Boolean);
    this.links.forEach((link) => {
      const text = Format.normalize(`${link.textContent} ${link.dataset.keywords ?? ""}`);
      link.parentElement.hidden = !words.every((word) => text.includes(word));
    });
    this.groups.forEach((group) => {
      const shown = [...group.children].some((item) => !item.hidden);
      group.hidden = !shown;
      const label = group.previousElementSibling;
      if (label?.classList.contains("shell-label")) label.hidden = !shown;
    });
    if (this.empty) this.empty.hidden = this.links.some((link) => !link.parentElement.hidden);
  }

  #onKey(event) {
    if (event.key === "Enter") {
      this.links.find((link) => !link.parentElement.hidden)?.click();
    } else if (event.key === "Escape") {
      event.stopPropagation();
      if (this.input.value) {
        this.input.value = "";
        this.filter();
      } else {
        this.input.blur();
        this.menu?.setOpen(false);
      }
    }
  }

  #onShortcut(event) {
    const typing = event.target.closest?.("input, textarea, select, [contenteditable='true']");
    const shortcut = (event.key === "k" && (event.metaKey || event.ctrlKey)) || (event.key === "/" && !typing);
    if (!shortcut) return;
    event.preventDefault();
    if (this.menu?.phone.matches) this.menu.setOpen(true);
    this.input.focus();
    this.input.select();
  }
}

class SectionSpy {
  // The right column: a link whose data-spy names a section on this page lights while that section
  // crosses the line 40% down the screen.
  constructor() {
    this.entries = [...document.querySelectorAll("a[data-spy]")]
      .map((link) => ({ link, target: document.getElementById(link.dataset.spy) }))
      .filter(({ target }) => target);
    if (!this.entries.length) return;
    let frame = 0;
    window.addEventListener("scroll", () => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; this.update(); });
    }, { passive: true });
    this.update();
  }

  update() {
    const line = window.innerHeight * 0.4;
    this.entries.forEach(({ link, target }) => {
      const box = target.getBoundingClientRect();
      if (box.top <= line && box.bottom > line) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }
}

class LayoutGrid {
  // The rulers of the layout grid the stylesheet draws: column numbers on top, and the number of every
  // 4th row down the left, renumbered when the page's height changes.
  constructor() {
    this.top = Dom.make("div", { className: "grid-ruler-top", attributes: { "aria-hidden": "true" } });
    const columns = Dom.make("div", { className: "grid-ruler-cols" });
    for (let number = 1; number <= 12; number++) columns.append(Dom.make("span", { text: String(number) }));
    this.top.append(columns);
    this.left = Dom.make("div", { className: "grid-ruler-left", attributes: { "aria-hidden": "true" } });
    document.body.append(this.top, this.left);
    this.numberRows();
    new ResizeObserver(() => this.numberRows()).observe(document.body);
  }

  numberRows() {
    if (!this.left.firstChild) this.left.append(Dom.make("span"));
    const blockHeight = this.left.firstChild.offsetHeight;
    if (!blockHeight) return;
    const blocks = Math.ceil(document.body.offsetHeight / blockHeight);
    while (this.left.children.length < blocks) this.left.append(Dom.make("span", { text: String(this.left.children.length * 4) }));
    while (this.left.children.length > blocks) this.left.lastChild.remove();
  }
}

class ChatFrame {
  // The community chat (chat.cellobjects.com in a frame) fills what is left of the first screen below
  // it, so its message box shows without scrolling: the stylesheet sizes it from --chat-top, where the
  // frame starts on the page, kept up as the window and the type scale change what sits above it.
  constructor(frame) {
    this.frame = frame;
    const fit = () => this.fit();
    window.addEventListener("resize", fit, { passive: true });
    new ResizeObserver(fit).observe(document.documentElement);
    this.fit();
  }

  fit() {
    const top = Math.round(this.frame.getBoundingClientRect().top + window.scrollY);
    if (this.frame.style.getPropertyValue("--chat-top") !== `${top}px`) this.frame.style.setProperty("--chat-top", `${top}px`);
  }
}

class LiveStats {
  // [data-stat] elements: the build wrote the numbers in; this refreshes them from meta.json.
  async refresh() {
    const elements = document.querySelectorAll("[data-stat]");
    if (!elements.length) return;
    const meta = await DataSource.load("meta");
    elements.forEach((element) => {
      const value = meta[element.dataset.stat];
      if (value === undefined) return;
      if (element.dataset.stat === "generated") {
        element.textContent = Format.date(value);
        element.setAttribute("datetime", value);
      } else {
        element.textContent = Format.number(value);
      }
    });
  }
}

class FilteredList {
  // A list read from /data, filtered by a form whose values live in the URL, shown a page at a time.
  static PAGE = 100;

  constructor(section, dataName) {
    this.section = section;
    this.dataName = dataName;
    this.form = section.querySelector("form");
    this.rows = section.querySelector("[data-rows]");
    this.count = section.querySelector("[data-count]");
    this.shown = FilteredList.PAGE;
    this.items = [];
    this.moreButton = Dom.make("button", { className: "btn more-rows", text: "Show more", attributes: { type: "button" } });
    this.moreButton.addEventListener("click", () => { this.shown += FilteredList.PAGE; this.render(); });
    this.rows.closest(".table-wrap, .fork-list")?.after(this.moreButton);
  }

  async start() {
    try {
      this.items = await DataSource.load(this.dataName);
    } catch (error) {
      this.count.textContent = `Could not load the list (${error.message}).`;
      return;
    }
    this.prepare();
    this.#readUrl();
    this.form.addEventListener("input", () => { this.shown = FilteredList.PAGE; this.#writeUrl(); this.render(); });
    this.render();
  }

  get values() {
    const values = {};
    for (const field of this.form.elements) {
      if (!field.name) continue;
      values[field.name] = field.type === "checkbox" ? field.checked : field.value;
    }
    return values;
  }

  render() {
    const matching = this.items.filter((item) => this.matches(item, this.values));
    this.rows.replaceChildren(...matching.slice(0, this.shown).map((item) => this.row(item)));
    this.count.textContent = this.describe(matching.length);
    this.moreButton.hidden = matching.length <= this.shown;
  }

  #readUrl() {
    const params = new URLSearchParams(location.search);
    for (const field of this.form.elements) {
      if (!field.name || !params.has(field.name)) continue;
      if (field.type === "checkbox") field.checked = params.get(field.name) === "1";
      else field.value = params.get(field.name);
    }
  }

  #writeUrl() {
    const params = new URLSearchParams();
    for (const field of this.form.elements) {
      if (!field.name) continue;
      if (field.type === "checkbox") params.set(field.name, field.checked ? "1" : "0");
      else if (field.value) params.set(field.name, field.value);
    }
    history.replaceState(null, "", `${location.pathname}?${params}${location.hash}`);
  }

  // Each list fills these in.
  prepare() {}
  matches() { return true; }
  row() { return Dom.make("li"); }
  describe(count) { return `${Format.number(count)} shown`; }
}

class IssueTracker extends FilteredList {
  constructor(section) { super(section, "issues"); }

  prepare() {
    const repoSelect = this.form.elements.repo;
    const repos = [...new Set(this.items.map((issue) => issue.repo))];
    repos.forEach((repo) => {
      const count = this.items.filter((issue) => issue.repo === repo).length;
      repoSelect.append(Dom.make("option", { text: `${repo} (${count})`, attributes: { value: repo } }));
    });
    this.items.forEach((issue) => {
      issue.searchText = Format.normalize(`${issue.number} #${issue.number} ${issue.title} ${issue.author ?? ""} ${issue.labels.join(" ")} ${issue.repo}`);
    });
  }

  matches(issue, { query, state, repo, noted }) {
    if (state !== "all" && issue.state !== state) return false;
    if (repo !== "all" && issue.repo !== repo) return false;
    if (noted && !issue.notes.length) return false;
    const words = Format.normalize(query).split(/\s+/).filter(Boolean);
    return words.every((word) => issue.searchText.includes(word));
  }

  row(issue) {
    const labels = issue.labels.length
      ? Dom.make("div", { className: "labels", children: issue.labels.map((label) => Dom.make("span", { className: "label", text: label })) })
      : null;
    const stateText = issue.state === "closed" && issue.stateReason === "not_planned" ? "not planned" : issue.state;
    const notes = issue.notes.map((note) => {
      const fork = note.fork.split("/")[1];
      const text = `${fork}${note.version ? ` ${note.version}` : ""}`;
      const link = Dom.link(text, note.url, `note${note.saysFixed ? " note-fixed" : ""}`);
      link.title = note.saysFixed ? `${note.fork} says this is fixed` : `A note from ${note.fork}`;
      return link;
    });
    return Dom.make("tr", {
      children: [
        Dom.make("td", { className: "num", text: `#${issue.number}` }),
        Dom.make("td", { className: "title", children: [Dom.link(issue.title, issue.page || issue.url), labels] }),
        Dom.make("td", { className: "repo", text: issue.repo }),
        Dom.make("td", { children: [Dom.make("span", { className: `state state-${issue.state}`, text: stateText })] }),
        Dom.make("td", { className: "date", text: Format.date(issue.created) }),
        Dom.make("td", { children: notes }),
      ],
    });
  }

  describe(count) {
    return `${Format.number(count)} of ${Format.number(this.items.length)} issues`;
  }
}

class ForkDirectory extends FilteredList {
  constructor(section) { super(section, "forks"); }

  prepare() {
    this.items.forEach((fork) => {
      fork.searchText = Format.normalize(`${fork.fullName} ${fork.description} ${fork.latest?.message ?? ""}`);
    });
  }

  matches(fork, { query, changed }) {
    if (changed && fork.kind !== "continuation" && !(fork.ownCommits > 0)) return false;
    const words = Format.normalize(query).split(/\s+/).filter(Boolean);
    return words.every((word) => fork.searchText.includes(word));
  }

  row(fork) {
    const commits = fork.ownCommits === null || fork.ownCommits === undefined
      ? "own commits unknown"
      : `${Format.number(fork.ownCommits)} own commit${fork.ownCommits === 1 ? "" : "s"}`;
    const meta = Dom.make("div", {
      className: "meta",
      children: [
        fork.kind === "continuation" ? Dom.make("span", { className: "badge", text: "CellObjects" }) : null,
        Dom.make("span", { text: commits }),
        Dom.make("span", { text: `\u2605 ${Format.number(fork.stars)}` }),
        fork.pushed ? Dom.make("span", { text: `pushed ${Format.date(fork.pushed)}` }) : null,
        fork.takesIssues ? Dom.make("span", { text: "takes issues" }) : null,
      ],
    });
    const latest = fork.latest?.message
      ? Dom.make("p", { className: "latest", children: [
          Dom.make("span", { text: `Latest own change, ${Format.date(fork.latest.date)}: ` }),
          Dom.make("code", { text: fork.latest.message }),
        ] })
      : null;
    return Dom.make("li", {
      className: `fork${fork.kind === "continuation" ? " fork-continuation" : ""}`,
      children: [
        Dom.make("h2", { children: [Dom.link(fork.fullName, fork.url)] }),
        meta,
        fork.description ? Dom.make("p", { className: "desc", text: fork.description }) : null,
        latest,
      ],
    });
  }

  describe(count) {
    return `${Format.number(count)} of ${Format.number(this.items.length)} forks`;
  }
}

class CellRenderer {
  // Fig. 1: a cell going through mitosis, ray-marched in a WebGL fragment shader: a green cell pinched at
  // the furrow, fibres and speckle on its skin, and in each half one chromosome, coral or teal glass with
  // its DNA's double helix glowing inside. Every 16 seconds it divides: the halves pull apart into two
  // cells and the chromosomes travel to their far sides; while still one cell, electrical arcs crackle
  // between the chromosomes. Seen from the side, rocking gently; drag to turn it. Without WebGL the panel stays black.
  static VERTEX = "attribute vec2 position; void main() { gl_Position = vec4(position, 0.0, 1.0); }";

  static FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uTurn;
uniform float uDark;
uniform float uSplit;   // 0: one cell pinched halfway; 1: two daughter cells, apart
uniform float uFade;    // the loop fades outward at its end and back in at its start

// Set at the start of main() from uSplit.
float SEP, RAD, BLEND, RING_R, RING_W, RING_WEIGHT;
vec3 LEFT_C, RIGHT_C;

mat3 turnY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 turnX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }

// The cell: two lobes, gently pinched at the furrow. The skin wobbles a little.
float membrane(vec3 p) {
  float left = length(p - vec3(-SEP, 0.0, 0.0)) - RAD;
  float right = length(p - vec3(SEP, 0.0, 0.0)) - RAD;
  float d = smin(left, right, BLEND);
  float ring = length(vec2(length(p.yz) - RING_R, p.x)) - RING_W;
  d = mix(d, smax(d, -ring, 0.2), RING_WEIGHT);
  return d + 0.008 * sin(6.0 * p.x + uTime * 0.5) * sin(5.0 * p.y + 1.3) * sin(4.0 * p.z + uTime * 0.35);
}

// One chromatid: a rod along dir through centre, narrower at the centromere in the middle.
float chromatid(vec3 p, vec3 centre, vec3 dir, float reach) {
  vec3 q = p - centre;
  float h = clamp(dot(q, dir), -reach, reach);
  float radius = 0.084 * (0.7 + 0.3 * smoothstep(0.02, 0.15, abs(h))) * (1.0 - 0.25 * smoothstep(reach * 0.7, reach, abs(h)));
  return length(q - dir * h) - radius;
}

// The DNA inside a chromatid: two strands winding around its axis. Distance to the nearer strand.
float helix(vec3 p, vec3 centre, vec3 dir, float reach) {
  vec3 q = p - centre;
  float h = dot(q, dir);
  if (abs(h) > reach) return 1.0;
  vec3 w = q - dir * h;
  vec3 e1 = normalize(cross(dir, vec3(0.0, 0.0, 1.0)));
  vec3 e2 = cross(dir, e1);
  float angle = h * 48.0;
  vec3 strand = 0.03 * (cos(angle) * e1 + sin(angle) * e2);
  return min(length(w - strand), length(w + strand));
}

// The two chromosomes, one in each reach, each two chromatids crossed in an X.
vec3 leftA() { return normalize(vec3(0.30, 1.0, 0.12)); }
vec3 leftB() { return normalize(vec3(-0.34, 1.0, -0.10)); }
vec3 rightA() { return normalize(vec3(0.26, 1.0, -0.16)); }
vec3 rightB() { return normalize(vec3(-0.36, 1.0, 0.14)); }

float leftChromosome(vec3 p) { return min(chromatid(p, LEFT_C, leftA(), 0.53), chromatid(p, LEFT_C, leftB(), 0.53)); }
float rightChromosome(vec3 p) { return min(chromatid(p, RIGHT_C, rightA(), 0.5), chromatid(p, RIGHT_C, rightB(), 0.5)); }

// Electrical impulses between the chromosomes: a jagged arc from one to the other, its shape redrawn
// on every flicker (tick). Distance from p to the arc.
float SPARK_TICK;
float bolt(vec3 p, float seed) {
  vec3 from = LEFT_C + vec3(0.12, 0.0, 0.0);
  vec3 to = RIGHT_C - vec3(0.12, 0.0, 0.0);
  vec3 along = to - from;
  float h = clamp(dot(p - from, along) / dot(along, along), 0.0, 1.0);
  float s1 = hash(vec3(SPARK_TICK, seed, 5.0)) * 6.283;
  float s2 = hash(vec3(SPARK_TICK, seed, 9.0)) * 6.283;
  vec3 jag = vec3(0.0,
    sin(h * 17.0 + s1) * 0.5 + sin(h * 41.0 + s2) * 0.25 + sin(h * 97.0 + s1 * 2.0) * 0.12,
    sin(h * 13.0 + s2) * 0.5 + sin(h * 37.0 + s1) * 0.25 + sin(h * 89.0 + s2 * 2.0) * 0.12) * 0.17 * sin(3.14159 * h);
  return length(p - (from + along * h + jag));
}

vec3 membraneNormal(vec3 p) {
  const vec2 e = vec2(0.0015, -0.0015);
  return normalize(e.xyy * membrane(p + e.xyy) + e.yyx * membrane(p + e.yyx) + e.yxy * membrane(p + e.yxy) + e.xxx * membrane(p + e.xxx));
}

float softNoise(vec3 p) {
  return 0.5 + 0.5 * sin(p.x * 1.7 + sin(p.y * 2.3)) * sin(p.y * 1.9 + sin(p.z * 2.9)) * sin(p.z * 2.1 + sin(p.x * 1.3));
}

void main() {
  // The division, as uSplit runs from 0 to 1: the lobes move apart and round up, the furrow closes, and
  // the chromosomes travel outward to the far side of each daughter cell.
  float e = uSplit;
  SEP = mix(0.55, 0.92, smoothstep(0.0, 1.0, e));
  RAD = mix(0.80, 0.74, e);
  BLEND = mix(0.30, 0.01, smoothstep(0.2, 0.9, e));
  RING_R = mix(1.02, 0.62, smoothstep(0.0, 0.7, e));
  RING_W = mix(0.30, 0.42, e);
  RING_WEIGHT = 1.0 - smoothstep(0.6, 0.85, e);
  float outward = mix(0.18, 0.3, smoothstep(0.0, 0.8, e));
  LEFT_C = vec3(-(SEP + outward), 0.02, 0.0);
  RIGHT_C = vec3(SEP + outward, -0.02, 0.0);
  // Sparks flicker in bursts while the cell is still one, and die away as it splits.
  SPARK_TICK = floor(uTime * 9.0);
  float sparking = (1.0 - smoothstep(0.45, 0.7, e)) * step(0.45, hash(vec3(SPARK_TICK, 1.0, 2.0))) * (0.6 + 0.4 * hash(vec3(SPARK_TICK, 3.0, 4.0)));
  vec3 spark = vec3(0.75, 0.9, 1.0);

  float lens = 1.95;
  vec2 uv = (gl_FragCoord.xy * 2.0 - uRes) / min(uRes.x, uRes.y);
  mat3 turn = turnX(uTurn.y) * turnY(uTurn.x);
  vec3 origin = turn * vec3(0.0, 0.0, 3.0);
  vec3 ray = turn * normalize(vec3(uv, -lens));
  float pixel = 2.0 / min(uRes.x, uRes.y) / lens;

  // Lit like a studio shot on black: mostly from behind, so the rim glows and the core stays deep green.
  vec3 core = vec3(0.03, 0.16, 0.03);
  vec3 body = vec3(0.24, 0.50, 0.12);
  vec3 rimWarm = vec3(1.00, 0.60, 0.26);     // the upper left edge
  vec3 rimCool = vec3(0.84, 0.94, 0.46);     // the rest of the edge
  vec3 coral = vec3(1.00, 0.46, 0.30) * 1.25;
  vec3 teal = vec3(0.20, 0.86, 0.92) * 1.15;
  vec3 dna = vec3(1.0, 0.98, 0.92);
  vec3 warmSide = normalize(vec3(-0.75, 0.6, 0.1));

  float t = 0.0, closest = 1e3;
  bool hit = false;
  for (int i = 0; i < 80; i++) {
    float d = membrane(origin + ray * t);
    closest = min(closest, d / (pixel * max(t, 0.5)));
    if (d < 0.0008) { hit = true; break; }
    t += d * 0.9;
    if (t > 6.0) break;
  }
  if (!hit) {
    float edge = (1.0 - smoothstep(0.0, 1.8, closest)) * 0.65;
    gl_FragColor = vec4(rimCool * edge, edge) * uFade;
    return;
  }
  vec3 front = origin + ray * t;
  vec3 normal = membraneNormal(front);

  float back = t + 0.02;
  for (int i = 0; i < 48; i++) {
    float d = -membrane(origin + ray * back);
    if (d < 0.0008) break;
    back += max(d * 0.9, 0.004);
    if (back > t + 3.0) break;
  }

  // Through the cell: dark green cytoplasm with fine grain, and the chromosomes as coloured glass, their
  // edges glowing and their DNA a bright thread inside.
  vec3 color = vec3(0.0);
  float through = 1.0;
  float depth = t + 0.004;
  float stride = (back - t) / 48.0;
  for (int i = 0; i < 110; i++) {
    if (depth >= back || through < 0.02) break;
    vec3 p = origin + ray * depth;
    float dl = leftChromosome(p);
    float dr = rightChromosome(p);
    float dc = min(dl, dr);
    float advance;
    if (dc < 0.0) {
      bool isLeft = dl < dr;
      vec3 tint = isLeft ? coral : teal;
      float strands = isLeft
        ? min(helix(p, LEFT_C, leftA(), 0.53), helix(p, LEFT_C, leftB(), 0.53))
        : min(helix(p, RIGHT_C, rightA(), 0.5), helix(p, RIGHT_C, rightB(), 0.5));
      advance = 0.005;
      float grain = 0.6 + 0.4 * hash(floor(p * 300.0));
      float edge = exp(dc * 70.0);   // 1 at the chromatid's skin, fading inward
      float a = 1.0 - exp(-9.0 * advance);
      color += through * a * tint * grain * (0.85 + 2.4 * edge) * (1.0 + 0.7 * sparking);
      through *= 1.0 - a * 0.9;
      color += through * dna * exp(-strands * 260.0) * 1.0;
    } else {
      advance = min(stride, max(dc * 0.9, 0.005));
      if (sparking > 0.0) {
        float db = min(bolt(p, 1.0), bolt(p, 2.0) + 0.006);
        color += through * spark * sparking * (exp(-db * 110.0) * 1.1 + exp(-db * 20.0) * 0.12) * min(advance, 0.03) * 14.0;
        advance = min(advance, max(db * 0.7, 0.004));
      }
      float grain = hash(floor(p * 190.0));
      float a = 1.0 - exp(-(1.3 + 0.8 * grain) * advance);
      color += through * a * mix(core, body, 0.2 + 0.35 * grain);
      through *= 1.0 - a;
    }
    depth += advance;
  }

  // The skin: a strong two-tone rim, fine grain and sparkle everywhere (most in the rim), and fibres
  // running lengthwise into the furrow.
  float facing = max(dot(normal, -ray), 0.0);
  float fresnel = pow(1.0 - facing, 1.6);
  float warmth = smoothstep(-0.2, 0.7, dot(normal, warmSide));
  vec3 rim = mix(rimCool, rimWarm, warmth * 0.85);
  float grain = hash(floor(front * 320.0));
  float sparkle = pow(hash(floor(front * 520.0) + 7.0), 10.0);
  float mottle = softNoise(front * 6.0);
  float around = atan(front.z, front.y);
  float streaks = (0.5 + 0.5 * sin(around * 90.0 + 3.0 * sin(front.x * 4.0 + around * 2.0))) * (1.0 - smoothstep(0.06, 0.42, abs(front.x)));
  vec3 key = normalize(vec3(-0.5, 0.65, 0.6));
  float lit = 0.38 + 0.85 * max(dot(normal, key), 0.0);
  vec3 surface = mix(core, body, 0.25 + 0.75 * fresnel) * lit * (0.72 + 0.2 * mottle + 0.22 * grain)
               + rim * fresnel * 1.0
               + rim * sparkle * (0.18 + 0.75 * fresnel)
               + body * streaks * 0.2;
  float film = 0.16 + 0.64 * fresnel;
  vec3 result = surface * film + (1.0 - film) * color + spark * sparking * 0.035;
  float alpha = film + (1.0 - film) * (1.0 - through);
  gl_FragColor = vec4(result, clamp(alpha, 0.0, 1.0)) * uFade;
}`;

  static start(canvas) {
    try {
      return new CellRenderer(canvas);
    } catch (error) {
      console.info("Fig. 1 stays a drawing:", error.message);
      return null;
    }
  }

  constructor(canvas) {
    this.canvas = canvas;
    this.figure = canvas.closest(".specimen");
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
    if (!gl) throw new Error("no WebGL");
    this.gl = gl;
    this.program = this.#link();
    this.uniforms = Object.fromEntries(["uRes", "uTime", "uTurn", "uDark", "uSplit", "uFade"].map((name) => [name, gl.getUniformLocation(this.program, name)]));
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(this.program, "position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    this.still = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.turn = { x: 0.03, y: 0 };   // side on, as in a textbook drawing; x sways about the vertical, y rocks about the division axis
    this.drag = { x: 0, y: 0 };
    this.dragTarget = { x: 0, y: 0 };
    this.visible = true;
    this.started = performance.now();
    this.lastFrame = 0;
    this.readColors();
    this.resize();

    new ResizeObserver(() => { this.resize(); this.requestDraw(); }).observe(canvas);
    new MutationObserver(() => { this.readColors(); this.requestDraw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting; if (this.visible) this.loop(); }).observe(canvas);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) this.loop(); });
    this.#listenForDrag();
    this.loop();
  }

  #link() {
    const gl = this.gl;
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || "shader did not compile");
      return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, CellRenderer.VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, CellRenderer.FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "program did not link");
    gl.useProgram(program);
    return program;
  }

  // The cell keeps natural tones; the page's theme only sets the exposure.
  readColors() {
    this.dark = document.documentElement.dataset.theme === "dark" ? 1 : 0;
  }

  resize() {
    // Fewer pixels than the screen has: the shader is heavy, and the figure is soft anyway.
    const scale = Math.min(window.devicePixelRatio || 1, 1.5) * 0.75;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * scale));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * scale));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.gl.viewport(0, 0, width, height);
    }
  }

  #listenForDrag() {
    let from = null;
    this.canvas.addEventListener("pointerdown", (event) => {
      from = { x: event.clientX, y: event.clientY, turnX: this.dragTarget.x, turnY: this.dragTarget.y };
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener("pointermove", (event) => {
      if (!from) return;
      this.dragTarget.x = Math.max(-0.9, Math.min(0.9, from.turnX + (event.clientX - from.x) * 0.006));
      this.dragTarget.y = from.turnY + (event.clientY - from.y) * 0.01;
      this.requestDraw();
    });
    const end = () => { from = null; };
    this.canvas.addEventListener("pointerup", end);
    this.canvas.addEventListener("pointercancel", end);
  }

  requestDraw() {
    if (this.still.matches) requestAnimationFrame(() => this.draw(0));
  }

  loop() {
    if (this.running || this.still.matches) { this.requestDraw(); return; }
    this.running = true;
    const frame = (now) => {
      if (!this.visible || document.hidden) { this.running = false; return; }
      if (now - this.lastFrame >= 1000 / 30) {   // 30 frames a second is plenty
        this.lastFrame = now;
        this.draw((now - this.started) / 1000);
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  draw(seconds) {
    const gl = this.gl;
    const u = this.uniforms;
    this.drag.x += (this.dragTarget.x - this.drag.x) * 0.15;
    this.drag.y += (this.dragTarget.y - this.drag.y) * 0.15;
    gl.uniform2f(u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(u.uTime, seconds);
    gl.uniform2f(u.uTurn, this.turn.x + Math.sin(seconds * 0.19) * 0.09 + this.drag.x, this.turn.y + Math.sin(seconds * 0.27) * 0.5 + this.drag.y);
    gl.uniform1f(u.uDark, this.dark);
    // One division every 16 seconds: a moment as one cell, the split over about 11 seconds, a hold on
    // the two daughter cells, then a fade and the loop again. Reduced motion: one frame, partway.
    const cycle = 16;
    const smooth = (from, to, x) => { const k = Math.min(1, Math.max(0, (x - from) / (to - from))); return k * k * (3 - 2 * k); };
    const phase = this.still.matches ? 0.3 : (seconds % cycle) / cycle;
    gl.uniform1f(u.uSplit, smooth(0.05, 0.75, phase));
    gl.uniform1f(u.uFade, this.still.matches ? 1 : smooth(0, 0.05, phase) * (1 - smooth(0.9, 1, phase)));
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

class ForkSubmission {
  // The forks page's form: it opens a GitHub issue on the organization, filled in, for a person to review.
  // Nothing is sent from this site; without JavaScript the form still opens the issue, with less filled in.
  constructor(form) {
    this.form = form;
    form.addEventListener("submit", (event) => this.submit(event));
  }

  submit(event) {
    event.preventDefault();
    if (!this.form.reportValidity()) return;
    const fields = this.form.elements;
    const repository = fields.title.value.trim().replace(/^https?:\/\/[^/]+\//, "").replace(/\/+$/, "");
    const target = new URL(this.form.action);
    const body = [
      `**Repository:** ${target.origin}/${repository}`,
      "",
      "**What it changes:**",
      fields.body.value.trim(),
      "",
      `**celld issues it fixes:** ${fields.fixes.value.trim() || "none listed"}`,
      "",
      "_Sent from the forks page of cellobjects.com._",
    ].join("\n");
    target.searchParams.set("title", `Fork: ${repository}`);
    target.searchParams.set("body", body);
    target.searchParams.set("labels", "fork-submission");
    window.open(target.href, "_blank", "noopener");
  }
}

class Site {
  static start() {
    new ThemeSwitch();
    const header = document.querySelector(".shell-header");
    const menu = header ? new ShellMenu(header) : null;
    const nav = document.querySelector(".shell-nav");
    if (nav) new PageSearch(nav, menu);
    new SectionSpy();
    new LayoutGrid();
    document.querySelectorAll("[data-cell3d]").forEach((canvas) => CellRenderer.start(canvas));
    new LiveStats().refresh().catch(() => { /* the numbers the build wrote stay */ });
    document.querySelectorAll("[data-tracker]").forEach((section) => new IssueTracker(section).start());
    document.querySelectorAll("[data-forks]").forEach((section) => new ForkDirectory(section).start());
    document.querySelectorAll("[data-fork-submit]").forEach((form) => new ForkSubmission(form));
    document.querySelectorAll("iframe.chat-frame").forEach((frame) => new ChatFrame(frame));
  }
}

Site.start();
