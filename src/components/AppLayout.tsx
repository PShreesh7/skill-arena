import { useEffect, useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import AppSidebar from './AppSidebar';
import { SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { useUser } from '@/contexts/UserContext';
import { supabase } from '@/integrations/supabase/client';
import { Activity, Coins, Gauge, Users } from 'lucide-react';
import ArenaPageBanner from './arena/ArenaPageBanner';

const AppLayout = () => {
  const { user } = useUser();
  const navigate = useNavigate();
  const [liveCount, setLiveCount] = useState(0);
  const [queueCount, setQueueCount] = useState(0);

  // Real live telemetry from Supabase (active matches + matchmaking queue)
  useEffect(() => {
    if (!user) return;
    let active = true;

    const loadTelemetry = async () => {
      const [{ count: matchesCount }, { count: qCount }] = await Promise.all([
        supabase.from('battle_rooms').select('id', { count: 'exact', head: true }).eq('status', 'in_progress'),
        supabase.from('matchmaking_queue').select('id', { count: 'exact', head: true }),
      ]);
      if (!active) return;
      setLiveCount(matchesCount ?? 0);
      setQueueCount(qCount ?? 0);
    };

    void loadTelemetry();

    const ch = supabase
      .channel(`global-telemetry-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'battle_rooms' }, () => void loadTelemetry())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matchmaking_queue' }, () => void loadTelemetry())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'battle_invites' }, (payload) => {
        const inv = payload.new as { receiver_user_id?: string; receiver_code?: string; sender_username?: string };
        const isForMe =
          inv.receiver_user_id === user.id ||
          (user.inviteCode && inv.receiver_code?.toUpperCase() === user.inviteCode.toUpperCase());
        if (!isForMe) return;
        toast(`${inv.sender_username ?? 'A player'} challenged you to a battle!`, {
          action: { label: 'View Invite', onClick: () => navigate('/battle?tab=invite') },
          duration: 10000,
        });
      })
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(ch);
    };
  }, [user, navigate]);

  const tickerText = `SKILL ARENA // LIVE MATCHES: ${liveCount} • IN QUEUE: ${queueCount} • ${
    user ? `AGENT: ${user.username.toUpperCase()} • ELO: ${user.elo} • WIN STREAK: ${user.streak}` : 'INITIALIZING'
  } • `;

  return (
    <SidebarProvider defaultOpen>
      <div className="flex min-h-screen w-full overflow-hidden bg-background">
        <AppSidebar />
        <div className="relative flex h-screen min-w-0 flex-1 flex-col overflow-hidden">
          <div className="h-7 shrink-0 overflow-hidden border-b border-primary/20 bg-primary/5 text-[10px] font-bold uppercase text-primary">
            <div className="telemetry-scroll flex h-full w-max items-center whitespace-nowrap">
              <span className="px-4">{tickerText}</span>
              <span className="px-4" aria-hidden="true">{tickerText}</span>
            </div>
          </div>
          <header className="flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card/70 px-4 py-2 backdrop-blur-xl lg:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <SidebarTrigger className="border-primary/30 bg-primary/5 text-primary" />
              <div className="min-w-0">
                <p className="font-display text-xs font-bold text-foreground sm:text-sm md:text-base">
                  {user ? `${user.username} // Level ${user.level}` : 'Skill Arena'}
                </p>
                <p className="telemetry-label hidden sm:block">
                  {liveCount > 0 ? `${liveCount} active match${liveCount === 1 ? '' : 'es'} online` : 'Arena standing by'}
                </p>
              </div>
            </div>
            {user && (
              <div className="flex w-full flex-wrap gap-px overflow-hidden border border-border bg-border sm:w-auto">
                <div className="flex items-center gap-2 bg-background px-3 py-2">
                  <Gauge className="size-3.5 text-secondary" />
                  <span className="telemetry-label">ELO</span>
                  <b className="text-xs text-secondary">{user.elo.toLocaleString()}</b>
                </div>
                <div className="flex items-center gap-2 bg-background px-3 py-2">
                  <Coins className="size-3.5 text-accent" />
                  <span className="telemetry-label">CC</span>
                  <b className="text-xs text-accent">{user.tokens.toLocaleString()}</b>
                </div>
                <div className="hidden items-center gap-2 bg-background px-3 py-2 xl:flex">
                  <Activity className="size-3.5 text-primary" />
                  <span className="telemetry-label">LIVE</span>
                  <b className="text-xs text-primary">{liveCount}</b>
                </div>
                <div className="hidden items-center gap-2 bg-background px-3 py-2 xl:flex">
                  <Users className="size-3.5 text-glow-purple" />
                  <span className="telemetry-label">QUEUE</span>
                  <b className="text-xs text-glow-purple">{queueCount}</b>
                </div>
              </div>
            )}
          </header>
          <main className="arena-interior scanline mx-auto w-full max-w-[1500px] flex-1 overflow-y-auto p-4 scroll-smooth md:p-6 lg:p-8">
            <ArenaPageBanner />
            <Outlet />
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
};

export default AppLayout;
