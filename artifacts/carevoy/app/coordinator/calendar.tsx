import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Btn, C, Card, ErrorNote, Pill, ScreenHeader, STATUS_LABEL, fmtTime, rideDate, rideName, s, statusTone, useCoordinator } from "../../lib/coord";

const startOfWeek = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - x.getDay()); return x; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

export default function CalendarScreen() {
  const router = useRouter();
  const { rides, loading, error, reload } = useCoordinator();
  const [weekStart, setWeekStart] = useState(startOfWeek(new Date()));
  const [selected, setSelected] = useState(new Date());
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const live = rides.filter((r) => r.status !== "cancelled");
  const forDay = (d: Date) => live.filter((r) => rideDate(r).toDateString() === d.toDateString()).sort((a, b) => +rideDate(a) - +rideDate(b));
  const weekCount = days.reduce((n, d) => n + forDay(d).length, 0);
  const dayRides = forDay(selected);
  const range = `${days[0].toLocaleDateString([], { month: "short", day: "numeric" })} to ${days[6].toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}`;
  const go = (n: number) => { const w = addDays(weekStart, n * 7); setWeekStart(w); setSelected(addDays(w, selected.getDay())); };
  const today = () => { setWeekStart(startOfWeek(new Date())); setSelected(new Date()); };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScreenHeader title="Calendar" right={<Btn label="Back" icon="chevron-left" kind="ghost" onPress={() => router.back()} />} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, gap: 12 }}>
        {error ? <ErrorNote text={error} onRetry={reload} /> : null}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous week" onPress={() => go(-1)} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Feather name="chevron-left" size={22} color={C.navy} /></Pressable>
          <View style={{ alignItems: "center", flex: 1 }}>
            <Text accessibilityRole="header" style={s.name}>{range}</Text>
            <Text style={s.body}>{loading ? "Loading..." : `${weekCount} ride${weekCount === 1 ? "" : "s"} this week`}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Next week" onPress={() => go(1)} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Feather name="chevron-right" size={22} color={C.navy} /></Pressable>
        </View>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {days.map((d) => {
            const on = d.toDateString() === selected.toDateString();
            const n = forDay(d).length;
            return (
              <Pressable key={d.toISOString()} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}, ${n} rides`} onPress={() => setSelected(d)}
                style={{ flex: 1, minHeight: 64, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: on ? C.navy : "#fff", borderWidth: 1, borderColor: on ? C.navy : C.border }}>
                <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 11, color: on ? "#CBD5E1" : C.muted }}>{d.toLocaleDateString([], { weekday: "short" })}</Text>
                <Text style={{ fontFamily: "Inter_700Bold", fontSize: 17, color: on ? "#fff" : C.navy }}>{d.getDate()}</Text>
                <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 11, color: on ? C.teal : C.muted }}>{n ? n : "·"}</Text>
              </Pressable>
            );
          })}
        </View>
        <Btn label="This week" kind="ghost" onPress={today} />
        <Text accessibilityRole="header" style={s.h2}>{selected.toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" })}: {dayRides.length} ride{dayRides.length === 1 ? "" : "s"}</Text>
        {!dayRides.length && !loading ? <Card><Text style={s.body}>No rides this day.</Text></Card> : null}
        {dayRides.map((r) => {
          const noDriver = r.status === "confirmed" && !r.nemt_partner_id;
          return (
            <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={`${fmtTime(r.pickup_time)}, ${rideName(r)}, ${noDriver ? "No driver yet" : STATUS_LABEL[r.status ?? ""] ?? r.status}`} onPress={() => router.push({ pathname: "/coordinator/ride/[id]", params: { id: r.id } })}>
              <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={{ width: 62 }}><Text style={s.name}>{fmtTime(r.pickup_time)}</Text></View>
                <View style={{ flex: 1 }}><Text style={s.name}>{rideName(r)}</Text><Text style={s.body} numberOfLines={1}>{r.procedure_type || r.dropoff_address || "Medical ride"}</Text></View>
                <Pill label={noDriver ? "No driver yet" : STATUS_LABEL[r.status ?? ""] ?? "Pending"} tone={statusTone(noDriver ? "no_response" : r.status)} />
              </Card>
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}
