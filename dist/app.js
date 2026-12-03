"use strict";
const $ = (id) => document.getElementById(id);
const icons = {
  control: '<path d="M3 6h8m4 0h6M3 12h2m4 0h12M3 18h10m4 0h4"/><circle cx="13" cy="6" r="2"/><circle cx="7" cy="12" r="2"/><circle cx="15" cy="18" r="2"/>',
  restart: '<path d="M3 10a8 8 0 1 1 1 7M3 4v6h6"/>',
  bulb: '<path d="M9 17h6M10 20h4M9 14c-5-4-3-11 3-11s8 7 3 11l-1 2h-4z"/>',
  book: '<path d="M3 4.5c3.5-1 6.3-.2 9 1.7 2.7-1.9 5.5-2.7 9-1.7v14c-3.5-1-6.3-.2-9 1.7-2.7-1.9-5.5-2.7-9-1.7zM12 6.5v13"/>',
  edit: '<path d="m5 16-.8 4.2 4.3-.9L20 7.8l-3.5-3.5zM14.8 6.1l3.5 3.5"/>',
  swap: '<path d="M3 7h16l-3-3M21 17H5l3 3"/>',
  scale: '<path d="M12 3v17M7 20h10M3 7l9-2 9 2M5 7l-3 6h6zM19 7l-3 6h6z"/>',
};
function icon(name) {
  return (
    '<i data-icon="' +
    name +
    '" aria-hidden="true"><svg viewBox="0 0 24 24">' +
    icons[name] +
    "</svg></i>"
  );
}
document.querySelectorAll("i[data-icon]").forEach((node) => {
  node.outerHTML = icon(node.dataset.icon);
});
const presets = [
  { name: "AAJ 对三对一王", me: "大王 QQ 1010 99", landlord: "AA J" },
  { name: "四张 4", me: "小王 8 55 4444 33", landlord: "大王 22 K Q J 10 9", source: "https://www.bilibili.com/video/BV1Yz411b7Pb/" },
  { name: "两枚烟雾弹", me: "大王 AA QQ 1010 9", landlord: "22 K", source: "https://www.bilibili.com/video/BV1qK41157kX/" },
  { name: "少一张 9", me: "小王 AA QQ 1010", landlord: "22 K", source: "https://www.bilibili.com/video/BV1f64y1R774/" },
  { name: "大小王争顺", me: "小王 A K Q J 10 8", landlord: "大王 K Q J 10 99", source: "https://www.bilibili.com/video/BV1tz4y1R7tJ/" },
  { name: "三 A 问路", me: "大王 AAA K Q 8 3", landlord: "22 K 7", source: "https://www.bilibili.com/video/BV1ha4y147fp/" },
  { name: "四 A 对四 2", me: "AAAA 10 9 8 7 44", landlord: "大王 2222 J 7 6 5 3", source: "https://www.bilibili.com/video/BV1Eb4y1d76J/" },
  {
    name: "虎扑经典局",
    me: "2 QQ 1010 77 55 3",
    landlord: "AA 9",
  },
  {
    name: "双 A 争先",
    me: "AA K 1010 3",
    landlord: "A K Q JJ 1010",
  },
  {
    name: "四十破局",
    me: "J 10101010 7 5 4 33",
    landlord: "大王 22 K QQ J 9 6 5",
  },
];
const labels = { me: "我方", landlord: "地主" };
const other = (side) => (side === "me" ? "landlord" : "me");
const suitMarks = ["♠", "♥", "♣", "♦"];
const emptyHands = () => ({ me: [], landlord: [] });
function readRanks(raw) {
  const input = raw
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[\s,，、;；|/♠♣♥♦❤\uFE0F]+/gu, "");
  const tokens = input.match(/小王|大王|BJ|CJ|RJ|10|[2-9TJQKA]/gu) || [];
  if (tokens.join("") !== input)
    throw Error("有未识别的牌点，请使用 3 至 10、J、Q、K、A、2、小王或大王。");
  return tokens
    .map((t) =>
      DDZ.ranks.indexOf(
        { T: "10", BJ: "小王", CJ: "大王", RJ: "大王" }[t] || t,
      ),
    )
    .sort((a, b) => b - a);
}
function pairOfHands(me, landlord) {
  const hands = { me: readRanks(me), landlord: readRanks(landlord) },
    counts = Array(15).fill(0);
  if (!hands.me.length || !hands.landlord.length)
    throw Error("请给我方和地主各选至少一张牌。");
  for (const side of ["me", "landlord"])
    hands[side] = hands[side].map((rank) => {
      const n = counts[rank]++;
      if (n >= (rank < 13 ? 4 : 1))
        throw Error(
          "双方的" +
            DDZ.ranks[rank] +
            "合计最多" +
            (rank < 13 ? "四" : "一") +
            "张。",
        );
      return { rank, suit: (rank + n) % 4, id: rank + "-" + n };
    });
  return hands;
}
const ranks = (cards) => cards.map((c) => c.rank);
const rankText = (cards) => cards.map((n) => DDZ.ranks[n]).join(" ");
const moveName = (cards) =>
  cards.length ? rankText([...cards].sort((a, b) => b - a)) : "不出";
const state = {
  preset: null,
  hands: emptyHands(),
  lead: "me",
  game: null,
  manualLandlord: false,
  undoStack: [],
  hints: false,
  feedback: "",
  selected: new Set(),
  hintMoves: [],
  hintLimit: 24,
};
const jobs = new Map();
const answers = new Map();
let workerUrl;
function stopJob(key) {
  const job = jobs.get(key);
  if (job) {
    job.worker.terminate();
    jobs.delete(key);
    job.reject(new DOMException("已取消", "AbortError"));
  }
}
function cancelAll() {
  for (const key of [...jobs.keys()]) stopJob(key);
}
function engineQuery(key, mine, theirs, previous, all = false) {
  stopJob(key);
  const request = [ranks(mine), ranks(theirs), previous, all];
  const signature = JSON.stringify(request);
  if (answers.has(signature)) return Promise.resolve(answers.get(signature));
  if (!workerUrl) {
    const handler =
      "self.onmessage = e => { try { self.postMessage({result:DDZ.solve(...e.data)}); } catch(error) { self.postMessage({error:error.message}); } };";
    workerUrl = URL.createObjectURL(
      new Blob(["(" + DDZ.install.toString() + ")();\n", handler], {
        type: "application/javascript",
      }),
    );
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerUrl);
    jobs.set(key, { worker, reject });
    const finish = () => {
      if (jobs.get(key)?.worker === worker) jobs.delete(key);
      worker.terminate();
    };
    worker.onmessage = ({ data }) => {
      finish();
      if (data.error) {
        reject(Error(data.error));
        return;
      }
      if (answers.size >= 80) answers.clear();
      answers.set(signature, data.result);
      resolve(data.result);
    };
    worker.onerror = (e) => {
      finish();
      reject(Error(e.message || "搜索未完成"));
    };
    worker.postMessage(request);
  });
}
const pips = ["spade", "heart", "club", "diamond"];
const sideList = ["landlord", "me"];
const hasDeal = () => Boolean(state.game);
const isManualTurn = (g) => g.turn === "me" || state.manualLandlord;
let judgeRun = 0;
let opponentRun = 0;
function startDeal(hands, lead, preset) {
  cancelAll();
  $("record").open = false;
  judgeRun++;
  state.hands = hands;
  state.lead = lead;
  state.preset = preset;
  state.undoStack.length = 0;
  state.game = {
    hands: { me: hands.me.slice(), landlord: hands.landlord.slice() },
    turn: lead,
    previous: null,
    mustPass: false,
    history: [],
    winner: null,
  };
  state.feedback = "";
  state.selected.clear();
  render();
  nextTurn();
}
function selectPreset(i) {
  const p = presets[i];
  startDeal(pairOfHands(p.me, p.landlord), "me", i);
  if (
    innerWidth < 760 ||
    $("table").getBoundingClientRect().bottom < innerHeight / 2
  )
    $("table").scrollIntoView({ block: "start", behavior: "smooth" });
}
function toggleFirst() {
  const lead = other(state.lead);
  if (hasDeal()) startDeal(state.hands, lead, state.preset);
  else {
    state.lead = lead;
    render();
  }
}
function element(tag, cls, txt) {
  const el = document.createElement(tag);
  el.className = cls;
  if (txt !== undefined) el.textContent = txt;
  return el;
}
function button(cls, txt, fn) {
  const el = element("button", cls, txt);
  el.type = "button";
  el.onclick = fn;
  return el;
}
function pipType(c) {
  return c.rank === 14 ? "big" : c.rank === 13 ? "small" : pips[c.suit];
}
function cardLabel(c) {
  return DDZ.ranks[c.rank] + (c.rank < 13 ? " " + suitMarks[c.suit] : "");
}
function isRed(c) {
  return c.rank === 14 || (c.rank < 13 && c.suit % 2 === 1);
}
// Each rank and suit is reusable vector artwork, including the compact deck.
function cardGlyph(value, cls = "") {
  const ns = "http://www.w3.org/2000/svg";
  const [box, outline] = CARD_GLYPHS[value];
  const [, , width, height] = box.split(" ").map(Number);
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "card-glyph " + cls);
  svg.setAttribute("viewBox", box);
  svg.setAttribute("height", "1em");
  svg.setAttribute("width", width / height + "em");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", outline);
  svg.append(path);
  return svg;
}
function moveArtwork(move) {
  const label = moveName(move);
  const span = element("span", "move-art");
  if (move.length) {
    span.setAttribute("role", "img");
    span.setAttribute("aria-label", label);
    for (const mark of label.split(" ")) span.append(cardGlyph(mark));
  } else span.textContent = label;
  return span;
}
function makeFace(c, interactive) {
  const el = element(
    interactive ? "button" : "span",
    "playing-card" + (isRed(c) ? " red" : "") + (c.rank >= 13 ? " joker" : ""),
  );
  const name = DDZ.ranks[c.rank];
  el.setAttribute("aria-label", cardLabel(c));
  const rank = cardGlyph(c.rank >= 13 ? name + "竖" : name, "corner-rank");
  if (name === "10") el.classList.add("ten");
  const suit = cardGlyph(c.rank >= 13 ? "★" : suitMarks[c.suit], "corner-suit");
  const art = element("img", "pip-art");
  art.src = "assets/pips/" + pipType(c) + ".webp";
  art.alt = "";
  art.draggable = false;
  el.append(rank, suit, art);
  if (interactive) {
    el.type = "button";
    el.setAttribute("aria-pressed", String(state.selected.has(c.id)));
    el.classList.toggle("picked", state.selected.has(c.id));
    el.onclick = () => {
      const set = state.selected;
      if (set.has(c.id)) set.delete(c.id);
      else set.add(c.id);
      el.classList.toggle("picked", set.has(c.id));
      el.setAttribute("aria-pressed", String(set.has(c.id)));
      if (state.feedback) {
        state.feedback = "";
        renderFeedback();
      }
    };
  }
  return el;
}
function ghost(side) {
  const el = button("ghost " + side + "-ghost", "", () => openEditor(side));
  el.setAttribute("aria-label", (side === "me" ? "我方" : "地主") + "输入手牌");
  el.innerHTML = '<span aria-hidden="true">+</span>';
  return el;
}
function renderHand(side) {
  const g = state.game,
    hand = g?.hands[side] || [],
    box = $(side + "-hand");
  box.replaceChildren();
  if (!g) {
    box.append(ghost(side));
    return;
  }
  if (!hand.length) return;
  const row = element("div", side === "me" ? "my-row" : "fan");
  const interactive = g.turn === side && isManualTurn(g) && !g.winner && !g.mustPass;
  for (const card of hand)
    row.append(makeFace(card, interactive));
  box.append(row);
  if (side === "landlord") layoutFan();
  else layoutMyCards();
}
function layoutFan() {
  const fan = document.querySelector(".fan");
  if (!fan) return;
  const n = fan.children.length,
    sprite = $("opponent").clientWidth,
    board = $("table").clientWidth;
  const width = Math.round(sprite * (n <= 2 ? 0.25 : 0.225));
  $("opponent").classList.toggle("wide-fan", n > 9);
  const maxFan = Math.min(
    board - (innerWidth < 600 ? 22 : 72),
    Math.max(sprite * 0.75, n * 27 + width),
  );
  const step = n === 1 ? 0 : Math.min(width * 0.69, (maxFan - width) / (n - 1));
  fan.style.setProperty("--cw", width + "px");
  [...fan.children].forEach((c, i) => {
    const v = n === 1 ? 0 : (i / (n - 1) - 0.5) * 2;
    c.style.setProperty("--offset", (i - (n - 1) / 2) * step + "px");
    c.style.setProperty("--tilt", v * Math.min(n > 9 ? 5 : 14, n * 2) + "deg");
    c.style.setProperty("--drop", v * v * Math.min(9, n * 1.5) + "px");
  });
}
function layoutMyCards() {
  const row = document.querySelector(".my-row");
  if (!row) return;
  const width = parseFloat(getComputedStyle(row).getPropertyValue("--cw")),
    n = row.children.length;
  const viewport = $("me-hand").clientWidth - 18;
  const step =
    n === 1
      ? 0
      : Math.min(
          width + 4,
          Math.max(innerWidth < 600 ? 25 : 30, (viewport - width) / (n - 1)),
        );
  row.style.setProperty("--step", step + "px");
  row.style.width = width + (n - 1) * step + "px";
}
let renderedPreset;
function renderPresets() {
  if (renderedPreset === state.preset) return;
  renderedPreset = state.preset;
  const box = $("cases");
  box.replaceChildren();
  presets.forEach((p, i) => {
    const item = button(
      "case" + (state.preset === i ? " active" : ""),
      "",
      () => selectPreset(i),
    );
    item.setAttribute("aria-label", "载入" + p.name);
    item.setAttribute(
      "aria-description",
      "地主 " + p.landlord + "，我方 " + p.me,
    );
    item.setAttribute("aria-pressed", String(state.preset === i));
    const head = element("div", "case-head");
    head.append(
      element("strong", "", p.name),
      element("span", "case-action", state.preset === i ? "✓" : "›"),
    );
    item.append(head);
    const hands = pairOfHands(p.me, p.landlord);
    for (const side of ["landlord", "me"]) {
      const line = element("div", "case-line"),
        cards = element("span", "case-cards");
      for (const c of hands[side]) {
        const tile = element(
          "span",
          "tiny-card" +
            (isRed(c) ? " red" : "") +
            (c.rank >= 13 ? " joker" : ""),
        );
        tile.append(
          cardGlyph(DDZ.ranks[c.rank], "mini-rank"),
          cardGlyph(c.rank < 13 ? suitMarks[c.suit] : "★", "mini-suit"),
        );
        cards.append(tile);
      }
      line.append(element("span", "seat", labels[side]), cards);
      item.append(line);
    }
    box.append(item);
  });
}
function render() {
  const g = state.game;
  if (g) {
    g.mustPass = !g.winner && isManualTurn(g) && g.previous !== null &&
      !DDZ.legalMoves(ranks(g.hands[g.turn]), g.previous).some((reply) => reply.length);
  }
  $("control-landlord").setAttribute("aria-pressed", String(state.manualLandlord));
  $("edit-open").querySelector("span").textContent = g
    ? "更换手牌"
    : "输入手牌";
  $("lead").querySelector("span").textContent =
    state.lead === "me" ? "我方先手" : "对方先手";
  $("judge").disabled = !g;
  $("restart").disabled = !g;
  $("hint").disabled = !g || Boolean(g.winner);
  $("hint").setAttribute("aria-pressed", String(state.hints));
  renderHand("landlord");
  renderHand("me");
  renderFooter();
  renderTrick();
  renderFeedback();
  renderPresets();
}
function renderFooter() {
  const box = $("player-footer"),
    g = state.game;
  box.replaceChildren();
  if (!g) {
    box.append(element("span", "your-label", "我方手牌"));
    return;
  }
  if (!g.winner && !g.mustPass) {
    const play = button("sun-btn", "出牌", playSelected);
    play.id = "play";
    play.disabled = !isManualTurn(g);
    box.append(play);
  }
  if (!g.winner) {
    const pass = button("felt-btn", "不出", () => humanMove([]));
    pass.id = "pass";
    pass.disabled = !isManualTurn(g) || !g.previous;
    box.append(pass);
  }
  const undo = button("felt-btn", "撤回", undoMove);
  undo.id = "undo";
  undo.title = "回到上一次手动出牌或不出之前";
  undo.disabled = !state.undoStack.length;
  box.append(undo);
}
function renderTrick() {
  const g = state.game,
    note = $("turn-note"),
    box = $("recent");
  note.hidden = !g;
  box.hidden = !g?.history.length;
  $("record").hidden = !g?.history.length;
  $("history").replaceChildren(
    ...(g?.history || []).map((h) => {
      const line = element("li", "", labels[h.side] + "　");
      line.append(moveArtwork(h.move));
      return line;
    }),
  );
  box.replaceChildren();
  if (!g) return;
  note.textContent = g.winner
    ? labels[g.winner] + "获胜"
    : isManualTurn(g)
      ? "轮到" + labels[g.turn] + (g.previous ? "跟牌" : "出牌")
      : "地主思考中…";
  for (const play of g.history.slice(-2)) {
    const group = element("div", "trick-group");
    group.append(element("span", "trick-seat", labels[play.side]));
    if (!play.played.length) group.append(element("b", "pass-word", "不出"));
    else {
      const lane = element("span", "trick-cards");
      for (const c of play.played) {
        const tile = element("span", "trick-card" + (isRed(c) ? " red" : ""));
        tile.setAttribute("role", "img");
        tile.setAttribute("aria-label", DDZ.ranks[c.rank]);
        tile.append(cardGlyph(DDZ.ranks[c.rank]));
        lane.append(tile);
      }
      group.append(lane);
    }
    box.append(group);
  }
}
function syncAnalysis() {
  const panel = $("analysis");
  const wasHidden = panel.hidden;
  panel.hidden = $("feedback").hidden && $("strategies").hidden;
  if (wasHidden && !panel.hidden && matchMedia("(max-width:849px)").matches) {
    requestAnimationFrame(() => {
      if (!panel.hidden && panel.getBoundingClientRect().top > innerHeight - 70)
        panel.scrollIntoView({
          block: "nearest",
          behavior: matchMedia("(prefers-reduced-motion:reduce)").matches
            ? "instant"
            : "smooth",
        });
    });
  }
}
function renderFeedback() {
  const el = $("feedback");
  el.hidden = !state.feedback;
  el.textContent = state.feedback;
  syncAnalysis();
}
async function judge() {
  const g = state.game;
  if (!g) return;
  if (g.winner) {
    state.feedback = "本局已结束，" + labels[g.winner] + "获胜。";
    renderFeedback();
    return;
  }
  if (jobs.has("judge")) {
    stopJob("judge");
    judgeRun++;
    state.feedback = "";
    renderFeedback();
    return;
  }
  const token = ++judgeRun,
    side = g.turn;
  state.feedback = "正在推演当前局面…";
  renderFeedback();
  try {
    const result = await engineQuery(
      "judge",
      g.hands[side],
      g.hands[other(side)],
      g.previous,
    );
    if (token !== judgeRun) return;
    state.feedback =
      "当前局面 · " + labels[result.win ? side : other(side)] + "必胜";
  } catch (e) {
    if (e.name === "AbortError") return;
    state.feedback = "搜索未完成，请重新判定。";
  }
  renderFeedback();
}
function playSelected() {
  const g = state.game;
  const selected = g.hands[g.turn].filter((c) => state.selected.has(c.id));
  if (!selected.length) {
    state.feedback = "先点选要出的手牌。";
    renderFeedback();
    return;
  }
  humanMove(ranks(selected), selected);
}
function humanMove(move, chosen) {
  const g = state.game;
  if (!g || !isManualTurn(g) || g.winner) return;
  if (!DDZ.isLegal(ranks(g.hands[g.turn]), move, g.previous)) {
    state.feedback = g.previous
      ? "这手牌压不住上家，请重新选牌或不出。"
      : "这些牌不能组成一手，请重新选牌。";
    renderFeedback();
    return;
  }
  // commitMove replaces each hand array and appends to the history.
  state.undoStack.push({ ...g, hands: { ...g.hands }, history: g.history.slice() });
  commitMove(g.turn, move, chosen);
}
function undoMove() {
  const previous = state.undoStack.pop();
  if (!previous) return;
  cancelAll();
  judgeRun++;
  state.game = previous;
  if (previous.turn === "landlord") state.manualLandlord = true;
  state.selected.clear();
  state.feedback = "";
  render();
  nextTurn();
}
function commitMove(side, move, chosen) {
  const g = state.game;
  stopJob("hint");
  stopJob("judge");
  judgeRun++;
  state.selected.clear();
  state.feedback = "";
  const hand = g.hands[side];
  if (!chosen) {
    chosen = [];
    for (const r of move) {
      const card = hand.find((c) => c.rank === r && !chosen.includes(c));
      chosen.push(card);
    }
  }
  g.hands[side] = hand.filter((c) => !chosen.includes(c));
  g.history.push({ side, move: move.slice(), played: chosen.slice() });
  g.previous = move.length ? move : null;
  if (!g.hands[side].length) g.winner = side;
  else g.turn = other(side);
  render();
  nextTurn();
}
function nextTurn() {
  updateHints();
  if (state.game && !state.game.winner && !isManualTurn(state.game))
    opponentMove();
}
async function opponentMove() {
  const g = state.game;
  const run = ++opponentRun;
  try {
    const [result] = await Promise.all([
      engineQuery("opponent", g.hands.landlord, g.hands.me, g.previous),
      new Promise((r) => setTimeout(r, 520)),
    ]);
    if (run === opponentRun && state.game === g && !g.winner && !isManualTurn(g))
      commitMove("landlord", result.best);
  } catch (e) {
    if (e.name === "AbortError" || state.game !== g || run !== opponentRun) return;
    state.feedback = "地主的搜索未完成。";
    renderFeedback();
    $("feedback").append(button("quiet-btn", "重试", opponentMove));
  }
}
const desktopHints = matchMedia("(min-width: 850px)");
desktopHints.addEventListener("change", () => {
  if (!$("strategies").hidden && $("strategies").querySelector(".chips"))
    displayHintMoves();
});
function displayHintMoves() {
  const moves = state.hintMoves,
    side = state.game.turn,
    box = $("strategies");
  box.replaceChildren();
  const heading = document.createElement("h3");
  heading.textContent =
    labels[side] +
    "的必胜走法" +
    (moves.length ? " · " + moves.length + " 种" : "");
  box.append(heading);
  if (!moves.length) {
    const p = document.createElement("p");
    p.textContent = "对方应对正确时，当前没有必胜走法。";
    box.append(p);
    return;
  }
  const chips = document.createElement("div");
  chips.className = "chips";
  const visibleMoves = desktopHints.matches ? moves : moves.slice(0, state.hintLimit);
  for (const move of visibleMoves) {
    const chip = button("strategy-chip", "", () => humanMove(move));
    chip.title = move.length ? "打出 " + moveName(move) : "不出";
    chip.setAttribute("aria-label", chip.title);
    chip.append(moveArtwork(move));
    chips.append(chip);
  }
  box.append(chips);
  if (moves.length > visibleMoves.length)
    box.append(
      button("quiet-btn", "显示更多", () => {
        state.hintLimit += 24;
        displayHintMoves();
      }),
    );
}
let hintVersion = 0;
async function updateHints() {
  const version = ++hintVersion;
  stopJob("hint");
  const box = $("strategies"),
    g = state.game,
    show = state.hints && g && !g.winner && !g.mustPass;
  box.hidden = !show;
  syncAnalysis();
  if (!show) return;
  if (!isManualTurn(g)) {
    box.textContent = "地主正在出牌，随后显示我方走法。";
    return;
  }
  box.textContent = "正在推演必胜走法…";
  const side = g?.turn || state.lead,
    hands = g.hands;
  try {
    const result = await engineQuery(
      "hint",
      hands[side],
      hands[other(side)],
      g?.previous || null,
      true,
    );
    if (hintVersion !== version) return;
    state.hintMoves = result.winningMoves;
    state.hintLimit = 24;
    displayHintMoves();
  } catch (e) {
    if (e.name !== "AbortError" && hintVersion === version)
      box.textContent = "搜索未完成，可关闭提示后重试。";
  }
}

function createEditor() {
  const panels = $("edit-panels");
  for (const side of sideList) {
    const panel = element("section", "edit-side"),
      head = element("div", "field-head");
    const label = element("label", "field-label", labels[side] + "手牌");
    label.htmlFor = "edit-" + side;
    const count = element("span", "count");
    count.id = "count-" + side;
    const clear = button("clear", "清空", () => {
      $("edit-" + side).value = "";
      refreshEditor();
    });
    head.append(label, count, clear);
    const input = element("input", "hand-input");
    input.id = label.htmlFor;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = "例如：3 3 10 J Q A 2 大王";
    input.oninput = refreshEditor;
    const grid = element("div", "picker");
    grid.id = "picker-" + side;
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", labels[side] + "点选牌");
    DDZ.ranks.forEach((r, rank) => {
      const key = button("pick-card", "", () => pickRank(side, rank));
      key.dataset.rank = rank;
      const text = cardGlyph(r, "picker-rank"),
        pip = element("img", "picker-pip");
      pip.src =
        "assets/pips/" +
        (rank < 13 ? "heart" : rank === 13 ? "small" : "big") +
        ".webp";
      pip.alt = "";
      const qty = element("span", "quantity");
      qty.hidden = true;
      key.append(text, pip, qty);
      grid.append(key);
    });
    panel.append(head, input, grid);
    panels.append(panel);
  }
}
function setEditError(msg) {
  $("edit-error").textContent = msg;
  $("edit-error").hidden = !msg;
}
function refreshEditor() {
  const parsed = {},
    counts = {};
  let error = "";
  for (const side of sideList) {
    const field = $("edit-" + side);
    try {
      parsed[side] = readRanks(field.value);
      field.setAttribute("aria-invalid", "false");
    } catch (e) {
      parsed[side] = [];
      field.setAttribute("aria-invalid", "true");
      error = labels[side] + "：" + e.message;
    }
    counts[side] = Array(15).fill(0);
    for (const r of parsed[side]) counts[side][r]++;
    $("count-" + side).textContent = parsed[side].length + " 张";
  }
  for (const side of sideList) {
    [...$("picker-" + side).children].forEach((key, rank) => {
      const cap = rank < 13 ? 4 : 1,
        n = counts[side][rank],
        available = cap - counts[other(side)][rank];
      if (n > available && !error)
        error = "双方的" + DDZ.ranks[rank] + "合计最多" + cap + "张。";
      key.disabled = available <= 0 && n === 0;
      key.classList.toggle("chosen", n > 0);
      key.setAttribute(
        "aria-label",
        labels[side] + " " + DDZ.ranks[rank] + "，已选 " + n + " 张",
      );
      const qty = key.querySelector(".quantity");
      qty.replaceChildren();
      if (n) for (const digit of String(n)) qty.append(cardGlyph(digit));
      qty.hidden = !n;
    });
  }
  setEditError(error);
  $("confirm").disabled =
    Boolean(error) || sideList.some((s) => !parsed[s].length);
}
function pickRank(side, rank) {
  try {
    const own = readRanks($("edit-" + side).value),
      theirs = readRanks($("edit-" + other(side)).value);
    const capacity =
      (rank < 13 ? 4 : 1) - theirs.filter((r) => r === rank).length;
    const count = own.filter((r) => r === rank).length;
    const changed =
      count >= capacity ? own.filter((r) => r !== rank) : [...own, rank];
    $("edit-" + side).value = rankText(changed.sort((a, b) => a - b));
    refreshEditor();
  } catch (e) {
    setEditError(e.message);
  }
}
function openEditor(side = "landlord") {
  for (const s of sideList)
    $("edit-" + s).value = rankText(ranks(state.hands[s]));
  $("editor-title").textContent = hasDeal() ? "更换手牌" : "输入手牌";
  refreshEditor();
  $("editor").showModal();
  if (matchMedia("(pointer: fine)").matches)
    $("edit-" + side).focus({ preventScroll: true });
  else
    $("edit-" + side)
      .closest("section")
      .scrollIntoView({ block: "nearest" });
}
$("edit-form").onsubmit = (e) => {
  e.preventDefault();
  try {
    const hands = pairOfHands($("edit-me").value, $("edit-landlord").value);
    $("editor").close();
    startDeal(hands, state.lead, null);
  } catch (err) {
    setEditError(err.message);
  }
};
$("swap").onclick = () => {
  const a = $("edit-me"),
    b = $("edit-landlord");
  [a.value, b.value] = [b.value, a.value];
  refreshEditor();
};
$("edit-open").onclick = () => openEditor();
$("lead").onclick = toggleFirst;
$("control-landlord").onclick = () => {
  state.manualLandlord = !state.manualLandlord;
  opponentRun++;
  stopJob("opponent");
  state.selected.clear();
  state.feedback = "";
  render();
  nextTurn();
};
$("restart").onclick = () => {
  if (hasDeal()) startDeal(state.hands, state.lead, state.preset);
};
// The manual play button needs the selection intact when its click runs.
document.addEventListener(
  "click",
  (event) => {
    if (
      !state.selected.size ||
      event.target.closest(
        "button.playing-card, #play, dialog",
      )
    )
      return;
    state.selected.clear();
    for (const card of $("table").querySelectorAll(".playing-card.picked")) {
      card.classList.remove("picked");
      card.setAttribute("aria-pressed", "false");
    }
  },
  true,
);
$("judge").onclick = judge;
$("hint").onclick = () => {
  state.hints = !state.hints;
  $("hint").setAttribute("aria-pressed", String(state.hints));
  updateHints();
};
$("rules-open").onclick = () => $("rules").showModal();
document
  .querySelectorAll("[data-close]")
  .forEach((b) => (b.onclick = () => b.closest("dialog").close()));
document.querySelectorAll("dialog").forEach(
  (d) =>
    (d.onclick = (e) => {
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        d.close();
    }),
);
new ResizeObserver(() => {
  layoutMyCards();
  layoutFan();
}).observe($("table"));
createEditor();
for (const preset of presets.filter((p) => p.source)) {
  const link = element("a", "", preset.name);
  link.href = preset.source;
  link.target = "_blank";
  link.rel = "noopener";
  const item = document.createElement("li");
  item.append(link);
  $("puzzle-sources").append(item);
}
render();
