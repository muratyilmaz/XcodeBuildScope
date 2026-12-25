export type Graph = Record<string, string[]>;
export type Task = {
  name: string;
  target: string;
  kind: string;
  files: string[];
  start: number;
  seconds: number;
  user: number | null;
  system: number | null;
  cpu: number | null;
  memory: number | null;
};
export type Summary = {
  id: string;
  project: string;
  scheme: string;
  action: string;
  configuration: string;
  sdk: string;
  xcode: string;
  category: string;
  result: string;
  duration: number;
  date: number;
};
export type Report = Summary & {
  tasks: Task[];
  graph: Graph;
  diagnostics: [string, string][];
  fresh: number;
  cached: number;
};
export const owner = (k: string) => k.split("/")[0];
export const leaf = (k: string) => k.split("/").at(-1) || k;
export function collapse(g: Graph) {
  const p = new Map<string, Set<string>>();
  for (const [src, targets] of Object.entries(g)) {
    const name = owner(src);
    if (!p.has(name)) p.set(name, new Set());
    for (const t of targets) if (name !== owner(t)) p.get(name)!.add(owner(t));
  }
  return Object.fromEntries([...p].map(([n, s]) => [n, [...s]])) as Graph;
}
export function cycles(g: Graph) {
  let seq = 0;
  const index = new Map<string, number>(),
    low = new Map<string, number>(),
    stack: string[] = [],
    active = new Set<string>(),
    out: string[][] = [];
  function visit(x: string) {
    index.set(x, seq);
    low.set(x, seq++);
    stack.push(x);
    active.add(x);
    for (const y of g[x] || []) {
      if (!index.has(y)) {
        visit(y);
        low.set(x, Math.min(low.get(x)!, low.get(y)!));
      } else if (active.has(y))
        low.set(x, Math.min(low.get(x)!, index.get(y)!));
    }
    if (low.get(x) === index.get(x)) {
      const members = [];
      let k;
      do {
        k = stack.pop()!;
        members.push(k);
        active.delete(k);
      } while (k !== x);
      if (members.length > 1 || g[x]?.includes(x)) out.push(members);
    }
  }
  Object.keys(g).forEach((n) => {
    if (!index.has(n)) visit(n);
  });
  return out;
}
export function impact(g: Graph, seeds: string[]) {
  const rev = new Map<string, string[]>();
  for (const [a, targets] of Object.entries(g))
    for (const b of targets) {
      if (!rev.has(b)) rev.set(b, []);
      rev.get(b)!.push(a);
    }
  const seen = new Set(seeds),
    paths = new Map<string, string[]>(),
    queue = seeds.map((x) => [x]);
  for (let i = 0; i < queue.length; i++)
    for (const x of rev.get(queue[i][0]) || []) {
      if (seen.has(x)) continue;
      seen.add(x);
      const path = [x, ...queue[i]];
      paths.set(x, path);
      queue.push(path);
    }
  return paths;
}
export function intervals(parts: number[][]) {
  const out: number[][] = [];
  for (const [a, b] of [...parts].sort((a, b) => a[0] - b[0])) {
    const last = out.at(-1);
    if (last && last[1] >= a) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
export const coverage = (parts: number[][]) =>
  intervals(parts).reduce((s, [a, b]) => s + b - a, 0);
const keys = [
  "project",
  "scheme",
  "action",
  "configuration",
  "sdk",
  "xcode",
  "category",
  "result",
] as const;
export const compatible = (
  a: Pick<Summary, (typeof keys)[number]>,
  b: Pick<Summary, (typeof keys)[number]>,
) => a.result === "ok" && keys.every((k) => a[k] === b[k]);
export function stats(values: number[]) {
  const v = [...values].sort((a, b) => a - b),
    n = v.length;
  return {
    median: (v[Math.floor((n - 1) / 2)] + v[Math.floor(n / 2)]) / 2,
    p90: v[Math.ceil(n * 0.9) - 1],
  };
}
export function key(t: Task) {
  return JSON.stringify([t.kind, t.target, t.name]);
}
