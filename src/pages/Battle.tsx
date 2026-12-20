import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  applyAbandonPenalty, markPendingAbandon, clearPendingAbandon,
  settlePendingAbandon, penaltyFor, type AbandonResult,
} from '@/lib/abandon';
import { useUser } from '@/contexts/UserContext';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, Users, Plus, Trophy, Eye, Swords, Loader2,
  CheckCircle2, XCircle, Timer, Zap, Shield, Brain,
  Copy, Send, UserPlus, Crown, Play, X, Wifi, type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';

type Tab = 'find' | 'invite' | 'custom' | 'tournament' | 'spectate';
type BattlePhase = 'idle' | 'searching' | 'found' | 'battle' | 'waiting-opponent' | 'result' | 'abandoned';

interface PublicQuestion {
  question: string;
  code?: string;
  topic: string;
  difficulty: 'easy' | 'medium' | 'hard';
  options: string[];
}

interface Opponent {
  username: string;
  elo: number;
}

type InviteRow = Database['public']['Tables']['battle_invites']['Row'];
type RoomRow = Database['public']['Tables']['battle_rooms']['Row'] & {
  room_participants?: Database['public']['Tables']['room_participants']['Row'][];
};
type TournamentRow = Database['public']['Tables']['tournaments']['Row'] & {
  tournament_participants?: Database['public']['Tables']['tournament_participants']['Row'][];
};
type MatchRow = Database['public']['Tables']['matches']['Row'];

const tabs: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'find', label: 'Find Match', icon: Search },
  { id: 'invite', label: 'Invite Friend', icon: Users },
  { id: 'custom', label: 'Custom Room', icon: Plus },
  { id: 'tournament', label: 'Tournaments', icon: Trophy },
  { id: 'spectate', label: 'Spectate', icon: Eye },
];

const QUESTION_TIME_LIMIT = 30;

function parseQuestions(raw: unknown): PublicQuestion[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => ({
      question: String(item.question ?? ''),
      code: typeof item.code === 'string' ? item.code : undefined,
      topic: String(item.topic ?? 'DSA'),
      difficulty: item.difficulty === 'easy' || item.difficulty === 'hard' ? item.difficulty : 'medium',
      options: Array.isArray(item.options) ? item.options.map(String) : [],
    }));
}

const Battle = () => {
  const { user, refreshProfile } = useUser();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as Tab | null);
  const [activeTab, setActiveTab] = useState<Tab>(
    initialTab && tabs.some((t) => t.id === initialTab) ? initialTab : 'find'
  );

  // Invite tab
  const [friendCode, setFriendCode] = useState('');
  const [sendingInvite, setSendingInvite] = useState(false);
  const [pendingInvites, setPendingInvites] = useState<InviteRow[]>([]);

  // Custom room tab
  const [roomName, setRoomName] = useState('');
  const [roomDifficulty, setRoomDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [rooms, setRooms] = useState<RoomRow[]>([]);
  const [joinCode, setJoinCode] = useState('');

  // Tournament tab
  const [tournaments, setTournaments] = useState<TournamentRow[]>([]);
  const [creatingTournament, setCreatingTournament] = useState(false);
  const [tournamentName, setTournamentName] = useState('');
  const [tournamentMaxPlayers, setTournamentMaxPlayers] = useState(8);
  const [tournamentDifficulty, setTournamentDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [showCreateTournament, setShowCreateTournament] = useState(false);

  // Spectate tab
  const [liveMatches, setLiveMatches] = useState<MatchRow[]>([]);
  const [spectatingMatch, setSpectatingMatch] = useState<MatchRow | null>(null);
  const [spectateMoves, setSpectateMoves] = useState<Database['public']['Tables']['match_submissions']['Row'][]>([]);

  // Active match state (server-authoritative)
  const [phase, setPhase] = useState<BattlePhase>('idle');
  const [matchId, setMatchId] = useState<string | null>(null);
  const [isAiOpponent, setIsAiOpponent] = useState(true);
  const [questions, setQuestions] = useState<PublicQuestion[]>([]);
  const [opponent, setOpponent] = useState<Opponent | null>(null);
  const [difficulty, setDifficulty] = useState('');
  const [currentQ, setCurrentQ] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [answerResults, setAnswerResults] = useState<(boolean | null)[]>([]);
  const [revealedCorrectIdx, setRevealedCorrectIdx] = useState<number | null>(null);
  const [submittedAnswer, setSubmittedAnswer] = useState<number | null>(null);
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [timeLeft, setTimeLeft] = useState(QUESTION_TIME_LIMIT);
  const [score, setScore] = useState(0);
  const [opponentScore, setOpponentScore] = useState(0);
  const [eloDelta, setEloDelta] = useState(0);
  const [tokensEarned, setTokensEarned] = useState(0);
  const [matchWon, setMatchWon] = useState<boolean | null>(null);
  const [correctCount, setCorrectCount] = useState(0);

  // Abandonment tracking
  const [sessionKey, setSessionKey] = useState<string | null>(null);
  const [abandonInfo, setAbandonInfo] = useState<AbandonResult | null>(null);
  const [matchType, setMatchType] = useState<'battle' | 'tournament' | 'room'>('battle');
  const liveRef = useRef({ active: false, key: '', progress: 0, type: 'battle' });

  const progressPercent = useCallback(() => {
    if (!questions.length) return 0;
    const done = answers.filter((a) => a !== null).length;
    return Math.round((done / questions.length) * 100);
  }, [answers, questions.length]);

  useEffect(() => {
    liveRef.current = {
      active: phase === 'battle' || phase === 'found',
      key: sessionKey ?? '',
      progress: progressPercent(),
      type: matchType,
    };
  }, [phase, sessionKey, progressPercent, matchType]);

  // Sync tab with URL query param when navigated from global invite toast
  useEffect(() => {
    const param = searchParams.get('tab') as Tab | null;
    if (param && tabs.some((t) => t.id === param)) {
      setActiveTab(param);
    }
  }, [searchParams]);

  // Settle any pending abandonment after reload
  useEffect(() => {
    if (!user) return;
    void settlePendingAbandon().then((res) => {
      if (res && res.tokensDeducted > 0) {
        setAbandonInfo(res);
        setPhase('abandoned');
        void refreshProfile();
      }
    });
  }, [user, refreshProfile]);

  // Warn on tab close / refresh during an active match
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const s = liveRef.current;
      if (!s.active || !s.key) return;
      markPendingAbandon({ sessionKey: s.key, progress: s.progress, matchType: s.type });
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // Navigating away during an active match applies server-verified penalty
  useEffect(() => () => {
    const s = liveRef.current;
    if (s.active && s.key) {
      clearPendingAbandon();
      void applyAbandonPenalty(s.key, s.progress, s.type);
    }
  }, []);

  const syncMatchOutcome = useCallback(async (row: MatchRow) => {
    if (!user) return;
    const isP1 = row.player1_id === user.id;
    const myScore = isP1 ? row.player1_score : row.player2_score;
    const oppScore = isP1 ? row.player2_score : row.player1_score;
    const myCorrect = isP1 ? row.player1_correct : row.player2_correct;
    const delta = isP1 ? row.player1_elo_delta : row.player2_elo_delta;
    const tokens = isP1 ? row.player1_tokens_earned : row.player2_tokens_earned;

    liveRef.current = { ...liveRef.current, active: false };
    clearPendingAbandon();
    setSessionKey(null);
    setScore(myScore);
    setOpponentScore(oppScore);
    setCorrectCount(myCorrect);
    setEloDelta(delta);
    setTokensEarned(tokens);
    setMatchWon(row.winner_id === user.id ? true : row.winner_id === null ? null : false);
    setPhase('result');
    await refreshProfile();
  }, [user, refreshProfile]);

  // Realtime sync for the active match (opponent score + completion)
  useEffect(() => {
    if (!matchId || !user) return;
    const channel = supabase
      .channel(`match-live-${matchId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'matches', filter: `id=eq.${matchId}` },
        (payload) => {
          const updated = payload.new as MatchRow;
          const isP1 = updated.player1_id === user.id;
          setScore(isP1 ? updated.player1_score : updated.player2_score);
          setOpponentScore(isP1 ? updated.player2_score : updated.player1_score);
          if (updated.status === 'completed' && phase !== 'result') {
            void syncMatchOutcome(updated);
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [matchId, user, phase, syncMatchOutcome]);

  // Realtime sync for spectated match (scores, ELO deltas & live move-by-move feed)
  const spectatingMatchId = spectatingMatch?.id ?? null;
  useEffect(() => {
    if (!spectatingMatchId) {
      setSpectateMoves([]);
      return;
    }

    let active = true;
    const loadMoves = async () => {
      const { data } = await supabase
        .from('match_submissions')
        .select('*')
        .eq('match_id', spectatingMatchId)
        .order('answered_at', { ascending: false })
        .limit(30);
      if (active) setSpectateMoves(data ?? []);
    };
    void loadMoves();

    const channel = supabase
      .channel(`spectate-live-${spectatingMatchId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'matches', filter: `id=eq.${spectatingMatchId}` },
        (payload) => {
          setSpectatingMatch(payload.new as MatchRow);
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'match_submissions', filter: `match_id=eq.${spectatingMatchId}` },
        (payload) => {
          const move = payload.new as Database['public']['Tables']['match_submissions']['Row'];
          setSpectateMoves((prev) =>
            prev.some((m) => m.id === move.id) ? prev : [move, ...prev].slice(0, 30)
          );
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [spectatingMatchId]);

  // Data loaders
  const loadInvites = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('battle_invites')
      .select('*')
      .eq('status', 'pending')
      .order('created_at', { ascending: false });
    const filtered = (data ?? []).filter(
      (inv) =>
        inv.receiver_user_id === user.id ||
        (user.inviteCode && inv.receiver_code.toUpperCase() === user.inviteCode.toUpperCase())
    );
    setPendingInvites(filtered);
  }, [user]);

  const loadRooms = useCallback(async () => {
    const { data } = await supabase
      .from('battle_rooms')
      .select('*, room_participants(*)')
      .eq('status', 'waiting')
      .order('created_at', { ascending: false })
      .limit(20);
    setRooms((data as RoomRow[]) ?? []);
  }, []);

  const loadTournaments = useCallback(async () => {
    const { data } = await supabase
      .from('tournaments')
      .select('*, tournament_participants(*)')
      .in('status', ['open', 'full'])
      .order('starts_at', { ascending: true })
      .limit(20);
    setTournaments((data as TournamentRow[]) ?? []);
  }, []);

  const loadLiveMatches = useCallback(async () => {
    const { data } = await supabase
      .from('matches')
      .select('*')
      .in('status', ['in_progress', 'completed'])
      .order('created_at', { ascending: false })
      .limit(12);
    setLiveMatches((data as MatchRow[]) ?? []);
  }, []);

  useEffect(() => {
    if (!user) return;
    if (activeTab === 'invite') void loadInvites();
    if (activeTab === 'custom') void loadRooms();
    if (activeTab === 'tournament') void loadTournaments();
    if (activeTab === 'spectate') void loadLiveMatches();
  }, [activeTab, user, loadInvites, loadRooms, loadTournaments, loadLiveMatches]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel('battle-lobby-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'battle_rooms' }, () => void loadRooms())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_participants' }, () => void loadRooms())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'battle_invites' }, () => void loadInvites())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tournaments' }, () => void loadTournaments())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tournament_participants' }, () => void loadTournaments())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, () => void loadLiveMatches())
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user, loadRooms, loadInvites, loadTournaments, loadLiveMatches]);

  const forfeitMatch = useCallback(async () => {
    const s = liveRef.current;
    if (!s.active || !s.key) return;
    liveRef.current = { ...s, active: false };
    clearPendingAbandon();
    const res = await applyAbandonPenalty(s.key, s.progress, s.type);
    setAbandonInfo(
      res ?? {
        tokensDeducted: penaltyFor(s.progress),
        remainingTokens: user?.tokens ?? 0,
        progressPercent: s.progress,
      }
    );
    setPhase('abandoned');
    await refreshProfile();
  }, [user?.tokens, refreshProfile]);

  // ── Start server-authoritative match ──
  const startBattle = useCallback(async (opts: { roomId?: string; type: 'battle' | 'room' | 'tournament' }) => {
    setPhase('searching');
    try {
      if (opts.roomId) {
        await supabase.from('battle_rooms').update({ status: 'in_progress' }).eq('id', opts.roomId);
      }
      const { data, error } = await supabase.functions.invoke('battle-questions', {
        body: {
          mode: 'battle',
          matchType: opts.type,
          questionCount: 5,
          roomId: opts.roomId,
        },
      });
      if (error) throw new Error(error.message || 'Failed to start battle');
      if (data?.error) throw new Error(String(data.error));

      const qs = parseQuestions(data.questions);
      if (!qs.length) throw new Error('No questions returned');

      const newMatchId: string | null = data.matchId ?? null;
      setMatchId(newMatchId);
      setIsAiOpponent(Boolean(data.isAiOpponent ?? true));
      setQuestions(qs);
      setOpponent(data.opponent as Opponent);
      setDifficulty(String(data.difficulty ?? 'intermediate'));
      setAnswers(Array(qs.length).fill(null));
      setAnswerResults(Array(qs.length).fill(null));
      setRevealedCorrectIdx(null);
      setMatchType(opts.type);
      setSessionKey(newMatchId ?? `battle-${Date.now()}`);
      setAbandonInfo(null);
      setCorrectCount(0);
      setMatchWon(null);

      await new Promise((r) => setTimeout(r, 900));
      setPhase('found');
      setTimeout(() => {
        setPhase('battle');
        setCurrentQ(0);
        setScore(0);
        setOpponentScore(0);
        setTimeLeft(QUESTION_TIME_LIMIT);
        setSubmittedAnswer(null);
      }, 2200);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to start battle');
      setPhase('idle');
    }
  }, []);

  const handleFindMatch = useCallback(async () => {
    await startBattle({ type: 'battle' });
  }, [startBattle]);

  // ── Submit answer via server-side grading RPC ──
  const handleAnswer = useCallback(async (idx: number) => {
    if (submittedAnswer !== null || submittingAnswer || phase !== 'battle' || !matchId) return;
    setSubmittedAnswer(idx);
    setSubmittingAnswer(true);

    const nextAnswers = [...answers];
    nextAnswers[currentQ] = idx;
    setAnswers(nextAnswers);

    try {
      const { data, error } = await supabase.rpc('submit_match_answer', {
        p_match_id: matchId,
        p_question_index: currentQ,
        p_selected_index: idx,
        p_time_remaining: Math.max(0, timeLeft),
      });
      if (error) throw error;

      const row = Array.isArray(data) ? data[0] : data;
      if (!row) throw new Error('Empty grading response');

      setRevealedCorrectIdx(row.correct_index);
      setAnswerResults((prev) => {
        const next = [...prev];
        next[currentQ] = row.is_correct;
        return next;
      });
      setScore(row.my_score);
      setOpponentScore(row.opponent_score);

      const isLast = currentQ >= questions.length - 1;
      setTimeout(async () => {
        if (!isLast) {
          setCurrentQ((q) => q + 1);
          setSubmittedAnswer(null);
          setRevealedCorrectIdx(null);
          setTimeLeft(QUESTION_TIME_LIMIT);
        } else if (row.completed) {
          const { data: finalRow } = await supabase
            .from('matches')
            .select('*')
            .eq('id', matchId)
            .maybeSingle();
          if (finalRow) {
            await syncMatchOutcome(finalRow as MatchRow);
          }
        } else {
          setPhase('waiting-opponent');
        }
      }, 1200);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not submit answer');
      setSubmittedAnswer(null);
    } finally {
      setSubmittingAnswer(false);
    }
  }, [submittedAnswer, submittingAnswer, phase, matchId, answers, currentQ, timeLeft, questions.length, syncMatchOutcome]);

  // Countdown timer
  useEffect(() => {
    if (phase !== 'battle' || submittedAnswer !== null) return;
    if (timeLeft <= 0) {
      void handleAnswer(-1);
      return;
    }
    const timer = window.setTimeout(() => setTimeLeft((t) => t - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [phase, timeLeft, submittedAnswer, handleAnswer]);

  // ── Invite Friend (SECURITY DEFINER RPCs) ──
  const handleSendInvite = async () => {
    if (!user || !friendCode.trim()) return;
    setSendingInvite(true);
    try {
      const { data, error } = await supabase.rpc('send_battle_invite', {
        p_receiver_code: friendCode.trim().toUpperCase(),
        p_difficulty: 'medium',
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      toast.success(`Invite sent to ${row?.target_username ?? friendCode.trim()}!`);
      setFriendCode('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send invite');
    }
    setSendingInvite(false);
  };

  const handleRespondInvite = async (invite: InviteRow, action: 'accept' | 'decline') => {
    try {
      const { data, error } = await supabase.rpc('respond_battle_invite', {
        p_invite_id: invite.id,
        p_action: action,
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (action === 'accept' && row?.room_id) {
        toast.success('Joined the battle room!');
        await startBattle({ roomId: row.room_id, type: 'room' });
      } else {
        toast('Invite declined.');
        void loadInvites();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to respond to invite');
    }
  };

  // ── Custom Room ──
  const handleCreateRoom = async () => {
    if (!user || !roomName.trim()) return;
    setCreatingRoom(true);
    try {
      const { data: room, error } = await supabase
        .from('battle_rooms')
        .insert({ name: roomName.trim(), creator_id: user.id, difficulty: roomDifficulty })
        .select()
        .single();
      if (error) throw error;
      await supabase
        .from('room_participants')
        .insert({ room_id: room.id, user_id: user.id, username: user.username, elo: user.elo });
      toast.success(`Room "${roomName.trim()}" created! Code: ${room.room_code}`);
      setRoomName('');
      void loadRooms();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create room');
    }
    setCreatingRoom(false);
  };

  const handleJoinRoom = async (roomId: string) => {
    if (!user) return;
    try {
      const { error } = await supabase
        .from('room_participants')
        .insert({ room_id: roomId, user_id: user.id, username: user.username, elo: user.elo });
      if (error) throw error;
      toast.success('Joined room!');
      void loadRooms();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to join room');
    }
  };

  const handleJoinByCode = async () => {
    if (!joinCode.trim()) return;
    const { data: room } = await supabase
      .from('battle_rooms')
      .select('id')
      .eq('room_code', joinCode.trim().toUpperCase())
      .eq('status', 'waiting')
      .maybeSingle();
    if (!room) {
      toast.error('Room not found');
      return;
    }
    await handleJoinRoom(room.id);
    setJoinCode('');
  };

  // ── Tournaments (player count synced by Postgres trigger) ──
  const handleCreateTournament = async () => {
    if (!user || !tournamentName.trim()) return;
    setCreatingTournament(true);
    try {
      const { data: t, error } = await supabase
        .from('tournaments')
        .insert({
          name: tournamentName.trim(),
          creator_id: user.id,
          max_players: tournamentMaxPlayers,
          difficulty: tournamentDifficulty,
          prize_xp: tournamentMaxPlayers * 100,
        })
        .select()
        .single();
      if (error) throw error;
      const { error: joinErr } = await supabase
        .from('tournament_participants')
        .insert({ tournament_id: t.id, user_id: user.id, username: user.username, elo: user.elo });
      if (joinErr) throw joinErr;
      toast.success(`Tournament "${tournamentName.trim()}" created!`);
      setTournamentName('');
      setShowCreateTournament(false);
      void loadTournaments();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create tournament');
    }
    setCreatingTournament(false);
  };

  const handleJoinTournament = async (tournamentId: string) => {
    if (!user) return;
    try {
      const { error } = await supabase
        .from('tournament_participants')
        .insert({ tournament_id: tournamentId, user_id: user.id, username: user.username, elo: user.elo });
      if (error) throw error;
      toast.success('Joined tournament!');
      void loadTournaments();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to join tournament');
    }
  };

  const handleLeaveTournament = async (tournamentId: string) => {
    if (!user) return;
    try {
      const { error } = await supabase
        .from('tournament_participants')
        .delete()
        .eq('tournament_id', tournamentId)
        .eq('user_id', user.id);
      if (error) throw error;
      toast('Left tournament.');
      void loadTournaments();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to leave tournament');
    }
  };

  const copyInviteCode = () => {
    if (!user?.inviteCode) return;
    void navigator.clipboard.writeText(user.inviteCode);
    toast.success('Invite code copied!');
  };

  const resetBattle = () => {
    liveRef.current = { ...liveRef.current, active: false };
    clearPendingAbandon();
    setSessionKey(null);
    setAbandonInfo(null);
    setMatchId(null);
    setPhase('idle');
    setQuestions([]);
    setOpponent(null);
    setCurrentQ(0);
    setAnswers([]);
    setAnswerResults([]);
    setRevealedCorrectIdx(null);
    setSubmittedAnswer(null);
    setScore(0);
    setOpponentScore(0);
    setEloDelta(0);
    setTokensEarned(0);
    setMatchWon(null);
    setCorrectCount(0);
    setTimeLeft(QUESTION_TIME_LIMIT);
  };

  const userInTournament = useCallback(
    (t: TournamentRow) => t.tournament_participants?.some((p) => p.user_id === user?.id) ?? false,
    [user?.id]
  );

  const userInRoom = useCallback(
    (r: RoomRow) => r.room_participants?.some((p) => p.user_id === user?.id) ?? false,
    [user?.id]
  );

  const switchTab = (tab: Tab) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  if (!user) return null;

  // ── BATTLE PHASES ──
  if (phase === 'searching') {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="glass-card gradient-border p-10 text-center max-w-md w-full">
          <Loader2 className="w-16 h-16 text-primary animate-spin mx-auto mb-6" />
          <h2 className="font-display text-2xl font-bold text-foreground mb-2">Preparing Arena</h2>
          <p className="text-muted-foreground text-sm mb-4">Matching near ELO {user.elo}...</p>
          <p className="text-xs text-muted-foreground font-mono animate-pulse">Generating server-graded questions...</p>
          <button onClick={resetBattle} className="mt-6 text-sm text-muted-foreground hover:text-foreground transition-colors">Cancel</button>
        </motion.div>
      </div>
    );
  }

  if (phase === 'found' && opponent) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="glass-card gradient-border p-10 text-center max-w-lg w-full">
          <h2 className="font-display text-xl font-bold text-foreground mb-2">Opponent Found!</h2>
          <p className="text-xs font-mono text-secondary uppercase mb-6">{difficulty} • {isAiOpponent ? 'AI Challenger' : 'Live PvP'}</p>
          <div className="flex items-center justify-center gap-8">
            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-primary/20 border-2 border-primary flex items-center justify-center mx-auto mb-3"><Shield className="w-8 h-8 text-primary" /></div>
              <p className="font-semibold text-foreground">{user.username}</p>
              <p className="text-sm font-mono text-primary">{user.elo}</p>
            </div>
            <Swords className="w-10 h-10 text-secondary" />
            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-destructive/20 border-2 border-destructive flex items-center justify-center mx-auto mb-3"><Brain className="w-8 h-8 text-destructive" /></div>
              <p className="font-semibold text-foreground">{opponent.username}</p>
              <p className="text-sm font-mono text-destructive">{opponent.elo}</p>
            </div>
          </div>
          <p className="mt-6 text-sm text-muted-foreground font-mono animate-pulse">Battle starting...</p>
        </motion.div>
      </div>
    );
  }

  if (phase === 'waiting-opponent') {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="glass-card gradient-border p-10 text-center max-w-md w-full space-y-4">
          <Loader2 className="w-12 h-12 text-primary animate-spin mx-auto" />
          <h2 className="font-display text-xl font-bold text-foreground">All Questions Submitted!</h2>
          <p className="text-sm text-muted-foreground">Waiting for {opponent?.username} to finish so the server can finalize scores and ELO...</p>
          <div className="flex justify-center gap-8 pt-2 font-mono">
            <div><p className="text-xs text-muted-foreground">You</p><p className="text-xl font-bold text-primary">{score}</p></div>
            <div><p className="text-xs text-muted-foreground">{opponent?.username}</p><p className="text-xl font-bold text-destructive">{opponentScore}</p></div>
          </div>
        </motion.div>
      </div>
    );
  }

  if (phase === 'battle' && questions.length > 0) {
    const q = questions[currentQ];
    const timerColor = timeLeft > 15 ? 'text-accent' : timeLeft > 5 ? 'text-secondary' : 'text-destructive';
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="glass-card p-4 flex items-center justify-between">
          <div className="text-center"><p className="text-xs text-muted-foreground">{user.username}</p><p className="text-lg font-bold text-primary font-mono">{score}</p></div>
          <div className="flex items-center gap-3"><Timer className={`w-5 h-5 ${timerColor}`} /><span className={`text-2xl font-bold font-mono ${timerColor}`}>{timeLeft}</span></div>
          <div className="text-center"><p className="text-xs text-muted-foreground">{opponent?.username}</p><p className="text-lg font-bold text-destructive font-mono">{opponentScore}</p></div>
        </div>
        <div className="flex justify-end">
          <button
            onClick={forfeitMatch}
            className="text-xs font-medium text-destructive/80 hover:text-destructive border border-destructive/30 hover:border-destructive/60 rounded-sm px-3 py-1.5 transition-colors flex items-center gap-1.5"
          >
            <XCircle className="w-3.5 h-3.5" />
            Leave match (-{penaltyFor(progressPercent())} CC)
          </button>
        </div>
        <div className="flex gap-1.5">
          {questions.map((_, i) => (
            <div
              key={i}
              className={`h-1.5 flex-1 rounded-full transition-all ${
                answerResults[i] === true
                  ? 'bg-accent'
                  : answerResults[i] === false
                  ? 'bg-destructive'
                  : i === currentQ
                  ? 'bg-primary'
                  : 'bg-muted'
              }`}
            />
          ))}
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={currentQ} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} className="glass-card gradient-border p-8">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs text-primary font-mono tracking-widest">{q.topic}</span>
              <span className={`text-xs font-mono px-2 py-0.5 rounded-full ${q.difficulty === 'easy' ? 'bg-accent/20 text-accent' : q.difficulty === 'medium' ? 'bg-secondary/20 text-secondary' : 'bg-destructive/20 text-destructive'}`}>{q.difficulty.toUpperCase()}</span>
            </div>
            <h2 className="font-display text-lg font-bold text-foreground mb-4">{q.question}</h2>
            {q.code && <pre className="bg-muted p-4 rounded-sm text-sm font-mono text-foreground mb-6 overflow-x-auto border border-border whitespace-pre-wrap">{q.code}</pre>}
            <div className="space-y-3">
              {q.options.map((opt, idx) => {
                const isSelected = submittedAnswer === idx;
                const isCorrect = revealedCorrectIdx !== null && idx === revealedCorrectIdx;
                const showFeedback = revealedCorrectIdx !== null;
                return (
                  <button
                    key={idx}
                    onClick={() => void handleAnswer(idx)}
                    disabled={submittedAnswer !== null || submittingAnswer}
                    className={`w-full p-4 rounded-sm border text-left transition-all flex items-center gap-3 ${
                      showFeedback && isCorrect
                        ? 'border-accent bg-accent/10 text-accent'
                        : showFeedback && isSelected && !isCorrect
                        ? 'border-destructive bg-destructive/10 text-destructive'
                        : isSelected
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-muted/50 text-foreground hover:border-primary/50 hover:bg-primary/5'
                    }`}
                  >
                    <span className="w-8 h-8 rounded-full border border-current flex items-center justify-center text-sm font-mono shrink-0">
                      {showFeedback && isCorrect ? <CheckCircle2 className="w-5 h-5" /> : showFeedback && isSelected ? <XCircle className="w-5 h-5" /> : String.fromCharCode(65 + idx)}
                    </span>
                    <span className="font-mono text-sm">{opt}</span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    );
  }

  if (phase === 'abandoned') {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="glass-card gradient-border p-10 text-center max-w-lg w-full">
          <div className="w-20 h-20 rounded-full mx-auto mb-6 flex items-center justify-center border-2 bg-destructive/20 border-destructive">
            <XCircle className="w-10 h-10 text-destructive" />
          </div>
          <h2 className="font-display text-3xl font-bold text-foreground mb-2">Match Abandoned</h2>
          <p className="text-muted-foreground mb-6">You left before the match finished, so no rewards were given.</p>
          <div className="grid grid-cols-3 gap-3 mb-6">
            <div className="glass-card p-3 rounded-sm"><p className="text-xs text-muted-foreground">Progress</p><p className="text-xl font-bold text-primary font-mono">{abandonInfo?.progressPercent ?? 0}%</p></div>
            <div className="glass-card p-3 rounded-sm"><p className="text-xs text-muted-foreground">CC Tokens</p><p className="text-xl font-bold text-destructive font-mono">-{abandonInfo?.tokensDeducted ?? 0}</p></div>
            <div className="glass-card p-3 rounded-sm"><p className="text-xs text-muted-foreground">ELO</p><p className="text-xl font-bold text-muted-foreground font-mono">Unchanged</p></div>
          </div>
          <p className="text-sm text-muted-foreground mb-6">Remaining CC Tokens: <span className="font-mono text-secondary">{abandonInfo?.remainingTokens ?? user.tokens}</span></p>
          <div className="flex gap-3">
            <button onClick={resetBattle} className="flex-1 py-3 bg-muted text-foreground rounded-sm font-display font-semibold hover:bg-muted/80 transition-all">Back</button>
            <button onClick={() => { resetBattle(); void handleFindMatch(); }} className="flex-1 py-3 bg-primary text-primary-foreground rounded-sm font-display font-semibold hover:bg-primary/90 transition-all flex items-center justify-center gap-2"><Zap className="w-4 h-4" />New Match</button>
          </div>
        </motion.div>
      </div>
    );
  }

  if (phase === 'result') {
    const won = matchWon === true;
    const draw = matchWon === null;
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="glass-card gradient-border p-10 text-center max-w-lg w-full">
          <div className={`w-20 h-20 rounded-full mx-auto mb-6 flex items-center justify-center border-2 ${won ? 'bg-accent/20 border-accent' : draw ? 'bg-muted border-border' : 'bg-destructive/20 border-destructive'}`}>
            {won ? <Trophy className="w-10 h-10 text-accent" /> : <Swords className="w-10 h-10 text-destructive" />}
          </div>
          <h2 className="font-display text-3xl font-bold text-foreground mb-2">{won ? 'Victory!' : draw ? 'Draw!' : 'Defeat'}</h2>
          <p className="text-muted-foreground mb-6">{score} vs {opponentScore} ({opponent?.username})</p>
          <div className="grid grid-cols-4 gap-3 mb-6">
            <div className="glass-card p-3 rounded-sm"><p className="text-xs text-muted-foreground">Score</p><p className="text-xl font-bold text-primary font-mono">{score}</p></div>
            <div className="glass-card p-3 rounded-sm"><p className="text-xs text-muted-foreground">Correct</p><p className="text-xl font-bold text-accent font-mono">{correctCount}/{questions.length}</p></div>
            <div className="glass-card p-3 rounded-sm"><p className="text-xs text-muted-foreground">ELO</p><p className={`text-xl font-bold font-mono ${eloDelta > 0 ? 'text-accent' : eloDelta < 0 ? 'text-destructive' : 'text-muted-foreground'}`}>{eloDelta > 0 ? '+' : ''}{eloDelta}</p></div>
            <div className="glass-card p-3 rounded-sm"><p className="text-xs text-muted-foreground">CC Tokens</p><p className="text-xl font-bold text-secondary font-mono">+{tokensEarned}</p></div>
          </div>
          <div className="flex gap-3">
            <button onClick={resetBattle} className="flex-1 py-3 bg-muted text-foreground rounded-sm font-display font-semibold hover:bg-muted/80 transition-all">Back</button>
            <button onClick={() => { resetBattle(); void handleFindMatch(); }} className="flex-1 py-3 bg-primary text-primary-foreground rounded-sm font-display font-semibold hover:bg-primary/90 transition-all flex items-center justify-center gap-2"><Zap className="w-4 h-4" />Rematch</button>
          </div>
        </motion.div>
      </div>
    );
  }

  // ── DEFAULT TABS VIEW ──
  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-foreground">Battle Mode</h1>
        <p className="text-muted-foreground mt-1">Server-verified coding duels synced in real time</p>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => switchTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-sm text-sm font-medium whitespace-nowrap transition-all ${activeTab === tab.id ? 'bg-primary/10 text-primary border border-primary/30' : 'text-muted-foreground hover:text-foreground hover:bg-muted'}`}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </div>

      <motion.div key={activeTab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        {activeTab === 'find' && (
          <div className="glass-card gradient-border p-8 text-center max-w-lg mx-auto">
            <Swords className="w-16 h-16 text-primary mx-auto mb-4" />
            <h2 className="font-display text-xl font-bold text-foreground mb-2">Quick Match</h2>
            <p className="text-muted-foreground text-sm mb-2">Server-graded duel calibrated to your ELO</p>
            <p className="text-2xl font-bold text-primary font-mono mb-6">{user.elo}</p>
            <button onClick={() => void handleFindMatch()} className="px-8 py-3 bg-primary text-primary-foreground rounded-sm font-display font-semibold tracking-wider hover:bg-primary/90 transition-all">Find Match</button>
          </div>
        )}

        {activeTab === 'invite' && (
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="glass-card gradient-border p-8">
              <h2 className="font-display text-xl font-bold text-foreground mb-4">Invite a Friend</h2>
              <div className="space-y-4">
                <div>
                  <label className="text-sm text-muted-foreground mb-1.5 block">Friend's Code</label>
                  <input value={friendCode} onChange={(e) => setFriendCode(e.target.value)} placeholder="Enter friend code..." className="w-full px-4 py-3 bg-muted border border-border rounded-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" />
                </div>
                <div className="glass-card p-4 rounded-sm">
                  <p className="text-sm text-muted-foreground mb-1">Your Code</p>
                  <div className="flex items-center justify-between">
                    <p className="font-mono text-lg text-primary font-bold">{user.inviteCode || 'Unavailable'}</p>
                    <button onClick={copyInviteCode} className="p-2 text-muted-foreground hover:text-primary transition-colors"><Copy className="w-4 h-4" /></button>
                  </div>
                </div>
                <button onClick={() => void handleSendInvite()} disabled={sendingInvite || !friendCode.trim()} className="w-full py-3 bg-primary text-primary-foreground rounded-sm font-display font-semibold tracking-wider hover:bg-primary/90 transition-all disabled:opacity-50 flex items-center justify-center gap-2">
                  {sendingInvite ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Send Invite
                </button>
              </div>
            </div>

            {pendingInvites.length > 0 && (
              <div className="space-y-3">
                <h3 className="font-display text-sm font-bold text-foreground flex items-center gap-2"><UserPlus className="w-4 h-4 text-primary" />Incoming Invites</h3>
                {pendingInvites.map((inv) => (
                  <div key={inv.id} className="glass-card-hover p-4 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-foreground">{inv.sender_username}</p>
                      <p className="text-xs text-muted-foreground">wants to battle you</p>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => void handleRespondInvite(inv, 'accept')} className="px-3 py-1.5 bg-accent text-accent-foreground rounded-sm text-sm font-semibold hover:bg-accent/90">Accept</button>
                      <button onClick={() => void handleRespondInvite(inv, 'decline')} className="px-3 py-1.5 bg-muted text-muted-foreground rounded-sm text-sm hover:bg-destructive/20 hover:text-destructive">Decline</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'custom' && (
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="glass-card gradient-border p-8">
              <h2 className="font-display text-xl font-bold text-foreground mb-4">Create Custom Room</h2>
              <div className="space-y-4">
                <div>
                  <label className="text-sm text-muted-foreground mb-1.5 block">Room Name</label>
                  <input value={roomName} onChange={(e) => setRoomName(e.target.value)} placeholder="My Battle Room" className="w-full px-4 py-3 bg-muted border border-border rounded-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" />
                </div>
                <div>
                  <label className="text-sm text-muted-foreground mb-1.5 block">Difficulty</label>
                  <div className="flex gap-2">
                    {(['easy', 'medium', 'hard'] as const).map((d) => (
                      <button key={d} onClick={() => setRoomDifficulty(d)} className={`flex-1 py-2 rounded-sm border text-sm font-medium transition-all ${roomDifficulty === d ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:border-primary/50 hover:text-primary'}`}>
                        {d.charAt(0).toUpperCase() + d.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>
                <button onClick={() => void handleCreateRoom()} disabled={creatingRoom || !roomName.trim()} className="w-full py-3 bg-primary text-primary-foreground rounded-sm font-display font-semibold tracking-wider hover:bg-primary/90 transition-all disabled:opacity-50 flex items-center justify-center gap-2">
                  {creatingRoom ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  Create Room
                </button>
              </div>
            </div>

            <div className="glass-card p-5">
              <h3 className="font-display text-sm font-bold text-foreground mb-3">Join by Room Code</h3>
              <div className="flex gap-2">
                <input value={joinCode} onChange={(e) => setJoinCode(e.target.value)} placeholder="Enter room code..." className="flex-1 px-4 py-2.5 bg-muted border border-border rounded-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 text-sm" />
                <button onClick={() => void handleJoinByCode()} className="px-4 py-2.5 bg-primary text-primary-foreground rounded-sm text-sm font-semibold hover:bg-primary/90">Join</button>
              </div>
            </div>

            {rooms.filter((r) => !r.is_private).length > 0 && (
              <div className="space-y-3">
                <h3 className="font-display text-sm font-bold text-foreground">Open Rooms</h3>
                <div className="grid gap-3 md:grid-cols-2">
                  {rooms.filter((r) => !r.is_private).map((r) => (
                    <div key={r.id} className="glass-card-hover p-5 flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-sm bg-primary/20 flex items-center justify-center"><Swords className="w-5 h-5 text-primary" /></div>
                        <div>
                          <h3 className="font-semibold text-foreground">{r.name}</h3>
                          <p className="text-xs text-muted-foreground">{r.room_participants?.length ?? 0}/{r.max_players} players · {r.difficulty} · Code: <span className="text-primary font-mono">{r.room_code}</span></p>
                        </div>
                      </div>
                      {userInRoom(r) ? (
                        <button onClick={() => void startBattle({ roomId: r.id, type: 'room' })} className="px-4 py-2 bg-accent text-accent-foreground rounded-sm text-sm font-semibold hover:bg-accent/90 flex items-center gap-1"><Play className="w-3 h-3" />Start</button>
                      ) : (
                        <button onClick={() => void handleJoinRoom(r.id)} className="px-4 py-2 bg-primary text-primary-foreground rounded-sm text-sm font-semibold hover:bg-primary/90">Join</button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'tournament' && (
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-foreground">Active Tournaments</h3>
              <button onClick={() => setShowCreateTournament(!showCreateTournament)} className="px-4 py-2 bg-primary/10 text-primary border border-primary/30 rounded-sm text-sm font-semibold hover:bg-primary/20 flex items-center gap-1">
                <Plus className="w-4 h-4" />{showCreateTournament ? 'Cancel' : 'Create'}
              </button>
            </div>

            {showCreateTournament && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="glass-card gradient-border p-6 space-y-4">
                <input value={tournamentName} onChange={(e) => setTournamentName(e.target.value)} placeholder="Tournament Name" className="w-full px-4 py-3 bg-muted border border-border rounded-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50" />
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm text-muted-foreground mb-1.5 block">Max Players</label>
                    <div className="flex gap-2">
                      {[4, 8, 16, 32].map((n) => (
                        <button key={n} onClick={() => setTournamentMaxPlayers(n)} className={`flex-1 py-2 rounded-sm border text-sm transition-all ${tournamentMaxPlayers === n ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`}>{n}</button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="text-sm text-muted-foreground mb-1.5 block">Difficulty</label>
                    <div className="flex gap-2">
                      {(['easy', 'medium', 'hard'] as const).map((d) => (
                        <button key={d} onClick={() => setTournamentDifficulty(d)} className={`flex-1 py-2 rounded-sm border text-sm transition-all ${tournamentDifficulty === d ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`}>
                          {d.charAt(0).toUpperCase() + d.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <button onClick={() => void handleCreateTournament()} disabled={creatingTournament || !tournamentName.trim()} className="w-full py-3 bg-primary text-primary-foreground rounded-sm font-display font-semibold hover:bg-primary/90 disabled:opacity-50 flex items-center justify-center gap-2">
                  {creatingTournament ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crown className="w-4 h-4" />}
                  Create Tournament
                </button>
              </motion.div>
            )}

            <div className="grid gap-3 md:grid-cols-2">
              {tournaments.length === 0 ? (
                <div className="glass-card p-8 text-center md:col-span-2">
                  <Trophy className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
                  <p className="text-muted-foreground">No active tournaments. Create one!</p>
                </div>
              ) : (
                tournaments.map((t) => (
                  <div key={t.id} className="glass-card-hover p-5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-10 h-10 rounded-sm bg-secondary/20 flex items-center justify-center shrink-0"><Trophy className="w-5 h-5 text-secondary" /></div>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-foreground truncate">{t.name}</h3>
                        <p className="text-xs text-muted-foreground">{t.current_players}/{t.max_players} players · {t.prize_xp} XP · {t.difficulty}</p>
                      </div>
                    </div>
                    {userInTournament(t) ? (
                      <button onClick={() => void handleLeaveTournament(t.id)} className="px-4 py-2 bg-destructive/10 text-destructive border border-destructive/30 rounded-sm text-sm font-semibold hover:bg-destructive/20">Leave</button>
                    ) : (
                      <button onClick={() => void handleJoinTournament(t.id)} disabled={t.status === 'full'} className={`px-4 py-2 rounded-sm text-sm font-semibold transition-all ${t.status === 'full' ? 'bg-muted text-muted-foreground cursor-not-allowed' : 'bg-secondary text-secondary-foreground hover:bg-secondary/90'}`}>
                        {t.status === 'full' ? 'Full' : 'Join'}
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'spectate' && (
          <div className="max-w-5xl mx-auto space-y-4">
            {spectatingMatch ? (() => {
              const totalQ = Math.max(1, parseQuestions(spectatingMatch.questions_public).length);
              const p1Moves = spectateMoves.filter((mv) => mv.user_id === spectatingMatch.player1_id).length;
              const p2Moves = spectateMoves.filter((mv) => mv.user_id === spectatingMatch.player2_id).length;
              const isCompleted = spectatingMatch.status === 'completed';
              const expectedP1 = 1 / (1 + Math.pow(10, (spectatingMatch.player2_elo - spectatingMatch.player1_elo) / 400));
              const projP1Delta = isCompleted
                ? spectatingMatch.player1_elo_delta
                : Math.round(32 * ((spectatingMatch.player1_score > spectatingMatch.player2_score ? 1 : spectatingMatch.player1_score < spectatingMatch.player2_score ? 0 : 0.5) - expectedP1));
              const projP2Delta = isCompleted ? spectatingMatch.player2_elo_delta : -projP1Delta;

              return (
                <div className="space-y-4">
                  <div className="glass-card gradient-border p-6 space-y-6">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full ${isCompleted ? 'bg-accent' : 'bg-destructive animate-pulse'}`} />
                        <span className={`text-xs font-mono font-bold uppercase ${isCompleted ? 'text-accent' : 'text-destructive'}`}>
                          {isCompleted ? 'FINAL RESULT' : 'LIVE SPECTATE'}
                        </span>
                        <span className="text-[10px] font-mono text-muted-foreground ml-2">
                          {spectatingMatch.topic} · {spectatingMatch.difficulty}
                        </span>
                      </div>
                      <button onClick={() => setSpectatingMatch(null)} className="p-1.5 rounded-sm bg-muted hover:bg-destructive/10 hover:text-destructive text-muted-foreground">
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 items-center text-center gap-6">
                      <div className="space-y-2">
                        <p className="font-display font-bold text-foreground">{spectatingMatch.player1_username}</p>
                        <p className="text-xs font-mono text-muted-foreground">
                          {spectatingMatch.player1_elo} ELO{' '}
                          <span className={`font-bold ${projP1Delta > 0 ? 'text-accent' : projP1Delta < 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
                            ({projP1Delta >= 0 ? '+' : ''}{projP1Delta}{isCompleted ? '' : ' proj'})
                          </span>
                        </p>
                        <p className="text-4xl font-bold font-mono text-primary">{spectatingMatch.player1_score}</p>
                        <div className="h-2 bg-muted rounded-full overflow-hidden">
                          <div className="h-full bg-primary transition-all duration-300" style={{ width: `${Math.min(100, (Math.max(p1Moves, spectatingMatch.player1_correct) / totalQ) * 100)}%` }} />
                        </div>
                        <p className="text-[11px] font-mono text-muted-foreground">{spectatingMatch.player1_correct}/{totalQ} correct · {p1Moves} moves</p>
                      </div>

                      <div className="flex flex-col items-center gap-2">
                        <Swords className="w-9 h-9 text-secondary" />
                        <span className="text-[10px] font-mono uppercase text-secondary px-2 py-0.5 border border-secondary/30 rounded-sm">
                          {spectatingMatch.is_ai_opponent ? 'VS AI' : 'LIVE PVP'}
                        </span>
                      </div>

                      <div className="space-y-2">
                        <p className="font-display font-bold text-foreground">{spectatingMatch.player2_username}</p>
                        <p className="text-xs font-mono text-muted-foreground">
                          {spectatingMatch.player2_elo} ELO{' '}
                          <span className={`font-bold ${projP2Delta > 0 ? 'text-accent' : projP2Delta < 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
                            ({projP2Delta >= 0 ? '+' : ''}{projP2Delta}{isCompleted ? '' : ' proj'})
                          </span>
                        </p>
                        <p className="text-4xl font-bold font-mono text-destructive">{spectatingMatch.player2_score}</p>
                        <div className="h-2 bg-muted rounded-full overflow-hidden">
                          <div className="h-full bg-destructive transition-all duration-300" style={{ width: `${Math.min(100, (Math.max(p2Moves, spectatingMatch.player2_correct) / totalQ) * 100)}%` }} />
                        </div>
                        <p className="text-[11px] font-mono text-muted-foreground">{spectatingMatch.player2_correct}/{totalQ} correct · {spectatingMatch.is_ai_opponent ? 'AI auto' : `${p2Moves} moves`}</p>
                      </div>
                    </div>

                    <div className="glass-card p-3 rounded-sm text-center text-xs text-muted-foreground font-mono">
                      <Wifi className="w-3 h-3 inline mr-1.5 text-accent" />
                      {isCompleted ? 'Final ELO deltas locked by server.' : 'Streaming live scores, moves & ELO projections via Supabase Realtime.'}
                    </div>
                  </div>

                  {/* Live Move-by-Move Feed */}
                  <div className="glass-card p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold uppercase text-foreground">Live Move Feed</h3>
                      <span className="text-[10px] font-mono text-muted-foreground">{spectateMoves.length} recorded</span>
                    </div>
                    {spectateMoves.length === 0 ? (
                      <p className="text-xs text-muted-foreground font-mono py-4 text-center">
                        Waiting for players to submit their first answer...
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {spectateMoves.map((mv) => {
                          const actor = mv.user_id === spectatingMatch.player1_id
                            ? spectatingMatch.player1_username
                            : spectatingMatch.player2_username;
                          return (
                            <div key={mv.id} className="flex items-center justify-between gap-3 p-3 rounded-sm border border-border/60 bg-background/60 text-xs font-mono">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {mv.is_correct
                                  ? <CheckCircle2 className="w-4 h-4 text-accent shrink-0" />
                                  : <XCircle className="w-4 h-4 text-destructive shrink-0" />}
                                <span className="font-bold text-foreground truncate">{actor}</span>
                                <span className="text-muted-foreground">answered Q{mv.question_index + 1}</span>
                              </div>
                              <div className="flex items-center gap-3 shrink-0">
                                <span className={mv.is_correct ? 'text-accent font-bold' : 'text-muted-foreground'}>
                                  {mv.is_correct ? `+${mv.points_awarded}` : '+0'} pts
                                </span>
                                <span className="text-muted-foreground">{mv.time_remaining}s left</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })() : (
              <>
                <p className="text-sm text-muted-foreground">Live and recently completed matches you can spectate:</p>
                <div className="grid gap-3 md:grid-cols-2">
                  {liveMatches.length === 0 ? (
                    <div className="glass-card p-8 text-center md:col-span-2">
                      <Eye className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
                      <p className="text-muted-foreground">No active or recent matches right now. Start a battle!</p>
                    </div>
                  ) : (
                    liveMatches.map((m) => {
                      const isLive = m.status === 'in_progress';
                      return (
                        <div key={m.id} className="glass-card-hover p-5 space-y-4">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <div className={`w-2 h-2 rounded-full ${isLive ? 'bg-destructive animate-pulse' : 'bg-accent'}`} />
                              <span className={`text-xs font-mono font-bold ${isLive ? 'text-destructive' : 'text-accent'}`}>
                                {isLive ? 'LIVE' : 'COMPLETED'}
                              </span>
                            </div>
                            <span className="text-xs text-muted-foreground font-mono">{m.difficulty} · {m.topic}</span>
                          </div>
                          <div className="flex items-center justify-between text-center">
                            <div>
                              <p className="font-semibold text-foreground">{m.player1_username}</p>
                              <p className="text-sm text-primary font-mono font-bold">{m.player1_score}</p>
                              {!isLive && <p className="text-[10px] font-mono text-muted-foreground">{m.player1_elo_delta >= 0 ? '+' : ''}{m.player1_elo_delta} ELO</p>}
                            </div>
                            <Swords className="w-5 h-5 text-secondary" />
                            <div>
                              <p className="font-semibold text-foreground">{m.player2_username}</p>
                              <p className="text-sm text-destructive font-mono font-bold">{m.player2_score}</p>
                              {!isLive && <p className="text-[10px] font-mono text-muted-foreground">{m.player2_elo_delta >= 0 ? '+' : ''}{m.player2_elo_delta} ELO</p>}
                            </div>
                          </div>
                          <button onClick={() => setSpectatingMatch(m)} className="w-full py-2 bg-muted text-foreground rounded-sm text-sm font-medium hover:bg-primary/10 hover:text-primary transition-all flex items-center justify-center gap-2">
                            <Eye className="w-3.5 h-3.5" />{isLive ? 'Watch Live' : 'Inspect Moves'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
};

export default Battle;
