"use client";
import { useEffect, useState, type FormEvent } from "react";
import { AppShell } from "../AppShell";
import DoctorMap from "../DoctorMap";
import { Alert, Badge, Button, Card, Check, Empty, H1, Input, Label, Loading, Select } from "../ui";
import { useAuth } from "@/lib/auth";
import { api, IS_DEMO_BUILD } from "@/lib/client";
import { Link, useNav } from "@/lib/nav";
import { matchReasons } from "@/lib/insights";
import type { Doctor, SearchResult } from "@/lib/types";

export const CITIES: Record<string, [number, number]> = {
  Kolkata: [22.5726, 88.3639], Delhi: [28.6139, 77.209], Mumbai: [19.076, 72.8777], Bengaluru: [12.9716, 77.5946],
  Chennai: [13.0827, 80.2707], Hyderabad: [17.385, 78.4867], Pune: [18.5204, 73.8567], Ahmedabad: [23.0225, 72.5714],
  Jaipur: [26.9124, 75.7873], Lucknow: [26.8467, 80.9462],
};

export function DoctorCard({ d, specialty }: { d: Doctor; specialty?: string }) {
  const why = matchReasons(d, specialty);
  return (
    <Card as="article" className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to="doctor" params={{ id: d.id }} className="text-lg font-semibold text-ink hover:text-brand-700">{d.name}</Link>
          <p className="text-sm text-ink-soft">{[d.kind[0].toUpperCase() + d.kind.slice(1), d.specialties.join(", ") || "Speciality not listed", d.qualifications].filter(Boolean).join(" · ")}</p>
        </div>
        {d.distance_km !== null && <span className="shrink-0 text-sm font-semibold text-ink">{d.distance_km} km</span>}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {d.registration?.verified ? <Badge tone="good">Verified registration</Badge> : <Badge>Not verified</Badge>}
        {d.rating ? <Badge tone="info">★ {d.rating.value.toFixed(1)} · {d.rating.count} reviews ({d.rating.source})</Badge> : <Badge>No ratings available</Badge>}
        {d.fee ? <Badge>₹{d.fee.amount} fee</Badge> : null}
        <Badge tone={d.availability.live ? "good" : "warn"}>{d.availability.live ? "Live slots" : "Availability unverified"}</Badge>
      </div>
      {d.address && <p className="mt-2 text-sm text-ink-soft">{d.address}</p>}
      <details className="mt-2 text-sm">
        <summary className="min-h-8 cursor-pointer font-semibold text-brand-700">Why this match</summary>
        <ul className="mt-1 space-y-0.5">
          {why.good.map((r) => <li key={r} className="text-routine">✓ {r}</li>)}
          {why.caveats.map((r) => <li key={r} className="text-ink-faint">• {r}</li>)}
        </ul>
      </details>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link to="doctor" params={{ id: d.id }} className="inline-flex min-h-11 items-center rounded-xl border border-brand-200 px-4 text-sm font-semibold text-brand-800 hover:bg-brand-50">Profile</Link>
        <Link to="book" params={{ id: d.id }} className="inline-flex min-h-11 items-center rounded-xl bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800">Book</Link>
        {d.phone && <a href={`tel:${d.phone.replace(/\s/g, "")}`} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-brand-700">Call {d.phone}</a>}
      </div>
      <p className="mt-2 text-xs text-ink-faint">Source: {d.data_source}{d.attribution ? ` · ${d.attribution}` : ""}</p>
    </Card>
  );
}

export default function Doctors() {
  const nav = useNav();
  const { config } = useAuth();
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [city, setCity] = useState("Kolkata");
  const [center, setCenter] = useState<[number, number]>(CITIES.Kolkata);
  const [locLabel, setLocLabel] = useState("Kolkata (city centre)");
  const [f, setF] = useState({ specialty: nav.params.specialty || "Any", q: "", radius_km: "5", min_rating: "", max_fee: "", available_only: false, verified_only: false });
  const [res, setRes] = useState<SearchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [locError, setLocError] = useState("");
  const [view, setView] = useState<"list" | "map">("list");

  useEffect(() => { api.specialties().then(setSpecialties).catch(() => undefined); }, []);
  useEffect(() => { search(); }, [center]); // eslint-disable-line react-hooks/exhaustive-deps

  async function search(e?: FormEvent) {
    e?.preventDefault(); setBusy(true); setError("");
    try {
      setRes(await api.searchDoctors({
        lat: center[0], lon: center[1], radius_km: Number(f.radius_km), specialty: f.specialty === "Any" ? undefined : f.specialty,
        q: f.q || undefined, min_rating: f.min_rating ? Number(f.min_rating) : undefined, max_fee: f.max_fee ? Number(f.max_fee) : undefined,
        available_only: f.available_only || undefined, verified_only: f.verified_only || undefined,
      }));
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  async function useMyLocation() {
    setLocError("");
    try {
      const me = await api.me();
      if (!me.consents.location) {
        await api.setConsent("location", true);
      }
    } catch { /* consent update failure shows below if geolocation also fails */ }
    if (!("geolocation" in navigator)) { setLocError("Location is not available in this browser. Choose a city instead."); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => { setCenter([p.coords.latitude, p.coords.longitude]); setLocLabel("Your current location"); },
      () => setLocError("Location permission was not given. Choose a city instead."),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }

  return (
    <AppShell>
      <H1 sub="Real listings from public directories. Each listing shows where its information comes from and what has been verified.">Find a doctor nearby</H1>
      {IS_DEMO_BUILD && <div className="mb-4"><Alert tone="warn" title="Demo listings are fictional">The live app searches OpenStreetMap (and Google Places when enabled). This demo cannot reach those services, so it shows clearly marked sample listings.</Alert></div>}
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card className="h-fit">
          <form onSubmit={search} className="space-y-3">
            <div>
              <Label htmlFor="city">Location</Label>
              <div className="flex gap-2">
                <Select id="city" value={city} onChange={(e) => { setCity(e.target.value); setCenter(CITIES[e.target.value]); setLocLabel(`${e.target.value} (city centre)`); }}>
                  {Object.keys(CITIES).map((c) => <option key={c}>{c}</option>)}
                </Select>
              </div>
              <button type="button" onClick={useMyLocation} className="mt-2 min-h-11 text-sm font-semibold text-brand-700 underline">Use my current location</button>
              <p className="text-xs text-ink-faint">Searching near: {locLabel}. Your location is used only for this search.</p>
              {locError && <p className="text-sm text-urgent">{locError}</p>}
            </div>
            <div><Label htmlFor="spec">Speciality</Label>
              <Select id="spec" value={f.specialty} onChange={(e) => setF({ ...f, specialty: e.target.value })}>
                <option>Any</option>{specialties.map((s) => <option key={s}>{s}</option>)}
              </Select></div>
            <div><Label htmlFor="q">Doctor, clinic or hospital name</Label><Input id="q" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="e.g. City Hospital" /></div>
            <div><Label htmlFor="rad">Distance</Label>
              <Select id="rad" value={f.radius_km} onChange={(e) => setF({ ...f, radius_km: e.target.value })}>
                {["1", "2", "5", "10", "15"].map((r) => <option key={r} value={r}>Within {r} km</option>)}
              </Select></div>
            <details className="rounded-xl border border-line p-3">
              <summary className="min-h-8 cursor-pointer text-sm font-semibold text-ink">More filters</summary>
              <div className="mt-2 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div><Label htmlFor="rating">Min rating</Label><Select id="rating" value={f.min_rating} onChange={(e) => setF({ ...f, min_rating: e.target.value })}><option value="">Any</option><option value="3.5">3.5+</option><option value="4">4.0+</option><option value="4.5">4.5+</option></Select></div>
              <div><Label htmlFor="fee">Max fee (₹)</Label><Input id="fee" inputMode="numeric" value={f.max_fee} onChange={(e) => setF({ ...f, max_fee: e.target.value.replace(/\D/g, "") })} /></div>
            </div>
            <Check id="avail" checked={f.available_only} onChange={(v) => setF({ ...f, available_only: v })}>Only with live slots</Check>
            <Check id="ver" checked={f.verified_only} onChange={(v) => setF({ ...f, verified_only: v })}>Only verified registrations</Check>
              </div>
            </details>
            <Button type="submit" className="w-full" loading={busy}>Search</Button>
            {(f.min_rating || f.max_fee || f.available_only) && <p className="text-xs text-ink-faint">Listings without rating, fee or live-slot data are hidden by these filters{!config?.google_places_enabled ? " — and ratings need Google Places, which is not enabled" : ""}.</p>}
          </form>
        </Card>
        <div>
          {error && <Alert tone="error">{error}</Alert>}
          {res?.errors.map((e, i) => <div key={i} className="mb-2"><Alert tone="warn">{e}</Alert></div>)}
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[15px] text-ink-soft">{res ? `${res.total} result${res.total === 1 ? "" : "s"}` : ""}</p>
            <div className="flex gap-1 lg:hidden" role="tablist">
              {(["list", "map"] as const).map((v) => <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`min-h-11 rounded-lg px-3 text-sm font-semibold ${view === v ? "bg-brand-50 text-brand-800" : "text-ink-soft"}`}>{v === "list" ? "List" : "Map"}</button>)}
            </div>
          </div>
          <div className={view === "map" ? "mb-4" : "mb-4 hidden lg:block"}>
            <DoctorMap center={center} doctors={res?.results ?? []} tiles={!IS_DEMO_BUILD} onSelect={(id) => nav.go("doctor", { id })} />
          </div>
          {busy && !res ? <Loading label="Searching" /> : res && res.results.length === 0 ? (
            <Empty title="No listings match">Try a larger distance, another speciality, or fewer filters.</Empty>
          ) : (
            <div className={view === "list" ? "space-y-3" : "hidden space-y-3 lg:block"}>{res?.results.map((d) => <DoctorCard key={d.id} d={d} specialty={f.specialty} />)}</div>
          )}
          {res && <p className="mt-4 text-xs text-ink-faint">Ranked by: verified registration, rating quality (adjusted for review count), review volume, live availability, then distance.</p>}
          {res && <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-ink-faint">{res.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
        </div>
      </div>
    </AppShell>
  );
}
