// Inspect card (shared): one card for places, enemies and items, opened from any screen.
// How much it shows is decided here, once, from the player's knowledge:
//   KNOWLEDGE_SEE_CORE   which parts are cores, and how the enemy compares to you;
//   KNOWLEDGE_SEE_LOOT   exact enemy numbers and what each part drops;
//   KNOWLEDGE_EXACT_DANGER exact danger and which creatures live at a place.

import { KNOWLEDGE_SEE_CORE, KNOWLEDGE_SEE_LOOT, KNOWLEDGE_EXACT_DANGER, PLAYER_PARTS, MOB_STATS, SUBNODE_TYPES } from "../config.js";
import { is_night, trade_open, buy_price, sell_price } from "../game.js";
import { stage_of, eff_speed } from "../body.js";
import { mob_matches_place, mob_matches_time, node_danger, node_label, place_of } from "../world.js";
import { item_def, pct } from "../util.js";
import { ui, esc, expand_refs, button, item_text, part_bar } from "./ctx.js";

const KIND_NAMES = { food: "食物", heal: "醫療 (段內)", repair: "醫療 (跨段)", light: "照明", equip: "裝備", coins: "錢", material: "素材" };

export const handlers =
{
    inspect: (d, prev) =>
    {
        ui.popup = { kind: d.kind, id: d.id };
        ui.armed = prev;    // looking at something does not cancel a pending choice
    },
    popup_close: (d, prev) =>
    {
        ui.popup = null;
        ui.armed = prev;
    },
};

export function active()
{
    return !!ui.popup;
}

function knowledge()
{
    return ui.state.player.base.knowledge;
}

function facts(rows)
{
    return `<dl class="facts">${rows.filter(Boolean).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("")}</dl>`;
}

// Compare a number with yours in words: what you can tell without knowing the exact value.
function compare(theirs, mine)
{
    const r = theirs / Math.max(0.1, mine);
    return r > 1.25 ? "比你高" : r < 0.8 ? "比你低" : "與你相近";
}

function node_card(id)
{
    const state = ui.state;
    const node = state.map.nodes[id];
    if (!node)
    {
        return "<p class=\"dim\">不明的地點.</p>";
    }
    const def = node.def;
    const k = knowledge();
    const risk = node_danger(node);
    const danger = k >= KNOWLEDGE_EXACT_DANGER ? `${(risk * 100).toFixed(1)}%/hr` : risk < 0.04 ? "低" : risk < 0.08 ? "中" : "高";
    const type = node.type && SUBNODE_TYPES[node.type];
    const here = id === state.place;
    const night = is_night(state.clock);
    let creatures = null;
    if (k >= KNOWLEDGE_EXACT_DANGER)
    {
        const list = state.world.mobs.filter((m) => MOB_STATS[m.id] && mob_matches_place(m, place_of(node)) && mob_matches_time(m, night)).map((m) => m.name);
        creatures = ["這個時段會遇到", esc(list.join(", ") || "沒有")];
    }
    const lingering = state.lingering[id];
    return `<h3>${esc(node_label(node))}</h3>
        <p class="dim">${esc(expand_refs(node.description) || "沒有描述.")}</p>
        ${facts([
            ["地形", esc(def.tags.join(", "))],
            type && ["類型", `${esc(node.type)}${k >= KNOWLEDGE_EXACT_DANGER ? ` <small class="dim">危險 x${type.danger}, 找物資 x${type.find}, 休息危險 x${type.rest_danger}</small>` : ""}`],
            ["停留危險", `${danger}${night ? " (夜晚加倍)" : ""}`],
            def.shop && ["商店", `${here && trade_open(state) ? "營業中" : "白晝營業"}: ${esc(def.shop.join(", "))}`],
            def.services?.includes("heal") && ["服務", "付費治療"],
            ["去過", state.visited.has(id) ? "是" : "否"],
            lingering && ["留守的敵人", `<span class="bad">${esc(lingering.units.map((u) => u.name).join(", "))}</span>`],
            creatures,
        ])}`;
}

function enemy_card(uid)
{
    const state = ui.state;
    const unit = state.combat?.enemies.find((e) => String(e.uid) === String(uid));
    if (!unit)
    {
        return "<p class=\"dim\">看不到了.</p>";
    }
    const mob = state.world.mobs.find((m) => m.id === unit.mob_id);
    const p = state.player;
    const k = knowledge();
    const status = unit.down ? "倒下" : unit.fled ? "逃走" : `精力 ${Math.round(unit.stamina)}/${unit.base.max_stamina}`;
    let numbers;
    if (k >= KNOWLEDGE_SEE_LOOT)
    {
        numbers = [["攻 / 防 / 速", `${unit.base.attack} / ${unit.base.defense} / ${eff_speed(unit).toFixed(1)}`]];
    }
    else if (k >= KNOWLEDGE_SEE_CORE)
    {
        numbers = [
            ["攻擊", compare(unit.base.attack, p.base.attack)],
            ["防禦", compare(unit.base.defense, p.base.defense)],
            ["速度", compare(eff_speed(unit), eff_speed(p))],
        ];
    }
    else
    {
        numbers = [["實力", "看不出來"]];
    }
    const parts = unit.parts.map((part) =>
    {
        const core = k >= KNOWLEDGE_SEE_CORE && part.core ? " <em>核心</em>" : "";
        const loot = k >= KNOWLEDGE_SEE_LOOT ? `<small class="dim">掉落: ${esc(part.loot.join(", ") || "無")}</small>` : "";
        return `<div class="part"><div class="row"><span>${esc(part.name)}${core}</span><span>${pct(part.d)} ${stage_of(part.d).name}</span></div>
            ${part_bar(part.d)}<div class="dim small-text">${esc(part.actions.join(", "))}</div>${loot}</div>`;
    }).join("");
    return `<h3>${esc(unit.name)}</h3>
        ${mob?.summary ? `<p class="dim">${esc(expand_refs(mob.summary))}</p>` : ""}
        ${facts([["狀態", status], ...numbers, mob && ["習性", `${esc(mob.time)}, ${esc(mob.rarity)}`]])}
        ${parts}
        ${k < KNOWLEDGE_SEE_CORE ? "<p class=\"dim small-text\">知識不足, 認不出牠的要害.</p>" : ""}`;
}

function item_card(name)
{
    const state = ui.state;
    const def = item_def(name);
    const slot = def.slot && PLAYER_PARTS.find((p) => p.id === def.slot)?.name;
    const shop = state.map.nodes[state.place].def.shop;
    const trading = trade_open(state);
    return `<h3>${esc(name)}</h3>
        ${facts([
            ["種類", KIND_NAMES[def.kind] ?? def.kind],
            ["效果", item_text(def)],
            slot && ["裝在", esc(slot)],
            def.kind === "heal" && ["說明", "只在目前傷勢階段內回復, 跨不過階段."],
            def.kind === "repair" && ["說明", "可以跨過傷勢階段修復."],
            def.kind === "light" && ["說明", "夜裡怕火的生物會退開, 趨光的會靠近."],
            trading && shop?.includes(name) && ["這裡買", `${buy_price(state, name)} 銅幣`],
            trading && ["這裡賣", `${sell_price(state, name)} 銅幣`],
        ])}`;
}

const CARDS = { node: node_card, enemy: enemy_card, item: item_card };

export function render()
{
    const { kind, id } = ui.popup;
    return `<div class="card">${CARDS[kind]?.(id) ?? ""}<p>${button("popup_close", "關閉", {}, { cls: "small" })}</p></div>`;
}
