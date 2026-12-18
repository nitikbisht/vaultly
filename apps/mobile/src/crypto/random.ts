import { getRandomBytesAsync } from "expo-crypto";
import { createVaultCrypto } from "@vaultly/crypto";

// Expo Crypto supplies platform-backed randomness on Android and Web.
// Do not replace this with Math.random or a timestamp-based fallback.
export const vaultCrypto = createVaultCrypto(async (length) => getRandomBytesAsync(length));
