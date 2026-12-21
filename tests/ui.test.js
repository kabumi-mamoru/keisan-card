// 実際の画面を 360px 幅の iframe で操作するテスト。

const LOCK_KEY = "keisan-card:lock";

export async function runUiTests(test, equal) {
  const savedLock = localStorage.getItem(LOCK_KEY);
  localStorage.removeItem(LOCK_KEY);

  const frame = document.createElement("iframe");
  frame.style.cssText = "width:360px;height:740px";
  document.body.append(frame);
  const load = (go) => new Promise((resolve) => {
    frame.addEventListener("load", resolve, { once: true });
    go();
  });
  const reload = () => load(() => frame.contentWindow.location.reload());

  const $ = (id) => frame.contentDocument.getElementById(id);
  const click = (id) => $(id).click();
  const choose = (name, value) =>
    frame.contentDocument.querySelector(`input[name="${name}"][value="${value}"]`).click();
  const type = (id, value) => {
    $(id).value = value;
    $(id).dispatchEvent(new Event("input", { bubbles: true }));
  };
  const key = (value, target = frame.contentDocument.body) =>
    target.dispatchEvent(new frame.contentWindow.KeyboardEvent("keydown", { key: value, bubbles: true }));
  const screen = () => [...frame.contentDocument.querySelectorAll("main")]
    .filter((main) => !main.hidden).map((main) => main.id).join();
  const answer = (id) => { click("card"); click(id); };
  const submitCode = (code) => { $("code").value = code; $("lock-form").requestSubmit(); };
  const today = () => {
    const now = new Date();
    return String((now.getMonth() + 1) * 100 + now.getDate()).padStart(4, "0");
  };
  const fits = () => equal(frame.contentDocument.documentElement.scrollWidth <= 360, true, `${screen()} の横幅`);
  let chimes = 0;
  const countChimes = () => {
    frame.contentWindow.AudioContext = class { constructor() { chimes++; throw new Error("テスト用"); } };
  };
  const startWith = (count, kind = "add-easy") => {
    choose("kind", kind);
    choose("order", "ordered");
    type("count", String(count));
    click("start");
  };

  await load(() => { frame.src = "../index.html"; });

  await test("画面: 初期値は 40、組が 40 枚未満ならその枚数", () => {
    equal([screen(), $("count").value], ["select", "40"]);
    choose("kind", "add-carry");
    equal($("count").value, "36");
    choose("kind", "mul");
    equal([$("count").value, $("dan-field").hidden], ["40", false]);
    fits();
    choose("dan", "7");
    equal($("count").value, "9");
    choose("kind", "sub-easy");
    equal([$("count").value, $("dan-field").hidden], ["40", true]);
  });

  await test("画面: 範囲外の かずでは、はじめられない", () => {
    for (const bad of ["", "0", "46", "abc"]) {
      type("count", bad);
      equal($("start").disabled, true, bad);
      equal($("count-help").textContent, "1 から 45 までの かずを いれてね");
      $("select-form").requestSubmit();
      equal(screen(), "select");
    }
    click("count-all");
    equal([$("count").value, $("start").disabled], ["45", false]);
    click("count-plus");
    equal($("count").value, "45", "上限");
    choose("kind", "sub-borrow");
    equal($("count").value, "36", "上限に直す");
    click("count-minus");
    equal($("count").value, "35");
  });

  await test("画面: 裏返すまで採点できず、答えも出ない", () => {
    startWith(2);
    equal([screen(), $("remaining").textContent], ["practice", "2"]);
    equal([$("right").disabled, $("wrong").disabled, $("answer").textContent], [true, true, ""]);
    key("ArrowRight");
    equal($("remaining").textContent, "2");
    const top = $("right").getBoundingClientRect().top;
    click("card");
    equal($("right").getBoundingClientRect().top, top, "ボタンの位置が動かない");
    equal([$("answer").textContent, $("right").disabled], [" = 2", false]);
    fits();
  });

  await test("画面: まちがえたカードは最後に戻り、× が付く", () => {
    click("wrong");
    equal([$("formula").textContent, $("misses").textContent], ["1 + 2", ""]);
    answer("right");
    equal([$("formula").textContent, $("misses").textContent, $("remaining").textContent], ["1 + 1", "×", "1"]);
  });

  await test("画面: キーボードで最後まで進み、けっかが出る", () => {
    key(" ");
    equal($("answer").textContent, " = 2");
    key("ArrowRight");
    equal([screen(), $("result-count").textContent], ["result", "2"]);
    equal([$("stopped-section").hidden, $("missed-list").textContent], [true, "1 + 1 = 2 まちがい 1かい"]);
    fits();
    click("again");
    equal([screen(), $("remaining").textContent], ["practice", "2"]);
    click("quit");
    equal(screen(), "select");
  });

  await test("画面: 3 回目のまちがいで止まり、音が 1 回鳴る", () => {
    countChimes();
    startWith(1);
    answer("wrong");
    answer("wrong");
    equal([screen(), chimes], ["practice", 0]);
    answer("wrong");
    equal([screen(), chimes, $("lock-formula").textContent], ["lock", 1, "1 + 1 = 2"]);
    key("ArrowRight");
    key(" ");
    equal(screen(), "lock", "カード操作のキー");
    fits();
  });

  await test("画面: 今日の日付だけで進め、同じカードがまた出る", () => {
    for (const bad of ["", "0000", "9999"]) {
      submitCode(bad);
      equal([screen(), $("lock-error").textContent], ["lock", "ばんごうが ちがいます"]);
    }
    submitCode(today());
    equal([screen(), $("formula").textContent, $("misses").textContent], ["practice", "1 + 1", ""]);
    equal(localStorage.getItem(LOCK_KEY), null, "保存を消す");
    answer("right");
    equal([$("missed-section").hidden, $("stopped-list").textContent], [true, "1 + 1 = 2 まちがい 3かい"]);
    click("back");
  });

  await test("画面: 音をオフにすると鳴らない", () => {
    click("sound");
    startWith(1, "sub-borrow");
    for (let i = 0; i < 3; i++) answer("wrong");
    equal([screen(), chimes], ["lock", 1]);
  });

  await test("画面: 再読み込みしても止まったままで、承認後は戻らない", async () => {
    await reload();
    equal([screen(), $("lock-formula").textContent], ["lock", "11 − 2 = 9"]);
    submitCode(today());
    equal(screen(), "select");
    await reload();
    equal(screen(), "select");
  });

  await test("画面: 保存した値が壊れていても、式なしで止まる", async () => {
    localStorage.setItem(LOCK_KEY, "<b>x</b>");
    await reload();
    equal([screen(), $("lock-formula").hidden], ["lock", true]);
    submitCode(today());
    equal(screen(), "select");
  });

  await test("画面: 外部への通信がない", () => {
    const urls = frame.contentWindow.performance.getEntriesByType("resource").map((entry) => entry.name);
    equal(urls.filter((url) => new URL(url).origin !== location.origin), []);
  });

  frame.remove();
  if (savedLock !== null) localStorage.setItem(LOCK_KEY, savedLock);
}
