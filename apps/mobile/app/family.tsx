import { useCallback, useEffect, useMemo, useState, type PropsWithChildren, type ComponentProps } from "react";
import {
  ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { Stack, useRouter } from "expo-router";
import { useAuth } from "../src/auth/AuthContext";
import {
  familyApi, type FamilyAuditEvent, type FamilyInvitation, type FamilyMember,
  type FamilyMembershipSummary, type FamilyRole,
} from "../src/family/api";

const palette = { ink: "#172033", muted: "#667085", primary: "#263B80", line: "#E2E7F0", surface: "#FFFFFF", bg: "#F7F8FC", danger: "#B42318" };

export default function FamilyScreen() {
  const router = useRouter();
  const { accessToken } = useAuth();
  const [memberships, setMemberships] = useState<FamilyMembershipSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [invitations, setInvitations] = useState<FamilyInvitation[]>([]);
  const [inbox, setInbox] = useState<Array<FamilyInvitation & { family: { id: string; name: string } }>>([]);
  const [events, setEvents] = useState<FamilyAuditEvent[]>([]);
  const [familyName, setFamilyName] = useState("");
  const [newFamilyName, setNewFamilyName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteToken, setInviteToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selected = useMemo(() => memberships.find((item) => item.family.id === selectedId) ?? null, [memberships, selectedId]);
  const role = selected?.role;
  const canManage = role === "OWNER" || role === "ADMIN";
  const isOwner = role === "OWNER";

  const loadFamilies = useCallback(async () => {
    if (!accessToken) return;
    const result = await familyApi.list(accessToken);
    setMemberships(result.memberships);
    setSelectedId((current) => current && result.memberships.some((item) => item.family.id === current)
      ? current : result.memberships[0]?.family.id ?? null);
    const inboxResult = await familyApi.inbox(accessToken);
    setInbox(inboxResult.invitations);
  }, [accessToken]);

  const loadSelected = useCallback(async () => {
    if (!accessToken || !selectedId) {
      setMembers([]); setInvitations([]); setEvents([]);
      return;
    }
    const [memberResult, detail] = await Promise.all([
      familyApi.members(accessToken, selectedId),
      familyApi.get(accessToken, selectedId),
    ]);
    setMembers(memberResult.members);
    setFamilyName(detail.family.name);
    if (detail.membership.role === "OWNER" || detail.membership.role === "ADMIN") {
      const [inviteResult, auditResult] = await Promise.all([
        familyApi.invitations(accessToken, selectedId),
        familyApi.auditEvents(accessToken, selectedId),
      ]);
      setInvitations(inviteResult.invitations);
      setEvents(auditResult.events);
    } else {
      setInvitations([]); setEvents([]);
    }
  }, [accessToken, selectedId]);

  useEffect(() => {
    let active = true;
    if (!accessToken) return;
    setBusy(true);
    setError("");
    loadFamilies().catch((e) => { if (active) setError(messageOf(e)); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [accessToken, loadFamilies]);

  useEffect(() => {
    let active = true;
    if (!accessToken || !selectedId) return;
    setBusy(true);
    setError("");
    loadSelected().catch((e) => { if (active) setError(messageOf(e)); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [accessToken, selectedId, loadSelected]);

  async function perform(action: () => Promise<void>) {
    setBusy(true); setError(""); setNotice("");
    try { await action(); }
    catch (e) { setError(messageOf(e)); }
    finally { setBusy(false); }
  }

  if (!accessToken) {
    return <View style={styles.center}><Text style={styles.body}>Your session has expired. Sign in again to manage your family.</Text><Action label="Back to Vaultly" onPress={() => router.replace("/")} /></View>;
  }

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ title: "Family management", headerShown: false }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>‹  Back to Vaultly</Text></Pressable>
        <Text style={styles.eyebrow}>VAULTLY · FAMILY SPACE</Text>
        <Text style={styles.title}>Your families</Text>
        <Text style={styles.subtitle}>Manage family membership and invitations. Family membership does not grant access to anyone's private vault.</Text>

        {!!error && <Notice text={error} danger />}
        {!!notice && <Notice text={notice} />}
        {busy && <View style={styles.loading}><ActivityIndicator color={palette.primary} /><Text style={styles.muted}>Updating family information…</Text></View>}

        <Panel title="Create a family">
          <Input value={newFamilyName} onChangeText={setNewFamilyName} placeholder="Family name" />
          <Action label="Create family" disabled={busy || newFamilyName.trim().length < 2} onPress={() => perform(async () => {
            const result = await familyApi.create(accessToken, newFamilyName.trim());
            setNewFamilyName(""); setNotice(`Created ${result.family.name}.`);
            await loadFamilies(); setSelectedId(result.family.id);
          })} />
        </Panel>

        <Panel title="Invitation inbox">
          {inbox.length === 0 ? <Text style={styles.muted}>No pending invitations.</Text> : inbox.map((item) => (
            <View key={item.id} style={styles.listRow}>
              <View style={styles.flex}>
                <Text style={styles.rowTitle}>{item.family.name}</Text>
                <Text style={styles.muted}>Invited as Member · expires {formatDate(item.expiresAt)}</Text>
              </View>
            </View>
          ))}
          <Text style={styles.helper}>To accept or decline, paste the one-time invitation token from the invitation email.</Text>
          <Input value={inviteToken} onChangeText={setInviteToken} placeholder="Invitation token" autoCapitalize="none" />
          <View style={styles.buttonRow}>
            <Action compact label="Accept" disabled={busy || inviteToken.trim().length < 32} onPress={() => perform(async () => {
              const result = await familyApi.acceptInvitation(accessToken, inviteToken.trim());
              setInviteToken(""); setNotice(result.message); await loadFamilies(); setSelectedId(result.family.id);
            })} />
            <Action compact secondary label="Decline" disabled={busy || inviteToken.trim().length < 32} onPress={() => perform(async () => {
              const result = await familyApi.declineInvitation(accessToken, inviteToken.trim());
              setInviteToken(""); setNotice(result.message); await loadFamilies();
            })} />
          </View>
        </Panel>

        <Panel title="Your memberships">
          {memberships.length === 0 ? <Text style={styles.muted}>You haven't joined a family yet. Create one above or accept an invitation.</Text> : memberships.map((item) => (
            <Pressable key={item.family.id} onPress={() => setSelectedId(item.family.id)} style={[styles.familyChoice, selectedId === item.family.id && styles.familyChoiceActive]}>
              <View style={styles.flex}>
                <Text style={styles.rowTitle}>{item.family.name}</Text>
                <Text style={styles.muted}>{item.role} · joined {formatDate(item.joinedAt)}</Text>
              </View>
              <Text style={styles.chevron}>{selectedId === item.family.id ? "●" : "›"}</Text>
            </Pressable>
          ))}
        </Panel>

        {selected && <>
          <Panel title="Family details">
            <Text style={styles.detailName}>{selected.family.name}</Text>
            <Text style={styles.muted}>Your role: {role} · {members.length} active member{members.length === 1 ? "" : "s"}</Text>
            {canManage && <>
              <Input value={familyName} onChangeText={setFamilyName} placeholder="Family name" />
              <Action label="Save family name" disabled={busy || familyName.trim().length < 2 || familyName.trim() === selected.family.name} onPress={() => perform(async () => {
                await familyApi.rename(accessToken, selected.family.id, familyName.trim());
                setNotice("Family name updated."); await loadFamilies(); await loadSelected();
              })} />
            </>}
          </Panel>

          <Panel title="Members">
            {members.map((member) => (
              <View key={member.id} style={styles.memberRow}>
                <View style={styles.avatar}><Text style={styles.avatarText}>{member.user.displayName.trim().charAt(0).toUpperCase()}</Text></View>
                <View style={styles.flex}>
                  <Text style={styles.rowTitle}>{member.user.displayName}</Text>
                  <Text style={styles.muted}>{member.role} · joined {formatDate(member.joinedAt)}</Text>
                </View>
                {isOwner && member.role !== "OWNER" && <View style={styles.memberActions}>
                  <Pressable onPress={() => Alert.alert("Change role", `Change ${member.user.displayName}'s role?`, [
                    { text: "Cancel", style: "cancel" },
                    { text: "Make Admin", onPress: () => perform(async () => { await familyApi.changeRole(accessToken, selected.family.id, member.id, "ADMIN"); await loadSelected(); }) },
                    { text: "Make Member", onPress: () => perform(async () => { await familyApi.changeRole(accessToken, selected.family.id, member.id, "MEMBER"); await loadSelected(); }) },
                  ])}><Text style={styles.actionLink}>Role</Text></Pressable>
                </View>}
                {isOwner && member.role !== "OWNER" && <Pressable onPress={() => Alert.alert("Transfer ownership", `Make ${member.user.displayName} the family Owner? You will become an Admin.`, [
                  { text: "Cancel", style: "cancel" },
                  { text: "Transfer", style: "destructive", onPress: () => perform(async () => {
                    await familyApi.transferOwnership(accessToken, selected.family.id, member.id);
                    setNotice("Family ownership transferred."); await loadFamilies(); await loadSelected();
                  }) },
                ])}><Text style={styles.actionLink}>Make Owner</Text></Pressable>}
                {canManage && member.role !== "OWNER" && (isOwner || member.role === "MEMBER") && <Pressable onPress={() => Alert.alert("Remove member", `Remove ${member.user.displayName} from this family?`, [
                  { text: "Cancel", style: "cancel" },
                  { text: "Remove", style: "destructive", onPress: () => perform(async () => { await familyApi.removeMember(accessToken, selected.family.id, member.id); setNotice("Member removed."); await loadSelected(); }) },
                ])}><Text style={styles.dangerLink}>Remove</Text></Pressable>}
              </View>
            ))}
          </Panel>

          {canManage && <Panel title="Invite a member">
            <Input value={inviteEmail} onChangeText={setInviteEmail} placeholder="Email address" keyboardType="email-address" autoCapitalize="none" />
            <Action label="Send invitation" disabled={busy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail.trim())} onPress={() => perform(async () => {
              const result = await familyApi.sendInvitation(accessToken, selected.family.id, inviteEmail.trim());
              setInviteEmail(""); setNotice(result.message); await loadSelected();
            })} />
            {invitations.length > 0 && <Text style={styles.sectionCaption}>PENDING INVITATIONS</Text>}
            {invitations.map((invitation) => <View key={invitation.id} style={styles.listRow}>
              <View style={styles.flex}><Text style={styles.rowTitle}>{invitation.email}</Text><Text style={styles.muted}>Expires {formatDate(invitation.expiresAt)}</Text></View>
              <Pressable onPress={() => Alert.alert("Revoke invitation", `Revoke invitation for ${invitation.email}?`, [
                { text: "Cancel", style: "cancel" },
                { text: "Revoke", style: "destructive", onPress: () => perform(async () => { await familyApi.revokeInvitation(accessToken, selected.family.id, invitation.id); await loadSelected(); }) },
              ])}><Text style={styles.dangerLink}>Revoke</Text></Pressable>
            </View>)}
          </Panel>}

          {canManage && <Panel title="Security activity">
            {events.length === 0 ? <Text style={styles.muted}>No family activity recorded yet.</Text> : events.map((event) => (
              <View key={event.id} style={styles.auditRow}>
                <Text style={styles.rowTitle}>{humanize(event.action)}</Text>
                <Text style={styles.muted}>{formatDateTime(event.createdAt)} · {event.targetType}</Text>
              </View>
            ))}
          </Panel>}

          <Panel title="Leave family">
            <Text style={styles.helper}>{isOwner ? "An Owner must transfer ownership before leaving." : "Leaving removes your active membership. Your personal account and private resources remain yours."}</Text>
            <Action secondary label="Leave this family" disabled={busy || isOwner} onPress={() => Alert.alert("Leave family", `Leave ${selected.family.name}?`, [
              { text: "Cancel", style: "cancel" },
              { text: "Leave", style: "destructive", onPress: () => perform(async () => {
                await familyApi.leave(accessToken, selected.family.id);
                setNotice("You have left the family."); setSelectedId(null); await loadFamilies();
              }) },
            ])} />
          </Panel>
        </>}
        <Text style={styles.footer}>Vaultly family roles do not grant access to personal vault entries, notes or other private resources.</Text>
      </ScrollView>
    </View>
  );
}

function messageOf(error: unknown) { return error instanceof Error ? error.message : "Something went wrong. Please try again."; }
function formatDate(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(); }
function formatDateTime(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString(); }
function humanize(value: string) { return value.toLowerCase().split("_").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" "); }
function isUuid(value: string) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); }

function Panel({ title, children }: PropsWithChildren<{ title: string }>) {
  return <View style={styles.panel}><Text style={styles.panelTitle}>{title}</Text>{children}</View>;
}
function Input(props: ComponentProps<typeof TextInput>) {
  return <TextInput placeholderTextColor="#98A2B3" style={styles.input} autoCorrect={false} {...props} />;
}
function Action({ label, onPress, disabled = false, secondary = false, compact = false }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; compact?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.action, secondary && styles.actionSecondary, compact && styles.actionCompact, disabled && styles.disabled]}>
    <Text style={[styles.actionText, secondary && styles.actionTextSecondary]}>{label}</Text>
  </Pressable>;
}
function Notice({ text, danger = false }: { text: string; danger?: boolean }) {
  return <Text style={[styles.notice, danger && styles.noticeDanger]}>{text}</Text>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.bg },
  content: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 48 },
  center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: palette.bg },
  back: { marginBottom: 24, alignSelf: "flex-start" },
  backText: { color: palette.primary, fontSize: 14, fontWeight: "700" },
  eyebrow: { color: "#7C87A0", fontSize: 10, fontWeight: "800", letterSpacing: 1.5 },
  title: { color: palette.ink, fontSize: 30, fontWeight: "800", marginTop: 8 },
  subtitle: { color: palette.muted, fontSize: 13, lineHeight: 20, marginTop: 8, marginBottom: 20 },
  panel: { backgroundColor: palette.surface, borderRadius: 18, borderWidth: 1, borderColor: palette.line, padding: 16, marginBottom: 14 },
  panelTitle: { color: palette.ink, fontSize: 16, fontWeight: "800", marginBottom: 13 },
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: palette.line, backgroundColor: "#FFFFFF", paddingHorizontal: 13, color: palette.ink, fontSize: 14, marginBottom: 10 },
  action: { minHeight: 46, borderRadius: 12, backgroundColor: palette.primary, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", marginTop: 5 },
  actionSecondary: { backgroundColor: "#EEF1F8", borderWidth: 1, borderColor: "#DCE2EF" },
  actionCompact: { flex: 1 },
  actionText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  actionTextSecondary: { color: palette.primary },
  disabled: { opacity: 0.45 },
  buttonRow: { flexDirection: "row", gap: 10 },
  loading: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 },
  muted: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  body: { color: palette.ink, fontSize: 15, lineHeight: 22, textAlign: "center", marginBottom: 18 },
  notice: { color: "#175D3A", backgroundColor: "#E8F5ED", borderRadius: 10, padding: 12, marginBottom: 12, fontSize: 13, lineHeight: 19 },
  noticeDanger: { color: palette.danger, backgroundColor: "#FEE4E2" },
  helper: { color: palette.muted, fontSize: 12, lineHeight: 18, marginBottom: 10 },
  familyChoice: { flexDirection: "row", alignItems: "center", paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#F0F2F6" },
  familyChoiceActive: { backgroundColor: "#F5F7FC", paddingHorizontal: 10, borderRadius: 10 },
  listRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#F0F2F6", gap: 10 },
  memberRow: { flexDirection: "row", alignItems: "center", paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: "#F0F2F6", gap: 9 },
  avatar: { width: 36, height: 36, borderRadius: 12, backgroundColor: "#E8ECF8", alignItems: "center", justifyContent: "center" },
  avatarText: { color: palette.primary, fontWeight: "800" },
  flex: { flex: 1 },
  rowTitle: { color: palette.ink, fontSize: 13, fontWeight: "700" },
  detailName: { color: palette.ink, fontSize: 20, fontWeight: "800", marginBottom: 5 },
  chevron: { color: palette.primary, fontSize: 16, marginLeft: 8 },
  memberActions: { marginLeft: 4 },
  actionLink: { color: palette.primary, fontSize: 12, fontWeight: "800" },
  dangerLink: { color: palette.danger, fontSize: 12, fontWeight: "800", marginLeft: 6 },
  sectionCaption: { color: "#7C87A0", fontSize: 10, letterSpacing: 1.2, fontWeight: "800", marginTop: 17, marginBottom: 3 },
  auditRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#F0F2F6" },
  footer: { color: "#98A2B3", textAlign: "center", fontSize: 11, lineHeight: 17, marginTop: 12 },
});
