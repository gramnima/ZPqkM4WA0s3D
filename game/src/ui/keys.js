// Keyboard commands. Each command has a default key; a player override (localStorage) wins.
// Several commands may share a key: the first whose `when` holds runs.

const STORAGE_KEY = "sunset_keys";
const KEY_NAMES = { "Escape": "Esc", " ": "Space", "ArrowUp": "↑", "ArrowDown": "↓", "ArrowLeft": "←", "ArrowRight": "→", "Enter": "Enter", "Tab": "Tab" };

const commands = [];
let overrides = load_overrides();

function load_overrides()
{
    try
    {
        return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
    }
    catch
    {
        return {};
    }
}

function save_overrides()
{
    localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
}

// command: { id, label, group, key, when?: () => bool, run: () => void }
export function add_commands(list)
{
    commands.push(...list);
}

export function command_list()
{
    return commands;
}

export function key_of(id)
{
    return overrides[id] ?? commands.find((c) => c.id === id)?.key ?? null;
}

export function set_key(id, key)
{
    overrides[id] = key;
    save_overrides();
}

export function reset_keys()
{
    overrides = {};
    save_overrides();
}

export function key_label(key)
{
    if (!key)
    {
        return "-";
    }
    return KEY_NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : key);
}

export function label_of(id)
{
    return key_label(key_of(id));
}

export function normalize_key(ev)
{
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ["Shift", "Control", "Alt", "Meta"].includes(ev.key))
    {
        return null;
    }
    return ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
}

// The next key press goes to on_key instead of running a command (used to rebind). Esc cancels.
let capture = null;

export function capture_next_key(on_key)
{
    capture = on_key;
}

export function capturing()
{
    return !!capture;
}

// Returns true when a command ran or a key was captured.
export function handle_key(ev)
{
    // Held keys repeat; act once per press.
    if (ev.repeat)
    {
        return false;
    }
    const key = normalize_key(ev);
    if (!key)
    {
        return false;
    }
    if (capture)
    {
        const on_key = capture;
        capture = null;
        if (key !== "Escape")
        {
            on_key(key);
        }
        return true;
    }
    const command = commands.find((c) => key_of(c.id) === key && (!c.when || c.when()));
    if (!command)
    {
        return false;
    }
    command.run();
    return true;
}
