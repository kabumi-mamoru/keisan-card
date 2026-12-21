import {
  KINDS, Session, answerOf, buildDeck, formulaOf, isAdultCode,
  parseCount, parseSavedCard, pickCards, serializeCard,
} from "../js/cards.js";

export async function runCardTests(test, equal) {
  const inRange = {
    "add-easy": (c) => answerOf(c) >= 2 && answerOf(c) <= 10,
    "add-carry": (c) => answerOf(c) >= 11 && answerOf(c) <= 18,
    "sub-easy": (c) => c.a <= 10 && answerOf(c) >= 1,
    "sub-borrow": (c) => c.a >= 11 && c.a <= 18 && answerOf(c) >= 1 && answerOf(c) <= 9,
    "mul": (c) => c.a <= 9,
  };
  const sizes = { "add-easy": 45, "add-carry": 36, "sub-easy": 45, "sub-borrow": 36, "mul": 81 };

  for (const id of Object.keys(KINDS)) {
    await test(`${id}: 枚数・範囲・重複なし`, () => {
      const deck = buildDeck(id);
      equal(deck.length, sizes[id], "枚数");
      equal(new Set(deck.map(formulaOf)).size, deck.length, "重複なし");
      equal(deck.every((c) => c.a >= 1 && c.b >= 1 && c.b <= 9 && inRange[id](c)), true, "範囲");
    });
  }

  await test("九九は、だんごとに 9 枚", () => {
    for (let dan = 1; dan <= 9; dan++) {
      const deck = buildDeck("mul", String(dan));
      equal(deck.map(answerOf), [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => dan * n));
    }
  });

  await test("式と答え", () => {
    equal(formulaOf({ op: "sub", a: 13, b: 5 }), "13 − 5");
    equal(answerOf({ op: "sub", a: 13, b: 5 }), 8);
    equal(answerOf({ op: "add", a: 7, b: 5 }), 12);
    equal(answerOf({ op: "mul", a: 7, b: 8 }), 56);
  });

  await test("じゅんばん・ばらばらの切り出し", () => {
    const deck = buildDeck("add-easy");
    equal(pickCards(deck, 3, "ordered").map(formulaOf), ["1 + 1", "1 + 2", "1 + 3"]);
    equal(new Set(pickCards(deck, 40, "random").map(formulaOf)).size, 40);
    const all = pickCards(deck, 45, "random").map(formulaOf);
    equal([...all].sort(), deck.map(formulaOf).sort(), "全部");
    equal(formulaOf(deck[0]), "1 + 1", "元の組を変えない");
  });

  await test("もんだいのかずの検証", () => {
    equal(["1", "36", " 12 ", "\uff11\uff12"].map((t) => parseCount(t, 36)), [1, 36, 12, 12]);
    equal(["", "0", "37", "1.5", "-1", "1e1", "abc", "9999"].map((t) => parseCount(t, 36)),
      Array(8).fill(null));
  });

  await test("おとなの ばんごう(MMDD)", () => {
    const jan5 = new Date(2026, 0, 5, 23, 59);
    equal(["0105", "\uff10\uff11\uff10\uff15"].map((t) => isAdultCode(t, jan5)), [true, true]);
    equal(["", "105", "0501", "0106", "01055", "01/05"].map((t) => isAdultCode(t, jan5)),
      Array(6).fill(false));
    equal(isAdultCode("1231", new Date(2026, 11, 31)), true);
  });

  await test("保存した式の検証", () => {
    const card = { op: "sub", a: 13, b: 5 };
    equal(parseSavedCard(serializeCard(card)), card);
    const broken = [null, "", "{", "null", "[]", '{"op":"add","a":10,"b":5}',
      '{"op":"sub","a":3,"b":5}', '{"op":"add","a":"7","b":5}', '{"op":"x","a":1,"b":1}'];
    equal(broken.map(parseSavedCard), broken.map(() => null));
  });

  await test("3 回まちがえると止まり、承認すると 0 に戻って束の最後に入る", () => {
    const session = new Session(pickCards(buildDeck("add-easy"), 2, "ordered"));
    const first = session.current;
    session.answer(false);
    equal(session.current === first, false, "束の最後に戻る");
    session.answer(true);
    session.answer(false);
    equal([first.misses, session.locked], [2, false], "2 回目");
    session.answer(false);
    equal([first.misses, session.locked, session.remaining], [3, true, 1], "3 回目");
    session.answer(true);
    equal(session.remaining, 1, "止まっている間は進まない");
    session.approve();
    equal([first.misses, first.totalMisses, first.stopped, session.locked], [0, 3, true, false], "承認後");
    session.answer(true);
    equal([session.remaining, session.current], [0, null], "終了");
  });

  await test("承認したカードは、ほかのカードのあとに出る", () => {
    const session = new Session(pickCards(buildDeck("add-easy"), 3, "ordered"));
    const first = session.current;
    first.misses = 2;
    session.answer(false);
    session.approve();
    equal(session.queue.indexOf(first), 2);
  });
}
