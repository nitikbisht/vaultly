# M2B.4 API Contracts — Permissions & Security

## Family audit history

`GET /api/v1/families/:familyId/audit-events?limit=50&cursor=<uuid>`

Authorization: active `OWNER` or `ADMIN` membership in the requested family.

Response:

```json
{
  "events": [
    {
      "id": "<event-uuid>",
      "action": "MEMBER_ROLE_CHANGED",
      "targetType": "MEMBERSHIP",
      "targetId": "<membership-uuid>",
      "metadataJson": "{\"fromRole\":\"MEMBER\",\"toRole\":\"ADMIN\"}",
      "createdAt": "2026-12-15T12:00:00.000Z",
      "actorUserId": "<user-uuid>"
    }
  ],
  "nextCursor": null
}
```

`limit` defaults to 50; valid range is 1–100. A cursor must be an event ID from the same family. An invalid or cross-family cursor returns `400 VALIDATION_ERROR`.

Errors: `400 VALIDATION_ERROR`, `401 AUTHENTICATION_REQUIRED`, `403 FAMILY_PERMISSION_DENIED`, `404 FAMILY_NOT_FOUND`.

## Authorization behavior

- All family membership checks use the authenticated subject from the validated access token and require `status=ACTIVE`.
- Membership lookup always includes both `familyId` and `userId`.
- Mutations targeting a member always include both the target membership ID and the family ID, plus `status=ACTIVE`.
- A non-member receives `404 FAMILY_NOT_FOUND`; an active Member attempting manager-only actions receives `403 FAMILY_PERMISSION_DENIED`.
- Audit history is visible to Owner/Admin only.

## Audit actions

| Action | When recorded |
|---|---|
| `FAMILY_CREATED` | Family and Owner membership created |
| `FAMILY_RENAMED` | Family name changed |
| `INVITATION_CREATED` | Invitation record created |
| `INVITATION_DELIVERY_FAILED` | Delivery failed and invitation was revoked |
| `INVITATION_REVOKED` | Pending invitation revoked |
| `INVITATION_ACCEPTED` | Invitation accepted and Member membership activated |
| `INVITATION_DECLINED` | Invitation declined |
| `MEMBER_ROLE_CHANGED` | Member role changed |
| `MEMBER_REMOVED` | Member removed by Owner/Admin |
| `MEMBER_LEFT` | Member left voluntarily |
| `OWNERSHIP_TRANSFERRED` | Owner transferred ownership |

Metadata is deliberately limited to non-secret identifiers and role transitions. Email addresses, invitation tokens, passwords, vault content and request bodies are not recorded.
