import type { Finding } from "../types";

/**
 * A findings list that notes how many points each finding moved.
 * The rules change the score and then push the finding that explains it, so the difference since the last push belongs to it.
 */
export function ledger(score: () => number): Finding[] {
  const list: Finding[] = [];
  let last = score();
  Object.defineProperty(list, "push", {
    enumerable: false,
    value: (...items: Finding[]) => {
      const now = score();
      for (const f of items) {
        // findings passed on from another ledger already know their points
        if (f.points !== undefined) continue;
        f.points = now - last;
        last = now;
      }
      last = now;
      return Array.prototype.push.apply(list, items);
    },
  });
  return list;
}
