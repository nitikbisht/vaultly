import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { vaultCrypto } from "../src/crypto/random";

const context = {
  vaultId: "m2c1-runtime-check-vault",
  recordId: "m2c1-runtime-check-record"
};

export default function CryptoCheckScreen() {
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<string[]>([]);
  const [overall, setOverall] = useState<"idle" | "passed" | "failed">("idle");

  async function runChecks() {
    setRunning(true);
    setResults([]);
    setOverall("idle");
    const lines: string[] = [];
    const record = (name: string, passed: boolean, detail?: string) => {
      lines.push(`${passed ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
    };

    try {
      const key = await vaultCrypto.generateVaultKey();
      record("Secure random 256-bit key", key.byteLength === 32, `received ${key.byteLength} bytes`);
      if (key.byteLength !== 32) throw new Error("Unexpected vault-key length");

      const original = new TextEncoder().encode("Vaultly M2C1 runtime compatibility check");
      const envelope = await vaultCrypto.encrypt(original, key, context);
      record("XChaCha20-Poly1305 encryption", envelope.nonce.byteLength === 24 && envelope.ciphertext.byteLength > original.byteLength);

      const decrypted = vaultCrypto.decrypt(envelope, key, context);
      const roundTrip = new TextDecoder().decode(decrypted) === new TextDecoder().decode(original);
      record("Encrypt/decrypt round trip", roundTrip);
      if (!roundTrip) throw new Error("Round-trip plaintext did not match");

      const wrongKey = await vaultCrypto.generateVaultKey();
      let wrongKeyRejected = false;
      try {
        vaultCrypto.decrypt(envelope, wrongKey, context);
      } catch {
        wrongKeyRejected = true;
      }
      record("Wrong-key rejection", wrongKeyRejected);

      const altered = new Uint8Array(envelope.ciphertext);
      altered[0] ^= 1;
      let tamperingRejected = false;
      try {
        vaultCrypto.decrypt({ ...envelope, ciphertext: altered }, key, context);
      } catch {
        tamperingRejected = true;
      }
      record("Ciphertext tampering rejection", tamperingRejected);

      let contextMismatchRejected = false;
      try {
        vaultCrypto.decrypt(envelope, key, { ...context, recordId: "different-record" });
      } catch {
        contextMismatchRejected = true;
      }
      record("Record-context binding", contextMismatchRejected);

      const allPassed = lines.every((line) => line.startsWith("PASS"));
      setOverall(allPassed ? "passed" : "failed");
    } catch (error) {
      lines.push(`ERROR  ${error instanceof Error ? error.message : "Unknown runtime error"}`);
      setOverall("failed");
    } finally {
      setResults(lines);
      setRunning(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Vaultly Crypto Runtime Check</Text>
      <Text style={styles.description}>
        Temporary M2C.1 diagnostic. It tests platform randomness and authenticated encryption without displaying or transmitting keys or plaintext.
      </Text>
      <Pressable accessibilityRole="button" disabled={running} onPress={runChecks} style={[styles.button, running && styles.disabled]}>
        <Text style={styles.buttonText}>{running ? "Running checks…" : "Run crypto checks"}</Text>
      </Pressable>
      <View style={styles.status}>
        <Text style={styles.statusText}>
          {overall === "passed" ? "All runtime checks passed" : overall === "failed" ? "Runtime checks failed" : "Not run yet"}
        </Text>
      </View>
      {results.map((result, index) => (
        <Text key={`${index}-${result}`} style={styles.result}>{result}</Text>
      ))}
      <Text style={styles.warning}>
        Development diagnostic only. Remove this route after Android and Web verification. This does not constitute a security audit.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, gap: 16, backgroundColor: "#f8fafc" },
  title: { fontSize: 24, fontWeight: "700", color: "#0f172a" },
  description: { fontSize: 14, lineHeight: 21, color: "#475569" },
  button: { backgroundColor: "#1d4ed8", borderRadius: 10, padding: 15, alignItems: "center" },
  disabled: { opacity: 0.6 },
  buttonText: { color: "#ffffff", fontSize: 16, fontWeight: "600" },
  status: { backgroundColor: "#e2e8f0", borderRadius: 8, padding: 12 },
  statusText: { color: "#0f172a", fontWeight: "600" },
  result: { color: "#0f172a", fontFamily: "monospace", fontSize: 13 },
  warning: { marginTop: 16, color: "#92400e", fontSize: 12, lineHeight: 18 }
});
