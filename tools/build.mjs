/** Prépare dist/module : node tools/build.mjs <version> <https://github.com/user/repo> */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const [version, url] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(version ?? "") || !url?.startsWith("https://")) {
  console.error("Usage : node tools/build.mjs 1.0.0 https://github.com/user/repo");
  process.exit(1);
}
const manifest = {
  ...JSON.parse(readFileSync("module.json", "utf8")),
  version,
  url,
  manifest: `${url}/releases/latest/download/module.json`,
  download: `${url}/releases/download/v${version}/module.zip`
};
rmSync("dist", { recursive: true, force: true });
mkdirSync("dist/module", { recursive: true });
for (const f of ["scripts", "styles", "README.md"]) cpSync(f, `dist/module/${f}`, { recursive: true });
const json = JSON.stringify(manifest, null, 2);
writeFileSync("dist/module/module.json", json);
writeFileSync("dist/module.json", json);
