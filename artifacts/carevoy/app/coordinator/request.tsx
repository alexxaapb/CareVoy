// Request a ride for a patient. Creates the same invited ride rows as the portal's Add Patient form
// (one per leg, one per week when repeating) and can email the patient their booking link.
import DateTimePicker from "@react-native-community/datetimepicker";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Btn, C, Card, ErrorNote, ScreenHeader, apiFetch, peopleFrom, s, useCoordinator } from "../../lib/coord";
import { supabase } from "../../lib/supabase";

const TYPES = [["dialysis", "Dialysis"], ["therapy", "Therapy"], ["pre_op", "Pre-op"], ["follow_up", "Follow-up"], ["post_op", "Post-op"], ["other", "Other"]] as const;
const uuid = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === "x" ? r : (r & 0x3) | 0x8).toString(16); });
const toE164 = (v: string) => { const d = v.replace(/[^\d+]/g, ""); if (d.startsWith("+")) return d; if (d.length === 11 && d.startsWith("1")) return "+" + d; return "+1" + d; };
const pad = (n: number) => String(n).padStart(2, "0");

export default function RequestRide() {
  const router = useRouter();
  const { coord, rides, loading, error: loadError } = useCoordinator();
  const people = useMemo(() => peopleFrom(rides), [rides]);
  const [q, setQ] = useState("");
  const [personKey, setPersonKey] = useState<string | "new" | null>(null);
  const [nw, setNw] = useState({ name: "", email: "", phone: "" });
  const [type, setType] = useState<string>("dialysis");
  const [date, setDate] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 30, 0, 0); return d; });
  const [retTime, setRetTime] = useState(() => { const d = new Date(); d.setHours(12, 30, 0, 0); return d; });
  const [trip, setTrip] = useState<"pre_op" | "post_op" | "both">("both");
  const [weeks, setWeeks] = useState(1);
  const [mob, setMob] = useState({ wheelchair: false, stretcher: false });
  const [companion, setCompanion] = useState(false);
  const [pay, setPay] = useState<"self_pay" | "facility">("self_pay");
  const [note, setNote] = useState("");
  const [email, setEmailIt] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [prof, setProf] = useState<any>(null);
  const [webDate, setWebDate] = useState(""); const [webTime, setWebTime] = useState("");

  const person = personKey && personKey !== "new" ? people.find((p) => p.key === personKey) : null;
  const filtered = people.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 6);

  const pick = async (key: string | "new") => {
    setPersonKey(key); setErr(null); setProf(null);
    const p = key === "new" ? null : people.find((x) => x.key === key);
    if (p?.resident_id) {
      const { data } = await supabase.from("patients").select("*").eq("id", p.resident_id).maybeSingle();
      if (data) {
        setProf(data);
        const m = String((data as any).default_mobility_needs ?? "").toLowerCase();
        setMob({ wheelchair: m.includes("wheelchair"), stretcher: m.includes("stretcher") });
        setCompanion(["companion_required", "escort_required"].includes((data as any).companion_requirement));
      }
    }
  };

  const submit = async () => {
    setErr(null);
    if (!coord?.hospitalId) { setErr("Your account is not linked to a facility."); return; }
    let name: string, mail: string | null, phone: string | null;
    if (personKey === "new") {
      name = nw.name.trim(); mail = nw.email.trim().toLowerCase(); phone = nw.phone.trim() ? toE164(nw.phone) : null;
      if (!name) return setErr("Enter the patient's name.");
      if (!/^\S+@\S+\.\S+$/.test(mail)) return setErr("Enter the patient's email so they can get their booking link.");
      if (!phone || phone.replace(/\D/g, "").length < 11) return setErr("Enter a valid patient phone number.");
    } else if (person) { name = person.name; mail = person.email; phone = person.phone; }
    else return setErr("Choose a patient.");
    let when = date;
    if (Platform.OS === "web") {
      const t = new Date(`${webDate}T${webTime || "09:30"}`); if (isNaN(+t)) return setErr("Enter the date as YYYY-MM-DD."); when = t;
    }
    if (+when < Date.now() - 60000) return setErr("Pick a date and time in the future.");
    const legs = trip === "both" ? ["pre_op", "post_op"] : [trip];
    const series = weeks > 1 ? uuid() : null;
    const mobList = [mob.wheelchair ? "wheelchair" : "", mob.stretcher ? "stretcher" : ""].filter(Boolean).join(",") || null;
    const facilityAddr = coord.hospitalName + (coord.hospitalCity ? ", " + coord.hospitalCity : "");
    const extra = [prof?.pickup_instructions, note.trim()].filter(Boolean).join(" ") || null;
    const rows: object[] = [];
    for (let w = 0; w < weeks; w++) {
      const base = new Date(when); base.setDate(base.getDate() + w * 7);
      const pair = trip === "both" ? uuid() : null;
      for (const leg of legs) {
        const t = new Date(base);
        if (leg === "post_op" && trip === "both") t.setHours(retTime.getHours(), retTime.getMinutes(), 0, 0);
        rows.push({
          hospital_id: coord.hospitalId, patient_name: name, contact_phone: phone, contact_email: mail, procedure_type: type, pickup_time: t.toISOString(), status: "invited",
          hospital_state: coord.hospitalState, hospital_name: coord.hospitalName, invited_at: new Date().toISOString(), reminder_sent: false, ride_type: leg, payment_responsibility: pay,
          mobility_needs: mobList, companion_requested: companion,
          pickup_address: leg === "pre_op" ? null : facilityAddr, dropoff_address: leg === "pre_op" ? facilityAddr : null,
          is_recurring: !!series, recurring_weeks: series ? weeks : null, recurring_series_id: series, round_trip_pair_id: pair,
          ...(prof ? { resident_id: prof.id, escort_required: prof.companion_requirement === "escort_required", preferred_nemt_partner_id: prof.preferred_nemt_partner_id ?? null } : {}),
          pickup_instructions: extra,
        });
      }
    }
    setBusy(true);
    try {
      const { error: e } = await supabase.from("rides").insert(rows);
      if (e) throw new Error(e.message);
      if (email && mail) { try { await apiFetch("/api/invites/send-patient-email", { method: "POST", body: { email: mail, patient_name: name, facility: coord.hospitalName, city: coord.hospitalCity ?? "" } }); } catch { /* ride is created; the email can be resent */ } }
      Alert.alert("Ride requested", `${rows.length} ride${rows.length === 1 ? "" : "s"} created for ${name}.`, [{ text: "OK", onPress: () => router.replace("/coordinator/rides") }]);
    } catch (e: any) { setErr(e.message || "Could not create the ride"); }
    setBusy(false);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScreenHeader title="Request a ride" right={<Btn label="Back" icon="chevron-left" kind="ghost" onPress={() => router.back()} />} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, gap: 12 }}>
          {loadError ? <ErrorNote text={loadError} /> : null}
          <Card>
            <Label t="Patient" />
            {personKey && personKey !== "new" && person ? (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <Text style={s.name}>{person.name}</Text><Btn label="Change" kind="ghost" onPress={() => setPersonKey(null)} />
              </View>
            ) : personKey === "new" ? (
              <View>
                <Input label="Patient name" value={nw.name} onChange={(v) => setNw({ ...nw, name: v })} />
                <Input label="Patient email" value={nw.email} onChange={(v) => setNw({ ...nw, email: v })} keyboard="email-address" />
                <Input label="Patient phone" value={nw.phone} onChange={(v) => setNw({ ...nw, phone: v })} keyboard="phone-pad" />
                <View style={{ marginTop: 8 }}><Btn label="Choose an existing patient" kind="ghost" onPress={() => setPersonKey(null)} /></View>
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                <TextInput accessibilityLabel="Search patients" placeholder="Search patients" placeholderTextColor={C.muted} value={q} onChangeText={setQ}
                  style={{ minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: "#CBD5E1", backgroundColor: "#fff", paddingHorizontal: 14, fontFamily: "Inter_400Regular", fontSize: 15, color: C.navy }} />
                {filtered.map((p) => <Btn key={p.key} label={p.name} kind="ghost" onPress={() => pick(p.key)} />)}
                {!filtered.length && !loading ? <Text style={s.body}>No match.</Text> : null}
                <Btn label="New patient" icon="user-plus" kind="ghost" onPress={() => pick("new")} />
              </View>
            )}
          </Card>
          <Card>
            <Label t="Appointment" />
            <Chips value={type} options={TYPES.map(([v, l]) => ({ v, l }))} onChange={setType} />
            {Platform.OS === "web" ? (
              <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                <View style={{ flex: 1 }}><Input label="Date (YYYY-MM-DD)" value={webDate} onChange={setWebDate} /></View>
                <View style={{ flex: 1 }}><Input label="Time (HH:MM)" value={webTime} onChange={setWebTime} /></View>
              </View>
            ) : (
              <View style={{ marginTop: 8, alignItems: "flex-start" }}>
                <Label t="Date and time" />
                <DateTimePicker value={date} mode="datetime" minuteInterval={5} minimumDate={new Date()} onChange={(_, d) => d && setDate(d)} />
              </View>
            )}
          </Card>
          <Card>
            <Label t="Trip" />
            <Chips value={trip} options={[{ v: "pre_op", l: "To facility" }, { v: "post_op", l: "From facility" }, { v: "both", l: "Round trip" }]} onChange={(v) => setTrip(v as typeof trip)} />
            {trip === "both" && Platform.OS !== "web" ? (
              <View style={{ marginTop: 8, alignItems: "flex-start" }}><Label t="Return pickup time" /><DateTimePicker value={retTime} mode="time" minuteInterval={5} onChange={(_, d) => d && setRetTime(d)} /></View>
            ) : null}
            <View style={{ marginTop: 12 }}>
              <Label t="Repeats weekly" />
              <Chips value={String(weeks)} options={[1, 2, 4, 8, 12].map((n) => ({ v: String(n), l: n === 1 ? "Once" : `${n} weeks` }))} onChange={(v) => setWeeks(parseInt(v, 10))} />
              {weeks > 1 ? <Text style={[s.body, { marginTop: 6 }]}>{weeks} rides per leg, same day and time each week.</Text> : null}
            </View>
          </Card>
          <Card>
            <Label t="Mobility" />
            <Toggle label="Wheelchair" value={mob.wheelchair} onChange={(v) => setMob({ ...mob, wheelchair: v })} />
            <Toggle label="Stretcher" value={mob.stretcher} onChange={(v) => setMob({ ...mob, stretcher: v })} />
            <Toggle label="Companion or escort" value={companion} onChange={setCompanion} />
            {prof ? <Text style={[s.body, { marginTop: 4 }]}>Filled in from {person?.name.split(" ")[0]}&apos;s transportation profile.</Text> : null}
            <Input label="Notes for driver" value={note} onChange={setNote} multiline hint="Optional" />
          </Card>
          <Card>
            <Label t="Who pays" />
            <Chips value={pay} options={[{ v: "self_pay", l: "Patient pays" }, { v: "facility", l: "Facility covers" }]} onChange={(v) => setPay(v as typeof pay)} />
            <Toggle label="Email the patient a confirmation and booking link" value={email} onChange={setEmailIt} />
          </Card>
          {err ? <ErrorNote text={err} /> : null}
          <Btn label={busy ? "Requesting..." : "Request ride"} kind="teal" disabled={busy} onPress={submit} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const Label = ({ t }: { t: string }) => <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 12, color: C.muted, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6 }}>{t}</Text>;
function Input({ label, value, onChange, multiline, hint, keyboard }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean; hint?: string; keyboard?: "email-address" | "phone-pad" }) {
  return (
    <View style={{ marginTop: 10 }}>
      <Label t={label} />
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} multiline={multiline} placeholder={hint} placeholderTextColor="#94A3B8" keyboardType={keyboard} autoCapitalize={keyboard ? "none" : "sentences"}
        style={{ minHeight: multiline ? 72 : 48, textAlignVertical: multiline ? "top" : "center", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 12, backgroundColor: "#fff", paddingHorizontal: 12, paddingVertical: 10, fontFamily: "Inter_400Regular", fontSize: 15, color: C.navy }} />
    </View>
  );
}
function Chips({ value, options, onChange }: { value: string; options: { v: string; l: string }[]; onChange: (v: string) => void }) {
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map((o) => (
        <Pressable key={o.v} accessibilityRole="radio" accessibilityState={{ checked: value === o.v }} accessibilityLabel={o.l} onPress={() => onChange(o.v)}
          style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: value === o.v ? C.navy : "#fff", borderWidth: 1, borderColor: value === o.v ? C.navy : "#CBD5E1" }}>
          <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 13, color: value === o.v ? "#fff" : C.navy }}>{o.l}</Text>
        </Pressable>
      ))}
    </View>
  );
}
function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 48 }}>
      <Text style={{ flex: 1, fontFamily: "Inter_400Regular", fontSize: 15, color: C.navy }}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: C.teal }} />
    </View>
  );
}
