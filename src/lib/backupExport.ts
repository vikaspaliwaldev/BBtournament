import { Group, Match, Player, Team, Tournament } from '../types/tournament';

export interface TournamentBackupSnapshot {
  schemaVersion: 1;
  exportedAt: string;
  exportedBy: string;
  organization: '7PD Sports Committee';
  summary: {
    tournamentName: string;
    edition: string;
    groupsCount: number;
    teamsCount: number;
    playersCount: number;
    matchesCount: number;
    completedMatchesCount: number;
  };
  tournament: Tournament;
  groups: Group[];
  teams: Team[];
  players: Player[];
  matches: Match[];
}

export function exportTournamentBackupJson(params: {
  tournament: Tournament;
  groups: Group[];
  teams: Team[];
  players: Player[];
  matches: Match[];
  exportedBy?: string;
}): string {
  const { tournament, groups, teams, players, matches, exportedBy = 'Admin' } = params;
  const exportedAt = new Date().toISOString();

  const snapshot: TournamentBackupSnapshot = {
    schemaVersion: 1,
    exportedAt,
    exportedBy,
    organization: '7PD Sports Committee',
    summary: {
      tournamentName: tournament.name,
      edition: tournament.edition,
      groupsCount: groups.length,
      teamsCount: teams.length,
      playersCount: players.length,
      matchesCount: matches.length,
      completedMatchesCount: matches.filter((m) => m.status === 'completed').length,
    },
    tournament,
    groups,
    teams,
    players,
    matches,
  };

  const safeSlug = tournament.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const dateStamp = exportedAt.slice(0, 16).replace(/[:T]/g, '-');
  const filename = `${safeSlug || 'tournament'}-backup-${dateStamp}.json`;

  const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}
