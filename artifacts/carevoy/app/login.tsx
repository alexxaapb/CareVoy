import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../lib/supabase";

const NAVY = "#050D1F";
const TEAL = "#00C2A8";
const GOLD = "#F5A623";
const WHITE = "#FFFFFF";
const MUTED = "#6B7280";
const LIGHT_MUTED = "#94A3B8";
const INPUT_BG = "#F8FAFC";
const BORDER = "#E2E8F0";
const ERROR = "#EF4444";

export default function LoginScreen() {
  // Accounts are created on the web (facility and partner sign-up, patient invites), never in the app,
  // so this screen only signs in. The root layout sends each role to its own screens after sign-in.
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const validEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim());

  const signIn = async () => {
    setError(null); setNotice(null);
    if (!validEmail(email)) { setError("Enter a valid email address"); return; }
    if (!password) { setError("Enter your password"); return; }
    setLoading(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    setLoading(false);
    if (err) setError(err.message === "Invalid login credentials" ? "That email and password don't match. Try again or reset your password." : err.message);
  };

  const resetPassword = async () => {
    setError(null); setNotice(null);
    if (!validEmail(email)) { setError("Enter your email above first"); return; }
    setLoading(true);
    await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase());
    setLoading(false);
    setNotice("If that email has an account, we sent a link to reset your password.");
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.container}>
          <View style={styles.brand}>
            <Image source={require("../assets/images/icon.png")} style={styles.logoMark} resizeMode="contain" />
            <Text style={styles.brandWord}>CareVoy</Text>
            <Text style={styles.tagline}>Patient Transportation Coordination, Simplified</Text>
          </View>

          <View style={styles.form}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              style={styles.input}
              placeholder="you@email.com"
              placeholderTextColor={MUTED}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="username"
              accessibilityLabel="Email"
              value={email}
              onChangeText={setEmail}
              editable={!loading}
            />
            <Text style={styles.label}>Password</Text>
            <TextInput
              style={styles.input}
              placeholder="Your password"
              placeholderTextColor={MUTED}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="password"
              textContentType="password"
              accessibilityLabel="Password"
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={signIn}
              editable={!loading}
            />
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            {notice ? <Text accessibilityRole="alert" style={[styles.hint, { marginTop: 0, marginBottom: 10 }]}>{notice}</Text> : null}
            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [styles.button, (loading || pressed) && styles.buttonPressed]}
              onPress={signIn}
              disabled={loading}
            >
              {loading ? <ActivityIndicator color={NAVY} /> : <Text style={styles.buttonText}>Sign In</Text>}
            </Pressable>
            <Pressable accessibilityRole="button" onPress={resetPassword} disabled={loading} style={{ minHeight: 44, justifyContent: "center" }}>
              <Text style={styles.link}>Forgot password?</Text>
            </Pressable>
            <Text style={styles.hint}>
              Use the email from your CareVoy invitation or your facility or partner account. Accounts are set up on the web, not in the app.
            </Text>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: NAVY },
  flex: { flex: 1 },
  container: {
    flex: 1,
    paddingHorizontal: 28,
    justifyContent: "space-between",
    paddingTop: 40,
    paddingBottom: 40,
  },
  brand: { alignItems: "center", marginTop: 24 },
  logoMark: { width: 88, height: 88, borderRadius: 22, marginBottom: 14 },
  brandWord: { color: WHITE, fontSize: 30, fontWeight: "700", fontFamily: "Inter_700Bold", letterSpacing: 0.3 },
  tagline: { color: LIGHT_MUTED, fontSize: 15, marginTop: 6, fontFamily: "Inter_400Regular" },
  form: { width: "100%" },
  label: { color: WHITE, fontSize: 15, fontWeight: "600", fontFamily: "Inter_600SemiBold", marginBottom: 6 },
  subLabel: { color: LIGHT_MUTED, fontSize: 13, marginBottom: 12, fontFamily: "Inter_400Regular" },
  input: {
    backgroundColor: INPUT_BG,
    color: NAVY,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 16,
    fontSize: 17,
    fontFamily: "Inter_500Medium",
    marginBottom: 14,
  },
  codeInput: { fontSize: 24, letterSpacing: 8, textAlign: "center", fontFamily: "Inter_600SemiBold" },
  button: {
    backgroundColor: TEAL,
    borderRadius: 14,
    paddingVertical: 18,
    alignItems: "center",
    marginTop: 4,
    shadowColor: TEAL,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 3,
  },
  buttonPressed: { opacity: 0.9 },
  buttonText: { color: NAVY, fontSize: 17, fontWeight: "700", fontFamily: "Inter_700Bold" },
  hint: { color: LIGHT_MUTED, fontSize: 13, marginTop: 16, textAlign: "center", fontFamily: "Inter_400Regular" },
  link: { color: TEAL, fontSize: 14, textAlign: "center", marginTop: 16, fontFamily: "Inter_500Medium" },
  error: { color: ERROR, fontSize: 13, marginBottom: 10, fontFamily: "Inter_500Medium" },
  footer: { alignItems: "center", paddingHorizontal: 12, gap: 4 },
  footerLabel: { color: LIGHT_MUTED, fontSize: 13, fontFamily: "Inter_500Medium" },
  footerLink: { color: WHITE, fontSize: 13, fontFamily: "Inter_600SemiBold", textAlign: "center" },

});
