// Shared pieces for the coordinator (facility) mobile app: data hooks, API helper and small UI parts.
import { Feather } from "@expo/vector-icons";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { supabase } from "./supabase";

export const C = {
  navy: "#050D1F", teal: "#00C2A8", tealDark: "#00695A", tealBg: "#D9F5F0", bg: "#F8FAFC", card: "#FFFFFF",
  border: "#E2E8F0", muted: "#6B7280", red: "#B91C1C", redBg: "#FEE2E2", amber: "#92400E", amberBg: "#FEF3C7", green: "#15803D", greenBg: "#DCFCE7",
};
export const API_BASE = "https://care-voy-api-server.vercel.app";

export async function apiFetch(path: string, init?: { method?: string; body?: unknown }) {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(API_BASE + path, {
    method: init?.method ?? "GET",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + (data.session?.access_token ?? "") },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  let json: any = {};
  try { json = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw new Error(json?.error || "Something went wrong");
  return json;
}

export type Ride = {
  id: string; patient_id: string | null; resident_id: string | null; patient_name: string | null; contact_email: string | null; contact_phone: string | null;
  pickup_time: string | null; surgery_date: string | null; status: string | null; driver_name: string | null; nemt_partner_id: string | null;
  dropoff_address: string | null; pickup_address: string | null; procedure_type: string | null; mobility_needs: string | null; companion_requested: boolean | null;
  pickup_instructions: string | null; escort_required: boolean | null; hospital_id: string | null;
  patients: { full_name: string | null; phone: string | null } | null;
};
export const rideName = (r: Ride) => r.patient_name || r.patients?.full_name || "Patient";
export const ridePhone = (r: Ride) => r.contact_phone || r.patients?.phone || null;

const PATIENT_ACTION = ["invited", "reminder_sent", "no_response", "pending"];
export const STATUS_LABEL: Record<string, string> = {
  invited: "Invited", reminder_sent: "Reminder sent", no_response: "No response", pending: "Pending", confirmed: "Confirmed", assigned: "Driver assigned",
  en_route: "On the way", arrived: "Arrived", in_progress: "In progress", completed: "Completed", cancelled: "Cancelled",
};
export function statusTone(s: string | null): { fg: string; bg: string } {
  if (!s) return { fg: C.muted, bg: "#F1F5F9" };
  if (s === "no_response" || s === "cancelled") return { fg: C.red, bg: C.redBg };
  if (PATIENT_ACTION.includes(s)) return { fg: C.amber, bg: C.amberBg };
  if (s === "completed") return { fg: C.green, bg: C.greenBg };
  return { fg: C.tealDark, bg: C.tealBg };
}
export type Attention = { key: string; level: "urgent" | "follow"; title: string; detail: string; ride: Ride; actions: ("callPatient" | "remind")[] };
export function attentionFor(r: Ride): Attention | null {
  const s = r.status ?? "";
  const base = { key: r.id, ride: r };
  if (s === "no_response") return { ...base, level: "follow", title: "Patient has not responded", detail: `${rideName(r)}, ${fmtWhen(r)}.`, actions: ["remind", "callPatient"] };
  if (s === "confirmed" && !r.nemt_partner_id) return { ...base, level: "urgent", title: "No transport partner yet", detail: `${rideName(r)}, ${fmtWhen(r)}. Waiting for a partner to accept.`, actions: ["callPatient"] };
  if (s === "assigned" && !r.driver_name) return { ...base, level: "urgent", title: "Driver not named", detail: `${rideName(r)}, ${fmtWhen(r)}. Partner has not named a driver.`, actions: ["callPatient"] };
  return null;
}
export function fmtTime(iso: string | null) {
  if (!iso) return "--";
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
export function fmtWhen(r: Ride) {
  const iso = r.pickup_time ?? r.surgery_date;
  if (!iso) return "time to be set";
  const d = new Date(iso);
  const today = new Date();
  const same = d.toDateString() === today.toDateString();
  return (same ? "today" : d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })) + (r.pickup_time ? " " + fmtTime(r.pickup_time) : "");
}
export const rideDate = (r: Ride) => new Date(r.pickup_time ?? r.surgery_date ?? 0);

type Coord = { name: string; hospitalId: string | null; hospitalName: string; hospitalCity: string | null; hospitalState: string | null };
export function useCoordinator() {
  const [coord, setCoord] = useState<Coord | null>(null);
  const [rides, setRides] = useState<Ride[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setError(null);
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id;
      if (!uid) return;
      const { data: c } = await supabase.from("hospital_coordinators").select("full_name, hospital_id, hospitals(name, city, state)").eq("id", uid).maybeSingle();
      const row = c as any;
      const hid: string | null = row?.hospital_id ?? null;
      setCoord({ name: row?.full_name || (u.user?.email ?? "").split("@")[0] || "there", hospitalId: hid, hospitalName: row?.hospitals?.name ?? "Your facility", hospitalCity: row?.hospitals?.city ?? null, hospitalState: row?.hospitals?.state ?? null });
      if (!hid) { setRides([]); return; }
      const since = new Date(Date.now() - 45 * 86400000).toISOString().slice(0, 10);
      const { data, error: e } = await supabase.from("rides")
        .select("*, patients!rides_patient_id_fkey(full_name, phone)")
        .eq("hospital_id", hid).gte("created_at", since + "T00:00:00Z").order("pickup_time", { ascending: true, nullsFirst: false }).limit(400);
      if (e) throw e;
      setRides((data as unknown as Ride[]) ?? []);
    } catch (e: any) { setError(e?.message ?? "Could not load rides"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { coord, rides, loading, error, reload: load };
}

// ---------- small UI parts ----------
export function ScreenHeader({ eyebrow, title, right }: { eyebrow?: string; title: string; right?: React.ReactNode }) {
  return (
    <View style={s.header}>
      <View style={{ flex: 1 }}>
        {eyebrow ? <Text style={s.eyebrow}>{eyebrow}</Text> : null}
        <Text accessibilityRole="header" style={s.h1}>{title}</Text>
      </View>
      {right}
    </View>
  );
}
export function Card({ children, style }: { children: React.ReactNode; style?: object }) { return <View style={[s.card, style]}>{children}</View>; }
export function Pill({ label, tone }: { label: string; tone: { fg: string; bg: string } }) {
  return <View style={[s.pill, { backgroundColor: tone.bg }]}><Text style={[s.pillText, { color: tone.fg }]}>{label}</Text></View>;
}
export function Btn({ label, onPress, icon, kind = "navy", disabled }: { label: string; onPress: () => void; icon?: React.ComponentProps<typeof Feather>["name"]; kind?: "navy" | "teal" | "ghost" | "danger"; disabled?: boolean }) {
  const bg = kind === "navy" ? C.navy : kind === "teal" ? C.teal : "#fff";
  const fg = kind === "navy" ? "#fff" : kind === "danger" ? C.red : C.navy;
  const border = kind === "ghost" ? "#CBD5E1" : kind === "danger" ? "#F0BCB5" : bg;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }]}>
      {icon ? <Feather name={icon} size={18} color={fg} /> : null}
      <Text style={[s.btnText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}
export function Loading() { return <View style={{ padding: 40 }}><ActivityIndicator color={C.teal} /></View>; }
export function ErrorNote({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return <Card style={{ borderColor: "#F0BCB5" }}><Text style={{ color: C.red, fontSize: 14 }} accessibilityRole="alert">{text}</Text>{onRetry ? <View style={{ marginTop: 10 }}><Btn label="Try again" kind="ghost" onPress={onRetry} /></View> : null}</Card>;
}
export const s = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, flexDirection: "row", alignItems: "flex-end", gap: 12 },
  eyebrow: { fontFamily: "Inter_400Regular", fontSize: 13, color: C.muted, marginBottom: 2 },
  h1: { fontFamily: "Inter_700Bold", fontSize: 24, lineHeight: 30, color: C.navy, letterSpacing: -0.2 },
  card: { backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 14 },
  pill: { alignSelf: "flex-start", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  pillText: { fontFamily: "Inter_600SemiBold", fontSize: 12 },
  btn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1.5 },
  btnText: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
  h2: { fontFamily: "Inter_700Bold", fontSize: 15, color: C.navy },
  body: { fontFamily: "Inter_400Regular", fontSize: 13, color: C.muted, lineHeight: 18 },
  name: { fontFamily: "Inter_600SemiBold", fontSize: 15, color: C.navy },
});

// ---------- people (built from rides, same idea as the portal's My Patients) ----------
export type Person = { key: string; name: string; email: string | null; phone: string | null; latest: Ride; hasProfile: boolean; resident_id: string | null };
export function peopleFrom(rides: Ride[]): Person[] {
  const map = new Map<string, Person>();
  for (const r of rides) {
    const key = (r.contact_email || r.patient_id || rideName(r)).toLowerCase();
    const cur = map.get(key);
    if (!cur) map.set(key, { key, name: rideName(r), email: r.contact_email, phone: ridePhone(r), latest: r, hasProfile: !!r.resident_id, resident_id: r.resident_id });
    else { cur.hasProfile = cur.hasProfile || !!r.resident_id; cur.resident_id = cur.resident_id || r.resident_id; if (+rideDate(r) > +rideDate(cur.latest)) cur.latest = r; }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}
