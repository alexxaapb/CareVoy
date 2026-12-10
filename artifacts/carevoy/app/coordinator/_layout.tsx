import { Feather } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import React from "react";

import { C } from "../../lib/coord";

type Icon = React.ComponentProps<typeof Feather>["name"];
const tab = (title: string, icon: Icon) => ({
  title,
  tabBarIcon: ({ color }: { color: string }) => <Feather name={icon} size={22} color={color} />,
});

// Coordinator (facility) app: five tabs. Detail screens and the full desktop-style dashboard are hidden from the bar.
export default function CoordinatorLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: C.navy, tabBarInactiveTintColor: C.muted, tabBarStyle: { backgroundColor: "#fff", borderTopColor: C.border, minHeight: 64 }, tabBarLabelStyle: { fontFamily: "Inter_600SemiBold", fontSize: 12 } }}>
      <Tabs.Screen name="index" options={tab("Today", "home")} />
      <Tabs.Screen name="rides" options={tab("Rides", "navigation")} />
      <Tabs.Screen name="alerts" options={tab("Alerts", "bell")} />
      <Tabs.Screen name="patients" options={tab("Patients", "users")} />
      <Tabs.Screen name="more" options={tab("More", "more-horizontal")} />
      <Tabs.Screen name="dashboard" options={{ href: null }} />
      <Tabs.Screen name="calendar" options={{ href: null }} />
      <Tabs.Screen name="request" options={{ href: null }} />
      <Tabs.Screen name="ride/[id]" options={{ href: null }} />
      <Tabs.Screen name="resident/[id]" options={{ href: null }} />
    </Tabs>
  );
}
