// 画面の切り替えと操作。

import {
  DEFAULT_COUNT, MAX_MISSES, Session, answerOf, buildDeck, formulaOf, isAdultCode,
  parseCount, parseSavedCard, pickCards, serializeCard, shuffle,
} from "./cards.js";

const LOCK_KEY = "keisan-card:lock";
const SCREENS = ["select", "practice", "lock", "result"];
const $ = (id) => document.getElementById(id);

let session = null;
let order = "random";
let flipped = false;
let countEdited = false;
let startedAt = 0;
let lockedAt = 0;
let waitedMs = 0;

function show(screen) {
  for (const id of SCREENS) $(id).hidden = id !== screen;
  window.scrollTo(0, 0);
}

// ---- 承認待ちの保存(保存できない環境でも、練習は続けられるようにする) ----

function loadLock() {
  try {
    return localStorage.getItem(LOCK_KEY);
  } catch {
    return null;
  }
}

function saveLock(card) {
  try {
    localStorage.setItem(LOCK_KEY, serializeCard(card));
  } catch {
    // 保存できないときは、この画面を開いている間だけ止める
  }
}

function clearLock() {
  try {
    localStorage.removeItem(LOCK_KEY);
  } catch {
    // 保存できない環境では、消すものもない
  }
}

// ---- えらぶ画面 ----

const chosen = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
const chosenDeck = () => buildDeck(chosen("kind"), chosen("dan"));

function updateCount() {
  const max = chosenDeck().length;
  const valid = parseCount($("count").value, max) !== null;
  $("count-help").textContent = valid
    ? `${max}まで えらべるよ`
    : `1 から ${max} までの かずを いれてね`;
  $("count-help").classList.toggle("error", !valid);
  $("count").setAttribute("aria-invalid", String(!valid));
  $("start").disabled = !valid;
}

function setCount(value) {
  $("count").value = String(value);
  updateCount();
}

function onDeckChange() {
  $("dan-field").hidden = chosen("kind") !== "mul";
  const max = chosenDeck().length;
  if (!countEdited) {
    setCount(Math.min(DEFAULT_COUNT, max));
  } else if (parseCount($("count").value, 999) > max) {
    setCount(max);
  } else {
    updateCount();
  }
}

function stepCount(step) {
  const max = chosenDeck().length;
  const current = parseCount($("count").value, 999) ?? 1;
  countEdited = true;
  setCount(Math.min(max, Math.max(1, current + step)));
}

function showSelect() {
  session = null;
  onDeckChange();
  show("select");
}

// ---- カード画面 ----

function start(cards) {
  const savedLock = loadLock(); // 別のタブで止まっているとき
  if (savedLock !== null) {
    session = null;
    showLock(parseSavedCard(savedLock));
    return;
  }
  session = new Session(cards);
  startedAt = performance.now();
  waitedMs = 0;
  show("practice");
  renderCard();
}

function renderCard() {
  const { card, misses } = session.current;
  flipped = false;
  $("remaining").textContent = String(session.remaining);
  $("card").className = `card ${card.op}`;
  $("formula").textContent = formulaOf(card);
  $("answer").textContent = "";
  $("misses").textContent = "×".repeat(misses);
  if (misses > 0) {
    $("misses").setAttribute("role", "img");
    $("misses").setAttribute("aria-label", `まちがい ${misses}かい`);
  } else {
    $("misses").removeAttribute("role");
    $("misses").removeAttribute("aria-label");
  }
  $("hint").textContent = "こたえを いって タップしてね";
  $("right").disabled = true;
  $("wrong").disabled = true;
  $("card").focus({ preventScroll: true });
}

function flip() {
  if (flipped) return;
  flipped = true;
  $("card").classList.add("flipped");
  $("answer").textContent = ` = ${answerOf(session.current.card)}`;
  $("hint").textContent = "こたえは あっていたかな?";
  $("right").disabled = false;
  $("wrong").disabled = false;
}

function judge(correct) {
  if (!flipped) return;
  session.answer(correct);
  if (session.locked) {
    lockedAt = performance.now();
    saveLock(session.current.card);
    showLock(session.current.card);
    if ($("sound").checked) playChime();
  } else if (session.current) {
    renderCard();
  } else {
    showResult();
  }
}

// ---- おとなの かくにん画面 ----

/** 音声ファイルを使わず「ピン・ポン」と鳴らす。鳴らせない環境では何もしない。 */
function playChime() {
  try {
    const audio = new window.AudioContext();
    for (const [frequency, delay] of [[988, 0], [784, 0.35]]) {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      const at = audio.currentTime + delay;
      oscillator.type = "triangle";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.6, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.8);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(at);
      oscillator.stop(at + 0.8);
    }
    setTimeout(() => audio.close(), 2000);
  } catch {
    // 音が出なくても、画面で知らせる
  }
}

function showLock(card) {
  $("lock-formula").textContent = card ? `${formulaOf(card)} = ${answerOf(card)}` : "";
  $("lock-formula").hidden = !card;
  $("code").value = "";
  $("lock-error").textContent = "";
  show("lock");
  $("lock-title").focus();
}

function approve(event) {
  event.preventDefault();
  const accepted = isAdultCode($("code").value);
  $("code").value = "";
  if (!accepted) {
    $("lock-error").textContent = "ばんごうが ちがいます";
    $("code").focus();
    return;
  }
  clearLock();
  if (!session) {
    showSelect(); // 開き直したあとは、途中経過がない
    return;
  }
  waitedMs += performance.now() - lockedAt;
  session.approve();
  show("practice");
  renderCard();
}

// ---- けっか画面 ----

function formatTime(ms) {
  const seconds = Math.max(1, Math.round(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes}ふん ${seconds % 60}びょう` : `${seconds}びょう`;
}

function renderMissed(name, entries) {
  $(`${name}-section`).hidden = entries.length === 0;
  $(`${name}-list`).replaceChildren(...entries.map(({ card, totalMisses }) => {
    const item = document.createElement("li");
    const formula = document.createElement("b");
    formula.textContent = `${formulaOf(card)} = ${answerOf(card)}`;
    item.append(formula, ` まちがい ${totalMisses}かい`);
    return item;
  }));
}

function showResult() {
  const { entries } = session;
  $("result-count").textContent = String(entries.length);
  $("result-time").textContent = formatTime(performance.now() - startedAt - waitedMs);
  renderMissed("stopped", entries.filter((entry) => entry.stopped));
  renderMissed("missed", entries.filter((entry) => !entry.stopped && entry.totalMisses > 0));
  show("result");
  $("result-title").focus();
}

// ---- 操作の登録 ----

for (let dan = 1; dan <= 9; dan++) {
  const label = $("dans").firstElementChild.cloneNode(true);
  const input = label.querySelector("input");
  input.value = String(dan);
  input.checked = false;
  label.querySelector("span").textContent = `${dan}のだん`;
  $("dans").append(label);
}
document.querySelector('input[name="dan"][value="all"]').checked = true;

for (const input of document.querySelectorAll('input[name="kind"], input[name="dan"]')) {
  input.addEventListener("change", onDeckChange);
}
$("count").addEventListener("input", () => {
  countEdited = true;
  updateCount();
});
$("count-minus").addEventListener("click", () => stepCount(-1));
$("count-plus").addEventListener("click", () => stepCount(1));
$("count-all").addEventListener("click", () => {
  countEdited = true;
  setCount(chosenDeck().length);
});
$("select-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const deck = chosenDeck();
  const count = parseCount($("count").value, deck.length);
  if (count === null) return;
  order = chosen("order");
  start(pickCards(deck, count, order));
});

$("card").addEventListener("click", flip);
$("right").addEventListener("click", () => judge(true));
$("wrong").addEventListener("click", () => judge(false));
$("quit").addEventListener("click", showSelect);
$("lock-form").addEventListener("submit", approve);
$("again").addEventListener("click", () => {
  const cards = session.entries.map((entry) => entry.card);
  start(order === "random" ? shuffle(cards) : cards);
});
$("back").addEventListener("click", showSelect);

document.addEventListener("keydown", (event) => {
  if ($("practice").hidden || event.repeat) return;
  if (event.key === "ArrowRight") {
    event.preventDefault();
    judge(true);
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    judge(false);
  } else if (event.key === " " && !event.target.closest("button")) {
    event.preventDefault(); // ボタン上の Space は、ブラウザがクリックとして扱う
    flip();
  }
});

$("lock-reason").textContent = `おなじ もんだいを ${MAX_MISSES}かい まちがえたよ`;

const savedLock = loadLock();
if (savedLock !== null) {
  showLock(parseSavedCard(savedLock));
} else {
  showSelect();
}
