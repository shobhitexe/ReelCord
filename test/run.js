// Runs each suite in its own process; several of them depend on
// module-level state in the modules under test.
const { spawnSync } = require("child_process");
const path = require("path");

const suites = ["suite-units.js", "suite-dedup.js", "suite-cooldown.js", "suite-no-false-cooldown.js", "suite-ambiguous.js"];
let failed = 0;

for (const suite of suites) {
  console.log(`\n=== ${suite} ===`);
  const result = spawnSync(process.execPath, [path.join(__dirname, suite)], {
    stdio: "inherit",
  });
  if (result.status !== 0) failed += 1;
}

if (failed) {
  console.error(`\n${failed} suite(s) failed\n`);
  process.exit(1);
}
console.log("\nAll suites passed\n");
