import { API_BASE_URL } from "../config";

type ApiErrorBody = { error?: { code?: string; message?: string } };

async function request<T>(accessToken: string, path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/families${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
        ...init.headers,
      },
    });
  } catch {
    throw new Error("Unable to reach Vaultly. Check your connection and API address.");
  }

  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => ({})) as ApiErrorBody & T;
  if (!response.ok) throw new Error(payload.error?.message ?? `Request failed (${response.status}).`);
  return payload as T;
}

export type FamilyRole = "OWNER" | "ADMIN" | "MEMBER";
export type FamilySummary = {
  id: string;
  name: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};
export type FamilyMembershipSummary = {
  id: string;
  role: FamilyRole;
  joinedAt: string;
  family: FamilySummary;
};
export type FamilyMember = {
  id: string;
  role: FamilyRole;
  status: string;
  joinedAt: string;
  user: { displayName: string };
};
export type FamilyInvitation = {
  id: string;
  email: string;
  createdAt: string;
  expiresAt: string;
  inviter?: { displayName: string };
};
export type FamilyAuditEvent = {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  metadataJson: string | null;
  createdAt: string;
  actorUserId: string;
};
export type FamilyDetail = FamilySummary & {
  _count?: { members: number };
};

export const familyApi = {
  list(accessToken: string) {
    return request<{ memberships: FamilyMembershipSummary[] }>(accessToken, "");
  },
  create(accessToken: string, name: string) {
    return request<{ family: FamilySummary & { members: Array<{ id: string; role: FamilyRole }> } }>(
      accessToken, "", { method: "POST", body: JSON.stringify({ name }) },
    );
  },
  get(accessToken: string, familyId: string) {
    return request<{ family: FamilyDetail; membership: { id: string; role: FamilyRole; joinedAt: string } }>(
      accessToken, `/${encodeURIComponent(familyId)}`,
    );
  },
  rename(accessToken: string, familyId: string, name: string) {
    return request<{ family: FamilySummary }>(accessToken, `/${encodeURIComponent(familyId)}`, {
      method: "PATCH", body: JSON.stringify({ name }),
    });
  },
  members(accessToken: string, familyId: string) {
    return request<{ members: FamilyMember[] }>(accessToken, `/${encodeURIComponent(familyId)}/members`);
  },
  sendInvitation(accessToken: string, familyId: string, email: string) {
    return request<{ invitation: FamilyInvitation; message: string }>(
      accessToken, `/${encodeURIComponent(familyId)}/invitations`,
      { method: "POST", body: JSON.stringify({ email }) },
    );
  },
  invitations(accessToken: string, familyId: string) {
    return request<{ invitations: FamilyInvitation[] }>(accessToken, `/${encodeURIComponent(familyId)}/invitations`);
  },
  revokeInvitation(accessToken: string, familyId: string, invitationId: string) {
    return request<void>(accessToken, `/${encodeURIComponent(familyId)}/invitations/${encodeURIComponent(invitationId)}`, { method: "DELETE" });
  },
  inbox(accessToken: string) {
    return request<{ invitations: Array<FamilyInvitation & { family: { id: string; name: string } }> }>(accessToken, "/invitations");
  },
  acceptInvitation(accessToken: string, token: string) {
    return request<{ message: string; family: FamilySummary }>(accessToken, "/invitations/accept", {
      method: "POST", body: JSON.stringify({ token }),
    });
  },
  declineInvitation(accessToken: string, token: string) {
    return request<{ message: string }>(accessToken, "/invitations/decline", {
      method: "POST", body: JSON.stringify({ token }),
    });
  },
  changeRole(accessToken: string, familyId: string, memberId: string, role: "ADMIN" | "MEMBER") {
    return request<{ member: FamilyMember }>(
      accessToken, `/${encodeURIComponent(familyId)}/members/${encodeURIComponent(memberId)}/role`,
      { method: "PATCH", body: JSON.stringify({ role }) },
    );
  },
  removeMember(accessToken: string, familyId: string, memberId: string) {
    return request<{ message: string }>(
      accessToken, `/${encodeURIComponent(familyId)}/members/${encodeURIComponent(memberId)}`,
      { method: "DELETE" },
    );
  },
  leave(accessToken: string, familyId: string) {
    return request<{ message: string }>(accessToken, `/${encodeURIComponent(familyId)}/leave`, { method: "POST" });
  },
  transferOwnership(accessToken: string, familyId: string, targetMemberId: string) {
    return request<{ message: string }>(accessToken, `/${encodeURIComponent(familyId)}/transfer-ownership`, {
      method: "POST", body: JSON.stringify({ targetMemberId }),
    });
  },
  auditEvents(accessToken: string, familyId: string, limit = 50) {
    return request<{ events: FamilyAuditEvent[]; nextCursor: string | null }>(
      accessToken, `/${encodeURIComponent(familyId)}/audit-events?limit=${limit}`,
    );
  },
};
