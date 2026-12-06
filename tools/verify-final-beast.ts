import { $ } from "bun";
/** Proves vendor/final-beast is the unmodified pinned nalpr/final-beast tree (vendor/FINAL_BEAST_COMMIT) (sha256 of every file). */
await $`sha256sum --quiet -c ../final-beast.sha256`.cwd("vendor/final-beast");
console.log(`vendor/final-beast matches nalpr/final-beast@${(await Bun.file("vendor/FINAL_BEAST_COMMIT").text()).trim()}`);
