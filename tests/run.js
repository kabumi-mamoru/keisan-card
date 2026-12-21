import { runCardTests } from "./cards.test.js";
import { runUiTests } from "./ui.test.js";

let passed = 0;
let failed = 0;

async function test(name, body) {
  const item = document.createElement("li");
  try {
    await body();
    passed++;
    item.textContent = `OK: ${name}`;
  } catch (error) {
    failed++;
    item.textContent = `NG: ${name} / ${error.message}`;
  }
  document.getElementById("results").append(item);
}

function equal(actual, expected, label = "") {
  const [a, e] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== e) throw new Error(`${label} 期待 ${e} / 実際 ${a}`);
}

await runCardTests(test, equal);
await runUiTests(test, equal);
document.getElementById("summary").textContent = `合格 ${passed} / 不合格 ${failed}`;
