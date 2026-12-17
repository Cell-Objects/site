"use strict";
// The slides of "What can be built": six short looping stories, drawn on canvas, with cells as the actors.
// A cell's nucleus doubles as its eye: it looks where the work is, shuts when the cell sleeps, and follows the
// reader's pointer. Every slide draws itself from a time alone, so it can stop anywhere and needs no state.
//
// Units: a slide is 300 units high and as wide as its box allows (about 300 to 620), so every scene places
// its actors from the middle outwards. Colours come from the page's own tokens, in both themes.

class Ease {
  static clamp(value, low = 0, high = 1) { return Math.min(high, Math.max(low, value)); }
  static mix(from, to, part) { return from + (to - from) * part; }

  // 0 before "from", 1 after "to", smooth in between
  static ramp(time, from, to) {
    const part = Ease.clamp((time - from) / (to - from));
    return part * part * (3 - 2 * part);
  }

  // Up at "from", down again at "to"
  static hold(time, from, to, edge = 0.3) { return Ease.ramp(time, from, from + edge) * (1 - Ease.ramp(time, to - edge, to)); }

  // A jump from 0 to 1 that overshoots a little
  static pop(time, at, length = 0.4) {
    const rest = Ease.clamp((time - at) / length) - 1;
    return rest <= -1 ? 0 : 1 + 2.7 * rest ** 3 + 1.7 * rest ** 2;
  }

  // A flash at a moment, fading out
  static flash(time, at, length = 0.6) { return time < at ? 0 : Math.exp((-3 * (time - at)) / length); }

  // The same "random" number between 0 and 1 for the same seed
  static chance(seed) {
    const value = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
    return value - Math.floor(value);
  }
}

class Thread {
  // A slack line between two points; things travel along it
  constructor(from, to, sag = 0) {
    this.from = from;
    this.to = to;
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    this.bend = {
      x: (from.x + to.x) / 2 - ((to.y - from.y) / length) * sag,
      y: (from.y + to.y) / 2 + ((to.x - from.x) / length) * sag,
    };
  }

  at(part) {
    const rest = 1 - part;
    return {
      x: rest * rest * this.from.x + 2 * rest * part * this.bend.x + part * part * this.to.x,
      y: rest * rest * this.from.y + 2 * rest * part * this.bend.y + part * part * this.to.y,
    };
  }
}

class Pen {
  static HEIGHT = 300;
  static NARROWEST = 304;   // a box narrower than this gets the whole scene smaller, centred
  static TONES = { ink: "--ink", soft: "--ink-soft", faint: "--ink-faint", paper: "--slide", green: "--acc", blue: "--other", amber: "--slide-warm" };

  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    if (!this.context) throw new Error("no 2D canvas");
    this.time = 0;            // runs on past the end of a loop, so membranes never jump
    this.width = 400;
    this.pointer = { x: 0, y: 0 };
    this.attention = 0;       // how far the cells have turned to the reader's pointer, 0 to 1
    this.readColors();
  }

  readColors() {
    const probe = document.createElement("span");
    probe.hidden = true;
    this.canvas.parentElement.append(probe);
    this.tones = {};
    for (const [tone, token] of Object.entries(Pen.TONES)) {
      probe.style.color = `var(${token})`;
      this.tones[tone] = getComputedStyle(probe).color.match(/[\d.]+/g).slice(0, 3).join(", ");
    }
    probe.remove();
  }

  resize() {
    const box = this.canvas.getBoundingClientRect();
    if (!box.width || !box.height) return false;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(box.width * density);
    this.canvas.height = Math.round(box.height * density);
    this.scale = Math.min(box.height / Pen.HEIGHT, box.width / Pen.NARROWEST);
    this.width = box.width / this.scale;
    this.top = (box.height / this.scale - Pen.HEIGHT) / 2;
    this.context.setTransform(this.scale * density, 0, 0, this.scale * density, 0, this.top * this.scale * density);
    return true;
  }

  clear() { this.context.clearRect(0, -this.top, this.width, Pen.HEIGHT + 2 * this.top); }
  color(tone, alpha = 1) { return `rgba(${this.tones[tone]}, ${Ease.clamp(alpha)})`; }

  line(points, { tone = "ink", alpha = 1, width = 1.5, dash = [], offset = 0 } = {}) {
    const { context } = this;
    context.beginPath();
    points.forEach((point, index) => (index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y)));
    this.#stroke(tone, alpha, width, dash, offset);
  }

  thread(thread, { tone = "ink", alpha = 0.3, width = 1.2, dash = [], offset = 0 } = {}) {
    const { context } = this;
    context.beginPath();
    context.moveTo(thread.from.x, thread.from.y);
    context.quadraticCurveTo(thread.bend.x, thread.bend.y, thread.to.x, thread.to.y);
    this.#stroke(tone, alpha, width, dash, offset);
  }

  #stroke(tone, alpha, width, dash, offset) {
    const { context } = this;
    context.save();
    context.setLineDash(dash);
    context.lineDashOffset = offset;
    context.lineCap = dash.length ? "butt" : "round";
    context.lineJoin = "round";
    context.lineWidth = width;
    context.strokeStyle = this.color(tone, alpha);
    context.stroke();
    context.restore();
  }

  bar(x, y, width, height, tone = "ink", alpha = 1) {
    if (width <= 0) return;
    this.context.fillStyle = this.color(tone, alpha);
    this.context.fillRect(x, y, width, height);
  }

  frame(x, y, width, height, { tone = "ink", alpha = 1, fill = "paper", fillAlpha = 1, line = 1.5 } = {}) {
    this.bar(x, y, width, height, fill, fillAlpha);
    this.context.lineWidth = line;
    this.context.strokeStyle = this.color(tone, alpha);
    this.context.strokeRect(x, y, width, height);
  }

  dot(x, y, radius, tone = "ink", alpha = 1) {
    if (radius <= 0) return;
    this.context.beginPath();
    this.context.arc(x, y, radius, 0, Math.PI * 2);
    this.context.fillStyle = this.color(tone, alpha);
    this.context.fill();
  }

  text(words, x, y, { tone = "faint", alpha = 1, size = 11.5, align = "left", weight = 500 } = {}) {
    this.context.font = `${weight} ${size}px "JetBrains Mono", ui-monospace, monospace`;
    this.context.textAlign = align;
    this.context.textBaseline = "alphabetic";
    this.context.fillStyle = this.color(tone, alpha);
    this.context.fillText(words, x, y);
  }

  tick(x, y, size, part, tone = "green", width = 2) {
    if (part <= 0) return;
    const start = { x: x - size * 0.5, y };
    const knee = { x: x - size * 0.12, y: y + size * 0.36 };
    const end = { x: x + size * 0.5, y: y - size * 0.36 };
    const down = Ease.clamp(part / 0.35);
    const up = Ease.clamp((part - 0.35) / 0.65);
    const points = [start, { x: Ease.mix(start.x, knee.x, down), y: Ease.mix(start.y, knee.y, down) }];
    if (up > 0) points.push({ x: Ease.mix(knee.x, end.x, up), y: Ease.mix(knee.y, end.y, up) });
    this.line(points, { tone, width });
  }

  // A message: a small square speech bubble
  message(x, y, scale, tone, alpha = 1) {
    if (scale <= 0 || alpha <= 0) return;
    const { context } = this;
    const width = 17 * scale;
    const height = 12 * scale;
    this.dot(x, y, 15 * scale, tone, 0.12 * alpha);
    context.beginPath();
    context.moveTo(x - width / 2, y - height / 2);
    context.lineTo(x + width / 2, y - height / 2);
    context.lineTo(x + width / 2, y + height / 2);
    context.lineTo(x - width * 0.12, y + height / 2);
    context.lineTo(x - width * 0.32, y + height * 0.86);
    context.lineTo(x - width * 0.32, y + height / 2);
    context.lineTo(x - width / 2, y + height / 2);
    context.closePath();
    context.fillStyle = this.color(tone, alpha);
    context.fill();
    this.bar(x - width * 0.3, y - height * 0.2, width * 0.6, 1.4 * scale, "paper", alpha);
    this.bar(x - width * 0.3, y + height * 0.12, width * 0.36, 1.4 * scale, "paper", alpha);
  }

  /* ---------- Cells ---------- */

  // A closed outline through points, rounded off
  #outline(points) {
    const path = new Path2D();
    const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const start = middle(points.at(-1), points[0]);
    path.moveTo(start.x, start.y);
    points.forEach((point, index) => {
      const next = middle(point, points[(index + 1) % points.length]);
      path.quadraticCurveTo(point.x, point.y, next.x, next.y);
    });
    path.closePath();
    return path;
  }

  #round(x, y, radius, seed, squash) {
    const points = [];
    const calm = Math.min(1, 60 / radius);       // a big cell wobbles less
    for (let step = 0; step < 30; step++) {
      const angle = (step / 30) * Math.PI * 2;
      const reach = radius * (1 + calm * (0
        + 0.03 * Math.sin(2 * angle + seed * 5 + this.time * 0.9)
        + 0.022 * Math.sin(3 * angle + seed * 9 - this.time * 0.7)
        + 0.01 * Math.sin(5 * angle + seed * 3 + this.time * 1.4)));
      points.push({ x: x + Math.cos(angle) * reach * (1 + squash), y: y + Math.sin(angle) * reach * (1 - squash) });
    }
    return this.#outline(points);
  }

  // The membrane: a tinted body, a thicker rim inside it, a glow outside it, and the line itself
  #membrane(path, tone, glow, strength) {
    const { context } = this;
    context.lineJoin = "round";
    context.fillStyle = this.color("paper", 0.9);
    context.fill(path);
    for (const [width, alpha] of [[16, 0.05 + 0.14 * glow], [8, 0.07 + 0.2 * glow]]) {
      context.lineWidth = width;
      context.strokeStyle = this.color(tone, alpha * strength);
      context.stroke(path);
    }
    context.fillStyle = this.color(tone, (0.09 + 0.16 * glow) * strength);
    context.fill(path);
    context.save();
    context.clip(path);
    context.lineWidth = 13;
    context.strokeStyle = this.color(tone, (0.12 + 0.12 * glow) * strength);
    context.stroke(path);
    context.restore();
    context.lineWidth = 1.7;
    context.strokeStyle = this.color(tone, strength);
    context.stroke(path);
  }

  // Where an eye turns: to the story's own target, or to the reader's pointer
  #gaze(x, y, look) {
    const toward = (point, reach) => {
      const length = Math.hypot(point.x - x, point.y - y);
      const pull = Math.min(1, length / reach) / (length || 1);
      return { x: (point.x - x) * pull, y: (point.y - y) * pull };
    };
    const story = look ? toward(look, 40) : { x: 0.35 * Math.sin(this.time * 0.6 + x), y: 0.25 * Math.sin(this.time * 0.43 + y) };
    const reader = toward(this.pointer, 60);
    return { x: Ease.mix(story.x, reader.x, this.attention), y: Ease.mix(story.y, reader.y, this.attention) };
  }

  eye(x, y, radius, { tone = "green", look = null, lid = 0, strength = 1, seed = 0 } = {}) {
    const { context } = this;
    const gaze = this.#gaze(x, y, look);
    // A blink every few seconds, each cell at its own time
    const beat = (this.time + Ease.chance(seed + 3) * 5) % (3.8 + Ease.chance(seed) * 2.4);
    let shut = Math.max(lid, beat < 0.18 ? 0.84 * Math.sin((beat / 0.18) * Math.PI) : 0);
    // A sleeper under the pointer peeks
    const near = 1 - Ease.clamp((Math.hypot(this.pointer.x - x, this.pointer.y - y) - radius) / (radius * 2.5));
    shut *= 1 - 0.75 * this.attention * near * lid;
    const centre = { x: x + gaze.x * radius * 0.45 * (1 - shut), y: y + gaze.y * radius * 0.4 * (1 - shut) };
    if (shut > 0.86) {
      context.beginPath();
      context.arc(centre.x, centre.y - radius * 0.55, radius * 0.95, Math.PI * 0.24, Math.PI * 0.76);
      this.#stroke(tone, strength, 1.7, [], 0);
      return;
    }
    const height = radius * (1 - shut);
    context.beginPath();
    context.ellipse(centre.x, centre.y, radius, height, 0, 0, Math.PI * 2);
    context.fillStyle = this.color(tone, 0.22 * strength);
    context.fill();
    this.#stroke(tone, 0.85 * strength, 1.4, [], 0);
    context.beginPath();
    context.ellipse(centre.x + gaze.x * radius * 0.4, centre.y + gaze.y * height * 0.36, radius * 0.48, Math.min(radius * 0.48, height * 0.9), 0, 0, Math.PI * 2);
    context.fillStyle = this.color(tone, strength);
    context.fill();
    this.dot(centre.x + gaze.x * radius * 0.4 + radius * 0.16, centre.y + gaze.y * height * 0.36 - height * 0.16, radius * 0.12 * (1 - shut), "paper", 0.9);
  }

  cell(x, y, radius, { tone = "green", glow = 0, look = null, lid = 0, strength = 1, squash = 0, seed = 0, eye = 0.36 } = {}) {
    this.#membrane(this.#round(x, y, radius, seed, squash), tone, glow, strength);
    for (let grain = 0; grain < 6; grain++) {
      const angle = Ease.chance(seed + grain * 7) * 6.28 + this.time * 0.08 * (grain % 2 ? 1 : -1);
      const reach = radius * (0.56 + 0.2 * Ease.chance(seed + grain * 3));
      this.dot(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach, Math.min(radius, 52) * (0.022 + 0.02 * Ease.chance(grain + seed)), tone, 0.5 * strength);
    }
    if (eye) this.eye(x, y, radius * eye, { tone, look, lid, strength, seed });
  }

  // One cell becoming two: lobes around "left" and "right", joined by a neck that thins from 1 to 0
  dividing(left, right, radius, neck, { tone = "green", glow = 0 } = {}) {
    const start = left.x - radius;
    const end = right.x + radius;
    const upper = [];
    const lower = [];
    for (let step = 0; step <= 36; step++) {
      const x = Ease.mix(start, end, (1 - Math.cos((step / 36) * Math.PI)) / 2);
      const lobe = (centre) => Math.sqrt(Math.max(0, radius * radius - (x - centre) ** 2));
      const waist = x > left.x && x < right.x ? radius * neck : 0;
      const half = Math.cbrt(Math.max(lobe(left.x), lobe(right.x)) ** 3 + (waist * 0.85) ** 3);
      const sway = Math.sin(x * 0.05 + this.time * 1.2) * 1.2;
      upper.push({ x, y: left.y - Math.min(half, radius) + sway });
      lower.unshift({ x, y: left.y + Math.min(half, radius) + sway });
    }
    this.#membrane(this.#outline([...upper, ...lower]), tone, glow, 1);
  }
}

/* ---------- The six stories ---------- */

class Scene {
  static loop = 10;     // seconds
  static still = 0;     // the moment shown to readers who asked for less motion
  constructor(pen) { this.pen = pen; }
}

class RoomScene extends Scene {
  // Chat rooms: one person's message reaches the room's cell, and leaves it for everybody at once
  static loop = 13;
  static still = 5.9;
  static ANGLES = [-158, -90, -22, 22, 90, 158];
  static SAYS = [{ at: 0.5, from: 0 }, { at: 4.2, from: 2 }, { at: 7.9, from: 4 }];
  static TONES = ["blue", "amber", "amber", "blue", "blue", "amber"];
  static TRAVEL = 0.95;
  static SPREAD = 0.8;

  draw(time) {
    const { pen } = this;
    const room = { x: pen.width / 2, y: 150 };
    const reach = Math.min(pen.width / 2 - 46, 196);
    const tidy = 1 - Ease.ramp(time, 12.1, 12.8);
    const people = RoomScene.ANGLES.map((angle, index) => ({
      x: room.x + Math.cos((angle * Math.PI) / 180) * reach,
      y: room.y + Math.sin((angle * Math.PI) / 180) * (index % 3 === 1 ? 108 : 190),
      tone: RoomScene.TONES[index],
    }));
    const threads = people.map((person, index) => new Thread(person, room, 12 * Math.sin(pen.time * 0.7 + index * 2)));
    threads.forEach((thread) => pen.thread(thread, { alpha: 0.28 }));

    let roomGlow = 0;
    let look = null;
    const glows = people.map(() => 0);
    const travelling = [];
    for (const { at, from } of RoomScene.SAYS) {
      const arrives = at + RoomScene.TRAVEL;
      const leaves = arrives + 0.25;
      const lands = leaves + RoomScene.SPREAD;
      const { tone } = people[from];
      glows[from] += Ease.hold(time, at - 0.3, at + 0.5);
      if (time > at && time < arrives) {
        look = people[from];
        const part = Ease.ramp(time, at, arrives);
        travelling.push({ ...threads[from].at(part), tone, scale: 1.15 * (1 - Ease.ramp(part, 0.72, 0.98)) });
      }
      roomGlow += Ease.flash(time, arrives, 1.1);
      if (time > leaves && time < lands) {
        const part = Ease.ramp(time, leaves, lands);
        threads.forEach((thread) => travelling.push({ ...thread.at(1 - part), tone, scale: 0.85 * Ease.ramp(part, 0.15, 0.5) }));
      }
      people.forEach((_, index) => { glows[index] += 0.8 * Ease.flash(time, lands, 0.8); });
    }

    people.forEach((person, index) => {
      pen.cell(person.x, person.y, 18, { tone: person.tone, glow: glows[index], look: room, seed: index + 1, eye: 0.42 });
      // Everybody's copy of the conversation: the same messages in the same order
      const beside = index % 3 === 1;
      RoomScene.SAYS.forEach(({ at, from }, row) => {
        const shown = Ease.ramp(time, at + 2, at + 2.25) * tidy;
        pen.bar(person.x + (beside ? 30 : -14), person.y + (beside ? -7 : 28) + row * 6, (20 + 8 * Ease.chance(row + 4)) * shown, 3, people[from].tone, shown);
      });
    });
    pen.cell(room.x, room.y, 45, { glow: Math.min(1, roomGlow), look, seed: 9, squash: 0.05 * roomGlow * Math.sin(time * 16) });
    travelling.forEach((item) => pen.message(item.x, item.y, item.scale, item.tone));
  }
}

class AgentScene extends Scene {
  // AI agents: a tissue of sleepers; a message wakes one, it does its work, answers, and sleeps again
  static loop = 11.6;
  static still = 3.1;
  static VISIT = 5.8;

  #cells() {
    const { width } = this.pen;
    const gap = 74;
    const across = Ease.clamp(Math.floor((width - 70) / gap) + 1, 3, 7);
    const cells = [];
    [across - 1, across, across - 1].forEach((count, row) => {
      for (let column = 0; column < count; column++) cells.push({ x: width / 2 + (column - (count - 1) / 2) * gap, y: 72 + row * 68 });
    });
    return { cells, across };
  }

  draw(time, cycle) {
    const { pen } = this;
    const { cells, across } = this.#cells();
    const second = time >= AgentScene.VISIT;
    const now = time - (second ? AgentScene.VISIT : 0);
    const visits = [across - 1 + Math.floor(across / 2), 2 * across - 1];     // one in the middle row, then the first below
    const chosen = visits[second ? 1 : 0];
    const agent = cells[chosen];
    const door = { x: pen.width + 14, y: 14 };
    const path = new Thread(door, { x: agent.x + 14, y: agent.y - 14 }, 34);
    const awake = Ease.hold(now, 0.95, 5.3, 0.35);

    cells.forEach((cell, index) => {
      const up = index === chosen ? awake : 0;
      const breath = 0.022 * Math.sin(pen.time * 1.3 + index * 1.9);
      const lookAround = now < 1.7 ? { x: cell.x - 40, y: cell.y } : { x: cell.x, y: cell.y - 40 };
      pen.cell(cell.x, cell.y, 30 * (1 + breath * (1 - up)) + 3 * up, {
        glow: up, lid: 1 - up, strength: 0.42 + 0.58 * up, seed: index + 2, look: up ? lookAround : null, eye: 0.38,
        squash: 0.12 * Ease.flash(now, 0.95, 0.5) * Math.sin(now * 18) * (index === chosen ? 1 : 0),
      });
      // What it remembers: one mark on the rim of its nucleus for each past conversation, kept through sleep
      const visit = visits.indexOf(index);
      const answered = visit === -1 ? 0 : cycle + (time > visit * AgentScene.VISIT + 3.9 ? 1 : 0);
      const memories = Math.min(7, Math.floor(Ease.chance(index + 5) * 3) + answered);
      for (let mark = 0; mark < memories; mark++) {
        const angle = -Math.PI / 2 + mark * 0.52;
        pen.dot(cell.x + Math.cos(angle) * 20.5, cell.y + Math.sin(angle) * 20.5, 1.7, "green", 0.55 + 0.45 * up);
      }
      if (index % 3 === 1 && index !== chosen) {
        const rise = (pen.time * 0.34 + Ease.chance(index)) % 1;
        pen.text("z", cell.x + 16 + rise * 9, cell.y - 20 - rise * 17, { size: 10 + rise * 3, alpha: Math.sin(rise * Math.PI) * 0.8 });
      }
    });

    // Its work: three steps, each ticked off
    for (let step = 0; step < 3; step++) {
      const at = 1.7 + step * 0.65;
      const size = 17 * Ease.pop(now, at) * (1 - Ease.ramp(now, 4.3, 4.6));
      if (size <= 0) continue;
      const x = agent.x + (step - 1) * 23;
      const y = agent.y - 47 + Math.abs(step - 1) * 5;
      pen.frame(x - size / 2, y - size / 2, size, size, { tone: "green" });
      pen.tick(x, y, size * 0.6, Ease.ramp(now, at + 0.25, at + 0.5));
    }
    if (now < 1) {
      const place = path.at(Ease.ramp(now, 0, 1));
      pen.message(place.x, place.y, 1.15, "blue");
    }
    if (now > 3.75 && now < 4.9) {
      const place = path.at(1 - Ease.ramp(now, 3.75, 4.9));
      pen.message(place.x, place.y, 1.15, "green");
    }
    const up = awake > 0.5 ? 1 : 0;
    pen.text(`${up} awake, ${cells.length - up} asleep`, pen.width / 2, 279, { align: "center" });
  }
}

class DocumentScene extends Scene {
  // Live documents: the page is the cell's nucleus; two people write in it, and the cell takes one edit at a time
  static loop = 12;
  static still = 5.6;
  static LEFT = -62;
  // Words by line: their widths; "by" and "at" for the ones written while we watch
  static LINES = [
    { words: [30, 22, 38, 18] },
    { words: [18, 34, 26] },
    { words: [26, 20, 34, 16, 14], by: "blue", at: 0.7, pace: 0.55 },
    { words: [38, 16, 28, 22] },
    { words: [22, 30, 18, 32], by: "amber", at: 1.0, pace: 0.72 },
    { words: [28, 24] },
    { words: [20, 36, 22, 24], by: "blue", at: 5.2, pace: 0.6 },
  ];
  static REPLACED = { line: 1, word: 1, from: 5.0, gone: 6.1, done: 6.9, width: 46 };

  draw(time, cycle) {
    const { pen } = this;
    const middle = { x: pen.width / 2, y: 148 };
    const tidy = 1 - Ease.ramp(time, 11.1, 11.7);
    const change = DocumentScene.REPLACED;
    const left = middle.x + DocumentScene.LEFT;
    const top = middle.y - 84;
    let edits = 0;
    let lastEdit = -9;
    const cursors = { blue: { x: left, y: top + 66 }, amber: { x: left, y: top + 102 } };
    const marks = [];

    DocumentScene.LINES.forEach((line, row) => {
      const y = top + 30 + row * 18;
      let x = left;
      line.words.forEach((width, index) => {
        const replaced = row === change.line && index === change.word;
        if (replaced) {
          const selected = Ease.ramp(time, change.from, change.from + 0.5) * (1 - Ease.ramp(time, change.gone, change.gone + 0.1));
          if (selected > 0) marks.push([x - 2, y - 5, (width + 4) * selected, 14, "amber", 0.35]);
          if (time > change.from && time < change.gone) cursors.amber = { x: x + (width + 3) * selected, y };
          const typed = Ease.ramp(time, change.gone + 0.1, change.done) * tidy;
          const size = time < change.gone ? width : Ease.mix(time > 11 ? width : 4, change.width, typed);
          const fresh = time < change.gone ? 0 : Ease.flash(time, change.done, 3) || (time < change.done ? 1 : 0);
          marks.push([x, y, size, 4, fresh > 0.15 ? "amber" : "ink", 0.75]);
          if (time >= change.gone) cursors.amber = { x: x + size + 3, y };
          if (time > change.done) { edits++; lastEdit = Math.max(lastEdit, change.done); }
          x += size + 6;
          return;
        }
        if (!line.by) { marks.push([x, y, width, 4, "ink", 0.6]); x += width + 6; return; }
        const start = line.at + index * line.pace;
        const typed = Ease.ramp(time, start, start + line.pace * 0.75);
        if (typed > 0) {
          const fresh = Ease.flash(time, start + line.pace, 3.5);
          marks.push([x, y, width * typed, 4, "ink", 0.6 * tidy]);
          marks.push([x, y, width * typed, 4, line.by, (time < start + line.pace ? 1 : fresh) * tidy]);
          const moved = line.by === "amber" && time > change.from;
          if (!moved) cursors[line.by] = { x: x + width * typed + 3, y };
          if (typed === 1) { edits++; lastEdit = Math.max(lastEdit, start + line.pace * 0.75); }
        }
        x += width + 6;
      });
    });

    const pulse = Ease.flash(time, lastEdit, 0.7);
    pen.cell(middle.x, middle.y, 124, { glow: 0.12 + 0.3 * pulse, seed: 4, eye: 0 });
    pen.frame(middle.x - 76, top, 152, 168, { tone: "ink", alpha: 0.7 });
    pen.bar(left, top + 13, 58, 7, "ink", 0.9);
    marks.forEach((mark) => pen.bar(...mark));

    const writers = [
      { tone: "blue", name: "Mina", x: middle.x - 112, y: 236, seed: 11 },
      { tone: "amber", name: "Theo", x: middle.x + 112, y: 62, seed: 14 },
    ];
    for (const writer of writers) {
      const cursor = cursors[writer.tone];
      const thread = new Thread(writer, cursor, writer.tone === "blue" ? 16 : 16);
      pen.thread(thread, { tone: writer.tone, alpha: 0.45, dash: [3, 4], offset: -pen.time * 14 });
      pen.cell(writer.x, writer.y, 21, { tone: writer.tone, look: cursor, seed: writer.seed, glow: 0.25, eye: 0.42 });
      pen.bar(cursor.x, cursor.y - 6, 2, 15, writer.tone, Math.sin(pen.time * 7) > -0.5 ? 1 : 0.25);
      pen.bar(cursor.x, cursor.y - 18, 34, 13, writer.tone);
      pen.text(writer.name, cursor.x + 17, cursor.y - 8, { tone: "paper", size: 10, align: "center", weight: 700 });
    }
    pen.text(`edit ${214 + cycle * 14 + edits}`, pen.width - 24, 279, { align: "right" });
  }
}

class JobScene extends Scene {
  // Background jobs: parcels walk the track into a worker cell, as cargo does along a real cell's microtubules.
  // One fails, is thrown back to the queue, and gets through the second time.
  static loop = 14;
  static still = 7.9;
  static EVERY = 2;       // a job sets off every 2 seconds
  static WALK = 3.6;      // and walks this long to the worker
  static WORK = 1.2;
  static TRACK = 226;
  static FAILS = 1;       // this slot's job comes back, and takes slot RETRY the second time
  static RETRY = 4;

  // Two feet that take turns, each planted on the track while the other swings past it
  #walker(x, y, tone, strength, walking = 1) {
    const { pen } = this;
    const step = 15;
    const hip = { x, y: JobScene.TRACK - 18 };
    pen.line([{ x, y: y + 17 }, hip], { tone, alpha: strength, width: 1.6 });
    for (const side of [0, 1]) {
      const stride = x / (2 * step) + side / 2;
      const whole = Math.floor(stride);
      const swing = Ease.ramp(stride - whole, 0, 0.5);
      const lift = Math.sin(swing * Math.PI) * 6 * walking;
      const foot = { x: 2 * step * (whole + swing - side / 2) - step / 2, y: JobScene.TRACK - 3 - lift };
      pen.line([hip, { x: (hip.x + foot.x) / 2 + 3, y: (hip.y + foot.y) / 2 - 1 }, foot], { tone, alpha: strength, width: 1.6 });
      pen.bar(foot.x - 2.5, foot.y, 7, 3, tone, strength);
    }
  }

  #parcel(x, y, { tone = "blue", scale = 1, done = 0, walks = true }) {
    const { pen } = this;
    if (scale <= 0.02) return;
    if (walks) this.#walker(x, y, done ? "green" : tone, scale);
    pen.cell(x, y, 20 * scale, { tone: done ? "green" : tone, seed: 3, eye: 0, glow: 0.15 });
    if (done) pen.tick(x, y, 15 * scale, done);
    else pen.frame(x - 6 * scale, y - 6 * scale, 12 * scale, 12 * scale, { tone, fill: tone, fillAlpha: 0.35, line: 1.3 });
  }

  draw(time) {
    const { pen } = this;
    const { EVERY, WALK, WORK, TRACK, FAILS, RETRY, loop } = JobScene;
    const worker = { x: pen.width / 2, y: 158 };
    const start = -26;
    const mouth = worker.x - 44;
    const exit = worker.x + 44;
    const end = pen.width + 26;
    const lane = 178;
    const speed = (mouth - start) / WALK;

    // The track, and the arc a failed job takes back
    pen.line([{ x: 0, y: TRACK }, { x: pen.width, y: TRACK }], { alpha: 0.55, width: 1.4 });
    pen.line([{ x: 0, y: TRACK + 5 }, { x: pen.width, y: TRACK + 5 }], { alpha: 0.4, width: 5, dash: [5, 3] });
    const landing = { x: Math.max(30, pen.width * 0.09), y: lane };
    const back = new Thread({ x: worker.x - 14, y: worker.y - 50 }, landing, Math.min(130, pen.width * 0.27));
    const failsAt = FAILS * EVERY + WALK + WORK;
    const landsAt = RETRY * EVERY + (landing.x - start) / speed;
    const retrying = Ease.hold(time, failsAt - 0.1, landsAt + 0.5);
    pen.thread(back, { tone: "amber", alpha: 0.2 + 0.6 * retrying, dash: [3, 5], offset: -pen.time * 16 });

    let chewing = 0;
    let trouble = 0;
    let look = { x: mouth - 60, y: lane };
    const parcels = [];
    for (let slot = 0; slot < loop / EVERY; slot++) {
      const age = (time - slot * EVERY + loop) % loop;
      const fails = slot === FAILS;
      const again = slot === RETRY;
      const tone = fails || again ? "amber" : "blue";
      if (age < WALK) {
        const x = start + speed * age;
        if (again && x < landing.x) continue;
        const inside = Ease.ramp(x, mouth - 16, mouth);
        parcels.push({ x, y: lane + Math.sin(x * 0.24) * 1.2, tone, scale: 1 - inside });
      } else if (age < WALK + WORK) {
        chewing = Math.sin(((age - WALK) / WORK) * Math.PI);
        if (fails) trouble = chewing;
        look = null;
      } else if (fails) {
        const flight = (time - failsAt) / (landsAt - failsAt);
        if (flight >= 0 && flight < 1) {
          const place = back.at(1 - (1 - flight) ** 1.5);
          parcels.push({ ...place, tone, scale: 0.9 + 0.1 * flight, walks: false });
          if (flight < 0.6) look = place;
        }
      } else {
        const x = exit + speed * (age - WALK - WORK);
        if (x < end) parcels.push({ x, y: lane + Math.sin(x * 0.24) * 1.2, scale: Ease.ramp(x, exit, exit + 16), done: Ease.ramp(x, exit + 10, exit + 40) || 0.01 });
        if (x < exit + 50) look = { x, y: lane };
      }
    }
    parcels.forEach((parcel) => this.#parcel(parcel.x, parcel.y, parcel));
    pen.cell(worker.x + trouble * 3 * Math.sin(time * 42), worker.y, 55, {
      tone: trouble > 0.1 ? "amber" : "green", glow: chewing * 0.8, look, seed: 7, squash: chewing * 0.07 * Math.sin(time * 15),
    });
    pen.text("queue", pen.width * 0.1, 262);
    pen.text("worker", worker.x, 262, { align: "center" });
    pen.text("done", pen.width * 0.9, 262, { align: "right" });
    pen.text("try again", back.at(0.5).x, back.at(0.5).y - 28, { tone: "amber", align: "center", alpha: retrying });
  }
}

class CustomerScene extends Scene {
  // A database per customer: a new customer arrives and a cell divides off for them, with rows of its own.
  // It never resets: the row of cells moves left as it grows.
  static loop = 4.6;
  static still = 2.25;
  static NAMES = ["bakery", "clinic", "harbor", "studio", "school", "garage", "museum", "nursery"];
  static TONES = ["blue", "amber", "green"];

  #customer(number, x, y, age, strength = 1) {
    const { pen } = this;
    pen.eye(x, y - 13, 14, { seed: number, look: { x: x + 18, y }, strength });
    const tone = CustomerScene.TONES[((number % 3) + 3) % 3];
    for (let row = 0; row < 4; row++) {
      const written = Ease.ramp(age, 1.1 + row * 1.5, 1.5 + row * 1.5);
      pen.bar(x - 17, y + 9 + row * 6, 34 * written, 3.4, tone, 0.95 * strength);
      pen.bar(x - 17, y + 9 + row * 6, 34, 3.4, "ink", 0.1 * strength);
    }
    const { NAMES } = CustomerScene;
    pen.text(NAMES[((number % NAMES.length) + NAMES.length) % NAMES.length], x, y + 74, { align: "center", tone: "soft", alpha: Ease.ramp(age, 0.2, 0.8) * strength });
  }

  draw(time, cycle) {
    const { pen } = this;
    const { loop } = CustomerScene;
    const gap = 128;
    const radius = 47;
    const y = 152;
    const born = 3.1;                                        // the moment the neck breaks
    const home = pen.width / 2 + Math.min(gap, pen.width / 2 - 78);
    const apart = gap * Ease.ramp(time, 0.9, born + 0.5);
    const neck = 1 - Ease.ramp(time, 1.1, born);
    const mother = { x: home - apart, y };
    const daughter = { x: home, y };
    const shock = Ease.flash(time, 0.85, 0.8);

    for (let older = 1; mother.x - older * gap > -radius - 20; older++) {
      const x = mother.x - older * gap;
      pen.cell(x, y, radius, { seed: cycle - older + 20, eye: 0 });
      this.#customer(cycle - older, x, y, time + (older + 1) * loop - born);
    }
    if (time < 0.9) pen.cell(home, y, radius, { seed: cycle + 20, eye: 0, glow: shock });
    else if (time < born) pen.dividing(mother, daughter, radius, neck, { glow: 0.35 + 0.4 * shock });
    else {
      const recoil = 0.07 * Ease.flash(time, born, 0.7) * Math.cos((time - born) * 16);
      const glow = 0.35 * (1 - Ease.ramp(time, born, born + 1));
      pen.cell(mother.x, y, radius, { seed: cycle + 20, eye: 0, squash: recoil, glow });
      pen.cell(daughter.x, y, radius, { seed: cycle + 21, eye: 0, squash: recoil, glow });
    }
    this.#customer(cycle, mother.x, y, time + loop - born);
    if (time > 1.3) {
      const shown = Ease.ramp(time, 1.3, 2.1);
      this.#customer(cycle + 1, daughter.x, y, time - born, shown);
    }

    // The arrival that starts it
    const arrival = new Thread({ x: pen.width + 14, y: 22 }, { x: home + 8, y: y - radius + 6 }, 26);
    if (time < 0.95) {
      const place = arrival.at(Ease.ramp(time, 0.05, 0.9));
      pen.message(place.x, place.y, 1.2 * (1 - Ease.ramp(time, 0.82, 0.95)), "blue");
    }
    pen.text("+1 customer", home, 72, { align: "center", tone: "green", alpha: Ease.hold(time, 0.9, 3.2) });
  }
}

class WebsiteScene extends Scene {
  // Websites and APIs: one command, then the page is up, and the cell behind it counts the clicks
  static loop = 13;
  static still = 8.6;
  static COMMAND = "cellobjects deploy .";
  static CLICKS = [6.6, 8.2, 9.8];

  draw(time, cycle) {
    const { pen } = this;
    const middle = pen.width / 2;
    const { COMMAND, CLICKS } = WebsiteScene;
    const gone = Ease.ramp(time, 12, 12.6);
    const typed = Math.floor(Ease.clamp((time - 0.5) / 1.7) * COMMAND.length);
    const sent = Ease.ramp(time, 2.5, 3.3);
    const page = { x: middle - 110, y: 92, width: 220, height: 128 };
    const open = Ease.ramp(time, 3.3, 3.8) * (1 - gone);
    const button = { x: page.x + 18, y: page.y + 92, width: 76, height: 22 };

    // The cell looks over the top of the page it serves
    const clicks = CLICKS.filter((at) => time > at + 0.55).length;
    const work = CLICKS.reduce((sum, at) => sum + Ease.flash(time, at + 0.5, 0.8), Ease.flash(time, 3.3, 1.2));
    const rise = 14 * Ease.flash(time, 3.3, 1);
    const pointerAt = { x: button.x + 48, y: button.y + 13 };
    const enter = Ease.ramp(time, 5.5, 6.4);
    const hand = {
      x: Ease.mix(page.x + page.width + 26, pointerAt.x, enter),
      y: Ease.mix(page.y + page.height + 4, pointerAt.y, enter),
    };
    const reading = { x: middle - 120 + typed * 7, y: 262 };
    pen.cell(middle + 44, 76 - rise, 46, { glow: Math.min(1, work), look: time < 3.3 ? reading : hand, seed: 6 });

    // The page, assembled piece by piece
    if (open > 0) {
      pen.context.save();
      pen.context.beginPath();
      pen.context.rect(page.x - 2, page.y - 2, page.width + 4, (page.height + 4) * open);
      pen.context.clip();
      pen.frame(page.x, page.y, page.width, page.height);
      pen.bar(page.x, page.y, page.width, 17, "ink", 0.12);
      for (const spot of [0, 1, 2]) pen.frame(page.x + 8 + spot * 11, page.y + 5.5, 6, 6, { alpha: 0.6, line: 1.1 });
      const part = (at) => Ease.ramp(time, at, at + 0.4);
      pen.bar(page.x + 18, page.y + 32, 104 * part(3.8), 10, "ink", 0.9);
      pen.bar(page.x + 18, page.y + 52, 92 * part(4.1), 4, "ink", 0.45);
      pen.bar(page.x + 18, page.y + 61, 78 * part(4.2), 4, "ink", 0.45);
      pen.bar(page.x + 18, page.y + 70, 86 * part(4.3), 4, "ink", 0.45);
      const picture = 66 * Ease.pop(time, 4.4, 0.5);
      if (picture > 0) {
        pen.frame(page.x + 168 - picture / 2, page.y + 70 - picture / 2, picture, picture, { tone: "green", fill: "green", fillAlpha: 0.14 });
        pen.text(String(41 + cycle * 3 + clicks), page.x + 168, page.y + 79, { tone: "ink", size: 25 * (picture / 66), align: "center", weight: 700 });
      }
      const pressed = CLICKS.some((at) => time > at && time < at + 0.16) ? 1.5 : 0;
      const wide = button.width * part(4.8);
      pen.bar(button.x, button.y + pressed, wide, button.height, "green");
      if (wide > 70) pen.text("Say hi", button.x + button.width / 2, button.y + 15 + pressed, { tone: "paper", align: "center", weight: 700 });
      pen.context.restore();
    }

    // The terminal it all came from
    const box = { x: middle - 138, y: 240, width: 276, height: 36 };
    pen.frame(box.x, box.y, box.width, box.height, { alpha: 0.6 });
    pen.bar(box.x, box.y, 3, box.height, "green");
    pen.text("$", box.x + 15, box.y + 23, { tone: "green", size: 13 });
    const words = COMMAND.slice(0, gone ? 0 : typed);
    pen.text(words, box.x + 31, box.y + 23, { tone: "ink", size: 13 });
    if (Math.sin(pen.time * 6) > -0.2) pen.bar(box.x + 32 + words.length * 7.8, box.y + 12, 7, 14, "ink", 0.7);

    // The bundle going up, then each click going to the cell and its answer coming back
    if (time > 2.5 && time < 3.3) {
      const place = new Thread({ x: middle - 30, y: 238 }, { x: middle + 40, y: 84 }, -40).at(sent);
      pen.frame(place.x - 7, place.y - 7, 14, 14, { tone: "green", fill: "green", fillAlpha: 0.5 });
    }
    for (const at of CLICKS) {
      const trip = new Thread(pointerAt, { x: middle + 40, y: 92 }, -22);
      const there = Ease.ramp(time, at + 0.05, at + 0.5);
      if (time > at && time < at + 0.5) { const place = trip.at(there); pen.dot(place.x, place.y, 4.5, "blue"); pen.dot(place.x, place.y, 10, "blue", 0.2); }
      const ring = Ease.clamp((time - at) / 0.4);
      if (ring > 0 && ring < 1) {
        pen.context.beginPath();
        pen.context.arc(pointerAt.x, pointerAt.y, 4 + ring * 16, 0, Math.PI * 2);
        pen.context.lineWidth = 2;
        pen.context.strokeStyle = pen.color("blue", 1 - ring);
        pen.context.stroke();
      }
    }
    const visible = enter * (1 - Ease.ramp(time, 11.6, 12));
    if (visible > 0) this.#hand(hand.x, hand.y, visible);
  }

  #hand(x, y, alpha) {
    const { context } = this.pen;
    context.beginPath();
    [[0, 0], [0, 18], [4.6, 14], [7.6, 20.6], [10.6, 19.2], [7.6, 12.8], [13.6, 12.4]].forEach(([right, down], index) => (
      index ? context.lineTo(x + right, y + down) : context.moveTo(x, y)));
    context.closePath();
    context.lineJoin = "round";
    context.lineWidth = 3;
    context.strokeStyle = this.pen.color("paper", alpha);
    context.stroke();
    context.fillStyle = this.pen.color("ink", alpha);
    context.fill();
  }
}

/* ---------- Showing them ---------- */

class Slide {
  static SCENES = { room: RoomScene, agent: AgentScene, document: DocumentScene, job: JobScene, customer: CustomerScene, website: WebsiteScene };

  // A slide plays only while it is on screen; stopped, it keeps the frame it was on
  constructor(canvas) {
    this.canvas = canvas;
    this.pen = new Pen(canvas);
    this.Story = Slide.SCENES[canvas.dataset.scene];
    this.scene = new this.Story(this.pen);
    this.clock = 0;
    this.visible = false;
    this.playing = false;
    this.frame = 0;
    this.hovered = false;
    canvas.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      const box = canvas.getBoundingClientRect();
      this.pen.pointer = { x: (event.clientX - box.left) / this.pen.scale, y: (event.clientY - box.top) / this.pen.scale - this.pen.top };
      this.hovered = true;
    });
    canvas.addEventListener("pointerleave", () => { this.hovered = false; });
    new ResizeObserver(() => { if (this.pen.resize()) this.draw(); }).observe(canvas);
    new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting; this.#run(); }).observe(canvas);
  }

  play(playing) {
    this.playing = playing;
    this.#run();
  }

  // The moment that tells the story best, for readers who asked for less motion
  hold() {
    this.clock = this.Story.still;
    this.pen.time = this.clock;
    this.play(false);
    this.draw();
  }

  recolor() {
    this.pen.readColors();
    this.draw();
  }

  draw() {
    if (!this.pen.scale) return;
    this.pen.clear();
    this.scene.draw(this.clock % this.Story.loop, Math.floor(this.clock / this.Story.loop));
  }

  #run() {
    if (!this.playing || !this.visible || this.frame) return;
    let last = performance.now();
    const step = (now) => {
      this.frame = 0;
      if (!this.playing || !this.visible) return;
      const passed = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      this.clock += passed;
      this.pen.time += passed;
      this.pen.attention += ((this.hovered ? 1 : 0) - this.pen.attention) * Math.min(1, passed * 8);
      this.draw();
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
}

class SlideShow {
  constructor(section) {
    this.slides = [...section.querySelectorAll("canvas[data-scene]")].map((canvas) => new Slide(canvas));
    this.button = section.querySelector("[data-slides-toggle]");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.button.addEventListener("click", () => this.#play(!this.playing));
    this.button.hidden = false;
    new MutationObserver(() => this.slides.forEach((slide) => slide.recolor()))
      .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    document.fonts.ready.then(() => this.slides.forEach((slide) => slide.draw()));
    if (still.matches) this.slides.forEach((slide) => slide.hold());
    this.#play(!still.matches);
  }

  #play(playing) {
    this.playing = playing;
    this.button.textContent = playing ? "Pause animations" : "Play animations";
    this.slides.forEach((slide) => slide.play(playing));
  }
}

document.querySelectorAll("[data-slides]").forEach((section) => new SlideShow(section));
