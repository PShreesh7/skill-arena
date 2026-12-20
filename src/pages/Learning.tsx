import { useState, useEffect, useCallback, useRef } from 'react';
import { useUser } from '@/contexts/UserContext';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, RotateCcw, Lightbulb, Lock, ArrowRight, XCircle, Loader2, Sparkles } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface Topic {
  id: string;
  name: string;
  category: string;
  description: string;
  mastery: number;
  status: 'locked' | 'available' | 'in-progress' | 'mastered';
  suggestedByAI: boolean;
  prerequisiteTopicId: string | null;
}

interface PracticeQuestion {
  question: string;
  code?: string;
  options: string[];
  correctIndex: number;
}

const statusStyles = {
  mastered: 'border-accent/40 bg-accent/5',
  'in-progress': 'border-secondary/40 bg-secondary/5',
  available: 'border-primary/40 bg-primary/5',
  locked: 'border-border/30 bg-muted/20 opacity-60',
};

const Learning = () => {
  const { user, refreshProfile } = useUser();
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loadingTopics, setLoadingTopics] = useState(true);
  const [selectedTopic, setSelectedTopic] = useState<Topic | null>(null);

  // Practice quiz state
  const [practiceMode, setPracticeMode] = useState(false);
  const [practiceQuestions, setPracticeQuestions] = useState<PracticeQuestion[]>([]);
  const [currentQ, setCurrentQ] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [quizDone, setQuizDone] = useState(false);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [savingResult, setSavingResult] = useState(false);
  const [rewardTokens, setRewardTokens] = useState(0);
  const timerRef = useRef<number | null>(null);

  const loadTopics = useCallback(async () => {
    if (!user) return;
    setLoadingTopics(true);
    const [{ data: topicRows, error: tErr }, { data: progRows }] = await Promise.all([
      supabase.from('learning_topics').select('*').order('sort_order', { ascending: true }),
      supabase.from('user_topic_progress').select('*').eq('user_id', user.id),
    ]);

    if (tErr || !topicRows) {
      toast.error(tErr?.message || 'Failed to load topics');
      setLoadingTopics(false);
      return;
    }

    const progressMap = new Map((progRows ?? []).map((p) => [p.topic_id, p]));
    const merged: Topic[] = topicRows.map((row) => {
      const prog = progressMap.get(row.id);
      const prereqProg = row.prerequisite_topic_id ? progressMap.get(row.prerequisite_topic_id) : undefined;
      const isLocked = Boolean(row.prerequisite_topic_id) && (prereqProg?.mastery ?? 0) < 50;
      const mastery = prog?.mastery ?? 0;
      const status: Topic['status'] = isLocked
        ? 'locked'
        : mastery >= 100
        ? 'mastered'
        : mastery > 0
        ? 'in-progress'
        : 'available';

      return {
        id: row.id,
        name: row.name,
        category: row.category,
        description: row.description,
        mastery,
        status,
        suggestedByAI: row.suggested_by_ai,
        prerequisiteTopicId: row.prerequisite_topic_id,
      };
    });

    setTopics(merged);
    setLoadingTopics(false);
  }, [user]);

  useEffect(() => {
    void loadTopics();
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [loadTopics]);

  const startPractice = useCallback(async (topic: Topic) => {
    setLoadingQuestions(true);
    setPracticeMode(true);
    setCurrentQ(0);
    setSelectedAnswer(null);
    setCorrectCount(0);
    setQuizDone(false);
    setRewardTokens(0);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Please log in first');

      const { data, error } = await supabase.functions.invoke('battle-questions', {
        body: { mode: 'practice', topic: topic.name, questionCount: 3 },
      });

      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(String(data.error));

      const raw = Array.isArray(data?.questions) ? data.questions : [];
      const questions: PracticeQuestion[] = raw.map((q: Record<string, unknown>) => ({
        question: String(q.question ?? ''),
        code: typeof q.code === 'string' ? q.code : undefined,
        options: Array.isArray(q.options) ? q.options.map(String) : [],
        correctIndex: Number(q.correctIndex ?? 0),
      }));

      if (questions.length === 0) throw new Error('No questions generated');
      setPracticeQuestions(questions);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load questions');
      setPracticeMode(false);
    } finally {
      setLoadingQuestions(false);
    }
  }, []);

  const handlePracticeAnswer = (idx: number) => {
    if (selectedAnswer !== null || !practiceQuestions[currentQ]) return;
    setSelectedAnswer(idx);
    const isCorrect = idx === practiceQuestions[currentQ].correctIndex;
    const nextCorrect = correctCount + (isCorrect ? 1 : 0);
    if (isCorrect) setCorrectCount(nextCorrect);

    timerRef.current = window.setTimeout(async () => {
      if (currentQ < practiceQuestions.length - 1) {
        setCurrentQ((q) => q + 1);
        setSelectedAnswer(null);
      } else {
        setQuizDone(true);
        if (selectedTopic) {
          setSavingResult(true);
          const { data, error } = await supabase.rpc('record_learning_practice', {
            p_topic_id: selectedTopic.id,
            p_correct: nextCorrect,
            p_total: practiceQuestions.length,
          });
          setSavingResult(false);
          if (error) {
            toast.error(error.message);
          } else {
            const row = Array.isArray(data) ? data[0] : data;
            if (row) {
              setRewardTokens(row.tokens_awarded);
              toast.success(`Progress saved! +${row.tokens_awarded} CC Tokens`);
            }
            await Promise.all([loadTopics(), refreshProfile()]);
          }
        }
      }
    }, 1000);
  };

  const closePractice = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    setPracticeMode(false);
    setPracticeQuestions([]);
    setSelectedTopic(null);
  };

  if (!user) return null;

  const weakAreas = topics.filter((t) => t.mastery > 0 && t.mastery < 60 && t.status !== 'locked');
  const suggested = topics.filter((t) => t.suggestedByAI && t.status !== 'locked');

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-foreground">Learning Mode</h1>
        <p className="text-muted-foreground mt-1">Topic-focused AI practice with persistent mastery tracking</p>
      </div>

      {loadingTopics ? (
        <div className="glass-card p-10 flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
        </div>
      ) : (
        <>
          {suggested.length > 0 && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass-card gradient-border p-6">
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-sm bg-primary/20 flex items-center justify-center shrink-0">
                  <Lightbulb className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <h3 className="font-display font-semibold text-foreground mb-1">Recommended Next</h3>
                  <p className="text-sm text-muted-foreground mb-3">
                    Calibrated to your ELO ({user.elo}). Pick a topic to earn XP & CC Tokens:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {suggested.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setSelectedTopic(t)}
                        className="px-3 py-1.5 rounded-sm bg-primary/10 border border-primary/30 text-primary text-sm font-medium hover:bg-primary/20 transition-colors"
                      >
                        {t.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {weakAreas.length > 0 && (
            <div>
              <h2 className="font-display text-lg font-semibold text-foreground mb-3 flex items-center gap-2">
                <RotateCcw className="w-5 h-5 text-secondary" />
                Weak Areas — Practice Recommended
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {weakAreas.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setSelectedTopic(t)}
                    className="glass-card-hover p-4 text-left flex items-center gap-4"
                  >
                    <div className="flex-1">
                      <p className="font-semibold text-foreground">{t.name}</p>
                      <p className="text-xs text-muted-foreground">{t.category}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-mono text-secondary font-bold">{t.mastery}%</p>
                      <div className="w-20 h-1.5 bg-muted rounded-full mt-1">
                        <div className="h-full bg-secondary rounded-full" style={{ width: `${t.mastery}%` }} />
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <h2 className="font-display text-lg font-semibold text-foreground mb-3">All Topics</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {topics.map((t, i) => (
                <motion.button
                  key={t.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                  onClick={() => t.status !== 'locked' && setSelectedTopic(t)}
                  disabled={t.status === 'locked'}
                  className={`p-4 rounded-sm border text-left transition-all ${statusStyles[t.status]} ${
                    t.status !== 'locked' ? 'hover:scale-[1.02] cursor-pointer' : 'cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-start justify-between mb-3">
                    <span className="text-xs font-mono text-muted-foreground">{t.category}</span>
                    {t.status === 'mastered' && <CheckCircle2 className="w-4 h-4 text-accent" />}
                    {t.status === 'locked' && <Lock className="w-4 h-4 text-muted-foreground" />}
                    {t.suggestedByAI && t.status !== 'locked' && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-primary/20 text-primary">AI Pick</span>
                    )}
                  </div>
                  <p className="font-semibold text-foreground mb-1">{t.name}</p>
                  <p className="text-xs text-muted-foreground mb-3">{t.description}</p>
                  <div className="h-1.5 bg-muted rounded-full">
                    <div
                      className={`h-full rounded-full ${t.mastery === 100 ? 'bg-accent' : t.mastery > 0 ? 'bg-secondary' : 'bg-muted'}`}
                      style={{ width: `${t.mastery}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {t.status === 'locked' ? 'Reach 50% mastery on prerequisite to unlock' : `${t.mastery}% mastery`}
                  </p>
                </motion.button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Topic detail modal */}
      {selectedTopic && !practiceMode && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-50 p-6" onClick={() => setSelectedTopic(null)}>
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={(e) => e.stopPropagation()}
            className="glass-card gradient-border p-8 max-w-md w-full"
          >
            <span className="text-xs font-mono text-primary tracking-widest">{selectedTopic.category}</span>
            <h2 className="font-display text-2xl font-bold text-foreground mt-2 mb-2">{selectedTopic.name}</h2>
            <p className="text-muted-foreground text-sm mb-6">{selectedTopic.description}</p>
            <div className="h-2 bg-muted rounded-full mb-2">
              <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${selectedTopic.mastery}%` }} />
            </div>
            <p className="text-xs text-muted-foreground mb-6">{selectedTopic.mastery}% mastery</p>
            <div className="flex gap-3">
              <button
                onClick={() => void startPractice(selectedTopic)}
                className="flex-1 py-3 bg-primary text-primary-foreground rounded-sm font-display font-semibold text-sm tracking-wider hover:bg-primary/90 transition-all flex items-center justify-center gap-2"
              >
                {selectedTopic.mastery === 0 ? 'Start Practice' : 'Continue Practice'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => setSelectedTopic(null)}
                className="px-4 py-3 bg-muted text-muted-foreground rounded-sm text-sm hover:text-foreground transition-colors"
              >
                Close
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Practice quiz modal */}
      {practiceMode && selectedTopic && (
        <div className="fixed inset-0 bg-background/85 backdrop-blur-sm flex items-center justify-center z-50 p-6">
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="glass-card gradient-border p-8 max-w-xl w-full">
            {loadingQuestions && (
              <div className="text-center py-8 space-y-3">
                <Loader2 className="w-10 h-10 text-primary animate-spin mx-auto" />
                <p className="text-sm text-muted-foreground">Generating {selectedTopic.name} questions...</p>
              </div>
            )}

            {!loadingQuestions && !quizDone && practiceQuestions[currentQ] && (
              <>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-mono text-primary tracking-widest">{selectedTopic.name}</span>
                  <span className="text-xs font-mono text-muted-foreground">{currentQ + 1}/{practiceQuestions.length}</span>
                </div>
                <div className="flex gap-1.5 mb-6">
                  {practiceQuestions.map((_, i) => (
                    <div key={i} className={`h-1.5 flex-1 rounded-full ${i < currentQ ? 'bg-accent' : i === currentQ ? 'bg-primary' : 'bg-muted'}`} />
                  ))}
                </div>
                <AnimatePresence mode="wait">
                  <motion.div key={currentQ} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
                    <h3 className="font-display text-base font-bold text-foreground mb-4">{practiceQuestions[currentQ].question}</h3>
                    {practiceQuestions[currentQ].code && (
                      <pre className="bg-muted p-3 rounded-sm text-sm font-mono text-foreground mb-4 overflow-x-auto border border-border whitespace-pre-wrap">
                        {practiceQuestions[currentQ].code}
                      </pre>
                    )}
                    <div className="space-y-2">
                      {practiceQuestions[currentQ].options.map((opt, idx) => {
                        const showFeedback = selectedAnswer !== null;
                        const isCorrect = idx === practiceQuestions[currentQ].correctIndex;
                        const isSelected = selectedAnswer === idx;
                        return (
                          <button
                            key={idx}
                            onClick={() => handlePracticeAnswer(idx)}
                            disabled={selectedAnswer !== null}
                            className={`w-full p-3 rounded-sm border text-left transition-all flex items-center gap-3 text-sm ${
                              showFeedback && isCorrect
                                ? 'border-accent bg-accent/10 text-accent'
                                : showFeedback && isSelected && !isCorrect
                                ? 'border-destructive bg-destructive/10 text-destructive'
                                : 'border-border bg-muted/50 text-foreground hover:border-primary/50 hover:bg-primary/5'
                            }`}
                          >
                            <span className="w-7 h-7 rounded-full border border-current flex items-center justify-center text-xs font-mono shrink-0">
                              {showFeedback && isCorrect ? <CheckCircle2 className="w-4 h-4" /> :
                               showFeedback && isSelected ? <XCircle className="w-4 h-4" /> :
                               String.fromCharCode(65 + idx)}
                            </span>
                            <span className="font-mono">{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </>
            )}

            {quizDone && (
              <div className="text-center space-y-4">
                <CheckCircle2 className="w-12 h-12 text-accent mx-auto" />
                <h3 className="font-display text-xl font-bold text-foreground">Practice Complete!</h3>
                <p className="text-muted-foreground text-sm">You got {correctCount}/{practiceQuestions.length} correct</p>
                {savingResult ? (
                  <p className="text-xs text-muted-foreground font-mono">Saving mastery...</p>
                ) : rewardTokens > 0 ? (
                  <p className="text-sm font-mono text-secondary inline-flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" /> +{rewardTokens} CC Tokens earned
                  </p>
                ) : null}
                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => void startPractice(selectedTopic)}
                    className="flex-1 py-3 bg-primary text-primary-foreground rounded-sm font-display font-semibold text-sm hover:bg-primary/90 transition-all"
                  >
                    Practice Again
                  </button>
                  <button
                    onClick={closePractice}
                    className="px-4 py-3 bg-muted text-muted-foreground rounded-sm text-sm hover:text-foreground transition-colors"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </div>
  );
};

export default Learning;
