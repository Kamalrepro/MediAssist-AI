"use client";
// Leaflet map, loaded in the browser only. OpenStreetMap tiles in the real app; in the demo build tiles cannot
// load (hosting blocks remote images), so the map shows positions on a plain background.
import { useEffect, useRef } from "react";
import type { Doctor } from "@/lib/types";

export default function DoctorMap({ center, doctors, tiles = true, onSelect, height = 360 }: {
  center: [number, number]; doctors: Doctor[]; tiles?: boolean; onSelect?: (id: string) => void; height?: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<import("leaflet").Map | null>(null);
  const layer = useRef<import("leaflet").LayerGroup | null>(null);

  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((L) => {
      if (cancelled || !el.current || map.current) return;
      map.current = L.map(el.current, { zoomControl: true, attributionControl: true }).setView(center, 13);
      if (tiles) {
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(map.current);
      } else {
        map.current.attributionControl.addAttribution("Map tiles not available in demo");
      }
      layer.current = L.layerGroup().addTo(map.current);
      draw(L);
    });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { import("leaflet").then(draw); }, [doctors, center]); // eslint-disable-line react-hooks/exhaustive-deps

  function draw(L: typeof import("leaflet")) {
    if (!map.current || !layer.current) return;
    layer.current.clearLayers();
    L.circleMarker(center, { radius: 8, color: "#fff", weight: 3, fillColor: "#3d5a80", fillOpacity: 1 }).bindTooltip("You / search centre").addTo(layer.current);
    const pts: [number, number][] = [center];
    for (const d of doctors) {
      const verified = d.registration?.verified;
      const m = L.circleMarker([d.lat, d.lon], { radius: 9, color: "#fff", weight: 2, fillColor: verified ? "#1a4bb0" : "#2f6fe4", fillOpacity: 0.95 });
      m.bindTooltip(d.name);
      m.on("click", () => onSelect?.(d.id));
      m.addTo(layer.current);
      pts.push([d.lat, d.lon]);
    }
    if (pts.length > 1) map.current.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 15 });
    else map.current.setView(center, 13);
  }

  return <div ref={el} style={{ height, background: tiles ? undefined : "#e8eff1" }} className="z-0 w-full overflow-hidden rounded-2xl border border-line" role="region" aria-label="Map of nearby doctors" />;
}
