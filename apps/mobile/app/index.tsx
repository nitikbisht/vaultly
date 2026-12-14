import { StyleSheet, Text, View } from "react-native";

export default function HomeScreen() {
  return (
    <View style={styles.screen}>
      <View style={styles.brandMark}><Text style={styles.brandMarkText}>V</Text></View>
      <Text style={styles.wordmark}>Vaultly</Text>
      <Text style={styles.headline}>Your family's essentials,</Text>
      <Text style={styles.headline}>in one secure place.</Text>
      <Text style={styles.description}>
        Passwords, bills, routines and notes — thoughtfully organized for your family.
      </Text>
      <View style={styles.statusPill}><View style={styles.statusDot} /><Text style={styles.statusText}>Foundation setup</Text></View>
      <Text style={styles.footer}>A calmer way to stay organized.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 28, backgroundColor: "#F7F8FA" },
  brandMark: { width: 64, height: 64, borderRadius: 20, backgroundColor: "#172554", alignItems: "center", justifyContent: "center", marginBottom: 14 },
  brandMarkText: { color: "#FFFFFF", fontSize: 34, fontWeight: "800" },
  wordmark: { color: "#172554", fontSize: 22, fontWeight: "800", letterSpacing: 0.4, marginBottom: 42 },
  headline: { color: "#111827", fontSize: 28, lineHeight: 36, fontWeight: "700", textAlign: "center" },
  description: { color: "#64748B", fontSize: 15, lineHeight: 23, textAlign: "center", maxWidth: 310, marginTop: 16 },
  statusPill: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 34, backgroundColor: "#E8EEF9", paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#2563EB" },
  statusText: { color: "#1E3A8A", fontSize: 12, fontWeight: "600" },
  footer: { position: "absolute", bottom: 34, color: "#94A3B8", fontSize: 12 }
});
