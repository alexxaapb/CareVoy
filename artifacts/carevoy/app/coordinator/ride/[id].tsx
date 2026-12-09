import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useState } from "react";
import { Alert, Linking, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Btn, C, Card, ErrorNote, Loading, Pill, ScreenHeader, STATUS_LABEL, apiFetch, fmtWhen, rideName, ridePhone, s, statusTone, useCoordinator } from "../../../lib/coord";

const STEPS = ["confirmed", "assigned", "en_route", "arrived", "completed"];

export default function RideDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { rides, loading, error, reload } = useCoordinator();
  const [busy, setBusy] = useState(false);
  const r = rides.find((x) => x.id === id);
  const act = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); try { await fn(); Alert.alert(ok); reload(); } catch (e: any) { Alert.alert("Could not complete", e.message); } setBusy(false); };
  const phone = r ? ridePhone(r) : null;
  const idx = r ? STEPS.indexOf(r.status === "in_progress" ? "en_route" : r.status ?? "") : -1;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScreenHeader eyebrow="Ride details" title={r ? rideName(r) : "Ride"} right={<Btn label="Back" icon="chevron-left" kind="ghost" onPress={() => router.back()} />} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, gap: 12 }}>
        {error ? <ErrorNote text={error} onRetry={reload} /> : null}
        {!r && loading ? <Loading /> : null}
        {!r && !loading ? <Card><Text style={s.body}>This ride is no longer in your list.</Text></Card> : null}
        {r ? (<>
          <Card>
            <Pill label={STATUS_LABEL[r.status ?? ""] ?? r.status ?? "Pending"} tone={statusTone(r.status)} />
            <Row k="Pickup time" v={fmtWhen(r)} /><Row k="Pickup" v={r.pickup_address || "Patient to confirm"} /><Row k="Destination" v={r.dropoff_address || "—"} />
            <Row k="Type" v={r.procedure_type || "Medical ride"} /><Row k="Driver" v={r.driver_name || (r.nemt_partner_id ? "Partner has not named one" : "No partner yet")} />
          </Card>
          <Card>
            <Text accessibilityRole="header" style={s.h2}>Rider needs</Text>
            <Row k="Mobility" v={r.mobility_needs || "None listed"} />
            <Row k="Companion" v={r.escort_required ? "Escort required" : r.companion_requested ? "Companion requested" : "Not needed"} />
            <Row k="Pickup instructions" v={r.pickup_instructions || "None"} />
            {r.resident_id || r.patient_id ? <View style={{ marginTop: 10 }}><Btn label="Open transportation profile" icon="user" kind="ghost" onPress={() => router.push({ pathname: "/coordinator/resident/[id]", params: { id: r.id } })} /></View> : null}
          </Card>
          <Card>
            <Text accessibilityRole="header" style={s.h2}>Progress</Text>
            <View style={{ marginTop: 8, gap: 6 }}>
              {STEPS.map((st, i) => (
                <View key={st} style={{ flexDirection: "row", gap: 10, alignItems: "center", minHeight: 28 }}>
                  <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: i <= idx ? C.teal : "#E2E8F0" }} />
                  <Text style={{ fontFamily: i === idx ? "Inter_700Bold" : "Inter_400Regular", fontSize: 14, color: i <= idx ? C.navy : C.muted }}>{STATUS_LABEL[st]}</Text>
                </View>
              ))}
            </View>
          </Card>
          <View style={{ gap: 8 }}>
            <Btn label="Call patient" icon="phone" onPress={() => (phone ? Linking.openURL("tel:" + phone) : Alert.alert("No phone number on file"))} />
            {["invited", "reminder_sent", "no_response", "pending"].includes(r.status ?? "") ? <Btn label="Send reminder" icon="send" kind="ghost" disabled={busy} onPress={() => act(() => apiFetch("/api/reminders/send", { method: "POST", body: { ride_id: r.id } }), "Reminder sent")} /> : null}
            {!["completed", "cancelled"].includes(r.status ?? "") ? <Btn label="Cancel ride" icon="x" kind="danger" disabled={busy}
              onPress={() => Alert.alert("Cancel this ride?", "The patient and transport partner will be told.", [{ text: "Keep ride", style: "cancel" }, { text: "Cancel ride", style: "destructive", onPress: () => act(() => apiFetch("/api/rides/update-status", { method: "POST", body: { ride_id: r.id, status: "cancelled" } }), "Ride cancelled") }])} /> : null}
          </View>
        </>) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return <View style={{ marginTop: 10 }}><Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 12, color: C.muted, textTransform: "uppercase", letterSpacing: 0.4 }}>{k}</Text><Text style={{ fontFamily: "Inter_400Regular", fontSize: 15, color: C.navy, marginTop: 2 }}>{v}</Text></View>;
}
