import { useMemo, useState, lazy, Suspense } from "react";
import {
  type Report,
  type Task,
  type Summary,
  stats,
  cycles,
  collapse,
  leaf,
} from "./analysis";
import {
  fmt,
  date,
  diff,
  kind,
  label,
  timeline,
  changes,
  findings,
} from "./report";
import { ChevronRight, Search, ArrowUpRight } from "lucide-react";
const Trend = lazy(() => import("./Trend"));
export function Delta({ n }: { n: number | null }) {
  return (
    <span className={n == null ? "" : n > 0 ? "bad" : "good"}>{diff(n)}</span>
  );
}
export function Overview({
  r,
  prev,
  rows,
  go,
  open,
}: {
  r: Report;
  prev?: Report;
  rows: Summary[];
  go: (n: number) => void;
  open: (id: string) => void;
}) {
  const { median, p90 } = stats(rows.map((s) => s.duration));
  const tasks = changes(r.tasks, prev?.tasks).sort(
    (a, b) => b.seconds - a.seconds,
  );
  const grouped = tasks.filter((t) => t.files.length > 1),
    single = tasks.filter((t) => t.files.length === 1);
  const projects = collapse(r.graph);
  const slower = tasks
    .filter((t) => t.delta != null && t.delta > 0)
    .sort((a, b) => b.delta! - a.delta!)
    .slice(0, 5);
  const lastTargets = new Map(
    timeline(prev?.tasks || []).map((t) => [t.name, t]),
  );
  const increases = timeline(r.tasks)
    .flatMap((t) => {
      const old = lastTargets.get(t.name);
      if (!old || old.active >= t.active) return [];
      return [{ name: t.name, delta: t.active - old.active }];
    })
    .sort((a, b) => b.delta - a.delta)
    .slice(0, 5);
  return (
    <>
      <div className="metrics">
        <section>
          <small>Toplam süre</small>
          <b>{fmt(r.duration)}</b>
          {prev ? (
            <Delta n={r.duration - prev.duration} />
          ) : r.result === "ok" ? (
            "Başarılı"
          ) : (
            r.result
          )}
        </section>
        <section>
          <small>En uzun tekil Swift</small>
          <b>{fmt(single[0]?.seconds)}</b>
          <span title={single[0]?.name}>
            {single[0]?.name || "Tekil görev yok"}
          </span>
        </section>
        <section>
          <small>Swift görevleri</small>
          <b>{grouped.length + single.length}</b>
          {single.length} tekil · {grouped.length} grup
        </section>
        <section>
          <small>Tanılar</small>
          <b>{r.diagnostics.length}</b>
          {r.diagnostics.filter(([k]) => k.includes("error")).length} hata ·
          benzersiz mesajlar
        </section>
      </div>
      <div className="split">
        <div>
          <section>
            <h3>
              Derleme eğilimi <em>{rows.length} kayıt</em>
              <span className="grow" />
              {rows.length > 0 && (
                <small>
                  Medyan {fmt(median)}　 P90 {fmt(p90)}
                </small>
              )}
            </h3>
            {rows.length >= 2 ? (
              <Suspense fallback={<p>Grafik hazırlanıyor…</p>}>
                <Trend rows={[...rows].reverse()} open={open} />
              </Suspense>
            ) : (
              <p>
                Grafik için aynı koşullarda en az iki başarılı derleme gerekli.
              </p>
            )}
            <small>
              Aynı scheme, işlem, yapılandırma, SDK, Xcode ve derleme türü.
            </small>
          </section>
          <section>
            <h3>
              En uzun görevler
              <button className="plain" onClick={() => go(2)}>
                Tümünü aç <ChevronRight />
              </button>
            </h3>
            {tasks.slice(0, 7).map((t, i) => (
              <button
                className="taskLine"
                key={i}
                onClick={() => go(t.kind === "swift" ? 1 : 2)}
              >
                <span>
                  <strong>{label(t)}</strong>
                  <small>
                    {kind[t.kind]} · {t.target}
                  </small>
                </span>
                <i>
                  <u
                    style={{
                      width: (t.seconds / tasks[0].seconds) * 100 + "%",
                    }}
                  />
                </i>
                <strong>{fmt(t.seconds)}</strong>
              </button>
            ))}
            {!tasks.length && <p>Bu kayıtta ölçülebilir görev yok.</p>}
          </section>
        </div>
        <div>
          <section>
            <h3>
              Bağımlılık grafiği
              <button
                title="Grafiğe git"
                className="plain"
                onClick={() => go(4)}
              >
                <ArrowUpRight />
              </button>
            </h3>
            <div className="figures">
              {Object.keys(projects).length} proje <span>·</span>{" "}
              {Object.keys(r.graph).length} target
            </div>
            <p>
              {Object.keys(r.graph).length
                ? cycles(projects).length +
                  " proje döngüsü · " +
                  cycles(r.graph).length +
                  " target döngüsü"
                : "Logda grafik bulunamadı."}
            </p>
            <button className="wide" onClick={() => go(4)}>
              Etki analizini aç <ChevronRight />
            </button>
          </section>
          {prev && (
            <section>
              <h3>En fazla yavaşlayanlar</h3>
              <small>Eşleşen görevler · {date(prev.date)} ile fark</small>
              {slower.map((t, i) => (
                <div key={i} className="change">
                  <span title={t.target}>{label(t)}</span>
                  <Delta n={t.delta} />
                </div>
              ))}
              {!slower.length && <p>Yavaşlayan eşleşmiş görev yok.</p>}
              <hr />
              <small>Target başına etkin derleme süresi farkı</small>
              {increases.map((t) => (
                <div className="change" key={t.name}>
                  <span title={t.name}>{leaf(t.name)}</span>
                  <Delta n={t.delta} />
                </div>
              ))}
              {!increases.length && (
                <p>Derleme süresi artan ortak target yok.</p>
              )}
            </section>
          )}
          <section>
            <h3>İnceleme önerileri</h3>
            {findings(r).map((x, i) => (
              <p className="tip" key={i}>
                {x}
              </p>
            ))}
            {!findings(r).length && <p>Bu derlemede öneri üretilmedi.</p>}
          </section>
        </div>
      </div>
    </>
  );
}
function Filter({
  value,
  set,
  hint,
}: {
  value: string;
  set: (s: string) => void;
  hint: string;
}) {
  return (
    <label className="search">
      <Search />
      <input
        type="search"
        value={value}
        onChange={(e) => set(e.target.value)}
        placeholder={hint}
      />
    </label>
  );
}
export function Tasks({
  r,
  prev,
  swift,
}: {
  r: Report;
  prev?: Report;
  swift: boolean;
}) {
  const [filter, set] = useState(swift ? "single" : "all"),
    [q, query] = useState(""),
    [sort, by] = useState<"seconds" | "cpu" | "memory" | "delta">("seconds"),
    [desc, direction] = useState(true),
    [count, more] = useState(100);
  const data = useMemo(() => changes(r.tasks, prev?.tasks), [r, prev]);
  const shown = data
    .filter(
      (t) =>
        (swift
          ? t.kind === "swift" &&
            (filter === "single" ? t.files.length === 1 : t.files.length > 1)
          : filter === "all" || filter === t.kind) &&
        [t.target, t.name, ...t.files]
          .join(" ")
          .toLowerCase()
          .includes(q.toLowerCase()),
    )
    .sort((a, b) =>
      a[sort] == null
        ? 1
        : b[sort] == null
          ? -1
          : (a[sort]! - b[sort]!) * (desc ? -1 : 1),
    );
  return (
    <section>
      <div className="tools">
        {swift ? (
          <div className="seg">
            {["single", "group"].map((k, i) => (
              <button
                key={k}
                className={filter === k ? "on" : ""}
                onClick={() => set(k)}
              >
                {i ? "Grup derlemeleri" : "Tekil dosyalar"} ·{" "}
                {
                  data.filter((t) =>
                    i ? t.files.length > 1 : t.files.length === 1,
                  ).length
                }
              </button>
            ))}
          </div>
        ) : (
          <select value={filter} onChange={(e) => set(e.target.value)}>
            {Object.entries({ all: "Tüm görevler", ...kind }).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        )}
        <Filter value={q} set={query} hint="Dosya veya target ara…" />
        <small>{shown.length} sonuç</small>
      </div>
      <p>
        {swift ? "Grup süresi dosyalara bölünmez. " : ""}CPU, kullanıcı ve
        sistem sürelerinin toplamı. Satırı açarak ayrıntıları görebilirsin.
      </p>
      <div className="table">
        <table>
          <thead>
            <tr>
              <th>Görev / Target</th>
              {(["seconds", "cpu", "memory", "delta"] as const).map((k, i) => (
                <th key={k}>
                  <button
                    className="plain"
                    onClick={() => {
                      direction(k === sort ? !desc : true);
                      by(k);
                    }}
                  >
                    {["Geçen süre", "CPU (ms)", "Tepe MiB", "Fark"][i]}{" "}
                    {sort === k ? (desc ? "↓" : "↑") : "↕"}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, count).map((t, i) => (
              <tr key={t.target + t.name + i}>
                <td>
                  <details>
                    <summary>{label(t)}</summary>
                    <p>
                      Başlangıç {fmt(t.start)} · Önceki{" "}
                      {fmt(t.old?.seconds ?? null)}
                    </p>
                    <p>
                      Kullanıcı {t.user?.toFixed(2) ?? "—"} ms · Sistem{" "}
                      {t.system?.toFixed(2) ?? "—"} ms
                    </p>
                    {t.cpu != null && (
                      <p>
                        CPU / geçen süre oranı %
                        {(t.cpu / (10 * t.seconds)).toFixed(1)}. Bu oran tek
                        başına yavaşlığın nedenini göstermez.
                      </p>
                    )}
                    {t.files.length > 1 && (
                      <div className="files">
                        {t.files.map((f, j) => (
                          <div key={j}>{f}</div>
                        ))}
                      </div>
                    )}
                  </details>
                  <small>
                    {kind[t.kind]} · {t.target || "Hazırlık"}
                  </small>
                </td>
                <td>{fmt(t.seconds)}</td>
                <td>{t.cpu?.toFixed(1) ?? "—"}</td>
                <td>{t.memory?.toFixed(1) ?? "—"}</td>
                <td>
                  <Delta n={t.delta} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!shown.length && <p>Eşleşen görev yok.</p>}
      {count < shown.length && (
        <button className="wide" onClick={() => more(count + 100)}>
          Daha fazla göster
        </button>
      )}
    </section>
  );
}
export function Timeline({ r }: { r: Report }) {
  const [zoom, setZoom] = useState(1),
    [q, set] = useState("");
  const rows = useMemo(() => timeline(r.tasks), [r]).filter((t) =>
    t.name.toLowerCase().includes(q.toLowerCase()),
  );
  const pct = (n: number) => (100 * n) / r.duration + "%";
  return (
    <section>
      <div className="tools">
        <Filter value={q} set={set} hint="Target veya aşama…" />
        <span className="dot" />
        Görev aralığı <span className="dot green" />
        Derleme <div className="grow" />
        <button onClick={() => setZoom(Math.max(zoom / 2, 1))}>−</button>
        {zoom}×
        <button onClick={() => setZoom(Math.min(zoom * 2, 16))}>+</button>
      </div>
      <p>
        İlk görevin başlangıcından son görevin bitişine kadar geçen süre maviyle
        gösterilir. Yeşil şeritler Swift ve C derlemelerini gösterir. Satırları
        açarak görevleri inceleyebilirsin.
      </p>
      <div className="timeline">
        <div style={{ width: zoom * 100 + "%" }}>
          <div className="lane ruler">
            <strong>Başlangıç sırası</strong>
            <div>
              {Array.from({ length: 10 }, (_, i) => (
                <small key={i}>{((r.duration * i) / 10).toFixed(1)} s</small>
              ))}
            </div>
          </div>
          {rows.map((t) => (
            <details key={t.name}>
              <summary
                className="lane"
                title={t.name + " · " + fmt(t.span) + " / " + fmt(t.active)}
              >
                <strong>
                  {leaf(t.name)}
                  <small>
                    {fmt(t.span)} · {fmt(t.active)}
                  </small>
                </strong>
                <div>
                  <i style={{ left: pct(t.start), width: pct(t.span) }} />
                  {t.parts.map(([a, b], i) => (
                    <i
                      key={i}
                      className="compile"
                      style={{ left: pct(a), width: pct(b - a) }}
                    />
                  ))}
                </div>
              </summary>
              {t.list.map((a, i) => (
                <div
                  key={i}
                  className="lane sub"
                  title={
                    label(a) + " · " + fmt(a.start) + " · " + fmt(a.seconds)
                  }
                >
                  <strong>
                    {label(a)}
                    <small>{fmt(a.seconds)}</small>
                  </strong>
                  <div>
                    <i
                      className={
                        ["swift", "native"].includes(a.kind) ? "compile" : ""
                      }
                      style={{ left: pct(a.start), width: pct(a.seconds) }}
                    />
                  </div>
                </div>
              ))}
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
export function Diagnostics({ r }: { r: Report }) {
  const [q, set] = useState("");
  return (
    <section>
      <div className="tools">
        <Filter value={q} set={set} hint="Mesajlarda ara…" />
        <small>{r.diagnostics.length} benzersiz mesaj</small>
      </div>
      {r.diagnostics
        .filter((row) => row.join(" ").toLowerCase().includes(q.toLowerCase()))
        .map(([k, msg], i) => (
          <div className="message" key={i}>
            <em className={k.includes("error") ? "bad" : ""}>{k}</em>
            <p>{msg}</p>
          </div>
        ))}
      {!r.diagnostics.length && <p>Uyarı veya hata kaydedilmemiş.</p>}
    </section>
  );
}
