# Security Specification — 7 PD Carnival 2026 Basketball Shooting Challenge

## 1. Data Invariants
1. **Default Deny**: Any path not explicitly matched is denied for both reads and writes.
2. **Public Spectator Read / Admin-Only Write**: Public tournament data (`tournaments`, `groups`, `teams`, `players`, `matches`) contains zero PII and requires `visibility == 'public'` on every document so spectators can read live results, Swiss rounds, and standings without login while preventing blanket unvalidated reads. All mutations (`create`, `update`, `delete`) require a verified Admin (`request.auth.token.email_verified == true` and either bootstrapped admin email `vpaliwal18@gmail.com` or an existing `/admins/{uid}` document).
3. **Referential Integrity (Master Gate)**:
   - A `group`, `team`, `player`, or `match` cannot be created unless its parent `tournamentId` exists in `/tournaments/{tournamentId}`.
   - A `player` cannot be created unless its parent `teamId` exists in `/teams/{teamId}`.
   - A `match` cannot be created unless `team1Id` exists in `/teams/{id}`, `team1Id != team2Id`, and either `team2Id` exists in `/teams/{id}` OR it is an official Swiss Bye match (`isBye == true && team2Id == '__BYE__'`).
4. **Immutable Fields & Server Timestamps**:
   - `createdBy` must equal `request.auth.uid` on create and is immutable on update.
   - `createdAt` must equal `request.time` on create and is immutable on update.
   - `updatedAt` must equal `request.time` on create and update.
   - `tournamentId` is immutable on `groups`, `teams`, `players`, and `matches`.
5. **Bounded Arrays & Strings**:
   - All document IDs are validated with `isValidId()` (`^[a-zA-Z0-9_-]+$`, `<= 128` chars) on single-doc operations.
   - Every string field has an explicit `.size()` bound.
   - `forbiddenPairs` on tournaments is bounded to `<= 100` string entries (`<= 260` chars each).
   - Match `team1Rows`, `team2Rows`, `team1TieBreak`, `team2TieBreak` are strictly fixed-size arrays of length `5`.
6. **PII Isolation & Secret Passcode Hash Isolation**:
   - No email, phone, or home address fields exist in public tournament collections.
   - `/admins/{adminUid}` is only readable by the admin themselves or the bootstrapped admin.
   - `/adminConfig/passcode` stores ONLY a 64-char hex SHA-256 hash (`passcodeHash`) and `enabled` flag. Client reads (`get`/`list`) and writes are strictly limited to the bootstrapped primary admin (`vpaliwal18@gmail.com`); Firestore rules verify incoming `passcodeProof` server-side via `get()` when a verified Google user claims `/admins/{request.auth.uid}`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Write**: Anonymous visitor attempts to create a tournament (`PERMISSION_DENIED`).
2. **Non-Admin Authenticated Write**: Regular signed-in user attempts to update a match score (`PERMISSION_DENIED`).
3. **Email Spoofing Attack**: User with `email: 'vpaliwal18@gmail.com'` but `email_verified: false` attempts to write (`PERMISSION_DENIED`).
4. **Self-Privilege Escalation (Wrong/Missing Passcode)**: Regular user attempts to create `/admins/{theirUid}` without a matching `passcodeProof` or when passcode sign-in is disabled (`PERMISSION_DENIED`).
5. **Shadow / Ghost Field Injection**: Admin sends `{ ...validTournament, isSuperAdmin: true }` (`PERMISSION_DENIED` via `keys().hasOnly`).
6. **ID Poisoning Attack**: Admin attempts to create `/tournaments/bad$id..with..spaces` or a 200-char ID (`PERMISSION_DENIED` via `isValidId`).
7. **Orphaned Team Creation**: Admin creates a team with a non-existent `tournamentId` (`PERMISSION_DENIED` via `exists()`).
8. **Orphaned Player / Fake Bye Creation**: Admin creates a non-Bye match referencing a missing `team2Id` or a player with a non-existent `teamId` (`PERMISSION_DENIED` via `exists()`).
9. **Client Timestamp Forgery**: Admin creates a match with a backdated `createdAt` timestamp instead of `serverTimestamp()` (`PERMISSION_DENIED`).
10. **Immutable Ownership Hijack**: Admin attempts to modify `createdBy` or `createdAt` during an update (`PERMISSION_DENIED`).
11. **Array Overflow / Value Poisoning**: Admin updates `team1Rows` with 100 elements or `forbiddenPairs` with >100 entries or non-string entries (`PERMISSION_DENIED`).
12. **PII / Admin Passcode Hash Scraping**: Non-primary user attempts `get` or `list` on `/adminConfig/passcode` or `/admins/{otherUid}` (`PERMISSION_DENIED`).
