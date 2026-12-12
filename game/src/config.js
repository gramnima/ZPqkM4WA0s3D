// Tunable numbers for the prototype. draft.md §11 has not fixed the formulas yet,
// so every value here is a placeholder meant to be tuned.

export const WORLD_URL = "/world.json";

// ---- Run ----
export const START_PLACE = "村莊";
export const GOAL_PLACE = "城市";              // prototype end point until endings exist
export const RUN_LENGTH_HOURS = 24 * 6;        // ice season closes the roads after this
export const START_HOUR = 8;
export const START_COINS = 20;
export const START_ITEMS = ["乾糧", "乾糧", "繃帶", "火把"];
export const START_EQUIP = { arm_r: "短刀", torso: "衣物" };
export const LOG_MAX = 2000;                   // messages kept for the journal

// ---- Day and night ----
export const DAY_START_HOUR = 6;
export const BASE_NIGHT_HOURS = 10;            // night length on day 1
export const NIGHT_GROWTH_PER_DAY = 1;         // the dying sun: nights grow every day
export const MAX_NIGHT_HOURS = 20;
export const NIGHT_DANGER_MULT = 2;

// ---- Economy ----
export const INFLATION_PER_DAY = 0.15;         // prices multiply by (1 + this) each day
export const SELL_RATIO = 0.5;
export const HEAL_SERVICE_VALUE = 30;          // cross-stage repair of one part to 1.0

// ---- Map (draft §2) ----
// Settlements are single nodes. Wild places (PLACE_DEFS region: true) are regions: a random set
// of sub-nodes whose only fixed promise is that each route out of the region ends at its neighbor,
// and that crossing hub -> neighbor takes exactly that route's dist.
export const SPINE_SEGMENT_HOURS = 3;          // about one sub-node per this many hours of a route
export const BRANCH_RANGE = [1, 3];            // dead-end side paths per region
export const BRANCH_HOURS = [1, 3];
export const CROSS_LINK_RANGE = [1, 2];        // extra links between sub-nodes of one region
export const HIDDEN_LINK_CHANCE = 0.5;         // a cross link is a hidden shortcut, found by searching
export const SHORTCUT_FACTOR = 0.6;            // hidden link hours = path it skips * this
export const SHORTCUT_DANGER_MULT = 1.5;
export const BLOCKED_LINK_CHANCE = 0.5;        // per region: one road with a detour is blocked
export const EDGE_DANGER_JITTER = 0.5;         // edge risk = node risk * (1 +- this)
export const REGION_SPACING_X = 260;           // layout distance between places
export const REGION_SPACING_Y = 200;
export const BRANCH_SPACING = 56;              // layout distance of a side path from its parent

// Sub-node types inside a region. danger: encounter risk, find: search find chance,
// loot: extra drop chance after a fight there, rest_danger: risk while resting.
export const SUBNODE_TYPES =
{
    "空地": { weight: 5, danger: 1, find: 1, loot: 0, rest_danger: 1 },
    "資源點": { weight: 2, danger: 1, find: 1.8, loot: 0, rest_danger: 1 },
    "巢穴": { weight: 1, danger: 2.2, find: 1, loot: 0.25, rest_danger: 1.5 },
    "營地": { weight: 1, danger: 0.8, find: 0.6, loot: 0, rest_danger: 0.3 },
};

// ---- Knowledge thresholds (draft §4.1) ----
export const KNOWLEDGE_SEE_CORE = 2;
export const KNOWLEDGE_SEE_LOOT = 5;
export const KNOWLEDGE_EXACT_DANGER = 5;
export const KNOWLEDGE_SEE_SHORTCUT = 6;
export const SHORTCUT_FIND_CHANCE = 0.15;      // per search hour at an endpoint

// ---- Stamina (draft §4.2) ----
export const STAMINA_FLOOR = 0.5;              // performance multiplier at 0 stamina
export const TRAVEL_STAMINA_PER_HOUR = 3;
export const SEARCH_STAMINA_PER_HOUR = 5;
export const REST_STAMINA_PER_HOUR = 8;

// ---- Body (draft §6) ----
export const BROKEN_AT = 0.4;
export const STAGES =
[
    { name: "完好", above: 0.9, cap: 1.0 },
    { name: "輕傷", above: 0.7, cap: 0.9 },
    { name: "重傷", above: 0.4, cap: 0.7 },
    { name: "損毀", above: -1, cap: 0.4 },
];
export const REGEN_PER_REST_HOUR = 0.01;
export const MOVE_PART_IDS = ["legs", "wings"];  // parts that drive speed and travel time
export const BROKEN_LEGS_TRAVEL_MULT = 2.5;

// ---- Search and rest ----
export const SEARCH_FIND_CHANCE = 0.35;
export const REST_DANGER_MULT = 0.5;
export const REST_MAX_HOURS = 24;      // cap for "rest until morning / until rested"
export const TORCH_HOURS = 6;

// ---- Combat (draft §9) ----
export const GAUGE_MAX = 100;
export const BASE_HIT = 0.85;
export const HIT_PER_SPEED = 0.02;
export const LUCK_HIT = 0.01;
export const MIN_HIT = 0.4;
export const MAX_HIT = 0.97;
export const MIN_DAMAGE = 0.5;
export const DAMAGE_SPREAD = 0.15;
export const GUARD_FLAT = 3;
export const RETREAT_BASE = 0.55;
export const RETREAT_PER_EXTRA_ENEMY = 0.08;
export const LUCK_RETREAT = 0.01;
export const MOB_ACTION_STAMINA = 5;
export const MOB_FLEE_CHANCE = { hostile: 0.3, neutral: 0.6 };
export const MAX_ENEMIES_PER_FIGHT = 3;
export const SWARM_GROUP_MIN = 15;             // groups this large fight as one unit
export const LOOT_CHANCE = 0.6;
export const LUCK_LOOT = 0.02;
export const LINGER_HOURS = 24;                // enemies left at a node after you retreat
export const RARITY_WEIGHT = { "常見": 3, "少見": 2, "罕見": 1 };

// ---- Player (draft §5) ----
export const PLAYER_BASE =
{
    max_stamina: 100, speed: 10, knowledge: 3, attack: 4, defense: 1, lucky: 3,
    bag_slots: 8, max_weight: 24,
};
export const PLAYER_PARTS =
[
    { id: "head", name: "頭部", core: true, hp: 20, hit_weight: 1, actions: [] },
    { id: "torso", name: "軀幹", core: true, hp: 45, hit_weight: 3, actions: [] },
    { id: "arm_r", name: "右臂", core: false, hp: 25, hit_weight: 2, actions: ["揮擊"] },
    { id: "arm_l", name: "左臂", core: false, hp: 25, hit_weight: 2, actions: ["格擋", "推擊"] },
    { id: "legs", name: "腿部", core: false, hp: 30, hit_weight: 2, actions: ["撤退"] },
];

// Player action effects. Mob actions are classified by name in combat.js.
export const PLAYER_ACTIONS =
{
    "揮擊": { kind: "attack", power: 1.0, stamina: 6 },
    "推擊": { kind: "attack", power: 0.5, stamina: 5 },
    "格擋": { kind: "guard", stamina: 4 },
    "撤退": { kind: "retreat", stamina: 6 },
};

// System stats for mobs that can be fought, keyed by world.json mob id.
// world.json six-axis stats stay narrative only (draft §5).
export const MOB_STATS =
{
    m1: { speed: 12, attack: 4, defense: 1, max_stamina: 40, part_hp: 18, hostile: true },       // 夜行狼
    m3: { speed: 9, attack: 6, defense: 2, max_stamina: 50, part_hp: 24, hostile: true },        // 強盜
    m4: { speed: 13, attack: 3, defense: 1, max_stamina: 40, part_hp: 22, hostile: false },      // 灰角鹿
    "6beedkv": { speed: 11, attack: 3, defense: 0, max_stamina: 30, part_hp: 12, hostile: true }, // 野狗
    wrag9de: { speed: 10, attack: 4, defense: 1, max_stamina: 35, part_hp: 16, hostile: true },  // 哥布林
    mk1fafi: { speed: 15, attack: 2, defense: 0, max_stamina: 20, part_hp: 6, hostile: true },   // 狹穴蝠
    jlw4hx8: { speed: 9, attack: 6, defense: 3, max_stamina: 50, part_hp: 35, hostile: false },  // 黑背野豬
    i99xx84: { speed: 8, attack: 2, defense: 0, max_stamina: 60, part_hp: 40, hostile: true },   // 灰燼蛾群
};

// Lit torch at night changes who shows up (world.json lore: fire is double-edged).
export const FIRE_ENCOUNTER_MULT = { m1: 0.3, wrag9de: 0.5, i99xx84: 3 };

// Game-side data for world.json places. Places missing here are left off the map.
// tags are matched against mob.region; finds are search loot weights.
export const PLACE_DEFS =
{
    "村莊": { tags: ["村莊"], danger: 0.01, shop: ["乾糧", "繃帶", "火把"], services: [], finds: { "乾糧": 1, "零碎物": 2 } },
    "平原": { region: true, tags: ["野外", "平原", "草原"], danger: 0.06, finds: { "獸肉": 1, "零碎物": 2, "繃帶": 1 } },
    "驛站A": { tags: ["道路", "驛站"], danger: 0.03, shop: ["乾糧", "繃帶", "火把", "簡陋武器"], services: ["heal"], finds: { "零碎物": 2, "乾糧": 1 } },
    "森林": { region: true, tags: ["野外", "林地", "森林"], danger: 0.1, finds: { "獸肉": 2, "獸筋": 1, "火把": 1, "夾板": 1 } },
    "大河": { region: true, tags: ["野外", "大河"], danger: 0.05, finds: { "獸肉": 2, "零碎物": 1 } },
    "主要道路A": { region: true, tags: ["道路", "主要道路"], danger: 0.07, finds: { "零碎物": 2, "隨身物": 1 } },
    "驛站B": { tags: ["道路", "驛站"], danger: 0.03, shop: ["乾糧", "繃帶", "火把", "夾板", "皮甲"], services: ["heal"], finds: { "零碎物": 2, "乾糧": 1 } },
    "主要道路B": { region: true, tags: ["道路", "主要道路"], danger: 0.07, finds: { "零碎物": 2, "隨身物": 1 } },
    "峭壁": { region: true, tags: ["野外", "峭壁", "洞穴"], danger: 0.12, finds: { "翼膜": 1, "零碎物": 1, "夾板": 1 } },
    "城市外圍": { tags: ["城市外圍", "城門"], danger: 0.04, shop: ["乾糧", "繃帶", "火把", "武器"], services: ["heal"], finds: { "零碎物": 2, "乾糧": 1 } },
    "港口": { tags: ["港口"], danger: 0.04, shop: ["乾糧", "火把", "盾牌"], services: [], finds: { "獸肉": 1, "零碎物": 2 } },
    "城市": { tags: ["城市"], danger: 0.0, shop: ["乾糧", "繃帶", "夾板"], services: ["heal"], finds: { "零碎物": 1 } },
};

// Items. 1 item = 1 bag slot (draft §7). Loot names from world.json that are
// missing here become plain materials (DEFAULT_ITEM).
export const ITEMS =
{
    "乾糧": { kind: "food", stamina: 30, weight: 1, value: 6 },
    "獸肉": { kind: "food", stamina: 18, weight: 2, value: 4 },
    "繃帶": { kind: "heal", amount: 0.15, weight: 1, value: 10 },     // natural: stays inside the stage
    "夾板": { kind: "repair", amount: 0.35, weight: 2, value: 40 },   // crosses stages
    "火把": { kind: "light", hours: TORCH_HOURS, weight: 1, value: 5 },
    "短刀": { kind: "equip", slot: "arm_r", attack: 4, weight: 1, value: 15 },
    "簡陋武器": { kind: "equip", slot: "arm_r", attack: 3, weight: 2, value: 8 },
    "武器": { kind: "equip", slot: "arm_r", attack: 6, weight: 3, value: 25 },
    "盾牌": { kind: "equip", slot: "arm_l", defense: 3, weight: 4, value: 20 },
    "皮甲": { kind: "equip", slot: "torso", defense: 2, weight: 4, value: 30 },
    "衣物": { kind: "equip", slot: "torso", defense: 1, weight: 2, value: 5 },
    "制服": { kind: "equip", slot: "torso", defense: 1, weight: 2, value: 8 },
    "靴子": { kind: "equip", slot: "legs", defense: 1, weight: 2, value: 8 },
    "隨身物": { kind: "coins", min: 4, max: 15, weight: 0, value: 0 },
    "皮毛": { kind: "material", weight: 2, value: 6 },
    "皮革": { kind: "material", weight: 2, value: 8 },
    "獸皮": { kind: "material", weight: 2, value: 5 },
    "獸筋": { kind: "material", weight: 1, value: 4 },
    "牙齒": { kind: "material", weight: 0.5, value: 3 },
    "鹿角": { kind: "material", weight: 2, value: 10 },
    "獠牙": { kind: "material", weight: 1, value: 8 },
    "翼膜": { kind: "material", weight: 0.5, value: 3 },
    "爪": { kind: "material", weight: 0.5, value: 3 },
    "翅粉": { kind: "material", weight: 0.5, value: 6 },
    "零碎物": { kind: "material", weight: 1, value: 2 },
};
export const DEFAULT_ITEM = { kind: "material", weight: 1, value: 2 };
