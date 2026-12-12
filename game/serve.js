// Local server for the prototype: serves this folder and the live world.json from script-editor.
// Usage: node serve.js   then open http://127.0.0.1:4180

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, normalize, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = 4180;
const ROOT = dirname(fileURLToPath(import.meta.url));
const WORLD_PATH = join(ROOT, "..", "..", "script-editor", "data", "world.json");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };

createServer(async (req, res) =>
{
    const url_path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const file = url_path === "/world.json" ? WORLD_PATH : normalize(join(ROOT, url_path === "/" ? "index.html" : url_path));
    if (file !== WORLD_PATH && !file.startsWith(ROOT))
    {
        res.writeHead(403).end();
        return;
    }
    try
    {
        const body = await readFile(file);
        res.writeHead(200, { "content-type": `${TYPES[extname(file)] ?? "application/octet-stream"}; charset=utf-8`, "cache-control": "no-store" });
        res.end(body);
    }
    catch
    {
        res.writeHead(404).end();
    }
}).listen(PORT, "127.0.0.1", () =>
{
    console.log(`http://127.0.0.1:${PORT}`);
});
