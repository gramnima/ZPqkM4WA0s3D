import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LAYER_ORDER = ["data", "core", "systems", "ui"];
const ISOLATED_LAYERS = ["core", "systems"];
const LINE_LIMIT_LAYERS = ["core", "systems", "ui"];
const FORBIDDEN_BROWSER_GLOBALS = ["window", "document", "localStorage", "sessionStorage"];
const MAX_FILE_LINES = 400;
const SKIP_DIRS = new Set([".git", "node_modules"]);
const CODE_EXTS = new Set([".js", ".mjs"]);
const TEXT_EXTS = new Set([".md", ".js", ".mjs", ".json"]);
const FULL_WIDTH_REGEX = /[\u3000-\u303F\uFF01-\uFF60]/;

function walk_files(dir_path, exts, out = [])
{
    if (!fs.existsSync(dir_path))
    {
        return out;
    }
    const entries = fs.readdirSync(dir_path, { withFileTypes: true });
    for (const entry of entries)
    {
        if (SKIP_DIRS.has(entry.name))
        {
            continue;
        }
        const full_path = path.join(dir_path, entry.name);
        if (entry.isDirectory())
        {
            walk_files(full_path, exts, out);
        }
        else if (entry.isFile() && exts.has(path.extname(entry.name)))
        {
            out.push(full_path);
        }
    }
    return out;
}

function rel_path(file_path)
{
    return path.relative(ROOT_DIR, file_path).replaceAll("\\", "/");
}

function line_at(text, index)
{
    let line = 1;
    for (let i = 0; i < index; i++)
    {
        if (text[i] === "\n")
        {
            line++;
        }
    }
    return line;
}

// Strip comments (and optionally string contents) while preserving line numbers.
function mask_js(source, mask_strings)
{
    let out = "";
    let i = 0;
    while (i < source.length)
    {
        const ch = source[i];
        const next = source[i + 1];
        if (ch === "/" && next === "/")
        {
            while (i < source.length && source[i] !== "\n")
            {
                out += " ";
                i++;
            }
            continue;
        }
        if (ch === "/" && next === "*")
        {
            out += "  ";
            i += 2;
            while (i < source.length && !(source[i] === "*" && source[i + 1] === "/"))
            {
                out += source[i] === "\n" ? "\n" : " ";
                i++;
            }
            if (i < source.length)
            {
                out += "  ";
                i += 2;
            }
            continue;
        }
        if (ch === "\"" || ch === "'" || ch === "`")
        {
            const quote = ch;
            out += quote;
            i++;
            while (i < source.length)
            {
                const cur = source[i];
                if (cur === "\\")
                {
                    out += mask_strings ? "  " : source.slice(i, i + 2);
                    i += 2;
                    continue;
                }
                if (cur === quote)
                {
                    out += quote;
                    i++;
                    break;
                }
                out += cur === "\n" ? "\n" : (mask_strings ? " " : cur);
                i++;
            }
            continue;
        }
        out += ch;
        i++;
    }
    return out;
}

function check_layer_deps()
{
    const errors = [];
    let scanned = 0;
    const import_regex = /(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)/g;

    for (let src_idx = 0; src_idx < LAYER_ORDER.length; src_idx++)
    {
        const src_layer = LAYER_ORDER[src_idx];
        const files = walk_files(path.join(ROOT_DIR, src_layer), CODE_EXTS);
        for (const file_path of files)
        {
            scanned++;
            const masked = mask_js(fs.readFileSync(file_path, "utf8"), false);
            import_regex.lastIndex = 0;
            let match;
            while ((match = import_regex.exec(masked)) !== null)
            {
                const spec = match[1] ?? match[2];
                if (!spec || !spec.startsWith("."))
                {
                    continue;
                }
                const target_abs = path.resolve(path.dirname(file_path), spec);
                const target_rel = path.relative(ROOT_DIR, target_abs).replaceAll("\\", "/");
                if (target_rel.startsWith(".."))
                {
                    continue;
                }
                const target_layer = target_rel.split("/")[0];
                const dst_idx = LAYER_ORDER.indexOf(target_layer);
                if (dst_idx > src_idx)
                {
                    const ln = line_at(masked, match.index);
                    errors.push(`${rel_path(file_path)}:${ln} (${src_layer}/ -> ${target_layer}/ via "${spec}")`);
                }
            }
        }
    }
    return { name: "layer_deps", scanned, errors };
}

function check_browser_globals()
{
    const errors = [];
    let scanned = 0;
    const global_regex = new RegExp(`\\b(${FORBIDDEN_BROWSER_GLOBALS.join("|")})\\b`);

    for (const layer of ISOLATED_LAYERS)
    {
        const files = walk_files(path.join(ROOT_DIR, layer), CODE_EXTS);
        for (const file_path of files)
        {
            scanned++;
            const masked = mask_js(fs.readFileSync(file_path, "utf8"), true);
            const lines = masked.split(/\r?\n/);
            for (let i = 0; i < lines.length; i++)
            {
                const hit = global_regex.exec(lines[i]);
                if (hit)
                {
                    errors.push(`${rel_path(file_path)}:${i + 1} (forbidden "${hit[1]}")`);
                }
            }
        }
    }
    return { name: "browser_isolation", scanned, errors };
}

function check_file_lines()
{
    const errors = [];
    let scanned = 0;
    for (const layer of LINE_LIMIT_LAYERS)
    {
        const files = walk_files(path.join(ROOT_DIR, layer), CODE_EXTS);
        for (const file_path of files)
        {
            scanned++;
            const raw = fs.readFileSync(file_path, "utf8");
            const count = raw.length === 0 ? 0 : raw.split(/\r?\n/).length;
            if (count > MAX_FILE_LINES)
            {
                errors.push(`${rel_path(file_path)} (${count} lines > ${MAX_FILE_LINES})`);
            }
        }
    }
    return { name: "file_line_ceiling", scanned, errors };
}

function check_ascii_punctuation()
{
    const errors = [];
    const files = walk_files(ROOT_DIR, TEXT_EXTS);
    for (const file_path of files)
    {
        const lines = fs.readFileSync(file_path, "utf8").split(/\r?\n/);
        for (let i = 0; i < lines.length; i++)
        {
            if (FULL_WIDTH_REGEX.test(lines[i]))
            {
                errors.push(`${rel_path(file_path)}:${i + 1}`);
            }
        }
    }
    return { name: "ascii_punctuation", scanned: files.length, errors };
}

function main()
{
    const results = [
        check_layer_deps(),
        check_browser_globals(),
        check_file_lines(),
        check_ascii_punctuation()
    ];

    let failed = false;
    for (const res of results)
    {
        if (res.errors.length === 0)
        {
            console.log(`PASS ${res.name} (${res.scanned} files)`);
        }
        else
        {
            failed = true;
            console.log(`FAIL ${res.name} (${res.errors.length} violations in ${res.scanned} files)`);
            for (const err of res.errors)
            {
                console.log(`  - ${err}`);
            }
        }
    }
    process.exit(failed ? 1 : 0);
}

main();
