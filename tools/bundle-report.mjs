// Startup closure of the built game: entry + its static imports (gzip), vs lazily loaded chunks.
import fs from "node:fs"; import zlib from "node:zlib";
const html = fs.readFileSync("docs/index.html", "utf8");
const entry = /src="\.?\/?([^"]+\.js)"/.exec(html)[1].replace(/^\.\//, "");
const seen = new Set(); const q = [entry];
while (q.length) { const f = q.pop(); if (seen.has(f)) continue; seen.add(f); const s = fs.readFileSync(`docs/${f}`, "utf8"); for (const m of s.matchAll(/(?:from|import)\s*"\.\/([^"]+\.js)"/g)) q.push(m[1]); }
const all = fs.readdirSync("docs").filter((f) => f.endsWith(".js"));
const size = (fs_) => fs_.reduce((a, f) => { const b = fs.readFileSync(`docs/${f}`); return [a[0] + b.length, a[1] + zlib.gzipSync(b).length]; }, [0, 0]);
const [sr, sg] = size([...seen]); const [ar, ag] = size(all);
console.log(JSON.stringify({ entry, startupFiles: seen.size, startupRawKB: Math.round(sr / 1024), startupGzipKB: Math.round(sg / 1024), totalRawKB: Math.round(ar / 1024), totalGzipKB: Math.round(ag / 1024) }));
