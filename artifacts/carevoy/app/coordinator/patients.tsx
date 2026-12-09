import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { C, Card, ErrorNote, Pill, ScreenHeader, fmtWhen, rideDate, rideName, s, useCoordinator } from "../../lib/coord";

// Same idea as the portal's My Patients: one row per person, built from the rides we have booked for them.
export default function Patients() {
  const router = useRouter();
  const { rides, loading, error, reload } = useCoordinator();
  const [q, setQ] = useState("");
  const people = useMemo(() => {
    const map = new Map<string, { key: string; name: string; latest: (typeof rides)[number]; count: number; hasProfile: boolean }>();
    for (const r of rides) {
      const key = (r.contact_email || r.patient_id || rideName(r)).toLowerCase();
      const cur = map.get(key);
      if (!cur) map.set(key, { key, name: rideName(r), latest: r, count: 1, hasProfile: !!r.resident_id });
      else { cur.count++; cur.hasProfile = cur.hasProfile || !!r.resident_id; if (+rideDate(r) > +rideDate(cur.latest)) cur.latest = r; }
    }
    return [...map.values()].filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  }, [rides, q]);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScreenHeader title="Patients" />
      <View style={{ paddingHorizontal: 20, paddingBottom: 10 }}>
        <TextInput accessibilityLabel="Search patients" placeholder="Search patients" placeholderTextColor={C.muted} value={q} onChangeText={setQ}
          style={{ minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: "#CBD5E1", backgroundColor: "#fff", paddingHorizontal: 14, fontFamily: "Inter_400Regular", fontSize: 15, color: C.navy }} />
      </View>
      {error ? <View style={{ paddingHorizontal: 20 }}><ErrorNote text={error} onRetry={reload} /></View> : null}
      <FlatList data={people} keyExtractor={(p) => p.key} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 10 }}
        ListEmptyComponent={!loading ? <Card><Text style={s.body}>No patients yet. Patients appear here once a ride is booked for them.</Text></Card> : null}
        renderItem={({ item: p }) => (
          <Pressable accessibilityRole="button" accessibilityLabel={`${p.name}, ${p.hasProfile ? "profile saved" : "no profile yet"}`} onPress={() => router.push({ pathname: "/coordinator/resident/[id]", params: { id: p.latest.id } })}>
            <Card>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <View style={{ flex: 1 }}><Text style={s.name}>{p.name}</Text><Text style={s.body}>{p.count} ride{p.count === 1 ? "" : "s"} · latest {fmtWhen(p.latest)}</Text></View>
                <Pill label={p.hasProfile ? "Profile saved" : "Add profile"} tone={p.hasProfile ? { fg: C.tealDark, bg: C.tealBg } : { fg: C.muted, bg: "#F1F5F9" }} />
              </View>
            </Card>
          </Pressable>
        )} />
    </SafeAreaView>
  );
}
