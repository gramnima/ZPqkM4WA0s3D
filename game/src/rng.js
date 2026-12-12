// Seeded random source (mulberry32) so a run's map can be reproduced from its seed.

export function make_rng(seed)
{
    let s = seed >>> 0;
    const next = () =>
    {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return {
        next,
        chance: (p) => next() < p,
        range: (lo, hi) => lo + next() * (hi - lo),
        int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
        pick: (list) => list[Math.floor(next() * list.length)],
        // entries: [[value, weight], ...]; returns null when every weight is 0.
        weighted: (entries) =>
        {
            const total = entries.reduce((sum, [, w]) => sum + w, 0);
            if (total <= 0)
            {
                return null;
            }
            let roll = next() * total;
            for (const [value, w] of entries)
            {
                roll -= w;
                if (roll < 0)
                {
                    return value;
                }
            }
            return entries[entries.length - 1][0];
        },
    };
}
