/**
 * Security Rules Verification Suite — Dirty Dozen Payloads
 * Documents expected PERMISSION_DENIED outcomes for adversarial payloads
 * against firestore.rules for the Basketball Shooting Challenge app.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOW';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Unauthenticated tournament creation',
    path: '/tournaments/tourney_1',
    operation: 'create',
    auth: null,
    payload: { name: 'Rogue Tourney', visibility: 'public' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Non-admin authenticated match score tampering',
    path: '/matches/match_1',
    operation: 'update',
    auth: { uid: 'spectator_uid', email: 'spectator@example.com', email_verified: true },
    payload: { team1TotalScore: 999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Unverified email spoofing bootstrapped admin',
    path: '/tournaments/tourney_2',
    operation: 'create',
    auth: { uid: 'spoof_uid', email: 'vpaliwal18@gmail.com', email_verified: false },
    payload: { name: 'Spoofed', visibility: 'public' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Self-assigned admin privilege escalation',
    path: '/admins/attacker_uid',
    operation: 'create',
    auth: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true },
    payload: { uid: 'attacker_uid', label: 'Fake Admin', createdBy: 'attacker_uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Shadow / ghost field injection on tournament create',
    path: '/tournaments/tourney_3',
    operation: 'create',
    auth: { uid: 'admin_uid', email: 'vpaliwal18@gmail.com', email_verified: true },
    payload: { name: 'Valid Name', ghostField: true, visibility: 'public' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Document ID poisoning with invalid characters',
    path: '/tournaments/bad$id..hack',
    operation: 'create',
    auth: { uid: 'admin_uid', email: 'vpaliwal18@gmail.com', email_verified: true },
    payload: { name: 'Valid Name', visibility: 'public' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Orphaned team referencing non-existent tournament',
    path: '/teams/team_orphan',
    operation: 'create',
    auth: { uid: 'admin_uid', email: 'vpaliwal18@gmail.com', email_verified: true },
    payload: { tournamentId: 'missing_tournament', name: 'Ghost Team', visibility: 'public' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Orphaned player referencing non-existent team',
    path: '/players/player_orphan',
    operation: 'create',
    auth: { uid: 'admin_uid', email: 'vpaliwal18@gmail.com', email_verified: true },
    payload: { tournamentId: 'tourney_1', teamId: 'missing_team', name: 'Ghost Player', visibility: 'public' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Client timestamp forgery on create',
    path: '/groups/group_1',
    operation: 'create',
    auth: { uid: 'admin_uid', email: 'vpaliwal18@gmail.com', email_verified: true },
    payload: { tournamentId: 'tourney_1', name: 'Group A', createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Immutable createdBy modification during update',
    path: '/teams/team_1',
    operation: 'update',
    auth: { uid: 'admin_uid', email: 'vpaliwal18@gmail.com', email_verified: true },
    payload: { createdBy: 'another_uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Array overflow / value poisoning on match team1Rows',
    path: '/matches/match_1',
    operation: 'update',
    auth: { uid: 'admin_uid', email: 'vpaliwal18@gmail.com', email_verified: true },
    payload: { team1Rows: ['bad', 'data'] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Unauthorized listing of /admins collection',
    path: '/admins',
    operation: 'list',
    auth: { uid: 'spectator_uid', email: 'spectator@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-13',
    name: 'Unauthenticated heartbeat spoofing on /overlayHeartbeats',
    path: '/overlayHeartbeats/hb_tourney_1_court_ring_a',
    operation: 'create',
    auth: null,
    payload: { tournamentId: 'tourney_1', mode: 'court', orientation: 'landscape' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-14',
    name: 'Non-admin spectator reading another device overlay heartbeat',
    path: '/overlayHeartbeats/hb_tourney_1_court_ring_a',
    operation: 'get',
    auth: { uid: 'spectator_uid', email: 'spectator@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
