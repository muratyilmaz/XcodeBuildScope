import {
  type Task,
  type Report,
  key,
  coverage,
  intervals,
  leaf,
  cycles,
  collapse,
} from "./analysis";
export const fmt = (n: number | null) =>
  n == null ? "—" : n < 1 ? Math.round(n * 1000) + " ms" : n.toFixed(2) + " sn";
export const date = (t: number) =>
  new Date(t).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
export const diff = (n: number | null) =>
  n == null ? "—" : (n > 0 ? "+" : n < 0 ? "−" : "") + fmt(Math.abs(n));
export const kind: Record<string, string> = {
  swift: "Swift",
  native: "C / ObjC",
  link: "Link",
  script: "Script",
  asset: "Varlık",
  phase: "Build",
  other: "Diğer",
};
export function timeline(tasks: Task[]) {
  const rows = new Map<string, Task[]>();
  for (const t of tasks) {
    const id = t.target || t.name;
    if (!rows.has(id)) rows.set(id, []);
    rows.get(id)!.push(t);
  }
  return [...rows]
    .map(([name, list]) => {
      const start = Math.min(...list.map((t) => t.start)),
        end = Math.max(...list.map((t) => t.start + t.seconds));
      const parts = intervals(
        list
          .filter((t) => ["swift", "native"].includes(t.kind))
          .map((t) => [t.start, t.start + t.seconds]),
      );
      return {
        name,
        start,
        span: end - start,
        active: coverage(parts),
        parts,
        list: list.sort((a, b) => a.start - b.start),
      };
    })
    .sort((a, b) => a.start - b.start);
}
export function changes(tasks: Task[], prev: Task[] = []) {
  const id = (t: Task) => key(t) + JSON.stringify([...t.files].sort());
  const byId = new Map<string, Task[]>();
  for (const t of prev) {
    const k = id(t);
    if (!byId.has(k)) byId.set(k, []);
    byId.get(k)!.push(t);
  }
  const counts = new Map<string, number>();
  for (const t of tasks) counts.set(id(t), (counts.get(id(t)) || 0) + 1);
  return tasks.map((t) => {
    const found = byId.get(id(t));
    const old =
      found?.length === 1 && counts.get(id(t)) === 1 ? found[0] : null;
    return { ...t, old, delta: old ? t.seconds - old.seconds : null };
  });
}
export const label = (t: Task) =>
  t.files.length > 1
    ? leaf(t.target) + " · " + t.files.length + " dosya"
    : t.name;
export function findings(r: Report) {
  const longest = (f: (t: Task) => boolean) =>
    r.tasks.filter(f).sort((a, b) => b.seconds - a.seconds)[0];
  const group = longest((t) => t.files.length > 1),
    swift = longest((t) => t.files.length === 1),
    script = longest((t) => t.kind === "script");
  const rows: string[] = [];
  if (group)
    rows.push(
      label(group) +
        " birlikte derlendi (" +
        fmt(group.seconds) +
        "). Tek dosya süresini doğrulamak için ilgili dosyayı değiştirip incremental build al.",
    );
  if (swift)
    rows.push(
      swift.name +
        " en uzun tekil Swift görevi (" +
        fmt(swift.seconds) +
        "). Benzer derlemelerde CPU süresi ve geçen süreyi karşılaştır.",
    );
  if (script)
    rows.push(
      script.name +
        " · " +
        fmt(script.seconds) +
        ". Script’in her derlemede çalışması gerekip gerekmediğini ve girdi/çıktı tanımlarını incele.",
    );
  if (
    r.diagnostics.some(
      ([, m]) => m.includes("ModuleCache") || m.includes(".pcm"),
    )
  )
    rows.push(
      "Modül önbelleği uyarıları var. Önceden derlenmiş SDK’ların debug sembollerindeki makineye özel yolları denetle.",
    );
  return rows;
}
export function html(r: Report, prev?: Report) {
  const esc = (s: unknown) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  const table = (header: string[], rows: unknown[][]) =>
    "<table><thead><tr>" +
    header.map((h) => "<th>" + h + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (row) =>
          "<tr>" + row.map((x) => "<td>" + esc(x) + "</td>").join("") + "</tr>",
      )
      .join("") +
    "</tbody></table>";
  return (
    '<!doctype html><html lang="tr"><meta charset="utf-8"><title>Buildscope</title><style>body{font:14px system-ui;color:#23304a;max-width:1150px;margin:40px auto}h1,h2{color:#224ab7}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #dae0ed;padding:7px;text-align:left;overflow-wrap:anywhere}th{background:#edf2fc;position:sticky;top:0}tr{break-inside:avoid}</style><h1>Buildscope · ' +
    esc(r.scheme) +
    "</h1><p>" +
    esc(
      [
        date(r.date),
        r.action,
        r.configuration,
        r.sdk,
        r.category,
        r.result,
        fmt(r.duration),
      ].join(" · "),
    ) +
    "</p>" +
    (prev
      ? "<p>Karşılaştırma · " +
        date(prev.date) +
        " · " +
        diff(r.duration - prev.duration) +
        "</p>"
      : "") +
    findings(r)
      .map((m) => "<p>" + esc(m) + "</p>")
      .join("") +
    "<h2>Zaman çizelgesi</h2>" +
    table(
      ["Target", "Başlangıç", "Aralık", "Derleme"],
      timeline(r.tasks).map((t) => [
        t.name,
        fmt(t.start),
        fmt(t.span),
        fmt(t.active),
      ]),
    ) +
    "<h2>Döngü grupları</h2>" +
    table(
      ["Düzey", "Üyeler"],
      [
        ...cycles(collapse(r.graph)).map((c) => ["Proje", c.join(", ")]),
        ...cycles(r.graph).map((c) => ["Target", c.join(", ")]),
      ],
    ) +
    "<h2>Tanılar</h2>" +
    table(["Tür", "Mesaj"], r.diagnostics) +
    "<h2>Görevler</h2>" +
    table(
      ["Target", "Tür", "Görev", "Süre", "Fark", "CPU (ms)", "MiB"],
      changes(r.tasks, prev?.tasks)
        .sort((a, b) => b.seconds - a.seconds)
        .map((t) => [
          t.target,
          kind[t.kind],
          label(t),
          fmt(t.seconds),
          diff(t.delta),
          t.cpu?.toFixed(1),
          t.memory?.toFixed(1),
        ]),
    ) +
    "<h2>Bağımlılıklar</h2>" +
    table(
      ["Target", "Doğrudan bağımlılıklar"],
      Object.entries(r.graph).map(([k, v]) => [k, v.join(", ")]),
    ) +
    "</html>"
  );
}
