// Resident transportation profile (route param is a ride id, like the portal's Profile button).
// Reuses the existing patients table (managed_by_hospital_id) and the same server API as the portal for authorized contacts.
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Btn, C, Card, ErrorNote, Loading, Pill, ScreenHeader, apiFetch, rideName, s, useCoordinator } from "../../../lib/coord";
import { supabase } from "../../../lib/supabase";

type Opt = { v: string; l: string };
const VEHICLES: Opt[] = [{ v: "", l: "No requirement" }, { v: "standard", l: "Standard car" }, { v: "wheelchair_van", l: "Wheelchair van" }, { v: "stretcher", l: "Stretcher" }, { v: "any", l: "Any" }];
const COMPANION: Opt[] = [{ v: "", l: "Not specified" }, { v: "none", l: "None needed" }, { v: "companion_allowed", l: "Companion may ride" }, { v: "companion_required", l: "Companion required" }, { v: "escort_required", l: "Escort required" }];
const METHODS: Opt[] = [{ v: "verbal", l: "Verbally" }, { v: "written", l: "In writing" }, { v: "electronic", l: "Electronically" }];
const CHANNELS: Opt[] = [{ v: "email", l: "Email" }, { v: "sms", l: "Text" }, { v: "both", l: "Both" }];
type Contact = { id: string; full_name: string; relationship: string; email: string; phone: string; notify_channel: string; notify_confirmation: boolean; notify_pickup: boolean; notify_completion: boolean; status: "authorized" | "no_consent" | "opted_out" };

export default function ResidentProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { coord, rides, loading } = useCoordinator();
  const ride = rides.find((r) => r.id === id);
  const [residentId, setResidentId] = useState<string | null>(null);
  const [mob, setMob] = useState({ wheelchair: false, stretcher: false, walker: false });
  const [vehicle, setVehicle] = useState(""); const [provider, setProvider] = useState(""); const [companion, setCompanion] = useState("");
  const [escortNotes, setEscortNotes] = useState(""); const [pickup, setPickup] = useState(""); const [prefs, setPrefs] = useState("");
  const [providers, setProviders] = useState<{ id: string; name: string; city: string }[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [saving, setSaving] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [famOn, setFamOn] = useState<boolean | null>(null);
  const [nc, setNc] = useState({ full_name: "", relationship: "", email: "", phone: "", channel: "email", c: true, p: true, d: true, consent: false, method: "verbal" });

  const loadContacts = useCallback(async (rid: string) => { try { setContacts((await apiFetch("/api/residents/contacts?resident_id=" + rid)).contacts); } catch (e: any) { setErr(e.message); } }, []);

  useEffect(() => {
    if (!ride || !coord?.hospitalId) return;
    (async () => {
      let rec: any = null;
      if (ride.resident_id) rec = (await supabase.from("patients").select("*").eq("id", ride.resident_id).maybeSingle()).data;
      else if (ride.contact_email) rec = (await supabase.from("patients").select("*").eq("managed_by_hospital_id", coord.hospitalId).ilike("email", ride.contact_email).maybeSingle()).data;
      if (rec) {
        setResidentId(rec.id);
        const m = String(rec.default_mobility_needs ?? "").toLowerCase();
        setMob({ wheelchair: m.includes("wheelchair"), stretcher: m.includes("stretcher"), walker: m.includes("walker") });
        setVehicle(rec.vehicle_requirements ?? ""); setProvider(rec.preferred_nemt_partner_id ?? ""); setCompanion(rec.companion_requirement ?? "");
        setEscortNotes(rec.escort_notes ?? ""); setPickup(rec.pickup_instructions ?? ""); setPrefs(rec.transport_preferences ?? "");
        loadContacts(rec.id);
      }
      try { setProviders((await apiFetch("/api/residents/providers")).providers); } catch { /* optional */ }
      try { setFamOn(!!(await apiFetch("/api/alerts/settings")).family_notifications_enabled); } catch { /* optional */ }
    })();
  }, [ride?.id, coord?.hospitalId]);

  // Create the resident record the first time anything is saved.
  const ensureResident = async (): Promise<string> => {
    if (residentId) return residentId;
    const { data, error } = await supabase.from("patients").insert({ full_name: ride ? rideName(ride) : "Resident", email: ride?.contact_email ?? null, managed_by_hospital_id: coord!.hospitalId }).select("id").single();
    if (error || !data) throw new Error(error?.message || "Could not create the profile");
    setResidentId(data.id);
    return data.id;
  };
  const save = async () => {
    if (!ride || !coord?.hospitalId) return;
    setSaving(true); setErr(null);
    try {
      const rid = await ensureResident();
      const mobList = Object.entries(mob).filter(([, on]) => on).map(([k]) => k);
      const profile = { default_mobility_needs: mobList.join(",") || null, vehicle_requirements: vehicle || null, preferred_nemt_partner_id: provider || null, companion_requirement: companion || null, escort_notes: escortNotes.trim() || null, pickup_instructions: pickup.trim() || null, transport_preferences: prefs.trim() || null };
      const { error } = await supabase.from("patients").update(profile).eq("id", rid);
      if (error) throw new Error(error.message);
      const same = ride.contact_email ? supabase.from("rides").update({ resident_id: rid }).eq("hospital_id", coord.hospitalId).ilike("contact_email", ride.contact_email).is("resident_id", null) : supabase.from("rides").update({ resident_id: rid }).eq("id", ride.id);
      await same;
      const open = ["invited", "reminder_sent", "no_response", "pending", "confirmed", "app_downloaded"];
      await supabase.from("rides").update({ pickup_instructions: profile.pickup_instructions, escort_required: companion === "escort_required", preferred_nemt_partner_id: profile.preferred_nemt_partner_id }).eq("resident_id", rid).in("status", open);
      if (mobList.length) await supabase.from("rides").update({ mobility_needs: mobList.join(",") }).eq("resident_id", rid).in("status", open).is("mobility_needs", null);
      if (companion === "companion_required" || companion === "escort_required") await supabase.from("rides").update({ companion_requested: true }).eq("resident_id", rid).in("status", open);
      Alert.alert("Profile saved");
    } catch (e: any) { setErr(e.message); }
    setSaving(false);
  };
  const addContact = async () => {
    setErr(null);
    try {
      const rid = await ensureResident();
      await apiFetch("/api/residents/contacts", { method: "POST", body: { resident_id: rid, full_name: nc.full_name, relationship: nc.relationship, email: nc.email, phone: nc.phone, notify_channel: nc.channel, notify_confirmation: nc.c, notify_pickup: nc.p, notify_completion: nc.d, ...(nc.consent ? { consent: { given: true, method: nc.method } } : {}) } });
      setNc({ ...nc, full_name: "", relationship: "", email: "", phone: "", consent: false });
      await loadContacts(rid);
      Alert.alert(nc.consent ? "Contact saved with consent on file" : "Contact saved. No messages go out until consent is recorded.");
    } catch (e: any) { setErr(e.message); }
  };
  const contactAction = async (c: Contact, action: "revoke" | "remove") => {
    try { await apiFetch("/api/residents/contacts", { method: "POST", body: { id: c.id, action } }); if (residentId) await loadContacts(residentId); } catch (e: any) { setErr(e.message); }
  };
  const grantConsent = async (c: Contact) => {
    try { await apiFetch("/api/residents/contacts", { method: "POST", body: { id: c.id, consent: { given: true, method: "verbal" } } }); if (residentId) await loadContacts(residentId); } catch (e: any) { setErr(e.message); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScreenHeader eyebrow="Transportation profile" title={ride ? rideName(ride) : "Patient"} right={<Btn label="Back" icon="chevron-left" kind="ghost" onPress={() => router.back()} />} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, gap: 12 }}>
          {!ride && loading ? <Loading /> : null}
          {!ride && !loading ? <Card><Text style={s.body}>Could not find this patient.</Text></Card> : null}
          {err ? <ErrorNote text={err} /> : null}
          {ride ? (<>
            <Card>
              <Text accessibilityRole="header" style={s.h2}>Mobility</Text>
              {(["wheelchair", "stretcher", "walker"] as const).map((k) => (
                <View key={k} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 }}>
                  <Text style={{ fontFamily: "Inter_400Regular", fontSize: 15, color: C.navy, textTransform: "capitalize" }}>{k}</Text>
                  <Switch accessibilityLabel={k} value={mob[k]} onValueChange={(v) => setMob({ ...mob, [k]: v })} trackColor={{ true: C.teal }} />
                </View>
              ))}
              <Choice label="Vehicle needed" options={VEHICLES} value={vehicle} onChange={setVehicle} />
              <Choice label="Preferred transportation provider" options={[{ v: "", l: "No preference" }, ...providers.map((p) => ({ v: p.id, l: p.name }))]} value={provider} onChange={setProvider} />
              <Text style={[s.body, { fontSize: 12 }]}>A preference, not a guarantee. Another partner can take the ride if they cannot.</Text>
            </Card>
            <Card>
              <Choice label="Companion or escort" options={COMPANION} value={companion} onChange={setCompanion} />
              <Field label="Escort or companion notes" value={escortNotes} onChange={setEscortNotes} />
              <Field label="Pickup instructions" value={pickup} onChange={setPickup} multiline hint="For example: meet at the side door, ask for the nurse station" />
              <Field label="Transportation preferences" value={prefs} onChange={setPrefs} multiline hint="For example: mornings only, front seat" />
            </Card>
            <Btn label={saving ? "Saving..." : "Save profile"} kind="teal" disabled={saving} onPress={save} />
            <Card>
              <Text accessibilityRole="header" style={s.h2}>Authorized family and caregiver contacts</Text>
              <Text style={[s.body, { marginVertical: 6 }]}>They get ride updates only after you record that the resident agreed. They can opt out from the link in each email.</Text>
              {famOn === false ? <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 13, color: C.amber, marginBottom: 6 }}>Family notifications are off for your facility. Turn them on in More.</Text> : null}
              {contacts.map((c) => (
                <View key={c.id} style={{ borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 10, marginTop: 8 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                    <Text style={[s.name, { flex: 1 }]}>{c.full_name}{c.relationship ? ` · ${c.relationship}` : ""}</Text>
                    <Pill label={c.status === "authorized" ? "Authorized" : c.status === "opted_out" ? "Opted out" : "Consent needed"} tone={c.status === "authorized" ? { fg: C.tealDark, bg: C.tealBg } : { fg: C.amber, bg: C.amberBg }} />
                  </View>
                  <Text style={s.body}>{[c.email, c.phone].filter(Boolean).join(" · ")}</Text>
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                    {c.status === "no_consent" ? <Btn label="Record consent" kind="ghost" onPress={() => grantConsent(c)} /> : null}
                    {c.status === "authorized" ? <Btn label="Stop messages" kind="ghost" onPress={() => contactAction(c, "revoke")} /> : null}
                    <Btn label="Remove" kind="danger" onPress={() => Alert.alert("Remove this contact?", "", [{ text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: () => contactAction(c, "remove") }])} />
                  </View>
                </View>
              ))}
              <View style={{ backgroundColor: "#F8F8F9", borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 12, marginTop: 12 }}>
                <Text style={s.name}>Add a contact</Text>
                <Field label="Name" value={nc.full_name} onChange={(v) => setNc({ ...nc, full_name: v })} />
                <Field label="Relationship" value={nc.relationship} onChange={(v) => setNc({ ...nc, relationship: v })} />
                <Field label="Email" value={nc.email} onChange={(v) => setNc({ ...nc, email: v })} keyboard="email-address" />
                <Field label="Phone (for texts)" value={nc.phone} onChange={(v) => setNc({ ...nc, phone: v })} keyboard="phone-pad" />
                <Choice label="Notify by" options={CHANNELS} value={nc.channel} onChange={(v) => setNc({ ...nc, channel: v })} />
                <Toggle label="Ride confirmation" value={nc.c} onChange={(v) => setNc({ ...nc, c: v })} />
                <Toggle label="Provider assigned and pickup updates" value={nc.p} onChange={(v) => setNc({ ...nc, p: v })} />
                <Toggle label="Ride status and completion" value={nc.d} onChange={(v) => setNc({ ...nc, d: v })} />
                <Toggle label="I confirm the resident, or their legal representative, agreed to share ride updates with this person. Messages include the first name and pickup time only." value={nc.consent} onChange={(v) => setNc({ ...nc, consent: v })} />
                {nc.consent ? <Choice label="How was consent given?" options={METHODS} value={nc.method} onChange={(v) => setNc({ ...nc, method: v })} /> : null}
                <View style={{ marginTop: 10 }}><Btn label="Add contact" onPress={addContact} /></View>
              </View>
            </Card>
          </>) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ label, value, onChange, multiline, hint, keyboard }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean; hint?: string; keyboard?: "email-address" | "phone-pad" }) {
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 12, color: C.muted, textTransform: "uppercase", letterSpacing: 0.4 }}>{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} multiline={multiline} placeholder={hint} placeholderTextColor="#94A3B8" keyboardType={keyboard} autoCapitalize={keyboard ? "none" : "sentences"}
        style={{ marginTop: 4, minHeight: multiline ? 76 : 48, textAlignVertical: multiline ? "top" : "center", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 12, backgroundColor: "#fff", paddingHorizontal: 12, paddingVertical: 10, fontFamily: "Inter_400Regular", fontSize: 15, color: C.navy }} />
    </View>
  );
}
function Choice({ label, options, value, onChange }: { label: string; options: Opt[]; value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 12, color: C.muted, textTransform: "uppercase", letterSpacing: 0.4 }}>{label}</Text>
      <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
        {options.map((o) => (
          <Pressable key={o.v} accessibilityRole="radio" accessibilityState={{ checked: value === o.v }} accessibilityLabel={o.l} onPress={() => onChange(o.v)}
            style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: value === o.v ? C.navy : "#fff", borderWidth: 1, borderColor: value === o.v ? C.navy : "#CBD5E1" }}>
            <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 13, color: value === o.v ? "#fff" : C.navy }}>{o.l}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, marginTop: 4 }}>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: C.teal }} />
      <Text style={{ flex: 1, fontFamily: "Inter_400Regular", fontSize: 13, color: C.navy, lineHeight: 18 }}>{label}</Text>
    </View>
  );
}
