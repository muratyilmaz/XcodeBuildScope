import { useState, useMemo, useRef, useLayoutEffect, useEffect } from "react";
import {
  Minus,
  Plus,
  Maximize2,
  Minimize2,
  Scan,
  PanelRight,
  LocateFixed,
  RotateCw,
} from "lucide-react";
import dagre from "@dagrejs/dagre";
import { type Graph, collapse, cycles, impact, owner, leaf } from "./analysis";

function layout(g: Graph) {
  const d = new dagre.graphlib.Graph()
    .setGraph({
      rankdir: "LR",
      ranker: "longest-path",
      nodesep: 20,
      edgesep: 5,
      ranksep: 90,
      marginx: 42,
      marginy: 42,
    })
    .setDefaultEdgeLabel(() => ({}));
  for (const k in g) d.setNode(k, { width: 184, height: 50 });
  for (const k in g) for (const to of g[k]) d.setEdge(k, to);
  dagre.layout(d);
  return {
    width: d.graph().width!,
    height: d.graph().height!,
    nodes: d.nodes().map((k) => ({ k, ...d.node(k) })),
    edges: d.edges().map((e) => ({
      ...e,
      line: d
        .edge(e)
        .points.map((p) => p.x + "," + p.y)
        .join(" "),
    })),
  };
}

export function Network({ graph, scheme }: { graph: Graph; scheme: string }) {
  const projects = useMemo(() => collapse(graph), [graph]);
  const projectCycles = useMemo(() => cycles(projects), [projects]),
    targetCycles = useMemo(() => cycles(graph), [graph]);
  const [detail, setDetail] = useState(false),
    [focus, setFocus] = useState(false),
    [ring, setRing] = useState(false),
    [full, setFull] = useState(false),
    [panel, setPanel] = useState(true);
  const source = detail ? graph : projects,
    rings = detail ? targetCycles : projectCycles;
  const [pick, setPick] = useState(""),
    [search, setSearch] = useState("");
  const keys = Object.keys(source);
  const selected = keys.includes(pick)
    ? pick
    : keys.find((k) => leaf(k) === scheme) ||
      keys.sort((a, b) => source[b].length - source[a].length)[0];
  const projectOf = detail ? (k: string) => k : owner;
  const paths = useMemo(() => {
    const result = new Map<string, string[]>();
    for (const [target, path] of impact(
      graph,
      Object.keys(graph).filter((x) => projectOf(x) === selected),
    )) {
      const name = projectOf(target);
      if (!result.has(name)) result.set(name, path);
    }
    return result;
  }, [graph, detail, selected]);
  const group = rings.find((r) => r.includes(selected));
  const scoped = useMemo(() => {
    if (!ring && !focus) return source;
    const names = new Set(
      ring
        ? group || []
        : [selected, ...paths.keys(), ...(source[selected] || [])],
    );
    return Object.fromEntries(
      [...names].map((k) => [k, source[k].filter((y) => names.has(y))]),
    );
  }, [source, focus, ring, group, selected, paths]);
  const map = useMemo(
    () => (Object.keys(scoped).length ? layout(scoped) : null),
    [scoped],
  );
  const canvas = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0.85),
    scale = useRef(0.85);
  const drag = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  function resize(z: number, x?: number, y?: number) {
    const el = canvas.current;
    if (!el) return;
    const rect = el.getBoundingClientRect(),
      px = x === undefined ? el.clientWidth / 2 : x - rect.left,
      py = y === undefined ? el.clientHeight / 2 : y - rect.top;
    const next = Math.max(0.005, Math.min(3, z)),
      ratio = next / scale.current;
    const offset = (size: number, viewport: number) =>
      Math.max(0, (viewport - size) / 2);
    const anchored = (
      size: number,
      viewport: number,
      scroll: number,
      pointer: number,
    ) =>
      (scroll + pointer - offset(size * scale.current, viewport)) * ratio +
      offset(size * next, viewport) -
      pointer;
    const left = anchored(map?.width ?? 0, el.clientWidth, el.scrollLeft, px),
      top = anchored(map?.height ?? 0, el.clientHeight, el.scrollTop, py);
    scale.current = next;
    setZoom(next);
    requestAnimationFrame(() => el.scrollTo(left, top));
  }
  function center(k = selected, z = Math.max(0.85, scale.current)) {
    const node = map?.nodes.find((n) => n.k === k),
      el = canvas.current;
    if (!node || !el) return;
    scale.current = z;
    setZoom(z);
    requestAnimationFrame(() =>
      el.scrollTo(
        node.x * z - el.clientWidth / 2,
        node.y * z - el.clientHeight / 2,
      ),
    );
  }
  function fit() {
    const el = canvas.current;
    if (!map || !el) return;
    resize(
      Math.min(el.clientWidth / map.width, el.clientHeight / map.height, 1.3),
    );
  }
  useLayoutEffect(() => {
    if (ring) fit();
    else center(selected, 0.85);
  }, [map]);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        resize(
          scale.current * Math.exp(-e.deltaY * 0.009),
          e.clientX,
          e.clientY,
        );
      }
    }
    let initial = 1;
    function pinch(e: Event) {
      e.preventDefault();
      if (e.type === "gesturestart") initial = scale.current;
      else resize(initial * (e as Event & { scale: number }).scale);
    }
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") setFull(false);
    }
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("gesturestart", pinch);
    el.addEventListener("gesturechange", pinch);
    window.addEventListener("keydown", esc);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("gesturestart", pinch);
      el.removeEventListener("gesturechange", pinch);
      window.removeEventListener("keydown", esc);
    };
  }, [map]);
  if (!map)
    return <section>Bu logda Xcode bağımlılık grafiği bulunamadı.</section>;
  function choose(k: string) {
    setSearch("");
    setPick(k);
    if (!group?.includes(k)) setRing(false);
    if (!panel) setPanel(true);
    center(k);
  }
  function switchMode(target: boolean) {
    setDetail(target);
    setPick(
      target
        ? Object.keys(graph).find((k) => owner(k) === selected) || ""
        : owner(selected),
    );
    setRing(false);
    setSearch("");
  }
  const matches = keys
    .filter((k) => k.toLowerCase().includes(search.toLowerCase()))
    .sort();
  const direct = [...paths].filter(([, p]) => p.length === 2).length;
  const ink = (k: string) =>
    k === selected
      ? "#224ab7"
      : rings.some((r) => r.includes(k))
        ? "#cc4435"
        : paths.has(k)
          ? paths.get(k)!.length === 2
            ? "#047c6d"
            : "#7960bc"
          : source[selected].includes(k)
            ? "#3477ce"
            : "#76859f";
  const lines = map.edges
    .map(({ v, w, line }) => {
      const circular = rings.some((r) => r.includes(v) && r.includes(w));
      const color = circular
        ? "#d64638"
        : v === selected
          ? "#367be0"
          : w === selected
            ? "#039989"
            : "#b4c1d9";
      return {
        v,
        w,
        line,
        color,
        hot: circular || v === selected || w === selected,
      };
    })
    .sort((a, b) => Number(a.hot) - Number(b.hot));
  return (
    <section className={"network " + (full ? "expanded" : "")}>
      <div className="tools">
        <div className="seg">
          <button
            className={!detail ? "on" : ""}
            onClick={() => {
              if (detail) switchMode(false);
            }}
          >
            Projeler · {Object.keys(projects).length}
          </button>
          <button
            className={detail ? "on" : ""}
            onClick={() => {
              if (!detail) switchMode(true);
            }}
          >
            Target · {Object.keys(graph).length}
          </button>
        </div>
        <div className="lookup">
          <input
            type="search"
            placeholder={detail ? "Target ara…" : "Proje ara…"}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && matches.length) choose(matches[0]);
              if (e.key === "Escape") setSearch("");
            }}
          />
          {search && (
            <div className="results">
              {matches.length
                ? matches.map((k) => (
                    <button key={k} onClick={() => choose(k)}>
                      {k}
                    </button>
                  ))
                : "Eşleşme yok"}
            </div>
          )}
        </div>
        <button
          className={focus ? "on" : ""}
          onClick={() => {
            setRing(false);
            setFocus(!focus);
          }}
        >
          {focus ? "Tümünü göster" : "Seçime odaklan"}
        </button>
        <div className="grow" />
        <button title="Uzaklaştır" onClick={() => resize(zoom / 1.25)}>
          <Minus />
        </button>
        <button title="Gerçek boyut" onClick={() => resize(1)}>
          %{Math.round(zoom * 100)}
        </button>
        <button title="Yakınlaştır" onClick={() => resize(zoom * 1.25)}>
          <Plus />
        </button>
        <button title="Grafiği sığdır" onClick={fit}>
          <Scan />
        </button>
        <button title="Seçimi ortala" onClick={() => center()}>
          <LocateFixed />
        </button>
        <button title="Etki paneli" onClick={() => setPanel(!panel)}>
          <PanelRight />
        </button>
        <button title="Geniş görünüm" onClick={() => setFull(!full)}>
          {full ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      <div className="graphBody">
        <div
          className="canvas"
          tabIndex={0}
          ref={canvas}
          onPointerDown={(e) => {
            if (e.button !== 0 || (e.target as Element).closest("g")) return;
            const el = e.currentTarget;
            el.setPointerCapture(e.pointerId);
            drag.current = {
              x: e.clientX,
              y: e.clientY,
              left: el.scrollLeft,
              top: el.scrollTop,
            };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d)
              e.currentTarget.scrollTo(
                d.left + d.x - e.clientX,
                d.top + d.y - e.clientY,
              );
          }}
          onLostPointerCapture={() => (drag.current = null)}
        >
          <div
            className="surface"
            style={{ width: map.width * zoom, height: map.height * zoom }}
          >
            <svg
              viewBox={"0 0 " + map.width + " " + map.height}
              width={map.width * zoom}
              height={map.height * zoom}
            >
              <defs>
                {["#d64638", "#367be0", "#039989", "#b4c1d9"].map((c) => (
                  <marker
                    key={c}
                    id={"end" + c.slice(1)}
                    viewBox="0 0 10 10"
                    refX="10"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto"
                  >
                    <path fill={c} d="M0 0L10 5L0 10Z" />
                  </marker>
                ))}
              </defs>
              {lines.map(({ v, w, line, color, hot }) => (
                <polyline
                  key={v + ">" + w}
                  points={line}
                  stroke={color}
                  strokeWidth={hot ? 2.4 : 1.35}
                  opacity={hot ? 1 : 0.58}
                  fill="none"
                  markerEnd={"url(#end" + color.slice(1) + ")"}
                >
                  <title>
                    {v} → {w}
                  </title>
                </polyline>
              ))}
              {map.nodes.map(({ k, x, y }) => (
                <g
                  key={k}
                  transform={"translate(" + (x - 92) + " " + (y - 25) + ")"}
                  onClick={() => {
                    setPick(k);
                    setPanel(true);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") choose(k);
                  }}
                >
                  <title>{k}</title>
                  <rect
                    width="184"
                    height="50"
                    rx="9"
                    fill={selected === k ? ink(k) : "#fff"}
                    stroke={ink(k)}
                    strokeWidth="1.6"
                  />
                  <text
                    x="12"
                    y="21"
                    fontWeight="600"
                    fill={selected === k ? "white" : "#182740"}
                  >
                    {leaf(k).length > 21 ? leaf(k).slice(0, 20) + "…" : leaf(k)}
                  </text>
                  <text
                    x="12"
                    y="38"
                    fontSize="11"
                    fill={selected === k ? "white" : ink(k)}
                  >
                    {detail
                      ? owner(k).slice(0, 25)
                      : source[k].length + " bağımlılık"}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </div>
        {panel && (
          <aside className="inspector">
            <h3>
              <RotateCw /> Döngüler
            </h3>
            <p>
              {projectCycles.length} proje grubu · {targetCycles.length} target
              grubu
            </p>
            {[...projectCycles, ...targetCycles].map((r) => {
              const target = targetCycles.includes(r);
              return (
                <button
                  key={r[0]}
                  className="ring"
                  onClick={() => {
                    setDetail(target);
                    setPick(r[0]);
                    setRing(true);
                    setFocus(false);
                    setSearch("");
                  }}
                >
                  {target ? "Target" : "Proje"} · {r.map(leaf).join(", ")}
                </button>
              );
            })}
            {ring && (
              <button onClick={() => setRing(false)}>Tüm grafiğe dön</button>
            )}
            {group && (
              <details open={ring}>
                <summary>Döngü içindeki bağlantılar</summary>
                {Object.entries(graph).flatMap(([a, arr]) =>
                  arr
                    .filter(
                      (b) =>
                        group.includes(projectOf(a)) &&
                        group.includes(projectOf(b)) &&
                        (detail || owner(a) !== owner(b)),
                    )
                    .map((b) => (
                      <p key={a + ">" + b}>
                        {a} → {b}
                      </p>
                    )),
                )}
                {!detail && (
                  <p>
                    Farklı target’lar üzerinden oluşan proje döngüsü tek başına
                    derleme döngüsü anlamına gelmez.
                  </p>
                )}
              </details>
            )}
            <hr />
            <h3>Etki analizi</h3>
            <strong>{selected}</strong>
            <div className="counts">
              <span>{direct} doğrudan</span>
              <span>{paths.size - direct} dolaylı</span>
            </div>
            <p>
              Değişiklikten etkilenebilecek {detail ? "target’lar" : "projeler"}
              . En kısa target yolu gösterilir.
            </p>
            {[...paths].map(([k, p]) => (
              <details key={k}>
                <summary>
                  {leaf(k)} · {p.length - 1} adım
                </summary>
                <p>{p.join(" → ")}</p>
                <button onClick={() => choose(k)}>Grafikte aç</button>
              </details>
            ))}
            <hr />
            <h3>Bağımlılıklar · {source[selected].length}</h3>
            {source[selected].map((k) => (
              <button key={k} className="plain" onClick={() => choose(k)}>
                {k}
              </button>
            ))}
          </aside>
        )}
      </div>
      <footer>
        {map.nodes.length} düğüm · {lines.length} bağlantı　 A → B, A’nın B’ye
        bağımlı olduğunu gösterir.　 Sürükle veya kaydır · ⌘ + kaydırarak
        yakınlaştır
      </footer>
    </section>
  );
}
