// DOM rendering. The whole screen re-renders after every action; buttons carry data-act.

import
{
    RUN_LENGTH_HOURS, GOAL_PLACE, PLAYER_ACTIONS, KNOWLEDGE_SEE_CORE, KNOWLEDGE_SEE_LOOT,
} from "./config.js";
import
{
    new_run, day_of, hour_of, is_night, night_hours, busy, bag_weight, trade_open, buy_price, sell_price,
    heal_price, item_needs_part, use_item, unequip, buy, sell, buy_heal, pick_up, drop_item, visible_edges,
    exits, danger_text, travel_cost, travel, rest, search, answer_pending, finish_combat,
} from "./game.js";
import { stage_of, is_broken, stamina_scale } from "./body.js";
import { active_enemies, preview_order, player_action, player_action_part, retreat_chance } from "./combat.js";
import { item_def, pct } from "./util.js";

const HOUR_CHOICES = [1, 2, 4, 8];
const MAP_MIN_VIEW = 420;
const STAGE_CLASS = { "完好": "s0", "輕傷": "s1", "重傷": "s2", "損毀": "s3" };

let world = null;
let state = null;
let armed = null;   // { kind: "attack", action } | { kind: "item", index } | { kind: "heal_service" }

export function mount(w)
{
    world = w;
    start(random_seed());
    document.addEventListener("click", on_click);
}

function random_seed()
{
    return Math.floor(Math.random() * 1e9);
}

function start(seed)
{
    state = new_run(world, seed);
    armed = null;
    render();
}

// Each handler gets the button's dataset and the selection that was armed before this click.
const HANDLERS =
{
    travel: (d) => travel(state, Number(d.id)),
    rest: (d) => rest(state, Number(d.hours)),
    search: (d) => search(state, Number(d.hours)),
    use: (d) =>
    {
        const index = Number(d.index);
        if (item_needs_part(state.bag[index]))
        {
            armed = { kind: "item", index };
        }
        else
        {
            use_item(state, index);
        }
    },
    drop: (d) => drop_item(state, Number(d.index)),
    sell: (d) => sell(state, Number(d.index)),
    pick: (d) => pick_up(state, Number(d.index)),
    buy: (d) => buy(state, d.name),
    unequip: (d) => unequip(state, d.slot),
    heal_service: () => { armed = { kind: "heal_service" }; },
    target_self: (d, prev) =>
    {
        if (prev?.kind === "item")
        {
            use_item(state, prev.index, d.part);
        }
        else if (prev?.kind === "heal_service")
        {
            buy_heal(state, d.part);
        }
    },
    combat_action: (d) =>
    {
        if (PLAYER_ACTIONS[d.action].kind === "attack")
        {
            armed = { kind: "attack", action: d.action };
        }
        else
        {
            player_action(state, d.action);
        }
    },
    target_enemy: (d, prev) =>
    {
        if (prev?.kind === "attack")
        {
            player_action(state, prev.action, Number(d.uid), d.part);
        }
    },
    hunt: () => answer_pending(state, true),
    avoid: () => answer_pending(state, false),
    finish: () => finish_combat(state),
    cancel: () => {},
    restart_new: () => start(random_seed()),
    restart_same: () => start(state.seed),
};

function on_click(ev)
{
    const el = ev.target.closest("[data-act]");
    if (!el || el.disabled)
    {
        return;
    }
    const handler = HANDLERS[el.dataset.act];
    if (!handler)
    {
        return;
    }
    const prev = armed;
    armed = null;
    handler(el.dataset, prev);
    render();
}

// ---- Helpers ----

function esc(text)
{
    return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]);
}

// world.json text refs: {{char:f}} {{mob:m5}} {{place:城市}}
function expand_refs(text)
{
    return String(text ?? "").replace(/\{\{(\w+):([^}]+)\}\}/g, (_, type, id) =>
    {
        if (type === "char")
        {
            return world.chars.find((c) => c.id === id)?.name ?? id;
        }
        if (type === "mob")
        {
            return world.mobs.find((m) => m.id === id)?.name ?? id;
        }
        return id;
    });
}

function clock_text(clock)
{
    return `D${day_of(clock) + 1} ${String(hour_of(clock)).padStart(2, "0")}:00`;
}

function button(act, label, data = {}, opts = {})
{
    const attrs = Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join("");
    const cls = opts.cls ? ` class="${opts.cls}"` : "";
    const title = opts.title ? ` title="${esc(opts.title)}"` : "";
    return `<button data-act="${act}"${attrs}${cls}${title}${opts.disabled ? " disabled" : ""}>${label}</button>`;
}

function part_bar(d)
{
    const stage = stage_of(d);
    return `<div class="bar ${STAGE_CLASS[stage.name]}"><i style="width:${Math.round(d * 100)}%"></i></div>`;
}

function meter(value, max, cls)
{
    return `<div class="bar ${cls}"><i style="width:${Math.round(100 * Math.max(0, value) / max)}%"></i></div>`;
}

// ---- Render ----

function render()
{
    document.getElementById("status").innerHTML = render_status();
    document.getElementById("node").innerHTML = state.combat ? render_combat_side() : render_node();
    document.getElementById("map").innerHTML = render_map();
    const log = document.getElementById("log");
    log.innerHTML = state.log.slice(-80).map((l) => `<p class="${l.kind}"><b>${clock_text(l.clock)}</b> ${esc(l.text)}</p>`).join("");
    log.scrollTop = log.scrollHeight;
    const overlay = document.getElementById("overlay");
    const content = state.over ? render_over() : state.combat ? render_combat() : "";
    overlay.hidden = !content;
    overlay.innerHTML = content;
}

function render_status()
{
    const p = state.player;
    const night = is_night(state.clock);
    const left = RUN_LENGTH_HOURS - state.clock;
    const picking = armed?.kind === "item" || armed?.kind === "heal_service";
    const parts = p.parts.map((part) =>
    {
        const stage = stage_of(part.d);
        const gear = p.equip[part.id];
        const pick = picking ? button("target_self", "選擇", { part: part.id }, { cls: "small accent" }) : "";
        const off = gear && !busy(state) ? button("unequip", "卸下", { slot: part.id }, { cls: "small" }) : "";
        return `<div class="part">
            <div class="row"><span>${esc(part.name)}${part.core ? " <em>核心</em>" : ""}</span><span>${pct(part.d)} ${stage.name}</span></div>
            ${part_bar(part.d)}
            <div class="row dim"><span>${esc(part.actions.join(", ") || "-")}</span><span>${gear ? `${esc(gear)}${is_broken(part) ? " (失效)" : ""} ${off}` : ""}</span></div>
            ${pick}
        </div>`;
    }).join("");
    return `
        <h2>${clock_text(state.clock)} <span class="${night ? "night" : "day"}">${night ? "黑夜" : "白晝"}</span></h2>
        <p class="dim">夜長 ${night_hours(state.clock)} hr. 冰季封路倒數 ${left} hr.</p>
        ${state.torch_hours ? `<p class="accent-text">火把燃燒中: ${state.torch_hours} hr</p>` : ""}
        <h3>精力 ${Math.round(p.stamina)} / ${p.base.max_stamina} <span class="dim">(表現 x${stamina_scale(p).toFixed(2)})</span></h3>
        ${meter(p.stamina, p.base.max_stamina, "stamina")}
        <p>銅幣 ${state.coins} . 背包 ${state.bag.length}/${p.base.bag_slots} . 負重 ${bag_weight(state).toFixed(1)}/${p.base.max_weight}</p>
        <p class="dim">攻 ${p.base.attack} 防 ${p.base.defense} 速 ${p.base.speed} 知 ${p.base.knowledge} 運 ${p.base.lucky}</p>
        <h3>身體${picking ? ` <span class="accent-text">選擇部位</span> ${button("cancel", "取消", {}, { cls: "small" })}` : ""}</h3>
        ${parts}
        <div class="foot">種子 ${state.seed} ${button("restart_same", "同圖重開", {}, { cls: "small" })} ${button("restart_new", "新局", {}, { cls: "small" })}</div>`;
}

function render_map()
{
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
    document.getElementById("map").setAttribute("viewBox", [cx - w / 2, cy - h / 2, w, h].join(" "));
    const exit_ids = new Map(exits(state).filter((e) => !e.blocked).map((e) => [e.to, e.id]));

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
        const mx = (na.x + nb.x) / 2;
        const my = (na.y + nb.y) / 2;
        return `<line class="${cls}" x1="${na.x}" y1="${na.y}" x2="${nb.x}" y2="${nb.y}"/>
            <text class="edge-label" x="${mx}" y="${my - 5}">${e0.blocked ? "封路" : label}</text>`;
    }).join("");

    const circles = nodes.filter((n) => shown.has(n.id)).map((n) =>
    {
        const here = n.id === state.place;
        const cls = ["node", here ? "here" : "", state.visited.has(n.id) ? "visited" : "", n.id === GOAL_PLACE ? "goal" : "", exit_ids.has(n.id) && !busy(state) ? "exit" : ""].join(" ");
        const act = exit_ids.has(n.id) && !busy(state) ? ` data-act="travel" data-id="${exit_ids.get(n.id)}"` : "";
        const danger = state.lingering[n.id] ? `<text class="lingering" x="${n.x}" y="${n.y - 18}">!</text>` : "";
        return `<g class="${cls}"${act}><circle cx="${n.x}" cy="${n.y}" r="${here ? 14 : 10}"/>
            <text x="${n.x}" y="${n.y + 28}">${esc(n.id)}</text>${danger}</g>`;
    }).join("");
    return lines + circles;
}

function render_bag(in_combat)
{
    if (!state.bag.length)
    {
        return `<p class="dim">背包是空的.</p>`;
    }
    const trading = !in_combat && trade_open(state) && !busy(state);
    return `<ul class="items">${state.bag.map((name, index) =>
    {
        const def = item_def(name);
        const usable = ["food", "heal", "repair", "light", "equip"].includes(def.kind);
        const use_label = def.kind === "equip" ? "裝備" : "使用";
        const can_use = usable && (!in_combat || state.combat.turn_ready) && !state.pending && !state.over;
        return `<li><span>${esc(name)} <small class="dim">${item_text(def)}</small></span><span>
            ${usable ? button("use", use_label, { index }, { cls: "small", disabled: !can_use }) : ""}
            ${in_combat ? "" : button("drop", "丟下", { index }, { cls: "small" })}
            ${trading ? button("sell", `賣 ${sell_price(state, name)}`, { index }, { cls: "small" }) : ""}
        </span></li>`;
    }).join("")}</ul>`;
}

function item_text(def)
{
    const bits = [];
    if (def.stamina)
    {
        bits.push(`精力+${def.stamina}`);
    }
    if (def.kind === "heal")
    {
        bits.push(`段內+${pct(def.amount)}`);
    }
    if (def.kind === "repair")
    {
        bits.push(`跨段+${pct(def.amount)}`);
    }
    if (def.kind === "light")
    {
        bits.push(`${def.hours} hr`);
    }
    if (def.attack)
    {
        bits.push(`攻+${def.attack}`);
    }
    if (def.defense)
    {
        bits.push(`防+${def.defense}`);
    }
    bits.push(`${def.weight}kg`);
    return bits.join(" ");
}

function render_node()
{
    const node = state.map.nodes[state.place];
    const locked = busy(state);
    let html = `<h2>${esc(node.id)}</h2>`;
    if (node.description)
    {
        html += `<p class="dim">${esc(expand_refs(node.description))}</p>`;
    }
    if (state.pending)
    {
        html += `<div class="prompt"><p>你發現了${esc(state.pending.name)} (${state.pending.units.length}).</p>
            ${button("hunt", "狩獵", {}, { cls: "accent" })} ${button("avoid", "避開")}</div>`;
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

    html += `<h3>背包</h3>${render_bag(false)}`;

    const ground = state.ground[state.place] ?? [];
    if (ground.length)
    {
        html += `<h3>地上</h3><ul class="items">${ground.map((name, index) =>
            `<li><span>${esc(name)} <small class="dim">${item_text(item_def(name))}</small></span>${button("pick", "拿取", { index }, { cls: "small", disabled: locked })}</li>`).join("")}</ul>`;
    }

    const def = node.def;
    if (def.shop)
    {
        if (trade_open(state))
        {
            html += `<h3>交易 <small class="dim">0 hr</small></h3><ul class="items">${def.shop.map((name) =>
                `<li><span>${esc(name)} <small class="dim">${item_text(item_def(name))}</small></span>${button("buy", `買 ${buy_price(state, name)}`, { name }, { cls: "small", disabled: locked })}</li>`).join("")}</ul>`;
            if (def.services?.includes("heal"))
            {
                html += `<p>${button("heal_service", `治療一個部位到 100% (${heal_price(state)} 銅幣)`, {}, { disabled: locked })}</p>`;
            }
        }
        else
        {
            html += `<p class="dim">商人只在白晝營業.</p>`;
        }
    }
    return html;
}

function render_combat_side()
{
    return `<h2>戰鬥中</h2><h3>背包 <small class="dim">使用物品會用掉這次行動</small></h3>${render_bag(true)}`;
}

function render_enemy(e)
{
    const k = state.player.base.knowledge;
    const can_target = armed?.kind === "attack" && state.combat.turn_ready;
    const parts = e.parts.map((part) =>
    {
        const core = k >= KNOWLEDGE_SEE_CORE && part.core ? " <em>核心</em>" : "";
        const loot = k >= KNOWLEDGE_SEE_LOOT && part.loot.length ? `<small class="dim"> 掉落: ${esc(part.loot.join(", "))}</small>` : "";
        const body = `<div class="row"><span>${esc(part.name)}${core}</span><span>${pct(part.d)}</span></div>
            ${part_bar(part.d)}<div class="dim small-text">${esc(part.actions.join(", "))}${loot}</div>`;
        return can_target
            ? `<button class="part target" data-act="target_enemy" data-uid="${e.uid}" data-part="${esc(part.id)}">${body}</button>`
            : `<div class="part">${body}</div>`;
    }).join("");
    return `<div class="enemy"><h4>${esc(e.name)}</h4>${meter(e.stamina, e.base.max_stamina, "stamina")}${parts}</div>`;
}

function render_combat()
{
    const c = state.combat;
    const p = state.player;
    const enemies = c.result ? c.enemies : active_enemies(state);
    let html = `<div class="combat"><div class="enemies">${enemies.map(render_enemy).join("")}</div>`;
    if (c.result)
    {
        const any_down = c.enemies.some((e) => e.down);
        const text = { won: any_down ? "戰鬥勝利." : "對手都逃走了.", retreat: "你撤退了.", dead: "你倒下了." }[c.result];
        html += `<div class="result"><h3>${text}</h3>${button("finish", "繼續", {}, { cls: "accent" })}</div>`;
    }
    else
    {
        const order = preview_order(state, 6).map((u) => u.side === "player" ? "<b>你</b>" : esc(u.name)).join(" → ");
        const actions = Object.entries(PLAYER_ACTIONS).map(([name, def]) =>
        {
            const part = player_action_part(state, name);
            const off = !part || is_broken(part);
            const extra = def.kind === "retreat" ? ` ${pct(retreat_chance(state))}` : "";
            const cls = armed?.action === name ? "accent" : "";
            return button("combat_action", `${name}${extra} <small>精力 ${def.stamina}</small>`, { action: name }, { cls, disabled: off, title: part ? `${part.name}` : "" });
        }).join("");
        const hint = armed?.kind === "attack" ? `<p class="accent-text">選擇目標部位. ${button("cancel", "取消", {}, { cls: "small" })}</p>` : "<p class=\"dim\">輪到你行動.</p>";
        html += `<div class="player-actions"><p class="dim">之後順序: ${order}</p>${hint}<div class="choices">${actions}</div>
            <p class="dim">精力 ${Math.round(p.stamina)} . 命中, 傷害與撤退都受部位與精力影響.</p></div>`;
    }
    const tail = state.log.slice(-8).map((l) => `<p class="${l.kind}">${esc(l.text)}</p>`).join("");
    return `${html}<div class="combat-log">${tail}</div></div>`;
}

function render_over()
{
    const o = state.over;
    return `<div class="over ${o.win ? "win" : "lose"}"><h2>${o.win ? "抵達" : "結束"}</h2><p>${esc(o.text)}</p>
        <p class="dim">${clock_text(state.clock)} . 種子 ${state.seed}</p>
        ${button("restart_same", "同圖重開")} ${button("restart_new", "新局", {}, { cls: "accent" })}</div>`;
}
