import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

const REFRESH_TOKEN_KEY = "vaultly.auth.refresh-token.v1";

// Web is currently supported only as a UI-development preview. Keep its token
// in memory so it is never persisted in localStorage or sessionStorage.
// A browser reload intentionally signs the user out.
let webRefreshToken: string | null = null;

export const tokenStorage = {
  async getRefreshToken(): Promise<string | null> {
    if (Platform.OS === "web") {
      return webRefreshToken;
    }

    return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  },

  async setRefreshToken(token: string): Promise<void> {
    if (Platform.OS === "web") {
      webRefreshToken = token;
      return;
    }

    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token);
  },

  async clearRefreshToken(): Promise<void> {
    if (Platform.OS === "web") {
      webRefreshToken = null;
      return;
    }

    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  },
};
