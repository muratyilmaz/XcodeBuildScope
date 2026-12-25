import { useRef, useEffect } from "react";
import { type Summary } from "./analysis";
import { date } from "./report";
import { init, use } from "echarts/core";
import { LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
use([LineChart, GridComponent, TooltipComponent, SVGRenderer]);
export default function Trend({
  rows,
  open,
}: {
  rows: Summary[];
  open: (id: string) => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const chart = init(holder.current!, undefined, { renderer: "svg" });
    chart.setOption({
      grid: { left: 50, right: 30, top: 16, bottom: 36 },
      xAxis: {
        type: "category",
        data: rows.map((s) => date(s.date).slice(0, -3)),
        axisLabel: { color: "#75819a", hideOverlap: true },
        boundaryGap: true,
        axisTick: { show: false },
        axisLine: { show: false },
      },
      yAxis: {
        type: "value",
        scale: true,
        splitNumber: 4,
        axisLabel: { formatter: "{value} s", color: "#75819a" },
        splitLine: { lineStyle: { color: "#e5eaf4", type: "dashed" } },
      },
      tooltip: { trigger: "axis", renderMode: "richText" },
      series: [
        {
          type: "line",
          name: "Saniye",
          data: rows.map((s) => +s.duration.toFixed(2)),
          symbol: "circle",
          symbolSize: 9,
          color: "#3469db",
          lineStyle: { width: 3 },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: "#c9daff" },
                { offset: 1, color: "#f7faff" },
              ],
            },
          },
        },
      ],
    });
    chart.on("click", (e) => open(rows[e.dataIndex].id));
    const obs = new ResizeObserver(() => chart.resize());
    obs.observe(holder.current!);
    return () => {
      obs.disconnect();
      chart.dispose();
    };
  }, [rows]);
  return <div ref={holder} style={{ height: 178 }} />;
}
