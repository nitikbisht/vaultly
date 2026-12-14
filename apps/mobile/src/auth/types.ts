export type VaultlyUser = {
  id: string;
  email: string;
  displayName: string;
  timezone: string;
  status?: string;
};

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  user: VaultlyUser;
};

export type AuthResponse = { user: VaultlyUser };
