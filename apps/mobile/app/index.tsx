import { useState, type PropsWithChildren } from "react";
import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAuth } from "../src/auth/AuthContext";
import { authApi } from "../src/auth/api";

type Screen =
  | "login"
  | "register"
  | "verify"
  | "forgot"
  | "reset"
  | "home"
  | "profile"
  | "editProfile"
  | "changePassword";

const AUTH_SCREENS: Screen[] = ["login", "register", "verify", "forgot", "reset"];

export default function IndexScreen() {
  const { user, accessToken, isBootstrapping, signIn, signOut, updateUser } = useAuth();
  const router = useRouter();
  const [screen, setScreen] = useState<Screen>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [verificationToken, setVerificationToken] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [profileName, setProfileName] = useState("");
  const [timezone, setTimezone] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function navigate(next: Screen) {
    setScreen(next);
    setError("");
    setNotice("");
    if (next === "editProfile" && user) {
      setProfileName(user.displayName);
      setTimezone(user.timezone);
    }
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (isBootstrapping) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.muted}>Securing your session…</Text>
      </View>
    );
  }

  const activeScreen: Screen = user
    ? AUTH_SCREENS.includes(screen) ? "home" : screen
    : AUTH_SCREENS.includes(screen) ? screen : "login";

  if (user && activeScreen === "home") {
    return (
      <AppShell>
        <View style={styles.homeHeader}>
          <View>
            <Text style={styles.eyebrow}>YOUR FAMILY SPACE</Text>
            <Text style={styles.homeTitle}>Hello, {user.displayName.split(" ")[0]}</Text>
            <Text style={styles.muted}>Everything important, together.</Text>
          </View>
          <Pressable style={styles.avatar} onPress={() => navigate("profile")} accessibilityRole="button" accessibilityLabel="Open profile">
            <Text style={styles.avatarText}>{user.displayName.trim().charAt(0).toUpperCase()}</Text>
          </Pressable>
        </View>

        <View style={styles.accountCard}>
          <View style={styles.accountCardTop}>
            <View style={styles.brandIconSmall}><Text style={styles.brandLetterSmall}>V</Text></View>
            <View style={styles.flexOne}>
              <Text style={styles.accountCardTitle}>Vaultly account</Text>
              <Text style={styles.accountCardEmail}>{user.email}</Text>
            </View>
            <View style={styles.activePill}><View style={styles.activeDot} /><Text style={styles.activePillText}>Active</Text></View>
          </View>
          <Text style={styles.accountCardCaption}>Your account is ready. Your private vault and family tools will live here.</Text>
          <Pressable onPress={() => navigate("profile")} style={styles.textButton}>
            <Text style={styles.textButtonLabel}>Manage account  →</Text>
          </Pressable>
        </View>

        <Pressable style={styles.familyManagementCard} onPress={() => router.push("/family")} accessibilityRole="button">
          <View style={styles.familyManagementIcon}><Text style={styles.familyManagementIconText}>⌂</Text></View>
          <View style={styles.flexOne}>
            <Text style={styles.familyManagementTitle}>Family management</Text>
            <Text style={styles.familyManagementDescription}>Create a family, invite members and manage roles.</Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>

        <Text style={styles.sectionTitle}>Your space</Text>
        <View style={styles.featureGrid}>
          <FeatureCard symbol="▣" title="Password vault" description="Secure credentials" />
          <FeatureCard symbol="◷" title="Bills" description="Payment reminders" />
          <FeatureCard symbol="✓" title="Routines" description="Tasks and habits" />
          <FeatureCard symbol="▤" title="Notes" description="Quick family notes" />
        </View>
        <Text style={styles.comingSoon}>Your modules will become available as Vaultly development progresses.</Text>
        <Pressable style={styles.secondaryButton} onPress={() => navigate("profile")}>
          <Text style={styles.secondaryButtonLabel}>Profile & settings</Text>
        </Pressable>
        <Pressable disabled={busy} style={styles.signOutButton} onPress={() => run(async () => { await signOut(); navigate("login"); })}>
          <Text style={styles.signOutLabel}>{busy ? "Signing out…" : "Sign out"}</Text>
        </Pressable>
        <Text style={styles.versionText}>VAULTLY · YOUR ESSENTIALS, IN ONE PLACE</Text>
      </AppShell>
    );
  }

  if (user && activeScreen === "profile") {
    return (
      <AppShell>
        <PageHeader title="Profile & settings" subtitle="Manage your account and security." onBack={() => navigate("home")} />
        <View style={styles.profileHero}>
          <View style={styles.profileAvatar}><Text style={styles.profileAvatarText}>{user.displayName.trim().charAt(0).toUpperCase()}</Text></View>
          <Text style={styles.profileName}>{user.displayName}</Text>
          <Text style={styles.profileEmail}>{user.email}</Text>
          <View style={styles.activePill}><View style={styles.activeDot} /><Text style={styles.activePillText}>Account active</Text></View>
        </View>
        <Text style={styles.sectionTitle}>Account</Text>
        <SettingsRow title="Personal information" description="Update your name and timezone" symbol="◉" onPress={() => navigate("editProfile")} />
        <Text style={styles.sectionTitle}>Security</Text>
        <SettingsRow title="Change password" description="Update your sign-in password" symbol="⌑" onPress={() => navigate("changePassword")} />
        <SettingsRow title="Sign out" description="Sign out from this device" symbol="↪" danger onPress={() => run(async () => { await signOut(); navigate("login"); })} />
        {!!error && <Text style={styles.error}>{error}</Text>}
        <Text style={styles.versionText}>Your account password is separate from your future vault encryption credentials.</Text>
      </AppShell>
    );
  }

  if (user && activeScreen === "editProfile") {
    return (
      <AppShell>
        <PageHeader title="Personal information" subtitle="Keep your account details up to date." onBack={() => navigate("profile")} />
        <Field label="Display name" value={profileName} onChangeText={setProfileName} placeholder="Your name" autoCapitalize="words" />
        <Field label="Email address" value={user.email} onChangeText={() => undefined} placeholder="Email address" editable={false} />
        <Field label="Timezone" value={timezone} onChangeText={setTimezone} placeholder="e.g. Asia/Kolkata" autoCapitalize="none" />
        <Text style={styles.helperText}>Use an IANA timezone such as Asia/Kolkata or Europe/London.</Text>
        {!!error && <Text style={styles.error}>{error}</Text>}
        {!!notice && <Text style={styles.notice}>{notice}</Text>}
        <PrimaryButton busy={busy} label="Save changes" onPress={() => run(async () => {
          if (!accessToken) throw new Error("Your session has expired. Please sign in again.");
          if (profileName.trim().length < 2) throw new Error("Display name must contain at least 2 characters.");
          if (!timezone.trim()) throw new Error("Enter your timezone.");
          const result = await authApi.updateProfile(accessToken, { displayName: profileName.trim(), timezone: timezone.trim() });
          updateUser(result.user);
          setNotice("Your profile has been updated.");
        })} />
      </AppShell>
    );
  }

  if (user && activeScreen === "changePassword") {
    return (
      <AppShell>
        <PageHeader title="Change password" subtitle="Choose a strong password you do not use elsewhere." onBack={() => navigate("profile")} />
        <Field label="Current password" value={currentPassword} onChangeText={setCurrentPassword} placeholder="Enter current password" secureTextEntry />
        <Field label="New password" value={newPassword} onChangeText={setNewPassword} placeholder="At least 12 characters" secureTextEntry />
        <Field label="Confirm new password" value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Re-enter new password" secureTextEntry />
        <Text style={styles.helperText}>Changing your password signs out other active devices. This device stays signed in.</Text>
        {!!error && <Text style={styles.error}>{error}</Text>}
        {!!notice && <Text style={styles.notice}>{notice}</Text>}
        <PrimaryButton busy={busy} label="Update password" onPress={() => run(async () => {
          if (!accessToken) throw new Error("Your session has expired. Please sign in again.");
          if (newPassword.length < 12) throw new Error("New password must contain at least 12 characters.");
          if (newPassword !== confirmPassword) throw new Error("The new passwords do not match.");
          if (currentPassword === newPassword) throw new Error("Choose a password different from your current password.");
          const result = await authApi.changePassword(accessToken, currentPassword, newPassword);
          setCurrentPassword("");
          setNewPassword("");
          setConfirmPassword("");
          setNotice(result.message);
        })} />
      </AppShell>
    );
  }

  const heading = {
    login: "Welcome back",
    register: "Create your account",
    verify: "Verify your email",
    forgot: "Forgot password?",
    reset: "Set a new password",
    home: "Welcome",
    profile: "Profile",
    editProfile: "Edit profile",
    changePassword: "Change password",
  }[activeScreen];
  const subtitle = {
    login: "Sign in to keep your family's essentials together.",
    register: "One account for the things that matter.",
    verify: "Enter the verification token from your email.",
    forgot: "Enter your account email and we'll send password reset instructions if an active account exists.",
    reset: "Enter the one-time token from the password reset email and choose a new password.",
    home: "",
    profile: "",
    editProfile: "",
    changePassword: "",
  }[activeScreen];

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.authScroll} keyboardShouldPersistTaps="handled">
        <View style={styles.brandIcon}><Text style={styles.brandLetter}>V</Text></View>
        <Text style={styles.brand}>Vaultly</Text>
        <Text style={styles.heading}>{heading}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>

        {activeScreen === "register" && <Field label="Full name" value={name} onChangeText={setName} placeholder="Your name" autoCapitalize="words" />}
        {(activeScreen === "login" || activeScreen === "register" || activeScreen === "forgot") && <Field label="Email address" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />}
        {(activeScreen === "login" || activeScreen === "register") && <Field label="Password" value={password} onChangeText={setPassword} placeholder="At least 12 characters" secureTextEntry />}
        {activeScreen === "verify" && <Field label="Verification token" value={verificationToken} onChangeText={setVerificationToken} placeholder="Paste your one-time token" autoCapitalize="none" />}
        {activeScreen === "reset" && <>
          <Field label="Password reset token" value={resetToken} onChangeText={setResetToken} placeholder="Paste your one-time reset token" autoCapitalize="none" />
          <Field label="New password" value={newPassword} onChangeText={setNewPassword} placeholder="At least 12 characters" secureTextEntry />
        </>}

        {!!error && <Text style={styles.error}>{error}</Text>}
        {!!notice && <Text style={styles.notice}>{notice}</Text>}

        <PrimaryButton busy={busy} label={activeScreen === "login" ? "Sign in" : activeScreen === "register" ? "Create account" : activeScreen === "verify" ? "Verify email" : activeScreen === "forgot" ? "Send reset instructions" : "Reset password"} onPress={() => run(async () => {
          if (activeScreen === "register") {
            if (password.length < 12) throw new Error("Use a password with at least 12 characters.");
            const result = await authApi.register({ displayName: name.trim(), email: email.trim(), password });
            setNotice(result.message + " If you do not receive it, you can request another verification message.");
            setScreen("verify");
          } else if (activeScreen === "verify") {
            const result = await authApi.verifyEmail(verificationToken.trim());
            setNotice(result.message);
            setScreen("login");
            setPassword("");
            setVerificationToken("");
          } else if (activeScreen === "forgot") {
            const result = await authApi.requestPasswordReset(email.trim());
            setNotice(result.message + " Check your inbox for a reset token.");
            setScreen("reset");
          } else if (activeScreen === "reset") {
            if (newPassword.length < 12) throw new Error("Use a new password with at least 12 characters.");
            const result = await authApi.resetPassword(resetToken.trim(), newPassword);
            setNotice(result.message);
            setScreen("login");
            setPassword("");
            setNewPassword("");
            setResetToken("");
          } else {
            const tokens = await authApi.login({ email: email.trim(), password, deviceName: Platform.OS === "web" ? "Vaultly Web" : "Vaultly mobile", platform: Platform.OS === "android" ? "ANDROID" : Platform.OS === "ios" ? "IOS" : "UNKNOWN" });
            await signIn(tokens);
            setScreen("home");
          }
        })} />

        {activeScreen === "login" ? <View style={styles.authActions}>
          <Text style={styles.link} onPress={() => navigate("forgot")}>Forgot password?</Text>
          <Text style={styles.switchText}>New to Vaultly? <Text style={styles.link} onPress={() => navigate("register")}>Create an account</Text></Text>
        </View> : activeScreen === "register" ? <Text style={styles.switchText}>Already have an account? <Text style={styles.link} onPress={() => navigate("login")}>Sign in</Text></Text> : activeScreen === "verify" ? <View style={styles.authActions}><Text style={styles.switchText}>Didn't receive a message?</Text><Text style={styles.link} onPress={() => run(async () => { const result = await authApi.resendVerification(email.trim()); setNotice(result.message); })}>Resend verification</Text><Text style={styles.link} onPress={() => navigate("login")}>Back to sign in</Text></View> : activeScreen === "forgot" ? <Text style={styles.switchText}>Remembered your password? <Text style={styles.link} onPress={() => navigate("login")}>Back to sign in</Text></Text> : <Text style={styles.switchText}>Have your reset token? Enter it above. <Text style={styles.link} onPress={() => navigate("login")}>Back to sign in</Text></Text>}
        <Text style={styles.footnote}>Your account password is used for sign-in. It is separate from your future vault master password.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function AppShell({ children }: PropsWithChildren) {
  return <ScrollView style={styles.screen} contentContainerStyle={styles.appScroll} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
}

function PageHeader({ title, subtitle, onBack }: { title: string; subtitle: string; onBack: () => void }) {
  return <View style={styles.pageHeader}><Pressable onPress={onBack} style={styles.backButton}><Text style={styles.backLabel}>‹  Back</Text></Pressable><Text style={styles.pageTitle}>{title}</Text><Text style={styles.pageSubtitle}>{subtitle}</Text></View>;
}

function FeatureCard({ symbol, title, description }: { symbol: string; title: string; description: string }) {
  return <View style={styles.featureCard}><View style={styles.featureSymbol}><Text style={styles.featureSymbolText}>{symbol}</Text></View><Text style={styles.featureTitle}>{title}</Text><Text style={styles.featureDescription}>{description}</Text><Text style={styles.comingSoonLabel}>COMING SOON</Text></View>;
}

function SettingsRow({ title, description, symbol, onPress, danger = false }: { title: string; description: string; symbol: string; onPress: () => void; danger?: boolean }) {
  return <Pressable onPress={onPress} style={styles.settingsRow}><View style={[styles.settingsSymbol, danger && styles.dangerSymbol]}><Text style={[styles.settingsSymbolText, danger && styles.dangerText]}>{symbol}</Text></View><View style={styles.flexOne}><Text style={[styles.settingsTitle, danger && styles.dangerText]}>{title}</Text><Text style={styles.settingsDescription}>{description}</Text></View><Text style={styles.chevron}>›</Text></Pressable>;
}

function PrimaryButton({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  return <Pressable disabled={busy} style={[styles.primary, busy && styles.disabled]} onPress={onPress}><Text style={styles.primaryText}>{busy ? "Please wait…" : label}</Text></Pressable>;
}

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  secureTextEntry?: boolean;
  keyboardType?: "default" | "email-address";
  autoCapitalize?: "none" | "words";
  editable?: boolean;
};
function Field({ label, ...inputProps }: FieldProps) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput {...inputProps} style={[styles.input, inputProps.editable === false && styles.readOnlyInput]} placeholderTextColor={colors.placeholder} autoCapitalize={inputProps.autoCapitalize ?? "none"} autoCorrect={false} /></View>;
}

const colors = { primary: "#263B80", placeholder: "#9AA4B7" };
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F7F8FC" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: "#F7F8FC" },
  authScroll: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 26, paddingVertical: 40 },
  appScroll: { flexGrow: 1, paddingHorizontal: 22, paddingTop: 26, paddingBottom: 42 },
  brandIcon: { width: 58, height: 58, borderRadius: 18, backgroundColor: "#1D2E65", alignItems: "center", justifyContent: "center", alignSelf: "center", marginBottom: 10 },
  brandLetter: { color: "#FFFFFF", fontSize: 31, fontWeight: "800" },
  brand: { textAlign: "center", color: "#1D2E65", fontSize: 21, fontWeight: "800", letterSpacing: 0.4, marginBottom: 34 },
  heading: { color: "#172033", fontSize: 29, fontWeight: "800", letterSpacing: -0.7 },
  subtitle: { color: "#667085", fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 28 },
  muted: { color: "#778198", fontSize: 14, marginTop: 7 },
  field: { marginBottom: 17 },
  label: { color: "#344054", fontSize: 13, fontWeight: "700", marginBottom: 8 },
  input: { minHeight: 54, borderRadius: 13, borderWidth: 1, borderColor: "#DCE2EC", backgroundColor: "#FFFFFF", paddingHorizontal: 15, color: "#172033", fontSize: 15 },
  readOnlyInput: { backgroundColor: "#F0F2F7", color: "#778198" },
  primary: { minHeight: 54, borderRadius: 14, backgroundColor: "#263B80", alignItems: "center", justifyContent: "center", marginTop: 8, paddingHorizontal: 18 },
  primaryText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  disabled: { opacity: 0.6 },
  switchText: { textAlign: "center", color: "#667085", fontSize: 14, marginTop: 24 },
  link: { color: "#263B80", fontWeight: "800" },
  error: { color: "#B42318", backgroundColor: "#FEE4E2", borderRadius: 10, padding: 12, fontSize: 13, marginBottom: 12 },
  notice: { color: "#175D3A", backgroundColor: "#E8F5ED", borderRadius: 10, padding: 12, fontSize: 13, marginBottom: 12 },
  footnote: { color: "#98A2B3", textAlign: "center", fontSize: 11, lineHeight: 17, marginTop: 34 },
  authActions: { alignItems: "center", gap: 10, marginTop: 18 },
  homeHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 24 },
  eyebrow: { color: "#7C87A0", fontSize: 10, fontWeight: "800", letterSpacing: 1.6, marginBottom: 8 },
  homeTitle: { color: "#172033", fontSize: 29, fontWeight: "800", letterSpacing: -0.8 },
  avatar: { width: 48, height: 48, borderRadius: 16, backgroundColor: "#E5EAF8", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#D5DDF2" },
  avatarText: { color: "#263B80", fontSize: 20, fontWeight: "800" },
  accountCard: { backgroundColor: "#1D2E65", borderRadius: 22, padding: 20, marginBottom: 30 },
  accountCardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  brandIconSmall: { width: 42, height: 42, borderRadius: 13, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  brandLetterSmall: { color: "#1D2E65", fontSize: 24, fontWeight: "900" },
  flexOne: { flex: 1 },
  accountCardTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  accountCardEmail: { color: "#D5DCF1", fontSize: 11, marginTop: 4 },
  activePill: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: "#E8F5ED" },
  activeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#218653" },
  activePillText: { color: "#17633D", fontSize: 10, fontWeight: "800" },
  accountCardCaption: { color: "#D5DCF1", fontSize: 13, lineHeight: 20, marginTop: 19 },
  textButton: { alignSelf: "flex-start", marginTop: 17 },
  textButtonLabel: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  sectionTitle: { color: "#172033", fontSize: 17, fontWeight: "800", marginBottom: 14, marginTop: 8 },
  familyManagementCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#FFFFFF", borderRadius: 17, borderWidth: 1, borderColor: "#DCE2EC", padding: 15, marginBottom: 25 },
  familyManagementIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: "#E8ECF8", alignItems: "center", justifyContent: "center" },
  familyManagementIconText: { color: "#263B80", fontSize: 22, fontWeight: "800" },
  familyManagementTitle: { color: "#172033", fontSize: 14, fontWeight: "800" },
  familyManagementDescription: { color: "#667085", fontSize: 11, lineHeight: 16, marginTop: 4 },
  featureGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  featureCard: { width: "47.5%", minHeight: 150, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5E9F1", borderRadius: 18, padding: 15, marginBottom: 2 },
  featureSymbol: { width: 34, height: 34, borderRadius: 11, backgroundColor: "#EEF1FA", alignItems: "center", justifyContent: "center", marginBottom: 13 },
  featureSymbolText: { color: "#263B80", fontSize: 18, fontWeight: "800" },
  featureTitle: { color: "#172033", fontSize: 13, fontWeight: "800" },
  featureDescription: { color: "#778198", fontSize: 11, marginTop: 5 },
  comingSoonLabel: { color: "#8A94A8", fontSize: 8, fontWeight: "800", letterSpacing: 0.8, marginTop: 13 },
  comingSoon: { color: "#8A94A8", fontSize: 11, lineHeight: 17, marginTop: 14, marginBottom: 16 },
  secondaryButton: { minHeight: 50, borderRadius: 14, borderWidth: 1, borderColor: "#CCD4E6", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  secondaryButtonLabel: { color: "#263B80", fontSize: 14, fontWeight: "800" },
  signOutButton: { minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 8 },
  signOutLabel: { color: "#A43B3B", fontSize: 13, fontWeight: "700" },
  versionText: { color: "#9AA3B5", textAlign: "center", fontSize: 9, letterSpacing: 1, lineHeight: 16, marginTop: 22 },
  pageHeader: { marginBottom: 25 },
  backButton: { alignSelf: "flex-start", paddingVertical: 8, paddingRight: 12, marginBottom: 12 },
  backLabel: { color: "#263B80", fontSize: 14, fontWeight: "800" },
  pageTitle: { color: "#172033", fontSize: 27, fontWeight: "800", letterSpacing: -0.6 },
  pageSubtitle: { color: "#778198", fontSize: 13, lineHeight: 19, marginTop: 7 },
  profileHero: { alignItems: "center", backgroundColor: "#FFFFFF", borderRadius: 20, borderWidth: 1, borderColor: "#E5E9F1", padding: 23, marginBottom: 27 },
  profileAvatar: { width: 70, height: 70, borderRadius: 23, backgroundColor: "#E5EAF8", alignItems: "center", justifyContent: "center", marginBottom: 12 },
  profileAvatarText: { color: "#263B80", fontSize: 29, fontWeight: "900" },
  profileName: { color: "#172033", fontSize: 19, fontWeight: "800" },
  profileEmail: { color: "#778198", fontSize: 12, marginTop: 5, marginBottom: 13 },
  settingsRow: { flexDirection: "row", alignItems: "center", gap: 13, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5E9F1", borderRadius: 16, padding: 14, marginBottom: 10 },
  settingsSymbol: { width: 38, height: 38, borderRadius: 12, backgroundColor: "#EEF1FA", alignItems: "center", justifyContent: "center" },
  settingsSymbolText: { color: "#263B80", fontSize: 17, fontWeight: "800" },
  settingsTitle: { color: "#172033", fontSize: 13, fontWeight: "800" },
  settingsDescription: { color: "#8A94A8", fontSize: 11, marginTop: 4 },
  chevron: { color: "#9AA3B5", fontSize: 24, paddingHorizontal: 3 },
  dangerSymbol: { backgroundColor: "#FDECEC" },
  dangerText: { color: "#A43B3B" },
  helperText: { color: "#7B8497", fontSize: 11, lineHeight: 17, marginTop: -5, marginBottom: 18 },
});
