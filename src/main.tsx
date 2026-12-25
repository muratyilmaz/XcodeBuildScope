import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isEnabled, enable, disable } from "@tauri-apps/plugin-autostart";
import {
  requestPermission,
  isPermissionGranted,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import {
  LayoutDashboard,
  FileCode2,
  Network as GraphIcon,
  ChartGantt,
  History,
  TriangleAlert,
  Settings2,
  Layers3,
  Download,
  Printer,
  RefreshCw,
  FolderOpen,
  ListOrdered,
  Pause,
  Play,
  X,
} from "lucide-react";
import { compatible, type Summary, type Report, leaf } from "./analysis";
import { html, date, fmt } from "./report";
const Network = lazy(() =>
  import("./Graph").then((m) => ({ default: m.Network })),
);
import { Overview, Tasks, Timeline, Diagnostics } from "./Views";
import "./style.css";

const pages = [
  "Genel bakış",
  "Swift dosyaları",
  "Derleme görevleri",
  "Zaman çizelgesi",
  "Bağımlılık grafiği",
  "Uyarılar ve hatalar",
  "Geçmiş",
  "Ayarlar",
];
const icons = [
  LayoutDashboard,
  FileCode2,
  ListOrdered,
  ChartGantt,
  GraphIcon,
  TriangleAlert,
  History,
  Settings2,
];
type Project = {
  path: string;
  name: string;
  count: number;
  workspace?: string;
};
type Catalog = { projects: Project[]; history: Summary[] };
const folder = (s: Summary) => s.id.substring(0, s.id.lastIndexOf("/"));
const title = (s: Summary) =>
  [s.scheme, s.action, s.configuration, s.sdk, s.xcode && "Xcode " + s.xcode]
    .filter(Boolean)
    .join(" · ");
const pref = (key: string) => localStorage.getItem(key) || "";
function App() {
  const [page, go] = useState(0),
    [projects, setProjects] = useState<Project[]>([]),
    [history, setHistory] = useState<Summary[]>([]);
  const [path, setPath] = useState(pref("path")),
    [id, select] = useState(""),
    [base, compare] = useState("");
  const [r, show] = useState<Report>(),
    [prev, prior] = useState<Report>();
  const [busy, wait] = useState(""),
    [message, alert] = useState(""),
    [enabled, toggle] = useState(pref("watch") !== "off");
  const [notify, notifications] = useState(pref("notify") === "on"),
    [login, autostart] = useState(false);
  const [revision, refresh] = useState(0);
  const state = useRef({ path, enabled, id, notify }),
    active = useRef(false),
    pending = useRef(false);
  state.current = { path, enabled, id, notify };
  const rows = history.filter((s) => folder(s) === path);
  const current = rows.find((s) => s.id === id);
  const peers = current ? rows.filter((s) => compatible(current, s)) : [];
  const earlier = current ? peers.filter((s) => s.date < current.date) : [];
  const baseline = earlier.find((s) => s.id === base) || earlier[0];
  const visible = r?.id === id ? r : undefined;
  const previous = prev?.id === baseline?.id ? prev : undefined;
  function change(p: string) {
    setPath(p);
    localStorage.setItem("path", p);
    select("");
    compare("");
    alert("");
    go(0);
  }
  async function catalog() {
    const data = await invoke<Catalog>("catalog");
    const list = new Map(data.projects.map((p) => [p.path, p]));
    for (const s of data.history)
      if (!list.has(folder(s)))
        list.set(folder(s), {
          name: leaf(s.project),
          count: 0,
          path: folder(s),
        });
    const saved = state.current.path;
    if (saved && !list.has(saved))
      list.set(saved, { path: saved, name: leaf(saved), count: 0 });
    setProjects([...list.values()]);
    setHistory(data.history);
    return { data, first: list.keys().next().value as string | undefined };
  }
  async function scan(p: string, auto = false) {
    if (!p) return;
    if (active.current) {
      pending.current = true;
      return;
    }
    active.current = true;
    wait("Taranıyor");
    alert("");
    try {
      const { errors, added } = await invoke<{
        added: number;
        errors: string[];
      }>("scan", { path: p });
      const { data } = await catalog();
      if (state.current.path !== p) return;
      const newest = data.history.find((s) => folder(s) === p);
      if (newest && (added || !state.current.id)) {
        select(newest.id);
        refresh((n) => n + 1);
      }
      if (errors.length) alert(errors.join("\n"));
      else if (!auto)
        alert(added ? added + " yeni kayıt eklendi." : "Geçmiş güncel.");
      if (
        added &&
        auto &&
        state.current.notify &&
        newest &&
        (await isPermissionGranted())
      )
        sendNotification({
          title: "Buildscope · " + newest.scheme,
          body: fmt(newest.duration) + " · " + newest.action,
        });
    } catch (e) {
      if (state.current.path === p) alert(String(e));
    } finally {
      wait("");
      active.current = false;
      if (pending.current) {
        pending.current = false;
        void scan(state.current.path, true);
      }
    }
  }
  useEffect(() => {
    const disposers = [
      listen<string>("progress", (e) => {
        if (active.current) wait(e.payload);
      }),
      listen<string>("log-change", (e) => {
        if (state.current.enabled && state.current.path === e.payload)
          void scan(e.payload, true);
      }),
      listen("pause", () => toggle((x) => !x)),
      listen("latest", () => {
        go(0);
        catalog()
          .then(({ data }) =>
            select(
              data.history.find((x) => folder(x) === state.current.path)?.id ||
                "",
            ),
          )
          .catch((e) => alert(String(e)));
      }),
    ];
    isEnabled()
      .then(autostart)
      .catch(() => {});
    catalog()
      .then(({ first }) => {
        if (!state.current.path && first) change(first);
      })
      .catch((e) => alert(String(e)));
    return () => {
      disposers.forEach((fn) => fn.then((f) => f()));
    };
  }, []);
  useEffect(() => {
    localStorage.setItem("watch", enabled ? "on" : "off");
    invoke("monitor", { path: enabled && path ? path : null }).catch((e) => {
      alert("Takip başlatılamadı · " + e);
      toggle(false);
    });
    if (enabled && path) void scan(path, true);
  }, [enabled, path]);
  useEffect(() => {
    if (!id && rows[0]) select(rows[0].id);
  }, [path, history]);
  useEffect(() => {
    let stale = false;
    if (!id) {
      show(undefined);
      return;
    }
    invoke<Report>("report", { id })
      .then((v) => {
        if (!stale) show(v);
      })
      .catch((e) => alert(String(e)));
    return () => {
      stale = true;
    };
  }, [id, revision]);
  useEffect(() => {
    let stale = false;
    prior(undefined);
    if (baseline)
      invoke<Report>("report", { id: baseline.id })
        .then((v) => {
          if (!stale) prior(v);
        })
        .catch((e) => alert(String(e)));
    return () => {
      stale = true;
    };
  }, [baseline?.id, revision]);
  async function choose() {
    const p = await invoke<string | null>("choose");
    if (p) {
      setProjects((ps) =>
        ps.some((x) => x.path === p)
          ? ps
          : [...ps, { name: leaf(p), count: 0, path: p }],
      );
      change(p);
      if (!enabled || path === p) void scan(p);
    }
  }
  async function prefs(key: string) {
    try {
      if (key === "login") {
        await (login ? disable() : enable());
        autostart(await isEnabled());
      } else {
        if (
          !notify &&
          !(await isPermissionGranted()) &&
          (await requestPermission()) !== "granted"
        ) {
          alert("Bildirim izni verilmedi.");
          return;
        }
        localStorage.setItem("notify", notify ? "off" : "on");
        notifications(!notify);
      }
    } catch (e) {
      alert(String(e));
    }
  }
  function open(id: string) {
    select(id);
    compare("");
    go(0);
  }
  const report = visible;
  return (
    <div className="shell">
      <nav>
        <div className="brand">
          <Layers3 />
          Buildscope
        </div>
        <small>PROJE</small>
        <select
          title={path}
          value={path}
          onChange={(e) => change(e.target.value)}
        >
          {!projects.length && <option>Proje bulunamadı</option>}
          {projects.map((p) => (
            <option key={p.path} title={p.path} value={p.path}>
              {p.name} · {p.count}
            </option>
          ))}
        </select>
        <small>ANALİZ</small>
        {pages.map((x, i) => {
          const Icon = icons[i];
          return (
            <button
              key={x}
              className={page === i ? "current" : ""}
              onClick={() => go(i)}
            >
              <Icon />
              {x}
              {i === 5 && report && <em>{report.diagnostics.length}</em>}
            </button>
          );
        })}
        <div className="grow" />
        <button onClick={() => toggle(!enabled)} className="watch">
          {enabled ? <Pause /> : <Play />}
          {enabled ? "Takip açık" : "Takip durdu"}
        </button>
        <button onClick={() => choose().catch((e) => alert(String(e)))}>
          <FolderOpen />
          Log klasörü seç
        </button>
      </nav>
      <main>
        <header>
          <h1>{pages[page]}</h1>
          <div className="grow" />
          {report && (
            <>
              <button
                title="Yazdır veya PDF kaydet"
                onClick={() =>
                  invoke("print_view").catch((e) => alert(String(e)))
                }
              >
                <Printer />
              </button>
              <button
                onClick={() =>
                  invoke("export_html", { html: html(report, previous) })
                    .then((ok) => {
                      if (ok) alert("HTML raporu kaydedildi.");
                    })
                    .catch((e) => alert(String(e)))
                }
              >
                <Download />
                HTML
              </button>
            </>
          )}
          <button
            className="primary"
            disabled={!path || !!busy}
            onClick={() => scan(path)}
          >
            <RefreshCw className={busy ? "spin" : ""} />
            {busy || "Logları tara"}
          </button>
        </header>
        {message && (
          <div role="status">
            {message}
            <button onClick={() => alert("")}>
              <X />
            </button>
          </div>
        )}
        {page === 7 ? (
          <section className="settings">
            <h3>Yerel takip</h3>
            <label>
              <input
                type="checkbox"
                checked={enabled}
                onChange={() => toggle(!enabled)}
              />{" "}
              Seçili projenin yeni loglarını otomatik işle
            </label>
            <p>{path || "Henüz klasör seçilmedi."}</p>
            <label>
              <input
                type="checkbox"
                checked={login}
                onChange={() => prefs("login")}
              />{" "}
              Mac açıldığında başlat
            </label>
            <label>
              <input
                type="checkbox"
                checked={notify}
                onChange={() => prefs("notify")}
              />{" "}
              Yeni rapor hazır olduğunda bildir
            </label>
            <hr />
            <h3>Veri ve ölçüm</h3>
            <p>
              XCLogParser ile çıkarılan raporlar bu Mac’te SQLite içinde
              saklanır. Pencere kapandığında takip menü çubuğunda sürer.
              Uygulamadan çıkmak için menü çubuğunu kullan.
            </p>
            <p>
              Tam aday, önbellekten okunan derleme veya link görevi
              görülmediğini belirtir. Clean build yapıldığını kanıtlamaz.
              Incremental, eski ve yeni görevler bir aradaysa gösterilir.
            </p>
            <p>
              Bağımlılık grafiği seçili Xcode kaydında bulunan target’larla
              sınırlıdır. Etki analizi olası etkilenmeyi gösterir. Gerçek
              yeniden derleme sayısı değişebilir.
            </p>
          </section>
        ) : page === 6 ? (
          <section>
            <h3>Derleme geçmişi · {rows.length}</h3>
            {rows.map((s) => (
              <button className="history" key={s.id} onClick={() => open(s.id)}>
                <span>
                  {date(s.date)}
                  <small>{title(s)}</small>
                </span>
                <em>{s.result === "ok" ? s.category : s.result}</em>
                <b>{fmt(s.duration)}</b>
                <Chevron />
              </button>
            ))}
            {!rows.length && <p>Henüz kayıt yok.</p>}
          </section>
        ) : !report ? (
          <section className="empty">
            <Layers3 />
            <h2>
              {busy || id
                ? "Rapor hazırlanıyor…"
                : "Xcode derlemelerini incele"}
            </h2>
            <p>DerivedData içinde projenin Logs/Build klasörünü seç.</p>
            <button onClick={() => choose().catch((e) => alert(String(e)))}>
              Klasör seç
            </button>
          </section>
        ) : (
          <div key={id + ":" + page} className="content">
            <div className="context">
              <select
                title="Derleme"
                value={id}
                onChange={(e) => {
                  select(e.target.value);
                  compare("");
                }}
              >
                {rows.map((s) => (
                  <option key={s.id} value={s.id}>
                    {date(s.date)} · {s.scheme} · {fmt(s.duration)}
                  </option>
                ))}
              </select>
              <span>
                {[
                  report.action,
                  report.configuration,
                  report.sdk,
                  report.xcode && "Xcode " + report.xcode,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <em>
                {report.result === "ok" ? report.category : report.result}
              </em>
              <div className="grow" />
              {baseline ? (
                <label>
                  Önceki{" "}
                  <select
                    title="Karşılaştırma"
                    value={baseline.id}
                    onChange={(e) => compare(e.target.value)}
                  >
                    {earlier.map((s) => (
                      <option key={s.id} value={s.id}>
                        {date(s.date)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <small>Benzer önceki kayıt yok</small>
              )}
            </div>
            {page === 0 ? (
              <Overview
                r={report}
                prev={previous}
                rows={peers}
                open={open}
                go={go}
              />
            ) : page <= 2 ? (
              <Tasks r={report} prev={previous} swift={page === 1} />
            ) : page === 3 ? (
              <Timeline r={report} />
            ) : page === 4 ? (
              <Suspense fallback={<section>Grafik hazırlanıyor…</section>}>
                <Network graph={report.graph} scheme={report.scheme} />
              </Suspense>
            ) : (
              <Diagnostics r={report} />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
function Chevron() {
  return <span>›</span>;
}
createRoot(document.getElementById("root")!).render(<App />);
