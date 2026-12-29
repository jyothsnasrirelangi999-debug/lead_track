# LeadTrack Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: No collection or document is readable or writable unless explicitly authorized.
2. **Active Verified Identity**: Every write requires `request.auth != null`, `request.auth.token.email_verified == true`, and an active profile (`isActive == true`). Deactivated users lose access immediately even on existing sessions.
3. **Strict Hierarchy & Isolation**:
   - `master_admin` can view and manage all organization data.
   - `do` can view/manage only records where `doId == caller.doId`.
   - `agent` can view/manage only their own records (`assignedAgentId == caller.agentId` / `agentId == caller.agentId`) inside their own `doId`.
4. **No Self-Elevation**: Non-admin users cannot create or update `role`, `doId`, `agentId`, or `isActive` on `/profiles/{uid}`.
5. **Duplicate Mobile Guard Without PII Leakage**: Creating a lead requires atomically creating `/team_mobiles/{doId}_{mobile}` so duplicates inside the same DO team fail without exposing another agent's lead or notes.
6. **Immutable History & Audit Logs**: `lead_stage_history` and `audit_logs` are append-only (updates and deletes denied).
7. **Meeting Visibility**: A meeting request is visible only to its requesting agent, its chosen DO recipient (when `recipientRole == 'do'`), or the Master Admin.
8. **Strict Schema & Bounds**: Every string has a max `.size()`, every ID matches `^[a-zA-Z0-9_\-]+$`, timestamps use `request.time`, and updates use `affectedKeys().hasOnly(...)` wrapped by `isValid[Entity](incoming())`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Unverified Admin Email Spoof**: Signed in with email matching Master Admin but `email_verified: false` reading `/leads`.
2. **Self-Role Escalation**: Agent updating `/profiles/{uid}` with `{ "role": "master_admin" }`.
3. **Deactivated Session Write**: Profile has `isActive: false`; existing session attempts `create` on `/leads/{id}`.
4. **Cross-DO Read (TC06/TC07)**: DO-A attempting `get` on `/leads/{leadB1}` where `doId == "do-b"`.
5. **Cross-Agent Read (TC08)**: Agent A1 attempting `get` on `/leads/{leadA2}` where `assignedAgentId == "agent-a2"`.
6. **Cross-Team Note Leak**: Agent A1 attempting `list` on `/lead_notes` without matching `assignedAgentId == "agent-a1"`.
7. **Agent Admin Operation (TC09)**: Agent A1 attempting `create` on `/lead_stages/{stageId}` or `/products/{prodId}`.
8. **Duplicate Team Mobile (TC13)**: Agent A2 creating a lead with same `doId` + `mobile` when `/team_mobiles/do-a_9876543210` already exists.
9. **Shadow Field Injection**: Updating a lead with `{ "customerName": "Test", "isVerified": true }`.
10. **ID Poisoning**: Creating `/leads/` with a 1,500-character document ID containing invalid characters (`../evil`).
11. **Audit Log Tampering**: Updating or deleting an existing `/audit_logs/{logId}` entry.
12. **Client Timestamp Forgery**: Creating `/lead_stage_history/{id}` with a backdated client timestamp instead of `request.time`.

## 3. Manual / Emulator Verification Matrix
- `firestore.rules.test.ts` covers all 12 adversarial payloads plus positive tests for Master Admin, DO-A, and Agent A1 workflows.
