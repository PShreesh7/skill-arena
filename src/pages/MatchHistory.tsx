import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Swords, Trophy, Clock, ChevronRight, Loader2, X } from 'lucide-react';
import { useUser } from '@/contexts/UserContext';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';

type MatchRow = Database['public']['Tables']['matches']['Row'];

interface DisplayMatch {
  id: string;
  opponent: string;
  opponentElo: number;
  myScore: number;
  opponentScore: number;
  myCorrect: number;
  totalQuestions: number;
  result: 'win' | 'loss' | 'draw' | 'abandoned';
  eloDelta: number;
  tokensEarned: number;
  topic: string;
  difficulty: string;
  duration: string;
  date: string;
  rawQuestions: { question: string; topic?: string }[];
}

const resultStyles = {
  win: 'text-accent bg-accent/10 border-accent/30',
  loss: 'text-destructive bg-destructive/10 border-destructive/30',
  draw: 'text-muted-foreground bg-muted border-border',
  abandoned: 'text-secondary bg-secondary/10 border-secondary/30',
};

const formatDuration = (seconds: number | null) => {
  if (!seconds || seconds <= 0) return '—';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

const MatchHistory = () => {
  const { user } = useUser();
  const [matches, setMatches] = useState<DisplayMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<DisplayMatch | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;

    const load = async () => {
      setLoading(true);
      const { data } = await supabase
        .from('matches')
        .select('*')
        .or(`player1_id.eq.${user.id},player2_id.eq.${user.id}`)
        .in('status', ['completed', 'abandoned'])
        .order('created_at', { ascending: false })
        .limit(50);

      if (!active) return;

      const mapped: DisplayMatch[] = ((data as MatchRow[]) ?? []).map((row) => {
        const isP1 = row.player1_id === user.id;
        const result: DisplayMatch['result'] =
          row.status === 'abandoned'
            ? 'abandoned'
            : row.winner_id === user.id
            ? 'win'
            : row.winner_id === null
            ? 'draw'
            : 'loss';

        const rawQs = Array.isArray(row.questions_public)
          ? (row.questions_public as { question: string; topic?: string }[])
          : [];

        return {
          id: row.id,
          opponent: isP1 ? row.player2_username : row.player1_username,
          opponentElo: isP1 ? row.player2_elo : row.player1_elo,
          myScore: isP1 ? row.player1_score : row.player2_score,
          opponentScore: isP1 ? row.player2_score : row.player1_score,
          myCorrect: isP1 ? row.player1_correct : row.player2_correct,
          totalQuestions: rawQs.length,
          result,
          eloDelta: isP1 ? row.player1_elo_delta : row.player2_elo_delta,
          tokensEarned: isP1 ? row.player1_tokens_earned : row.player2_tokens_earned,
          topic: row.topic,
          difficulty: row.difficulty,
          duration: formatDuration(row.duration_seconds),
          date: new Date(row.created_at).toLocaleDateString(),
          rawQuestions: rawQs,
        };
      });

      setMatches(mapped);
      setLoading(false);
    };

    void load();
    return () => { active = false; };
  }, [user]);

  const wins = matches.filter((m) => m.result === 'win').length;
  const netElo = matches.reduce((sum, m) => sum + m.eloDelta, 0);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-foreground">Match History</h1>
        <p className="text-muted-foreground mt-1">Review your past verified battles and question logs</p>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Total Matches', value: matches.length, color: 'text-primary' },
          { label: 'Wins', value: wins, color: 'text-accent' },
          { label: 'Net ELO', value: `${netElo >= 0 ? '+' : ''}${netElo}`, color: 'text-secondary' },
        ].map((s) => (
          <div key={s.label} className="glass-card p-4 text-center">
            <p className="text-sm text-muted-foreground">{s.label}</p>
            <p className={`text-2xl font-bold font-display ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="glass-card p-10 flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
        </div>
      ) : matches.length === 0 ? (
        <div className="glass-card p-12 text-center space-y-3">
          <Swords className="w-12 h-12 text-muted-foreground mx-auto" />
          <p className="text-muted-foreground">No completed matches yet.</p>
          <Link to="/battle" className="inline-block text-sm font-semibold text-primary hover:underline">
            Enter Battle Mode →
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {matches.map((m, i) => (
            <motion.button
              type="button"
              key={m.id}
              onClick={() => setSelected(m)}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="glass-card-hover w-full p-5 flex items-center gap-4 text-left"
            >
              <div className={`w-10 h-10 rounded-sm flex items-center justify-center border shrink-0 ${resultStyles[m.result]}`}>
                {m.result === 'win' ? <Trophy className="w-5 h-5" /> : <Swords className="w-5 h-5" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-semibold text-foreground truncate">{m.opponent}</p>
                  <span className="text-xs font-mono text-muted-foreground">({m.opponentElo})</span>
                </div>
                <p className="text-xs text-muted-foreground">{m.topic} · {m.date}</p>
              </div>
              <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground">
                <Clock className="w-3 h-3" />
                {m.duration}
              </div>
              <div className="text-right min-w-[60px]">
                <p className={`text-sm font-mono font-bold ${m.eloDelta > 0 ? 'text-accent' : m.eloDelta < 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
                  {m.eloDelta > 0 ? '+' : ''}{m.eloDelta}
                </p>
                <p className={`text-xs font-semibold uppercase ${m.result === 'win' ? 'text-accent' : m.result === 'loss' ? 'text-destructive' : 'text-muted-foreground'}`}>
                  {m.result}
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
            </motion.button>
          ))}
        </div>
      )}

      {/* Match detail modal */}
      {selected && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-50 p-6" onClick={() => setSelected(null)}>
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={(e) => e.stopPropagation()}
            className="glass-card gradient-border p-6 max-w-lg w-full max-h-[85vh] overflow-y-auto space-y-5"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-mono uppercase text-primary">{selected.difficulty} · {selected.topic}</p>
                <h2 className="font-display text-xl font-bold text-foreground">vs {selected.opponent}</h2>
              </div>
              <button onClick={() => setSelected(null)} className="p-1.5 rounded-sm bg-muted hover:text-foreground text-muted-foreground">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="glass-card p-3"><p className="text-xs text-muted-foreground">Score</p><p className="font-mono font-bold text-primary">{selected.myScore}–{selected.opponentScore}</p></div>
              <div className="glass-card p-3"><p className="text-xs text-muted-foreground">Correct</p><p className="font-mono font-bold text-accent">{selected.myCorrect}/{selected.totalQuestions}</p></div>
              <div className="glass-card p-3"><p className="text-xs text-muted-foreground">CC Earned</p><p className="font-mono font-bold text-secondary">+{selected.tokensEarned}</p></div>
            </div>

            {selected.rawQuestions.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-mono uppercase text-muted-foreground">Questions Played</p>
                {selected.rawQuestions.map((q, idx) => (
                  <div key={idx} className="p-3 rounded-sm border border-border bg-muted/40 text-sm">
                    <span className="text-xs font-mono text-primary mr-2">Q{idx + 1}.</span>
                    <span className="text-foreground">{q.question}</span>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </div>
  );
};

export default MatchHistory;
