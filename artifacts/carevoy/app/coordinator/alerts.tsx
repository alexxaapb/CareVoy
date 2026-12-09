import React, { useCallback, useEffect, useState } from "react";
import { FlatList, RefreshControl, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { C, Card, ErrorNote, ScreenHeader, s } from "../../lib/coord";
import { supabase } from "../../lib/supabase";

type N = { id: string; message: string; status: string; created_at: string };
export default function Alerts() {
  const [items, setItems] = useState<N[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    const { data, error: e } = await supabase.from("notifications").select("id, message, status, created_at").eq("recipient_type", "coordinator").order("created_at", { ascending: false }).limit(50);
    if (e) setError(e.message); else setItems((data as N[]) ?? []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScreenHeader title="Alerts" />
      {error ? <ErrorNote text={error} onRetry={load} /> : null}
      <FlatList data={items} keyExtractor={(n) => n.id} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 10 }}
        ListEmptyComponent={!loading ? <Card><Text style={s.body}>No alerts yet. Ride changes and patient replies show up here.</Text></Card> : null}
        renderItem={({ item }) => <Card><Text style={s.name}>{item.message}</Text><Text style={[s.body, { marginTop: 4 }]}>{new Date(item.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</Text></Card>} />
    </SafeAreaView>
  );
}
