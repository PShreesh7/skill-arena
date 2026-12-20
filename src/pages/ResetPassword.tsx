import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { KeyRound, ArrowRight, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import ArenaVisual from '@/components/arena/ArenaVisual';

const ResetPassword = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (active) setHasSession(Boolean(session));
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY' || session) {
        setHasSession(true);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      toast({ title: 'Password too short', description: 'Use at least 6 characters.', variant: 'destructive' });
      return;
    }
    if (password !== confirmPassword) {
      toast({ title: 'Passwords do not match', description: 'Please re-enter the same password.', variant: 'destructive' });
      return;
    }

    setSubmitting(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSubmitting(false);

    if (error) {
      toast({ title: 'Reset failed', description: error.message, variant: 'destructive' });
      return;
    }

    setDone(true);
    toast({ title: 'Password updated', description: 'You can now continue to Skill Arena.' });
  };

  return (
    <div className="auth-screen arena-entrance relative isolate min-h-screen overflow-hidden bg-background flex items-center justify-center p-5">
      <ArenaVisual variant="entrance" className="fixed inset-0 -z-20" />
      <div className="arena-entrance-scrim pointer-events-none fixed inset-0 -z-10" />

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="arena-auth-shell w-full max-w-md border border-accent/60 bg-background/90 p-6 backdrop-blur-xl sm:p-8"
      >
        {done ? (
          <div className="text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-full bg-accent/15 border border-accent/40 flex items-center justify-center">
              <CheckCircle2 className="w-7 h-7 text-accent" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-foreground">Password Updated</h1>
              <p className="text-sm text-muted-foreground mt-1">Your credentials have been refreshed.</p>
            </div>
            <Button className="w-full" onClick={() => navigate('/dashboard')}>
              Enter Arena <ArrowRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        ) : hasSession === false ? (
          <div className="text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-full bg-destructive/15 border border-destructive/40 flex items-center justify-center">
              <AlertCircle className="w-7 h-7 text-destructive" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-foreground">Invalid or Expired Link</h1>
              <p className="text-sm text-muted-foreground mt-1">
                Request a fresh password reset email from the sign-in screen.
              </p>
            </div>
            <Button asChild className="w-full">
              <Link to="/">Back to Sign In</Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="mb-6 flex items-center gap-2 border-b border-border pb-4 font-mono text-[10px] uppercase text-primary">
              <KeyRound className="size-3.5" /> Recovery terminal
            </div>
            <h1 className="font-display text-2xl font-bold text-foreground">Set New Password</h1>
            <p className="mb-6 mt-1 text-sm text-muted-foreground">Choose a strong password for your account.</p>

            <form onSubmit={handleReset} className="space-y-4">
              <div>
                <label htmlFor="new-password" className="mb-1.5 block text-xs font-bold uppercase text-foreground">
                  New Password
                </label>
                <input
                  id="new-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full border border-border bg-muted px-4 py-3 text-foreground placeholder:text-muted-foreground"
                  placeholder="••••••••"
                  minLength={6}
                  required
                />
              </div>
              <div>
                <label htmlFor="confirm-password" className="mb-1.5 block text-xs font-bold uppercase text-foreground">
                  Confirm Password
                </label>
                <input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full border border-border bg-muted px-4 py-3 text-foreground placeholder:text-muted-foreground"
                  placeholder="••••••••"
                  minLength={6}
                  required
                />
              </div>
              <Button type="submit" disabled={submitting || hasSession === null} className="w-full mt-2">
                {submitting ? <Loader2 className="size-4 animate-spin" /> : <>Update Password <ArrowRight className="size-4" /></>}
              </Button>
            </form>
            <div className="mt-5 text-center">
              <Link to="/" className="text-sm text-primary hover:underline">← Back to login</Link>
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
};

export default ResetPassword;
