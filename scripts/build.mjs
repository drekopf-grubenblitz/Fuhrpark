import {mkdir, readdir, readFile, writeFile} from "node:fs/promises";
import {join} from "node:path";

const mime = {html:"text/html; charset=utf-8", js:"text/javascript; charset=utf-8", css:"text/css; charset=utf-8", webmanifest:"application/manifest+json", png:"image/png", webp:"image/webp", mp4:"video/mp4"};
const assets = {};
for (const name of (await readdir("web")).sort()) {
  const type = mime[name.split(".").at(-1)];
  if (!type) throw new Error("Unbekannter Asset-Typ: " + name);
  assets[name] = {type, content:(await readFile(join("web", name))).toString("base64")};
}
await mkdir("dist/server", {recursive:true});
const worker = (await Promise.all(["worker/workshops.js", "worker/fleet.js", "worker/index.js"].map(path => readFile(path, "utf8")))).join("\n");
await writeFile("dist/server/index.js", "const assets = " + JSON.stringify(assets) + ";\n" + worker);
