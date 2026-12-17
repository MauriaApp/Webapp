import type { EvaluatedSlot } from "./isen3-grades";

export function moduleGoal(
    slots: EvaluatedSlot[],
    target: number,
    offsets: Record<string, number>
) {
    const pending = slots.filter((s) => s.realAverage === null);
    const total = slots.reduce((n, s) => n + s.slot.weight, 0);
    const earned = slots.reduce(
        (n, s) => n + s.slot.weight * (s.realAverage ?? 0),
        0
    );
    const remaining = pending.reduce((n, s) => n + s.slot.weight, 0);
    const required = target * total - earned;
    const maximum = (earned + 20 * remaining) / total;
    if (required > 20 * remaining + 1e-9) return { maximum, grades: null };
    // Shift all targets together, redistributing points when a grade hits 0 or 20.
    const grade = (base: number, id: string) =>
        Math.min(20, Math.max(0, base + (offsets[id] ?? 0)));
    let low = -2,
        high = 22;
    for (let i = 0; i < 48; i++) {
        const mid = (low + high) / 2;
        const points = pending.reduce(
            (n, { slot }) => n + slot.weight * grade(mid, slot.id),
            0
        );
        if (points < required) low = mid;
        else high = mid;
    }
    const grades = Object.fromEntries(
        pending.map(({ slot }) => [
            slot.id,
            Math.ceil(grade(high, slot.id) * 100 - 1e-9) / 100,
        ])
    );
    return { maximum, grades };
}
