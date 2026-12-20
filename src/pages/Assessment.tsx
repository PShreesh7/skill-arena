import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUser, type AssessmentOutcome } from '@/contexts/UserContext';
import { supabase } from '@/integrations/supabase/client';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, Brain, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

interface AssessmentQuestion {
  id: number;
  question: string;
  code?: string | null;
  options: string[];
  difficulty: 'easy' | 'medium' | 'hard';
  topic: string;
}

const Assessment = () => {
  const [questions, setQuestions] = useState<AssessmentQuestion[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentQ, setCurrentQ] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [submittedAnswer, setSubmittedAnswer] = useState<number | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [outcome, setOutcome] = useState<AssessmentOutcome | null>(null);
  const timerRef = useRef<number | null>(null);
  const { completeAssessment } = useUser();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingQuestions(true);
      setLoadError(null);
      const { data, error } = await supabase.rpc('get_assessment_questions');
      if (!active) return;
      if (error || !data || data.length === 0) {
        setLoadError(error?.message || 'Unable to load assessment questions. Make sure database migrations are applied.');
        setLoadingQuestions(false);
        return;
      }
      const mapped: AssessmentQuestion[] = data.map((row) => ({
        id: row.id,
        question: row.question,
        code: row.code,
        options: Array.isArray(row.options) ? row.options.map(String) : [],
        difficulty: (row.difficulty === 'easy' || row.difficulty === 'hard' ? row.difficulty : 'medium'),
        topic: row.topic,
      }));
      setQuestions(mapped);
      setAnswers(Array(mapped.length).fill(null));
      setLoadingQuestions(false);
    };
    void load();

    return () => {
      active = false;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleAnswer = (idx: number) => {
    if (submittedAnswer !== null || !questions[currentQ]) return;
    setSubmittedAnswer(idx);
    const nextAnswers = [...answers];
    nextAnswers[currentQ] = idx;
    setAnswers(nextAnswers);

    timerRef.current = window.setTimeout(async () => {
      if (currentQ < questions.length - 1) {
        setCurrentQ((q) => q + 1);
        setSubmittedAnswer(null);
      } else {
        setCalculating(true);
        try {
          const payload = nextAnswers.map((a) => (a === null ? -1 : a));
          const result = await completeAssessment(payload);
          if (result) {
            setOutcome(result);
          } else {
            navigate('/dashboard', { replace: true });
          }
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'Failed to grade assessment');
          setSubmittedAnswer(null);
        } finally {
          setCalculating(false);
        }
      }
    }, 450);
  };

  if (loadingQuestions) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-10 h-10 text-primary animate-spin" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-8">
        <div className="glass-card gradient-border p-8 max-w-md w-full text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-destructive mx-auto" />
          <h2 className="font-display text-xl font-bold text-foreground">Assessment Unavailable</h2>
          <p className="text-sm text-muted-foreground">{loadError}</p>
        </div>
      </div>
    );
  }

  if (calculating) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="text-center">
          <Loader2 className="w-16 h-16 text-primary animate-spin mx-auto mb-6" />
          <h2 className="font-display text-2xl font-bold text-foreground mb-2">Grading On Server</h2>
          <p className="text-muted-foreground">Calculating your verified ELO placement...</p>
        </motion.div>
      </div>
    );
  }

  if (outcome) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-8">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="glass-card gradient-border p-10 max-w-lg w-full text-center"
        >
          <div className="w-20 h-20 rounded-full bg-primary/20 flex items-center justify-center mx-auto mb-6 border border-primary/30">
            <Brain className="w-10 h-10 text-primary" />
          </div>
          <h2 className="font-display text-3xl font-bold text-foreground mb-2">Assessment Complete</h2>
          <p className="text-muted-foreground mb-8">Your placement rating has been verified</p>

          <div className="mb-8">
            <p className="text-sm text-muted-foreground mb-2">Starting ELO</p>
            <p className="stat-value text-6xl">{outcome.elo}</p>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-8">
            <div className="glass-card p-4 rounded-sm">
              <p className="text-sm text-muted-foreground">Correct</p>
              <p className="text-2xl font-bold text-accent">{outcome.correctCount}/{outcome.totalCount}</p>
            </div>
            <div className="glass-card p-4 rounded-sm">
              <p className="text-sm text-muted-foreground">Level</p>
              <p className="text-2xl font-bold text-secondary">{outcome.level}</p>
            </div>
          </div>

          <button
            onClick={() => navigate('/dashboard', { replace: true })}
            className="w-full py-3 bg-primary text-primary-foreground rounded-sm font-display font-semibold tracking-wider hover:bg-primary/90 transition-all flex items-center justify-center gap-2"
          >
            Enter Dashboard
            <ArrowRight className="w-4 h-4" />
          </button>
        </motion.div>
      </div>
    );
  }

  const q = questions[currentQ];
  if (!q) return null;

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-8">
      <div className="max-w-2xl w-full">
        <div className="mb-8">
          <div className="flex justify-between text-sm text-muted-foreground mb-2">
            <span>Question {currentQ + 1} of {questions.length}</span>
            <span className={`font-mono text-xs px-2 py-0.5 rounded-full ${
              q.difficulty === 'easy' ? 'bg-accent/20 text-accent' :
              q.difficulty === 'medium' ? 'bg-secondary/20 text-secondary' :
              'bg-destructive/20 text-destructive'
            }`}>
              {q.difficulty.toUpperCase()}
            </span>
          </div>
          <div className="h-2 bg-muted rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-primary rounded-full"
              initial={{ width: 0 }}
              animate={{ width: `${((currentQ + 1) / questions.length) * 100}%` }}
              transition={{ duration: 0.3 }}
            />
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={currentQ}
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -30 }}
            className="glass-card gradient-border p-8"
          >
            <span className="text-xs text-primary font-mono tracking-widest">{q.topic}</span>
            <h2 className="font-display text-xl font-bold text-foreground mt-3 mb-4">{q.question}</h2>

            {q.code && (
              <pre className="bg-muted p-4 rounded-sm text-sm font-mono text-foreground mb-6 overflow-x-auto border border-border">
                {q.code}
              </pre>
            )}

            <div className="space-y-3">
              {q.options.map((opt, idx) => {
                const isSelected = submittedAnswer === idx;
                return (
                  <button
                    key={idx}
                    onClick={() => handleAnswer(idx)}
                    disabled={submittedAnswer !== null}
                    className={`w-full p-4 rounded-sm border text-left transition-all flex items-center gap-3 ${
                      isSelected
                        ? 'border-primary bg-primary/15 text-primary'
                        : 'border-border bg-muted/50 text-foreground hover:border-primary/50 hover:bg-primary/5'
                    }`}
                  >
                    <span className="w-8 h-8 rounded-full border border-current flex items-center justify-center text-sm font-mono shrink-0">
                      {isSelected ? <CheckCircle2 className="w-5 h-5" /> : String.fromCharCode(65 + idx)}
                    </span>
                    <span className="font-mono text-sm">{opt}</span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};

export default Assessment;
