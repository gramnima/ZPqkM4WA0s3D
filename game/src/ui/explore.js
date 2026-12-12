// Explore screen (A): the map, the node you stand on and what you can do from here.

import { GOAL_PLACE } from "../config.js";
import { busy, visible_edges, exits, danger_text, travel_cost, travel, rest, search, trade_open } from "../game.js";
import { ui, esc, expand_refs, clock_text, button, inspect_button } from "./ctx.js";

const HOUR_CHOICES = [1, 2, 4, 8];
const MAP_MIN_VIEW = 420;
const LOG_TAIL = 60;

export const handlers =
{
    travel: (d) => travel(ui.state, Number(d.id)),
    rest: (d) => rest(ui.state, Number(d.hours)),
    search: (d) => search(ui.state, Number(d.hours)),
};

export function render()
{
    const map = render_map();
    const log = ui.state.log.slice(-LOG_TAIL).map((l) => `<p class="${l.kind}"><b>${clock_text(l.clock)}</b> ${esc(l.text)}</p>`).join("");
    return `<div class="explore">
        <div class="explore-main">
            <svg id="map" viewBox="${map.view}">${map.body}</svg>
            <div id="log" class="scroll-end">${log}</div>
        </div>
        <aside class="panel">${render_node()}</aside>
    </div>`;
}

function render_map()
{
    const state = ui.state;
    const nodes = Object.values(state.map.nodes);
    const edges = visible_edges(state);
    const shown = new Set([...state.visited, ...edges.map((e) => e.to)]);

    // Frame only what is known, but never zoom in closer than MAP_MIN_VIEW.
    const known = nodes.filter((n) => shown.has(n.id));
    const xs = known.map((n) => n.x);
    const ys = known.map((n) => n.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const w = Math.max(MAP_MIN_VIEW, Math.max(...xs) - Math.min(...xs) + 100);
    const h = Math.max(MAP_MIN_VIEW * 0.6, Math.max(...ys) - Math.min(...ys) + 100);
    const exit_ids = new Map(exits(state).filter((e) => !e.blocked).map((e) => [e.to, e.id]));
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

    const circles = known.map((n) =>
    {
        const here = n.id === state.place;
        const exit = exit_ids.has(n.id) && can_move;
        const cls = ["node", here ? "here" : "", state.visited.has(n.id) ? "visited" : "", n.id === GOAL_PLACE ? "goal" : "", exit ? "exit" : ""].join(" ");
        const act = exit ? ` data-act="travel" data-id="${exit_ids.get(n.id)}"` : "";
        const danger = state.lingering[n.id] ? `<text class="lingering" x="${n.x}" y="${n.y - 18}">!</text>` : "";
        return `<g class="${cls}"${act}><circle cx="${n.x}" cy="${n.y}" r="${here ? 14 : 10}"/>
            <text x="${n.x}" y="${n.y + 28}">${esc(n.id)}</text>${danger}</g>`;
    }).join("");
    return { view: [cx - w / 2, cy - h / 2, w, h].join(" "), body: lines + circles };
}

function render_node()
{
    const state = ui.state;
    const node = state.map.nodes[state.place];
    const locked = busy(state);
    let html = `<h2>${esc(node.id)} ${inspect_button("node", node.id)}</h2>`;
    if (node.description)
    {
        html += `<p class="dim">${esc(expand_refs(node.description))}</p>`;
    }

    html += `<h3>道路</h3><ul class="items">${exits(state).map((e) =>
    {
        const cost = travel_cost(state, e);
        const tag = e.shortcut ? " <em>捷徑</em>" : "";
        const info = e.blocked ? "封路" : `${cost.hours} hr . 精力 -${cost.stamina} . 危險 ${danger_text(state, e)}`;
        return `<li><span>${esc(e.to)}${tag} <small class="dim">${info}</small></span>
            ${button("travel", "前往", { id: e.id }, { cls: "small", disabled: locked || e.blocked })}</li>`;
    }).join("")}</ul>`;

    html += `<h3>休息 <small class="dim">回精力, 部位段內回復</small></h3><div class="choices">${HOUR_CHOICES.map((h) => button("rest", `${h} hr`, { hours: h }, { disabled: locked })).join("")}</div>`;
    html += `<h3>找物資 <small class="dim">耗精力, 可能遇敵</small></h3><div class="choices">${HOUR_CHOICES.map((h) => button("search", `${h} hr`, { hours: h }, { disabled: locked })).join("")}</div>`;

    // Items and trade live on the gear screen; here we only point at them.
    const ground = state.ground[state.place] ?? [];
    const notes = [];
    if (ground.length)
    {
        notes.push(`地上有 ${ground.length} 件物品`);
    }
    if (node.def.shop)
    {
        notes.push(trade_open(state) ? "商人營業中" : "商人只在白晝營業");
    }
    if (notes.length)
    {
        html += `<h3>這裡</h3><p>${notes.join(". ")}. ${button("screen", "到整備", { id: "gear" }, { cls: "small", disabled: locked })}</p>`;
    }
    return html;
}
