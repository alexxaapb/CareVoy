import { useRouter } from "expo-router";
import React, { useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Btn, C, Card, ErrorNote, Pill, ScreenHeader, STATUS_LABEL, fmtWhen, rideDate, rideName, s, statusTone, useCoordinator } from "../../lib/coord";

const FILTERS = [["today", "Today"], ["upcoming", "Upcoming"], ["action", "Needs action"], ["done", "Completed"]] as const;

export default function Rides() {
  const router = useRouter();
  const { rides, loading, error, reload } = useCoordinator();
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("today");
  const todayStr = new Date().toDateString();
  const list = rides.filter((r) => {
    const st = r.status ?? "";
    if (filter === "today") return rideDate(r).toDateString() === todayStr && st !== "cancelled";
    if (filter === "upcoming") return rideDate(r).getTime() > Date.now() && !["cancelled", "completed"].includes(st);
    if (filter === "action") return ["invited", "reminder_sent", "no_response", "pending"].includes(st) || (st === "confirmed" && !r.nemt_partner_id);
    return st === "completed";
  }).sort((a, b) => (filter === "done" ? +rideDate(b) - +rideDate(a) : +rideDate(a) - +rideDate(b)));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScreenHeader title="Rides" right={<View style={{ flexDirection: "row", gap: 8 }}><Btn label="Calendar" icon="calendar" kind="ghost" onPress={() => router.push("/coordinator/calendar")} /><Btn label="Request" icon="plus" kind="teal" onPress={() => router.push("/coordinator/request")} /></View>} />
      <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 8, paddingHorizontal: 20, paddingBottom: 10, flexWrap: "wrap" }}>
        {FILTERS.map(([k, label]) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: filter === k }} onPress={() => setFilter(k)}
            style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: filter === k ? C.navy : "#fff", borderWidth: 1, borderColor: filter === k ? C.navy : "#CBD5E1" }}>
            <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 13, color: filter === k ? "#fff" : C.navy }}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {error ? <View style={{ paddingHorizontal: 20 }}><ErrorNote text={error} onRetry={reload} /></View> : null}
      <FlatList data={list} keyExtractor={(r) => r.id} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 10 }}
        ListEmptyComponent={!loading ? <Card><Text style={s.body}>No rides in this view.</Text></Card> : null}
        renderItem={({ item: r }) => (
          <Pressable accessibilityRole="button" accessibilityLabel={`${rideName(r)}, ${fmtWhen(r)}, ${STATUS_LABEL[r.status ?? ""] ?? r.status}`} onPress={() => router.push({ pathname: "/coordinator/ride/[id]", params: { id: r.id } })}>
            <Card>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
                <View style={{ flex: 1 }}><Text style={s.name}>{rideName(r)}</Text><Text style={s.body}>{fmtWhen(r)}</Text><Text style={s.body} numberOfLines={1}>{r.procedure_type || r.dropoff_address || ""}</Text></View>
                <Pill label={STATUS_LABEL[r.status ?? ""] ?? r.status ?? "Pending"} tone={statusTone(r.status)} />
              </View>
            </Card>
          </Pressable>
        )} />
    </SafeAreaView>
  );
}
