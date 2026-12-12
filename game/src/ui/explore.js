// Explore screen (A): the map, the node you stand on and what you can do from here.
// The map zooms (wheel, +/-), pans (drag), centers on you, or fits what you know.

import { GOAL_PLACE, KNOWLEDGE_EXACT_DANGER, REST_MAX_HOURS } from "../config.js";
import { busy, visible_edges, exits, danger_text, travel_cost, travel, rest, search, trade_open, light_torch, is_night, label } from "../game.js";
import { node_danger } from "../world.js";
import { item_def } from "../util.js";
import { ui, esc, expand_refs, clock_text, button, inspect_button } from "./ctx.js";
import { add_commands } from "./keys.js";

const HOUR_CHOICES = [1, 2, 4, 8];
const MAP_MIN_VIEW = 420;
const MAP_MAX_VIEW = 4000;
const MAP_MIN_ZOOM_VIEW = 160;
const ZOOM_STEP = 1.2;
const DRAG_THRESHOLD = 4;
const LOG_TAIL = 60;

// What each sub-node type means, in words (numbers live in config SUBNODE_TYPES).
const TYPE_NOTES =
{
    "空地": "沒有特別之處",
    "資源點": "比較容易找到物資",
    "巢穴": "危險, 但打贏掉得比較多",
    "營地": "休息比較安全, 物資少",
};

// The player's own view of the map; null means "fit what is known". Tied to the run's seed.
let view = null;
let wait_hours = 3;

export const handlers =
{
    travel: (d) => travel(ui.state, Number(d.id)),
    rest: (d) => rest(ui.state, Number(d.hours)),
    rest_custom: () =>
    {
        const input = document.getElementById("rest_hours");
        wait_hours = Math.max(1, Math.min(REST_MAX_HOURS, Math.round(Number(input?.value) || 1)));
        rest(ui.state, wait_hours);
    },
    rest_until: (d) => rest(ui.state, 0, d.until),
    search: (d) => search(ui.state, Number(d.hours)),
    torch: () => light_torch(ui.state),
    map_center: () => center_on_self(),
    map_fit: () => { view = null; },
    map_zoom: (d) => zoom_by(Number(d.factor)),
};

add_commands([
    { id: "map_center", label: "地圖置中到自己", group: "地圖", key: "c", when: on_map, run: () => center_on_self() },
    { id: "map_fit", label: "地圖全覽", group: "地圖", key: "f", when: on_map, run: () => { view = null; } },
    { id: "map_zoom_in", label: "地圖放大", group: "地圖", key: "=", when: on_map, run: () => zoom_by(1 / ZOOM_STEP) },
    { id: "map_zoom_out", label: "地圖縮小", group: "地圖", key: "-", when: on_map, run: () => zoom_by(ZOOM_STEP) },
]);

function on_map()
{
    return ui.screen === "explore" && !busy(ui.state);
}

// ---- Map view ----

function fit_view()
{
    const state = ui.state;
    const known = known_nodes();
    const xs = known.map((n) => n.x);
    const ys = known.map((n) => n.y);
    const w = Math.max(MAP_MIN_VIEW, Math.max(...xs) - Math.min(...xs) + 100);
    const h = Math.max(MAP_MIN_VIEW * 0.6, Math.max(...ys) - Math.min(...ys) + 100);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    return { seed: state.seed, x: cx - w / 2, y: cy - h / 2, w, h };
}

function current_view()
{
    return view?.seed === ui.state.seed ? view : fit_view();
}

function center_on_self()
{
    const v = current_view();
    const node = ui.state.map.nodes[ui.state.place];
    view = { ...v, x: node.x - v.w / 2, y: node.y - v.h / 2 };
}

// factor > 1 zooms out. (fx, fy): the map point that stays put, the view center by default.
function zoom_by(factor, fx = null, fy = null)
{
    const v = current_view();
    const w = Math.min(MAP_MAX_VIEW, Math.max(MAP_MIN_ZOOM_VIEW, v.w * factor));
    const k = w / v.w;
    const px = fx ?? v.x + v.w / 2;
    const py = fy ?? v.y + v.h / 2;
    view = { ...v, x: px - (px - v.x) * k, y: py - (py - v.y) * k, w, h: v.h * k };
}

function set_view_attr(svg)
{
    const v = current_view();
    svg.setAttribute("viewBox", [v.x, v.y, v.w, v.h].join(" "));
}

// Wheel zooms around the pointer, drag pans; a drag never counts as a click on a node.
export function mount_events()
{
    let drag = null;
    let swallow_click = false;
    document.addEventListener("wheel", (ev) =>
    {
        const svg = ev.target.closest?.("#map");
        if (!svg || !on_map())
        {
            return;
        }
        ev.preventDefault();
        const pt = svg_point(svg, ev);
        zoom_by(ev.deltaY > 0 ? ZOOM_STEP : 1 / ZOOM_STEP, pt.x, pt.y);
        set_view_attr(svg);
    }, { passive: false });
    document.addEventListener("pointerdown", (ev) =>
    {
        const svg = ev.target.closest?.("#map");
        if (svg && ev.button === 0)
        {
            drag = { sx: ev.clientX, sy: ev.clientY, v: current_view(), scale: 1 / svg.getScreenCTM().a, moved: false };
        }
    });
    document.addEventListener("pointermove", (ev) =>
    {
        if (!drag)
        {
            return;
        }
        const dx = ev.clientX - drag.sx;
        const dy = ev.clientY - drag.sy;
        if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD)
        {
            return;
        }
        drag.moved = true;
        view = { ...drag.v, x: drag.v.x - dx * drag.scale, y: drag.v.y - dy * drag.scale };
        const svg = document.getElementById("map");
        if (svg)
        {
            set_view_attr(svg);
        }
    });
    document.addEventListener("pointerup", () =>
    {
        swallow_click = !!drag?.moved;
        drag = null;
    });
    document.addEventListener("click", (ev) =>
    {
        if (swallow_click)
        {
            swallow_click = false;
            ev.stopPropagation();
        }
    }, true);
}

function svg_point(svg, ev)
{
    const p = svg.createSVGPoint();
    p.x = ev.clientX;
    p.y = ev.clientY;
    return p.matrixTransform(svg.getScreenCTM().inverse());
}

// ---- Render ----

export function render()
{
    const v = current_view();
    const log = ui.state.log.slice(-LOG_TAIL).map((l) => `<p class="${l.kind}"><b>${clock_text(l.clock)}</b> ${esc(l.text)}</p>`).join("");
    const tools = [
        button("map_center", "置中", {}, { cls: "small" }),
        button("map_fit", "全覽", {}, { cls: "small" }),
        button("map_zoom", "+", { factor: 1 / ZOOM_STEP }, { cls: "small" }),
        button("map_zoom", "-", { factor: ZOOM_STEP }, { cls: "small" }),
    ].join("");
    return `<div class="explore">
        <div class="explore-main">
            <div class="map-wrap">
                <svg id="map" viewBox="${[v.x, v.y, v.w, v.h].join(" ")}">${render_map()}</svg>
                <div class="map-tools">${tools}</div>
            </div>
            <div id="log" class="scroll-end">${log}</div>
        </div>
        <aside class="panel">${render_node()}</aside>
    </div>`;
}

function known_nodes()
{
    const state = ui.state;
    const shown = new Set([...state.visited, ...visible_edges(state).map((e) => e.to)]);
    return Object.values(state.map.nodes).filter((n) => shown.has(n.id));
}

function cost_text(e)
{
    const cost = travel_cost(ui.state, e);
    return `${cost.hours} hr . 精力 -${cost.stamina} . 危險 ${danger_text(ui.state, e)}`;
}

function render_map()
{
    const state = ui.state;
    const edges = visible_edges(state);
    const exit_by_node = new Map(exits(state).filter((e) => !e.blocked).map((e) => [e.to, e]));
    const can_move = !busy(state);

    // One line per place pair; label each direction's dist when they differ.
    const pairs = new Map();
    for (const e of edges)
    {
        const key = [e.from, e.to].sort().join("|");
        const entry = pairs.get(key) ?? { a: e.from, b: e.to, list: [] };
        entry.list.push(e);
        pairs.set(key, entry);
    }
    const lines = [...pairs.values()].map(({ a, b, list }) =>
    {
        const na = state.map.nodes[a];
        const nb = state.map.nodes[b];
        const e0 = list[0];
        const dists = [...new Set(list.map((e) => e.dist))];
        const label = dists.length > 1 ? list.map((e) => `${e.to === b ? "→" : "←"}${e.dist}`).join(" ") : `${dists[0]}`;
        const cls = e0.blocked ? "edge blocked" : e0.shortcut ? "edge shortcut" : "edge";
        return `<line class="${cls}" x1="${na.x}" y1="${na.y}" x2="${nb.x}" y2="${nb.y}"/>
            <text class="edge-label" x="${(na.x + nb.x) / 2}" y="${(na.y + nb.y) / 2 - 5}">${e0.blocked ? "封路" : label}</text>`;
    }).join("");

    const circles = known_nodes().map((n) =>
    {
        const here = n.id === state.place;
        const exit = can_move ? exit_by_node.get(n.id) : null;
        const cls = ["node", here ? "here" : "", state.visited.has(n.id) ? "visited" : "", n.id === GOAL_PLACE ? "goal" : "", exit ? "exit" : ""].join(" ");
        const act = exit ? ` data-act="travel" data-id="${exit.id}"` : "";
        const danger = state.lingering[n.id] ? `<text class="lingering" x="${n.x}" y="${n.y - 18}">!</text>` : "";
        return `<g class="${cls}"${act}><circle cx="${n.x}" cy="${n.y}" r="${here ? 14 : 10}"/>
            <text x="${n.x}" y="${n.y + 28}" class="${n.type ? `sub t-${n.type}` : ""}">${esc(n.name)}</text>${danger}${exit ? render_preview(n, exit) : ""}</g>`;
    }).join("");
    // Each known region is named once, above its hub.
    const regions = known_nodes().filter((n) => n.region && n.id === `${n.region}-1`)
        .map((n) => `<text class="region-label" x="${n.x}" y="${n.y - 26}">${esc(n.region)}</text>`).join("");
    return lines + regions + circles;
}

// Route preview: shown while the pointer rests on a node you can travel to.
function render_preview(n, e)
{
    const lines = [cost_text(e)];
    const group = ui.state.lingering[n.id];
    if (group)
    {
        lines.push(`敵人留守: ${group.units.map((u) => u.name).join(", ")}`);
    }
    const text_width = (s) => [...s].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 0xff ? 11 : 6), 0);
    const width = Math.max(...lines.map(text_width)) + 16;
    const height = lines.length * 16 + 10;
    const y = n.y - 30 - height;
    return `<g class="preview"><rect x="${n.x - width / 2}" y="${y}" width="${width}" height="${height}" rx="5"/>
        ${lines.map((l, i) => `<text x="${n.x}" y="${y + 18 + i * 16}">${esc(l)}</text>`).join("")}</g>`;
}

function place_danger_text(node)
{
    const danger = node_danger(node);
    if (ui.state.player.base.knowledge >= KNOWLEDGE_EXACT_DANGER)
    {
        return `${(danger * 100).toFixed(1)}%/hr`;
    }
    return danger < 0.04 ? "低" : danger < 0.08 ? "中" : "高";
}

function render_node()
{
    const state = ui.state;
    const node = state.map.nodes[state.place];
    const def = node.def;
    const locked = busy(state);
    let html = `<h2>${esc(label(state, node.id))} ${inspect_button("node", node.id)}</h2>`;
    if (node.description)
    {
        html += `<p class="dim">${esc(expand_refs(node.description))}</p>`;
    }

    // Everything around you, in one list.
    const around = [`地形 ${esc(def.tags.join(", "))}`, `停留危險 ${place_danger_text(node)}${is_night(state.clock) ? " (夜晚加倍)" : ""}`];
    if (node.type)
    {
        around.unshift(`${esc(node.type)}: ${TYPE_NOTES[node.type]}`);
    }
    if (def.shop)
    {
        around.push(trade_open(state) ? "商人營業中" : "商人只在白晝營業");
    }
    if (def.services?.includes("heal"))
    {
        around.push("可付費治療");
    }
    const ground = state.ground[state.place] ?? [];
    if (ground.length)
    {
        around.push(`地上: ${esc(ground.join(", "))}`);
    }
    html += `<h3>這裡</h3><ul class="facts">${around.map((t) => `<li>${t}</li>`).join("")}</ul>`;
    if (ground.length || def.shop)
    {
        html += `<p>${button("screen", "到整備處理物品", { id: "gear" }, { cls: "small", disabled: locked })}</p>`;
    }

    html += `<h3>道路</h3><ul class="items">${exits(state).map((e) =>
    {
        const tag = e.shortcut ? " <em>捷徑</em>" : "";
        const info = e.blocked ? "封路" : cost_text(e);
        const group = state.lingering[e.to];
        const warn = group ? `<br><small class="bad">敵人留守: ${esc(group.units.map((u) => u.name).join(", "))}</small>` : "";
        return `<li><span>${esc(label(state, e.to))}${tag} <small class="dim">${info}</small>${warn}</span>
            ${button("travel", "前往", { id: e.id }, { cls: "small", disabled: locked || e.blocked })}</li>`;
    }).join("")}</ul>`;

    html += `<h3>休息 <small class="dim">回精力, 部位段內回復; 遇敵會中斷</small></h3>
        <div class="choices">${HOUR_CHOICES.map((h) => button("rest", `${h} hr`, { hours: h }, { disabled: locked })).join("")}</div>
        <div class="choices">
            <input id="rest_hours" type="number" min="1" max="${REST_MAX_HOURS}" value="${wait_hours}">${button("rest_custom", "休息指定時數", {}, { disabled: locked })}
        </div>
        <div class="choices">
            ${button("rest_until", "休息到天亮", { until: "morning" }, { disabled: locked })}
            ${button("rest_until", "休息到精力滿", { until: "rested" }, { disabled: locked || state.player.stamina >= state.player.base.max_stamina })}
        </div>`;
    html += `<h3>找物資 <small class="dim">耗精力, 可能遇敵</small></h3><div class="choices">${HOUR_CHOICES.map((h) => button("search", `${h} hr`, { hours: h }, { disabled: locked })).join("")}</div>`;

    const torches = state.bag.filter((name) => item_def(name).kind === "light").length;
    if (torches)
    {
        const label = state.torch_hours ? `換新火把 (剩 ${state.torch_hours} hr)` : "點火把";
        html += `<h3>照明</h3><p>${button("torch", `${label} <small>背包 ${torches} 支</small>`, {}, { disabled: locked })}</p>`;
    }
    return html;
}
