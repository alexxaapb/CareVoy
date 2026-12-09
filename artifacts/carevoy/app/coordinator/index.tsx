import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Alert, Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Attention, Btn, C, Card, ErrorNote, Loading, Pill, ScreenHeader, STATUS_LABEL, apiFetch, attentionFor, fmtTime, rideDate, rideName, ridePhone, s, statusTone, useCoordinator } from "../../lib/coord";

export default function Today() {
  const router = useRouter();
  const { coord, rides, loading, error, reload } = useCoordinator();
  const [busy, setBusy] = useState<string | null>(null);
  const todayStr = new Date().toDateString();
  const today = rides.filter((r) => rideDate(r).toDateString() === todayStr && r.status !== "cancelled");
  const attention = rides.map(attentionFor).filter((a): a is Attention => !!a && rideDate(a.ride).getTime() > Date.now() - 86400000).slice(0, 6);
  const next = today.filter((r) => !["completed", "cancelled"].includes(r.status ?? "")).sort((a, b) => +rideDate(a) - +rideDate(b)).slice(0, 5);
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const remind = async (a: Attention) => {
    setBusy(a.key);
    try { await apiFetch("/api/reminders/send", { method: "POST", body: { ride_id: a.ride.id } }); Alert.alert("Reminder sent"); reload(); }
    catch (e: any) { Alert.alert("Could not send", e.message); }
    setBusy(null);
  };
  const call = (phone: string | null) => { if (phone) Linking.openURL("tel:" + phone); else Alert.alert("No phone number on file"); };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScreenHeader eyebrow={`${coord?.hospitalName ?? ""} · ${new Date().toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}`} title={`${hello}, ${coord?.name.split(" ")[0] ?? ""}`} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 12 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}>
        {error ? <ErrorNote text={error} onRetry={reload} /> : null}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Stat n={today.length} label="Rides today" />
          <Stat n={attention.length} label="Need action" color={attention.length ? C.red : C.navy} />
          <Stat n={today.filter((r) => r.status === "completed").length} label="Completed" color={C.green} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 }}>
          <Text accessibilityRole="header" style={s.h2}>Needs attention</Text>
        </View>
        {loading && !coord ? <Loading /> : null}
        {!loading && !attention.length ? <Card><Text style={s.body}>Nothing needs your attention right now.</Text></Card> : null}
        {attention.map((a) => (
          <Card key={a.key}>
            <Text style={{ fontFamily: "Inter_700Bold", fontSize: 12, color: a.level === "urgent" ? C.red : C.amber }}>{a.level === "urgent" ? "Urgent" : "Needs follow-up"}</Text>
            <Text style={[s.name, { marginTop: 1 }]}>{a.title}</Text>
            <Text style={[s.body, { marginTop: 2 }]}>{a.detail}</Text>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: "#F1F5F9", flexWrap: "wrap" }}>
              {a.actions.includes("remind") ? <Btn label={busy === a.key ? "Sending..." : "Send reminder"} icon="send" disabled={busy === a.key} onPress={() => remind(a)} /> : null}
              {a.actions.includes("callPatient") ? <Btn label="Call patient" icon="phone" kind="ghost" onPress={() => call(ridePhone(a.ride))} /> : null}
              <Btn label="Details" kind="ghost" onPress={() => router.push({ pathname: "/coordinator/ride/[id]", params: { id: a.ride.id } })} />
            </View>
          </Card>
        ))}
        <Text accessibilityRole="header" style={[s.h2, { marginTop: 4 }]}>Next up</Text>
        {!next.length && !loading ? <Card><Text style={s.body}>No more rides today.</Text></Card> : null}
        {next.map((r) => (
          <Card key={r.id} style={{ padding: 0 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${rideName(r)}, ${fmtTime(r.pickup_time)}, ${STATUS_LABEL[r.status ?? ""] ?? r.status}`}
              onPress={() => router.push({ pathname: "/coordinator/ride/[id]", params: { id: r.id } })} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, minHeight: 56 }}>
              <View style={{ width: 56 }}><Text style={s.name}>{fmtTime(r.pickup_time)}</Text></View>
              <View style={{ flex: 1 }}><Text style={s.name}>{rideName(r)}</Text><Text style={s.body} numberOfLines={1}>{r.procedure_type || r.dropoff_address || "Medical ride"}</Text></View>
              <Pill label={r.status === "confirmed" && !r.nemt_partner_id ? "No partner yet" : STATUS_LABEL[r.status ?? ""] ?? "Pending"} tone={statusTone(r.status === "confirmed" && !r.nemt_partner_id ? "no_response" : r.status)} />
            </Pressable>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ n, label, color }: { n: number; label: string; color?: string }) {
  return <View style={{ flex: 1, backgroundColor: "#fff", borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 12 }}><Text style={{ fontFamily: "Inter_700Bold", fontSize: 26, color: color ?? C.navy }}>{n}</Text><Text style={[s.body, { fontSize: 12 }]}>{label}</Text></View>;
}
