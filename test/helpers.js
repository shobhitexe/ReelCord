const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const STUBS = path.join(__dirname, "stubs");

let pass = 0;
let fail = 0;

async function t(name, fn) {
  try {
    await fn();
    pass += 1;
    console.log("  ok   " + name);
  } catch (err) {
    fail += 1;
    console.log("  FAIL " + name + "\n       " + err.message);
  }
}

function report() {
  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail ? 1 : 0);
}

module.exports = { ROOT, DIST, STUBS, t, report };
