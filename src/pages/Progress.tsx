import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useUser } from '@/contexts/UserContext';
import { supabase } from '@/integrations/supabase/client';
import { motion } from 'framer-motion';
import { TrendingUp, BarChart3, Target, Loader2, Swords, BookOpen } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from 'recharts';

interface EloPoint {
  date: string;
  elo: number;
}

interface ConceptRow {
  concept: string;
  mastery: number;
}

const Progress = () => {
  const { user } = useUser();
  const [eloHistory, setEloHistory] = useState<EloPoint[]>([]);
  const [conceptProgress, setConceptProgress] = useState<ConceptRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let active = true;

    const load = async () => {
      setLoading(true);
      const [{ data: history }, { data: topics }, { data: prog }] = await Promise.all([
        supabase
          .from('elo_history')
          .select('elo, recorded_at')
          .eq('user_id', user.id)
          .order('recorded_at', { ascending: true })
          .limit(30),
        supabase.from('learning_topics').select('id, name').order('sort_order', { ascending: true }),
        supabase.from('user_topic_progress').select('topic_id, mastery').eq('user_id', user.id),
      ]);

      if (!active) return;

      const mappedHistory: EloPoint[] = (history ?? []).map((h) => ({
        date: new Date(h.recorded_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        elo: h.elo,
      }));
      setEloHistory(mappedHistory);

      const progMap = new Map((prog ?? []).map((p) => [p.topic_id, p.mastery]));
      setConceptProgress(
        (topics ?? []).map((t) => ({
          concept: t.name.length > 14 ? `${t.name.slice(0, 12)}…` : t.name,
          mastery: progMap.get(t.id) ?? 0,
        }))
      );
      setLoading(false);
    };

    void load();
    return () => { active = false; };
  }, [user]);

  if (!user) return null;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-foreground">My Progress</h1>
        <p className="text-muted-foreground mt-1">Live telemetry from your real battles and practice sessions</p>
      </div>

      {loading ? (
        <div className="glass-card p-12 flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
        </div>
      ) : (
        <>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass-card gradient-border p-6">
            <div className="flex items-center gap-3 mb-6">
              <TrendingUp className="w-5 h-5 text-primary" />
              <h2 className="font-display text-lg font-semibold text-foreground">ELO Rating History</h2>
            </div>
            {eloHistory.length === 0 ? (
              <div className="h-56 flex flex-col items-center justify-center text-center gap-3">
                <Swords className="w-10 h-10 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">No rating history yet. Complete a battle to start plotting your climb.</p>
                <Link to="/battle" className="text-sm font-semibold text-primary hover:underline">Go to Battle Mode →</Link>
              </div>
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={eloHistory}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="date" stroke="hsl(var(--muted-foreground))" fontSize={12} />
                    <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        background: 'hsl(var(--card))',
                        border: '1px solid hsl(var(--border))',
                        borderRadius: '4px',
                        color: 'hsl(var(--foreground))',
                        fontFamily: 'JetBrains Mono',
                        fontSize: '12px',
                      }}
                    />
                    <Line type="monotone" dataKey="elo" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ fill: 'hsl(var(--primary))', r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="glass-card gradient-border p-6">
            <div className="flex items-center gap-3 mb-6">
              <BarChart3 className="w-5 h-5 text-secondary" />
              <h2 className="font-display text-lg font-semibold text-foreground">Concept Mastery</h2>
            </div>
            {conceptProgress.length === 0 ? (
              <div className="h-56 flex flex-col items-center justify-center text-center gap-3">
                <BookOpen className="w-10 h-10 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">No topic progress recorded yet.</p>
                <Link to="/learning" className="text-sm font-semibold text-primary hover:underline">Start Learning →</Link>
              </div>
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={conceptProgress}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="concept" stroke="hsl(var(--muted-foreground))" fontSize={11} />
                    <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} domain={[0, 100]} />
                    <Tooltip
                      contentStyle={{
                        background: 'hsl(var(--card))',
                        border: '1px solid hsl(var(--border))',
                        borderRadius: '4px',
                        color: 'hsl(var(--foreground))',
                        fontFamily: 'JetBrains Mono',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="mastery" fill="hsl(var(--secondary))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </motion.div>

          {conceptProgress.length > 0 && (
            <div>
              <h2 className="font-display text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
                <Target className="w-5 h-5 text-accent" />
                Detailed Breakdown
              </h2>
              <div className="space-y-3">
                {conceptProgress.map((c, i) => (
                  <motion.div
                    key={c.concept}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className="glass-card p-4 flex items-center gap-4"
                  >
                    <p className="w-32 text-sm font-semibold text-foreground truncate">{c.concept}</p>
                    <div className="flex-1 h-3 bg-muted rounded-full overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${c.mastery}%` }}
                        transition={{ duration: 0.6, delay: i * 0.05 }}
                        className={`h-full rounded-full ${c.mastery >= 80 ? 'bg-accent' : c.mastery >= 50 ? 'bg-secondary' : 'bg-primary'}`}
                      />
                    </div>
                    <span className="text-sm font-mono text-muted-foreground w-12 text-right">{c.mastery}%</span>
                  </motion.div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default Progress;
