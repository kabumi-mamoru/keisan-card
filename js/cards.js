// カードの生成・練習の進行・入力の検証。画面には依存しない。

export const DEFAULT_COUNT = 40;
export const MAX_MISSES = 3;

const SYMBOLS = { add: "+", sub: "−", mul: "×" };

export const KINDS = {
  "add-easy": { op: "add", accepts: (a, b) => a + b <= 10 },
  "add-carry": { op: "add", accepts: (a, b) => a + b >= 11 },
  "sub-easy": { op: "sub", accepts: (a, b) => a <= 10 && a - b >= 1 },
  "sub-borrow": { op: "sub", accepts: (a, b) => a >= 11 && a - b >= 1 && a - b <= 9 },
  "mul": { op: "mul", accepts: () => true },
};

/** 1 組のカードを「じゅんばん」の並びで作る。dan は九九のときだけ使う(1〜9 または "all")。 */
export function buildDeck(kindId, dan = "all") {
  const kind = KINDS[kindId];
  const maxA = kind.op === "sub" ? 18 : 9;
  const deck = [];
  for (let a = 1; a <= maxA; a++) {
    if (kind.op === "mul" && dan !== "all" && a !== Number(dan)) continue;
    for (let b = 1; b <= 9; b++) {
      if (kind.accepts(a, b)) deck.push({ op: kind.op, a, b });
    }
  }
  return deck;
}

export function answerOf({ op, a, b }) {
  if (op === "add") return a + b;
  if (op === "sub") return a - b;
  return a * b;
}

export function formulaOf({ op, a, b }) {
  return `${a} ${SYMBOLS[op]} ${b}`;
}

export function shuffle(items, random = Math.random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function pickCards(deck, count, order) {
  return (order === "random" ? shuffle(deck) : deck).slice(0, count);
}

/** 全角数字を半角にそろえる。 */
function normalize(text) {
  return String(text).normalize("NFKC").trim();
}

/** もんだいのかず。1〜max の整数なら数値、それ以外は null。 */
export function parseCount(text, max) {
  const value = normalize(text);
  if (!/^\d{1,3}$/.test(value)) return null;
  const count = Number(value);
  return count >= 1 && count <= max ? count : null;
}

/** おとなの ばんごう(端末の時計での今日の日付 MMDD)と一致するか。 */
export function isAdultCode(text, now = new Date()) {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return normalize(text) === month + day;
}

export function serializeCard({ op, a, b }) {
  return JSON.stringify({ op, a, b });
}

/** 保存していた式を読む。実在するカードでなければ null。 */
export function parseSavedCard(text) {
  try {
    const saved = JSON.parse(text);
    for (const kindId of Object.keys(KINDS)) {
      const found = buildDeck(kindId).find(
        (card) => card.op === saved.op && card.a === saved.a && card.b === saved.b,
      );
      if (found) return found;
    }
  } catch {
    // 壊れた値は、下で null として扱う
  }
  return null;
}

/** 1 回分の練習の進行。 */
export class Session {
  constructor(cards) {
    this.entries = cards.map((card) => ({ card, misses: 0, totalMisses: 0, stopped: false }));
    this.queue = [...this.entries];
    this.locked = false;
  }

  get current() {
    return this.queue[0] ?? null;
  }

  get remaining() {
    return this.queue.length;
  }

  answer(correct) {
    if (this.locked || !this.current) return;
    if (correct) {
      this.queue.shift();
      return;
    }
    const entry = this.current;
    entry.misses++;
    entry.totalMisses++;
    if (entry.misses >= MAX_MISSES) {
      entry.stopped = true;
      this.locked = true;
    } else {
      this.queue.push(this.queue.shift());
    }
  }

  /** 大人の承認。まちがいの回数を 0 に戻し、束の最後に入れる。 */
  approve() {
    if (!this.locked) return;
    this.current.misses = 0;
    this.queue.push(this.queue.shift());
    this.locked = false;
  }
}
