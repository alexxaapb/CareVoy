import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { Alert, ScrollView, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Btn, C, Card, ScreenHeader, apiFetch, s, useCoordinator } from "../../lib/coord";
import { supabase } from "../../lib/supabase";

export default function More() {
  const router = useRouter();
  const { coord } = useCoordinator();
  const [fam, setFam] = useState<boolean | null>(null);
  useEffect(() => { apiFetch("/api/alerts/settings").then((d) => setFam(!!d.family_notifications_enabled)).catch(() => setFam(null)); }, []);
  const toggle = async (v: boolean) => {
    setFam(v);
    try { await apiFetch("/api/alerts/settings", { method: "POST", body: { family_notifications_enabled: v } }); }
    catch (e: any) { setFam(!v); Alert.alert("Could not save", e.message); }
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScreenHeader eyebrow={coord?.hospitalName} title="More" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, gap: 12 }}>
        <Card>
          <Text accessibilityRole="header" style={s.h2}>Family notifications</Text>
          <Text style={[s.body, { marginVertical: 6 }]}>Optional. Send ride updates (confirmation, provider and pickup, completion) to family or caregivers you have recorded as authorized on a patient profile. Each contact must have consent on file and can opt out. Messages include only the first name and pickup time.</Text>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 }}>
            <Text style={s.name}>Send family notifications</Text>
            <Switch accessibilityLabel="Send family notifications" disabled={fam === null} value={!!fam} onValueChange={toggle} trackColor={{ true: C.teal }} />
          </View>
        </Card>
        <Card>
          <Text accessibilityRole="header" style={s.h2}>Calendar and new rides</Text>
          <Text style={[s.body, { marginVertical: 6 }]}>See the week at a glance or request a ride for a patient.</Text>
          <View style={{ gap: 8 }}><Btn label="Open calendar" icon="calendar" kind="ghost" onPress={() => router.push("/coordinator/calendar")} /><Btn label="Request a ride" icon="plus" kind="ghost" onPress={() => router.push("/coordinator/request")} /></View>
        </Card>
        <Card>
          <Text accessibilityRole="header" style={s.h2}>Full dashboard</Text>
          <Text style={[s.body, { marginVertical: 6 }]}>Reports, bulk actions and the complete ride table.</Text>
          <Btn label="Open full dashboard" icon="grid" kind="ghost" onPress={() => router.push("/coordinator/dashboard")} />
        </Card>
        <Text style={[s.body, { paddingHorizontal: 4 }]}>Plan changes, billing, bulk work and reports stay in the desktop portal at partners.carevoy.co.</Text>
        <Btn label="Sign out" icon="log-out" kind="danger" onPress={() => supabase.auth.signOut()} />
      </ScrollView>
    </SafeAreaView>
  );
}
