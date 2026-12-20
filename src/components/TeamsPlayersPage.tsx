import React, { useMemo, useState } from 'react';
import {
  Ban,
  Check,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Pencil,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Group, Match, Player, Team, Tournament } from '../types/tournament';
import {
  createGroup,
  createPlayer,
  createTeam,
  deleteGroup,
  deletePlayer,
  deleteTeam,
  disqualifyTeam,
  reinstateTeam,
  updatePlayer,
  updateTeam,
} from '../lib/apiService';
import { runAsAdmin } from '../lib/adminGuard';
import { getPlayerMatchesPlayedMap, getPlayerScoringHistoryMap } from '../lib/scoring';
import {
  PlayerConsistencyExpandedChart,
  PlayerConsistencySparkline,
} from './PlayerConsistencySparkline';

interface Props {
  tournament: Tournament | null;
  groups: Group[];
  teams: Team[];
  players: Player[];
  matches: Match[];
  isAdmin: boolean;
}

const TEAM_COLORS = ['#3A5A7C', '#C96A3B', '#3B7A5E', '#6D5B9E', '#3A7D7C', '#B4535C', '#3E7499'];

export const TeamsPlayersPage: React.FC<Props> = ({
  tournament,
  groups,
  teams,
  players,
  matches,
  isAdmin,
}) => {
  const [groupName, setGroupName] = useState('');
  const [teamName, setTeamName] = useState('');
  const [teamCode, setTeamCode] = useState('');
  const [teamGroupId, setTeamGroupId] = useState('');
  const [teamCaptain, setTeamCaptain] = useState('');
  const [teamColor, setTeamColor] = useState(TEAM_COLORS[0]);

  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [playerName, setPlayerName] = useState('');
  const [playerJersey, setPlayerJersey] = useState('');
  const [playerIsCaptain, setPlayerIsCaptain] = useState(false);
  const [bulkPlayersText, setBulkPlayersText] = useState('');
  const [showBulkAdd, setShowBulkAdd] = useState(false);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string>('');
  const [expandedPlayerId, setExpandedPlayerId] = useState<string>('');

  // Inline team edit state
  const [editingTeamId, setEditingTeamId] = useState<string>('');
  const [editTeamLocation, setEditTeamLocation] = useState<'list' | 'header' | null>(null);
  const [editTeamName, setEditTeamName] = useState('');
  const [editTeamCode, setEditTeamCode] = useState('');
  const [editTeamCaptain, setEditTeamCaptain] = useState('');
  const [editTeamColor, setEditTeamColor] = useState(TEAM_COLORS[0]);

  // Inline player edit state
  const [editingPlayerId, setEditingPlayerId] = useState<string>('');
  const [editPlayerName, setEditPlayerName] = useState('');
  const [editPlayerJersey, setEditPlayerJersey] = useState('');
  const [editPlayerIsCaptain, setEditPlayerIsCaptain] = useState(false);

  // Inline team disqualification state
  const [dqTeamId, setDqTeamId] = useState<string>('');
  const [dqReason, setDqReason] = useState('');

  const showSuccess = (text: string) => setFeedback({ text, tone: 'success' });
  const showError = (text: string) => setFeedback({ text, tone: 'error' });

  const activeTeamId = selectedTeamId && teams.some((t) => t.id === selectedTeamId)
    ? selectedTeamId
    : teams[0]?.id || '';

  const activeTeam = teams.find((t) => t.id === activeTeamId) || null;
  const matchesPlayedMap = useMemo(() => getPlayerMatchesPlayedMap(matches), [matches]);
  const scoringHistoryMap = useMemo(
    () => getPlayerScoringHistoryMap(matches, teams, 8, tournament),
    [matches, teams, tournament]
  );

  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const playersByTeam = useMemo(() => {
    const map = new Map<string, Player[]>();
    for (const p of players) {
      const list = map.get(p.teamId) || [];
      list.push(p);
      map.set(p.teamId, list);
    }
    return map;
  }, [players]);

  if (!tournament) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
        Create or select a tournament first to manage groups, teams, and players.
      </div>
    );
  }

  const handleAddGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    await runAsAdmin(
      isAdmin,
      'creating a group',
      async () => {
        setBusy(true);
        setFeedback(null);
        try {
          await createGroup(tournament.id, groupName.trim(), groups.length + 1);
          setGroupName('');
          showSuccess('Group created.');
        } catch (err) {
          showError(err instanceof Error ? err.message : 'Failed to create group.');
        } finally {
          setBusy(false);
        }
      },
      { onDenied: (err) => showError(err.message) }
    );
  };

  const handleAddTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (teamName.trim().length < 2) return;
    await runAsAdmin(
      isAdmin,
      'creating a team',
      async () => {
        setBusy(true);
        setFeedback(null);
        try {
          const code =
            teamCode.trim() ||
            teamName
              .trim()
              .replace(/[^a-zA-Z0-9]/g, '')
              .slice(0, 3)
              .toUpperCase();
          const newId = await createTeam({
            tournamentId: tournament.id,
            groupId: teamGroupId,
            name: teamName.trim(),
            shortCode: code.length >= 2 ? code : 'TM',
            captainName: teamCaptain.trim(),
            accentColor: teamColor,
          });
          setTeamName('');
          setTeamCode('');
          setTeamCaptain('');
          setSelectedTeamId(newId);
          showSuccess('Team added to tournament.');
        } catch (err) {
          showError(err instanceof Error ? err.message : 'Failed to create team.');
        } finally {
          setBusy(false);
        }
      },
      { onDenied: (err) => showError(err.message) }
    );
  };

  const startEditTeam = (team: Team, location: 'list' | 'header') => {
    setConfirmDeleteId('');
    setEditingTeamId(team.id);
    setEditTeamLocation(location);
    setEditTeamName(team.name);
    setEditTeamCode(team.shortCode || '');
    setEditTeamCaptain(team.captainName || '');
    setEditTeamColor(team.accentColor || TEAM_COLORS[0]);
  };

  const cancelEditTeam = () => {
    setEditingTeamId('');
    setEditTeamLocation(null);
  };

  const handleSaveTeamEdit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editingTeamId) return;
    const trimmedName = editTeamName.trim();
    if (trimmedName.length < 2) {
      showError('Team name must be at least 2 characters.');
      return;
    }
    const rawCode = editTeamCode.trim().toUpperCase();
    const derivedCode =
      rawCode.length >= 2
        ? rawCode.slice(0, 6)
        : trimmedName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase();
    const finalCode = derivedCode.length >= 2 ? derivedCode : 'TM';

    await runAsAdmin(
      isAdmin,
      'updating team details',
      async () => {
        setBusy(true);
        setFeedback(null);
        try {
          await updateTeam(editingTeamId, {
            name: trimmedName,
            shortCode: finalCode,
            captainName: editTeamCaptain.trim(),
            accentColor: editTeamColor,
          });
          setEditingTeamId('');
          setEditTeamLocation(null);
          showSuccess(`Updated team "${trimmedName}".`);
        } catch (err) {
          showError(err instanceof Error ? err.message : 'Failed to update team.');
        } finally {
          setBusy(false);
        }
      },
      { onDenied: (err) => showError(err.message) }
    );
  };

  const handleAssignTeamGroup = async (teamId: string, groupId: string) => {
    await runAsAdmin(
      isAdmin,
      'updating team group',
      async () => {
        setFeedback(null);
        try {
          await updateTeam(teamId, { groupId });
        } catch (err) {
          showError(err instanceof Error ? err.message : 'Failed to update team group.');
        }
      },
      { onDenied: (err) => showError(err.message) }
    );
  };

  const startDisqualifyTeam = (team: Team) => {
    cancelEditTeam();
    setConfirmDeleteId('');
    setDqTeamId(team.id);
    setDqReason(team.disqualificationReason || 'Rule violation / misconduct');
  };

  const cancelDisqualifyTeam = () => {
    setDqTeamId('');
    setDqReason('');
  };

  const handleConfirmDisqualifyTeam = async (e: React.FormEvent, team: Team) => {
    e.preventDefault();
    const cleanReason = dqReason.trim() || 'Disqualified for rule violation / misconduct';
    await runAsAdmin(
      isAdmin,
      'disqualifying a team',
      async () => {
        setBusy(true);
        setFeedback(null);
        try {
          await disqualifyTeam(team.id, cleanReason);
          setDqTeamId('');
          setDqReason('');
          showSuccess(
            `Disqualified "${team.name}". They will be automatically excluded from upcoming round fixtures.`
          );
        } catch (err) {
          showError(err instanceof Error ? err.message : 'Failed to disqualify team.');
        } finally {
          setBusy(false);
        }
      },
      { onDenied: (err) => showError(err.message) }
    );
  };

  const handleReinstateTeam = async (team: Team) => {
    await runAsAdmin(
      isAdmin,
      'reinstating a team',
      async () => {
        setBusy(true);
        setFeedback(null);
        try {
          await reinstateTeam(team.id);
          showSuccess(`Reinstated "${team.name}". They are eligible for upcoming round pairings again.`);
        } catch (err) {
          showError(err instanceof Error ? err.message : 'Failed to reinstate team.');
        } finally {
          setBusy(false);
        }
      },
      { onDenied: (err) => showError(err.message) }
    );
  };

  const handleAddPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || playerName.trim().length < 2) return;
    await runAsAdmin(
      isAdmin,
      'adding a player',
      async () => {
        setBusy(true);
        setFeedback(null);
        try {
          await createPlayer({
            tournamentId: tournament.id,
            teamId: activeTeam.id,
            name: playerName.trim(),
            jerseyNumber: playerJersey.trim(),
            isCaptain: playerIsCaptain,
          });
          setPlayerName('');
          setPlayerJersey('');
          setPlayerIsCaptain(false);
          showSuccess('Player registered.');
        } catch (err) {
          showError(err instanceof Error ? err.message : 'Failed to register player.');
        } finally {
          setBusy(false);
        }
      },
      { onDenied: (err) => showError(err.message) }
    );
  };

  const startEditPlayer = (player: Player) => {
    setConfirmDeleteId('');
    setEditingPlayerId(player.id);
    setEditPlayerName(player.name);
    setEditPlayerJersey(player.jerseyNumber || '');
    setEditPlayerIsCaptain(Boolean(player.isCaptain));
  };

  const cancelEditPlayer = () => {
    setEditingPlayerId('');
  };

  const handleSavePlayerEdit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editingPlayerId) return;
    const trimmedName = editPlayerName.trim();
    if (trimmedName.length < 2) {
      showError('Player name must be at least 2 characters.');
      return;
    }

    await runAsAdmin(
      isAdmin,
      'updating player details',
      async () => {
        setBusy(true);
        setFeedback(null);
        try {
          await updatePlayer(editingPlayerId, {
            name: trimmedName,
            jerseyNumber: editPlayerJersey.trim(),
            isCaptain: editPlayerIsCaptain,
          });
          setEditingPlayerId('');
          showSuccess(`Updated player "${trimmedName}".`);
        } catch (err) {
          showError(err instanceof Error ? err.message : 'Failed to update player.');
        } finally {
          setBusy(false);
        }
      },
      { onDenied: (err) => showError(err.message) }
    );
  };

  const handleBulkAddPlayers = async () => {
    if (!activeTeam || !bulkPlayersText.trim()) return;
    const lines = bulkPlayersText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 2);
    if (lines.length === 0) return;

    await runAsAdmin(
      isAdmin,
      'bulk-adding players',
      async () => {
        setBusy(true);
        setFeedback(null);
        try {
          for (const line of lines) {
            const [namePart, jerseyPart] = line.split(',').map((s) => s.trim());
            if (namePart && namePart.length >= 2) {
              await createPlayer({
                tournamentId: tournament.id,
                teamId: activeTeam.id,
                name: namePart,
                jerseyNumber: jerseyPart || '',
                isCaptain: false,
              });
            }
          }
          setBulkPlayersText('');
          setShowBulkAdd(false);
          showSuccess(`Added ${lines.length} players to ${activeTeam.name}.`);
        } catch (err) {
          showError(err instanceof Error ? err.message : 'Failed to import players.');
        } finally {
          setBusy(false);
        }
      },
      { onDenied: (err) => showError(err.message) }
    );
  };

  const activeRoster = activeTeam ? playersByTeam.get(activeTeam.id) || [] : [];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E2D9] pb-5">
        <div>
          <div className="text-xs text-[#64707E] mb-1">
            {tournament.name} · Rosters & Round-Robin Groups
          </div>
          <h1 className="text-3xl font-bold text-[#22364D] tracking-tight">
            Groups, Teams & Players
          </h1>
        </div>
        <div className="text-xs text-[#64707E] tabular-nums">
          {groups.length} Groups · {teams.length} Teams
          {teams.some((t) => t.isDisqualified)
            ? ` (${teams.filter((t) => t.isDisqualified).length} DQ)`
            : ''}{' '}
          · {players.length} Players
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-lg text-xs font-medium border ${
            feedback.tone === 'error'
              ? 'bg-[#FAEDEE] border-[#EACCD0] text-[#8E3C45]'
              : 'bg-[#EAF3EE] border-[#CCE0D4] text-[#2E624A]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Groups Management Strip */}
      <section className="bg-white border border-[#E5E2D9] rounded-xl p-4 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 mb-5">
          <div>
            <h2 className="text-xl font-bold text-[#22364D]">Round-Robin Groups</h2>
            <p className="text-xs text-[#64707E] mt-0.5">
              Divide teams into groups for round-robin league play. Teams can be reassigned at any time.
            </p>
          </div>
          {isAdmin && (
            <form onSubmit={handleAddGroup} className="flex items-center gap-2 w-full md:w-auto">
              <input
                type="text"
                maxLength={60}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="New group (e.g., Group C)"
                className="flex-1 min-w-0 md:w-52 px-3 py-2 text-sm border border-[#DFDDD4] rounded-lg focus:outline-none focus:border-[#2D4561]"
              />
              <button
                type="submit"
                disabled={busy || !groupName.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 bg-[#2D4561] hover:bg-[#22364D] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer min-h-[40px]"
              >
                <FolderPlus className="w-4 h-4" />
                Add Group
              </button>
            </form>
          )}
        </div>

        {groups.length === 0 ? (
          <div className="text-sm text-[#64707E] py-4 border-t border-[#ECEAE2]">
            No groups created yet. All teams play in a single overall round-robin pool unless groups are added.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {groups.map((grp) => {
              const grpTeams = teams.filter((t) => t.groupId === grp.id);
              return (
                <div
                  key={grp.id}
                  className="border border-[#E5E2D9] rounded-lg p-4 bg-[#FAF9F5] flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="text-lg font-bold text-slate-900">{grp.name}</h3>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-slate-500 tabular-nums">
                        {grpTeams.length} team{grpTeams.length === 1 ? '' : 's'}
                      </span>
                      {isAdmin && (
                        confirmDeleteId === grp.id ? (
                          <button
                            type="button"
                            onClick={() =>
                              runAsAdmin(
                                isAdmin,
                                'deleting a group',
                                async () => {
                                  await deleteGroup(grp.id);
                                  setConfirmDeleteId('');
                                  showSuccess(`Deleted group "${grp.name}".`);
                                },
                                { onDenied: (err) => showError(err.message) }
                              )
                            }
                            className="px-2 py-0.5 text-[11px] font-semibold bg-red-600 text-white rounded cursor-pointer"
                          >
                            Confirm?
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(grp.id)}
                            aria-label={`Delete ${grp.name}`}
                            className="p-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                  {grpTeams.length === 0 ? (
                    <p className="text-xs text-slate-400">No teams assigned yet.</p>
                  ) : (
                    <ul className="space-y-1 text-xs text-slate-700">
                      {grpTeams.map((t) => (
                        <li key={t.id} className="flex items-center justify-between gap-2">
                          <span className={`font-medium truncate ${t.isDisqualified ? 'line-through text-[#8E3C45]' : ''}`}>
                            {t.name}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {t.isDisqualified && (
                              <span className="px-1.5 py-0.5 rounded bg-[#FAEDEE] border border-[#EACCD0] text-[10px] font-mono font-bold text-[#8E3C45]">
                                DQ
                              </span>
                            )}
                            <span className="font-mono text-slate-400">
                              {(playersByTeam.get(t.id) || []).length} players
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Main 2-Column Split: Teams List & Add Team (Left) | Selected Team Roster & Rotation (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left 5 cols: Teams */}
        <div className="lg:col-span-5 space-y-6">
          {isAdmin && (
            <form
              onSubmit={handleAddTeam}
              className="bg-white border border-[#E5E2D9] rounded-xl p-4 sm:p-5 space-y-3"
            >
              <h2 className="text-lg font-bold text-[#22364D] flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#C96A3B]" />
                Add Team to Tournament
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="Team Name"
                  className="sm:col-span-2 px-3 py-2.5 text-sm border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
                />
                <input
                  type="text"
                  maxLength={6}
                  value={teamCode}
                  onChange={(e) => setTeamCode(e.target.value.toUpperCase())}
                  placeholder="Code (ALP)"
                  className="px-3 py-2.5 text-sm font-mono uppercase border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  value={teamGroupId}
                  onChange={(e) => setTeamGroupId(e.target.value)}
                  className="px-3 py-2.5 text-sm border border-[#DCD8CD] rounded-lg bg-white focus:outline-none focus:border-[#7B9BC2]"
                >
                  <option value="">No Group (Unassigned)</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  maxLength={80}
                  value={teamCaptain}
                  onChange={(e) => setTeamCaptain(e.target.value)}
                  placeholder="Captain Name (optional)"
                  className="px-3 py-2.5 text-sm border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  {TEAM_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setTeamColor(c)}
                      aria-label={`Select color ${c}`}
                      className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                        teamColor === c ? 'ring-2 ring-offset-2 ring-slate-900 scale-110' : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={busy || teamName.trim().length < 2}
                  className="w-full sm:w-auto px-4 py-2.5 bg-[#C96A3B] hover:bg-[#B2592E] text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 cursor-pointer min-h-[40px]"
                >
                  Add Team
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-[#E5E2D9] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#D5E2F0] bg-[#EDF3F9] flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#22364D]">Registered Teams</h2>
              <span className="text-xs font-mono text-[#4B5868] tabular-nums">{teams.length}</span>
            </div>

            {teams.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No teams added yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {teams.map((t) => {
                  const count = (playersByTeam.get(t.id) || []).length;
                  const grp = groupById.get(t.groupId);
                  const selected = t.id === activeTeamId;
                  const isEditingInList = isAdmin && editingTeamId === t.id && editTeamLocation === 'list';

                  if (isEditingInList) {
                    return (
                      <form
                        key={t.id}
                        onSubmit={handleSaveTeamEdit}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            cancelEditTeam();
                          }
                        }}
                        className="px-3.5 sm:px-5 py-3.5 bg-[#FAF9F5] space-y-2.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            required
                            minLength={2}
                            maxLength={80}
                            autoFocus
                            value={editTeamName}
                            onChange={(e) => setEditTeamName(e.target.value)}
                            placeholder="Team Name"
                            aria-label="Edit team name"
                            className="sm:col-span-2 px-2.5 py-1.5 text-sm bg-white border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
                          />
                          <input
                            type="text"
                            maxLength={6}
                            value={editTeamCode}
                            onChange={(e) => setEditTeamCode(e.target.value.toUpperCase())}
                            placeholder="Code"
                            aria-label="Edit team short code"
                            className="px-2.5 py-1.5 text-sm font-mono uppercase bg-white border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
                          />
                        </div>
                        <input
                          type="text"
                          maxLength={80}
                          value={editTeamCaptain}
                          onChange={(e) => setEditTeamCaptain(e.target.value)}
                          placeholder="Captain Name (optional)"
                          aria-label="Edit team captain name"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <div className="flex items-center gap-1.5">
                            {TEAM_COLORS.map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => setEditTeamColor(c)}
                                aria-label={`Select color ${c}`}
                                className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                                  editTeamColor === c ? 'ring-2 ring-offset-1 ring-[#22364D] scale-110' : ''
                                }`}
                                style={{ backgroundColor: c }}
                              />
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5 ml-auto">
                            <button
                              type="button"
                              onClick={cancelEditTeam}
                              disabled={busy}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#4B5868] bg-white border border-[#E5E2D9] hover:bg-[#F2F0EA] rounded-lg cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={busy || editTeamName.trim().length < 2}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#2D4561] hover:bg-[#22364D] rounded-lg disabled:opacity-50 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Save
                            </button>
                          </div>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={t.id}
                      onClick={() => setSelectedTeamId(t.id)}
                      className={`px-3.5 sm:px-5 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 cursor-pointer transition-colors ${
                        t.isDisqualified
                          ? selected
                            ? 'bg-[#FAEDEE]'
                            : 'bg-[#FAEDEE]/50 hover:bg-[#FAEDEE]/80'
                          : selected
                          ? 'bg-[#EDF3F9]/80'
                          : 'hover:bg-[#FAF9F5]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center text-white font-mono text-xs font-bold shrink-0 ${
                            t.isDisqualified ? 'opacity-55 grayscale' : ''
                          }`}
                          style={{ backgroundColor: t.accentColor || '#3A5A7C' }}
                        >
                          {t.shortCode}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`text-sm font-semibold truncate ${
                                t.isDisqualified ? 'text-[#8E3C45] line-through' : 'text-slate-900'
                              }`}
                            >
                              {t.name}
                            </span>
                            {t.isDisqualified && (
                              <span className="px-1.5 py-0.5 rounded bg-[#FAEDEE] border border-[#EACCD0] text-[10px] font-mono font-bold text-[#8E3C45] shrink-0">
                                DQ
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {grp ? grp.name : 'Unassigned'} · {count} player{count === 1 ? '' : 's'}
                            {count < 5 ? ' (Needs 5+)' : ''}
                          </div>
                          {t.isDisqualified && t.disqualificationReason && (
                            <div className="text-[11px] text-[#8E3C45] truncate mt-0.5">
                              {t.disqualificationReason}
                            </div>
                          )}
                        </div>
                      </div>

                      {isAdmin && (
                        <div
                          className="flex items-center gap-1.5 shrink-0 ml-auto"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <select
                            aria-label={`Assign group for ${t.name}`}
                            value={t.groupId}
                            onChange={(e) => handleAssignTeamGroup(t.id, e.target.value)}
                            className="text-xs border border-slate-200 rounded-md px-2 py-1 bg-white text-slate-700"
                          >
                            <option value="">No Group</option>
                            {groups.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => startEditTeam(t, 'list')}
                            aria-label={`Edit ${t.name}`}
                            title="Edit team"
                            className="p-1.5 text-[#7B8694] hover:text-[#2D4561] transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {confirmDeleteId === t.id ? (
                            <button
                              type="button"
                              onClick={() =>
                                runAsAdmin(
                                  isAdmin,
                                  'deleting a team',
                                  async () => {
                                    await deleteTeam(t.id);
                                    setConfirmDeleteId('');
                                    if (editingTeamId === t.id) cancelEditTeam();
                                    showSuccess(`Deleted team "${t.name}".`);
                                  },
                                  { onDenied: (err) => showError(err.message) }
                                )
                              }
                              className="px-2 py-1 text-[11px] font-semibold bg-[#A6444E] hover:bg-[#8E3C45] text-white rounded cursor-pointer"
                            >
                              Confirm?
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(t.id)}
                              aria-label={`Delete ${t.name}`}
                              className="p-1.5 text-[#7B8694] hover:text-[#A6444E] transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right 7 cols: Selected Team Roster */}
        <div className="lg:col-span-7">
          {!activeTeam ? (
            <div className="bg-white border border-[#E5E2D9] rounded-xl p-10 text-center text-sm text-[#64707E]">
              Select a team on the left to inspect or manage its squad roster.
            </div>
          ) : (
            <div className="bg-white border border-[#E5E2D9] rounded-xl overflow-hidden">
              <div className="px-6 py-5 border-b border-[#E5E2D9] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-11 h-11 rounded-lg flex items-center justify-center text-white font-mono text-sm font-bold shrink-0 ${
                      activeTeam.isDisqualified ? 'opacity-55 grayscale' : ''
                    }`}
                    style={{ backgroundColor: activeTeam.accentColor || '#3A5A7C' }}
                  >
                    {activeTeam.shortCode}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2
                        className={`text-2xl font-bold leading-tight ${
                          activeTeam.isDisqualified ? 'text-[#8E3C45]' : 'text-[#22364D]'
                        }`}
                      >
                        {activeTeam.name} Roster
                      </h2>
                      {activeTeam.isDisqualified && (
                        <span className="px-2 py-0.5 rounded bg-[#FAEDEE] border border-[#EACCD0] text-[11px] font-mono font-bold text-[#8E3C45] uppercase">
                          Disqualified
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#64707E] mt-0.5">
                      {groupById.get(activeTeam.groupId)?.name || 'No Group'} · {activeRoster.length} Registered · 5 play per match (Rule 4 requires rotating extras)
                    </div>
                  </div>
                </div>
                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    {activeTeam.isDisqualified ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReinstateTeam(activeTeam)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EAF3EE] hover:bg-[#DCECE3] border border-[#CCE0D4] text-xs font-semibold text-[#2E624A] whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reinstate Team
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          dqTeamId === activeTeam.id
                            ? cancelDisqualifyTeam()
                            : startDisqualifyTeam(activeTeam)
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#8E3C45] hover:text-[#6E2A32] whitespace-nowrap cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        {dqTeamId === activeTeam.id ? 'Cancel DQ' : 'Disqualify'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        cancelDisqualifyTeam();
                        if (editingTeamId === activeTeam.id && editTeamLocation === 'header') {
                          cancelEditTeam();
                        } else {
                          startEditTeam(activeTeam, 'header');
                        }
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#586573] hover:text-[#2D4561] whitespace-nowrap cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      {editingTeamId === activeTeam.id && editTeamLocation === 'header'
                        ? 'Close Edit'
                        : 'Edit Team'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowBulkAdd((v) => !v)}
                      className="text-xs font-semibold text-[#2D4561] hover:text-[#C96A3B] whitespace-nowrap cursor-pointer"
                    >
                      {showBulkAdd ? 'Close Bulk Add' : '+ Bulk Paste Players'}
                    </button>
                  </div>
                )}
              </div>

              {/* Disqualified Status Banner */}
              {activeTeam.isDisqualified && (
                <div className="px-4 sm:px-6 py-3.5 bg-[#FAEDEE] border-b border-[#EACCD0] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 text-xs text-[#8E3C45]">
                    <Ban className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">
                        Team Disqualified from Tournament
                      </div>
                      <div className="mt-0.5">
                        {activeTeam.disqualificationReason || 'Disqualified by tournament administrator.'}{' '}
                        Automatically excluded from all upcoming Swiss rounds, Round-Robin draws, and Knockout seedings.
                      </div>
                    </div>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReinstateTeam(activeTeam)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#EAF3EE] border border-[#CCE0D4] text-xs font-semibold text-[#2E624A] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reinstate
                    </button>
                  )}
                </div>
              )}

              {/* Admin Inline Disqualify Team Panel */}
              {isAdmin && dqTeamId === activeTeam.id && !activeTeam.isDisqualified && (
                <form
                  onSubmit={(e) => void handleConfirmDisqualifyTeam(e, activeTeam)}
                  className="px-4 sm:px-6 py-4 bg-[#FAEDEE]/80 border-b border-[#EACCD0] space-y-3"
                >
                  <div className="flex items-start gap-2 text-xs text-[#8E3C45]">
                    <Ban className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">Disqualify {activeTeam.name}</div>
                      <div className="text-[11px] text-[#8E3C45]/90 mt-0.5">
                        Once disqualified, this team will be marked DQ in standings and automatically excluded from all upcoming round fixtures. You can reinstate them later if needed.
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'Rule violation',
                      'Misconduct / Unsportsmanlike behavior',
                      'Team unavailable / Repeated no-show',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setDqReason(preset)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                          dqReason === preset
                            ? 'bg-[#8E3C45] text-white border-[#8E3C45]'
                            : 'bg-white text-[#8E3C45] border-[#EACCD0] hover:bg-[#FAEDEE]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="text"
                      maxLength={160}
                      value={dqReason}
                      onChange={(e) => setDqReason(e.target.value)}
                      placeholder="Enter reason for disqualification (e.g., rule violation, misconduct)..."
                      aria-label="Disqualification reason"
                      className="flex-1 px-3 py-2 text-xs bg-white border border-[#EACCD0] rounded-lg text-[#26303D] focus:outline-none focus:border-[#A6444E]"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={cancelDisqualifyTeam}
                        disabled={busy}
                        className="px-3 py-2 text-xs font-medium text-[#4B5868] bg-white border border-[#E5E2D9] hover:bg-[#F2F0EA] rounded-lg cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#A6444E] hover:bg-[#8E3C45] rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        {busy ? 'Disqualifying...' : 'Confirm Disqualify'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {isAdmin && editingTeamId === activeTeam.id && editTeamLocation === 'header' && (
                <form
                  onSubmit={handleSaveTeamEdit}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      cancelEditTeam();
                    }
                  }}
                  className="px-4 sm:px-6 py-4 bg-[#FAF9F5] border-b border-[#E5E2D9] space-y-3"
                >
                  <div className="text-xs font-semibold text-[#3C4B5C]">Edit Team Details</div>
                  <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      autoFocus
                      value={editTeamName}
                      onChange={(e) => setEditTeamName(e.target.value)}
                      placeholder="Team Name"
                      aria-label="Edit selected team name"
                      className="sm:col-span-3 px-3 py-2 text-sm bg-white border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
                    />
                    <input
                      type="text"
                      maxLength={6}
                      value={editTeamCode}
                      onChange={(e) => setEditTeamCode(e.target.value.toUpperCase())}
                      placeholder="Code"
                      aria-label="Edit selected team short code"
                      className="sm:col-span-1 px-3 py-2 text-sm font-mono uppercase bg-white border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
                    />
                    <input
                      type="text"
                      maxLength={80}
                      value={editTeamCaptain}
                      onChange={(e) => setEditTeamCaptain(e.target.value)}
                      placeholder="Captain (optional)"
                      aria-label="Edit selected team captain"
                      className="sm:col-span-2 px-3 py-2 text-sm bg-white border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      {TEAM_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setEditTeamColor(c)}
                          aria-label={`Select color ${c}`}
                          className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                            editTeamColor === c ? 'ring-2 ring-offset-2 ring-[#22364D] scale-110' : ''
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-2 ml-auto">
                      <button
                        type="button"
                        onClick={cancelEditTeam}
                        disabled={busy}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#4B5868] bg-white border border-[#E5E2D9] hover:bg-[#F2F0EA] rounded-lg cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={busy || editTeamName.trim().length < 2}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#2D4561] hover:bg-[#22364D] rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Save Team
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {isAdmin && (
                <div className="p-4 sm:p-5 bg-[#FAF9F5] border-b border-[#E5E2D9] space-y-4">
                  <form onSubmit={handleAddPlayer} className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="Player full name"
                      className="flex-1 min-w-0 sm:min-w-[180px] px-3 py-2.5 text-sm bg-white border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
                    />
                    <div className="flex items-center gap-2.5">
                      <input
                        type="text"
                        maxLength={6}
                        value={playerJersey}
                        onChange={(e) => setPlayerJersey(e.target.value)}
                        placeholder="# Jersey"
                        className="w-24 px-3 py-2.5 text-sm font-mono bg-white border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
                      />
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3C4B5C] px-1 whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={playerIsCaptain}
                          onChange={(e) => setPlayerIsCaptain(e.target.checked)}
                          className="rounded border-[#DCD8CD]"
                        />
                        Captain
                      </label>
                      <button
                        type="submit"
                        disabled={busy || playerName.trim().length < 2}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#2D4561] hover:bg-[#22364D] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer min-h-[42px]"
                      >
                        <UserPlus className="w-4 h-4" />
                        Add Player
                      </button>
                    </div>
                  </form>

                  {showBulkAdd && (
                    <div className="space-y-2 pt-2 border-t border-[#E5E2D9]">
                      <label className="block text-xs font-semibold text-[#26303D]">
                        Paste one player per line (optional comma for jersey number, e.g. <span className="font-mono">Rohan Kulkarni, 11</span>)
                      </label>
                      <textarea
                        rows={4}
                        value={bulkPlayersText}
                        onChange={(e) => setBulkPlayersText(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#DFDDD4] rounded-lg"
                        placeholder={'Aarav Mehta, 7\nRohan Kulkarni, 11\nSiddharth Rao, 23'}
                      />
                      <button
                        type="button"
                        onClick={handleBulkAddPlayers}
                        disabled={busy || !bulkPlayersText.trim()}
                        className="px-4 py-2 bg-[#C96A3B] hover:bg-[#B2592E] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Import Pasted Roster
                      </button>
                    </div>
                  )}
                </div>
              )}

              {activeRoster.length === 0 ? (
                <div className="p-10 text-center">
                  <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm text-slate-500">
                    No players registered in {activeTeam.name} yet. Add at least 5 players for a full playing rotation.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#E5E2D9] text-xs text-[#64707E] bg-white">
                        <th className="text-left font-semibold py-2.5 pl-4 pr-2 w-14">Jersey</th>
                        <th className="text-left font-semibold py-2.5 px-3">Player</th>
                        <th className="text-left font-semibold py-2.5 px-3">
                          Player Consistency
                          <span className="hidden sm:inline font-normal text-[#7B8694]"> (Pts)</span>
                        </th>
                        <th className="text-right font-semibold py-2.5 px-3 whitespace-nowrap">
                          Played
                        </th>
                        {isAdmin && <th className="text-right font-semibold py-2.5 pl-2 pr-4">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEAE2]">
                      {activeRoster.map((p) => {
                        const played = matchesPlayedMap.get(p.id) || 0;
                        const history = scoringHistoryMap.get(p.id) || [];
                        const isExpanded = expandedPlayerId === p.id;
                        const isEditing = isAdmin && editingPlayerId === p.id;
                        const colSpan = isAdmin ? 5 : 4;

                        if (isEditing) {
                          return (
                            <tr
                              key={p.id}
                              onClick={(e) => e.stopPropagation()}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  e.preventDefault();
                                  cancelEditPlayer();
                                } else if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleSavePlayerEdit();
                                }
                              }}
                              className="bg-[#FAF9F5]"
                            >
                              <td className="py-2.5 pl-4 pr-2 align-top">
                                <input
                                  type="text"
                                  maxLength={6}
                                  value={editPlayerJersey}
                                  onChange={(e) => setEditPlayerJersey(e.target.value)}
                                  placeholder="#"
                                  aria-label={`Edit jersey number for ${p.name}`}
                                  className="w-16 px-2 py-1.5 text-xs font-mono bg-white border border-[#DCD8CD] rounded-md focus:outline-none focus:border-[#7B9BC2]"
                                />
                              </td>
                              <td className="py-2.5 px-3 min-w-[170px] align-top">
                                <div className="space-y-1.5">
                                  <input
                                    type="text"
                                    required
                                    minLength={2}
                                    maxLength={80}
                                    autoFocus
                                    value={editPlayerName}
                                    onChange={(e) => setEditPlayerName(e.target.value)}
                                    placeholder="Player full name"
                                    aria-label={`Edit name for ${p.name}`}
                                    className="w-full px-2.5 py-1.5 text-sm font-medium bg-white border border-[#DCD8CD] rounded-md focus:outline-none focus:border-[#7B9BC2]"
                                  />
                                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#4B5868] cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={editPlayerIsCaptain}
                                      onChange={(e) => setEditPlayerIsCaptain(e.target.checked)}
                                      className="rounded border-[#DCD8CD]"
                                    />
                                    Team Captain
                                  </label>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 opacity-50 align-middle">
                                <PlayerConsistencySparkline
                                  history={history}
                                  accentColor={activeTeam.accentColor || '#3A5A7C'}
                                />
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-[#64707E] whitespace-nowrap align-middle">
                                {played}
                              </td>
                              <td className="py-2.5 pl-2 pr-4 text-right align-middle whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleSavePlayerEdit()}
                                    disabled={busy || editPlayerName.trim().length < 2}
                                    aria-label="Save player changes"
                                    title="Save"
                                    className="p-1.5 text-white bg-[#2D4561] hover:bg-[#22364D] rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={cancelEditPlayer}
                                    disabled={busy}
                                    aria-label="Cancel player edit"
                                    title="Cancel"
                                    className="p-1.5 text-[#586573] bg-white border border-[#E5E2D9] hover:bg-[#F2F0EA] rounded-md transition-colors cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <React.Fragment key={p.id}>
                            <tr
                              onClick={() =>
                                setExpandedPlayerId((curr) => (curr === p.id ? '' : p.id))
                              }
                              className={`cursor-pointer transition-colors ${
                                isExpanded ? 'bg-[#EDF3F9]/55' : 'hover:bg-[#FAF9F5]'
                              }`}
                            >
                              <td className="py-3 pl-4 pr-2 font-mono text-xs font-semibold text-[#64707E] tabular-nums whitespace-nowrap">
                                <span className="inline-flex items-center gap-1">
                                  {isExpanded ? (
                                    <ChevronDown className="w-3.5 h-3.5 text-[#7B8694]" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5 text-[#7B8694]" />
                                  )}
                                  {p.jerseyNumber ? `#${p.jerseyNumber}` : '—'}
                                </span>
                              </td>
                              <td className="py-3 px-3 min-w-[130px]">
                                <div className="font-semibold text-[#26303D] leading-snug">
                                  {p.name}
                                </div>
                                <div className="text-[11px] text-[#64707E] mt-0.5">
                                  {p.isCaptain ? (
                                    <span className="inline-flex items-center gap-1 font-semibold text-[#2D4561]">
                                      <Shield className="w-3 h-3 text-[#C96A3B]" />
                                      Captain
                                    </span>
                                  ) : (
                                    'Player'
                                  )}
                                </div>
                              </td>
                              <td
                                className="py-2.5 px-3"
                                onClick={(e) => {
                                  // Allow hovering tooltips smoothly while keeping row click accessible
                                  e.stopPropagation();
                                  setExpandedPlayerId((curr) => (curr === p.id ? '' : p.id));
                                }}
                              >
                                <PlayerConsistencySparkline
                                  history={history}
                                  accentColor={activeTeam.accentColor || '#3A5A7C'}
                                />
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-[#3C4B5C] whitespace-nowrap">
                                {played}
                                {played === 0 && activeRoster.length > 5 ? (
                                  <span className="block text-[10px] text-[#7F5E1E] font-sans font-medium">
                                    Due Rotation
                                  </span>
                                ) : null}
                              </td>
                              {isAdmin && (
                                <td
                                  className="py-3 pl-2 pr-4 text-right whitespace-nowrap"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => startEditPlayer(p)}
                                      aria-label={`Edit ${p.name}`}
                                      title="Edit player"
                                      className="p-1.5 text-[#7B8694] hover:text-[#2D4561] transition-colors cursor-pointer"
                                    >
                                      <Pencil className="w-4 h-4" />
                                    </button>
                                    {confirmDeleteId === p.id ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          runAsAdmin(
                                            isAdmin,
                                            'removing a player',
                                            async () => {
                                              await deletePlayer(p.id);
                                              setConfirmDeleteId('');
                                              showSuccess(`Removed player "${p.name}".`);
                                            },
                                            { onDenied: (err) => showError(err.message) }
                                          )
                                        }
                                        className="px-2 py-1 text-[11px] font-semibold bg-[#A6444E] hover:bg-[#8E3C45] text-white rounded cursor-pointer"
                                      >
                                        Confirm?
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(p.id)}
                                        aria-label={`Remove ${p.name}`}
                                        className="p-1.5 text-[#7B8694] hover:text-[#A6444E] transition-colors cursor-pointer"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              )}
                            </tr>
                            {isExpanded && (
                              <tr>
                                <td colSpan={colSpan} className="p-0">
                                  <PlayerConsistencyExpandedChart
                                    playerName={p.name}
                                    history={history}
                                    accentColor={activeTeam.accentColor || '#3A5A7C'}
                                  />
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
