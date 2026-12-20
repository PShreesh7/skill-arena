import { useEffect, useState } from 'react';
import { useUser } from '@/contexts/UserContext';
import { supabase } from '@/integrations/supabase/client';
import { motion } from 'framer-motion';
import {
  Coins, BookOpen, Brain, BarChart3, Cpu, Sparkles,
  Lock, CheckCircle, GraduationCap, Zap, Loader2, type LucideIcon,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface ShopItem {
  id: string;
  name: string;
  description: string;
  cost: number;
  category: 'course' | 'expert';
  iconKey: string;
}

const iconMap: Record<string, LucideIcon> = {
  'bar-chart': BarChart3,
  cpu: Cpu,
  brain: Brain,
  sparkles: Sparkles,
  zap: Zap,
  'graduation-cap': GraduationCap,
};

const TokenShop = () => {
  const { user, refreshProfile } = useUser();
  const { toast } = useToast();
  const [items, setItems] = useState<ShopItem[]>([]);
  const [unlockedIds, setUnlockedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [purchasingId, setPurchasingId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;

    const load = async () => {
      setLoading(true);
      const [{ data: shopRows }, { data: unlockRows }] = await Promise.all([
        supabase.from('shop_items').select('*').order('sort_order', { ascending: true }),
        supabase.from('user_unlocks').select('item_id').eq('user_id', user.id),
      ]);
      if (!active) return;
      setItems(
        (shopRows ?? []).map((row) => ({
          id: row.id,
          name: row.name,
          description: row.description,
          cost: row.cost,
          category: row.category === 'expert' ? 'expert' : 'course',
          iconKey: row.icon_key,
        }))
      );
      setUnlockedIds((unlockRows ?? []).map((u) => u.item_id));
      setLoading(false);
    };

    void load();
    return () => { active = false; };
  }, [user]);

  if (!user) return null;

  const tokenBalance = user.tokens;

  const handleUnlock = async (item: ShopItem) => {
    if (unlockedIds.includes(item.id) || purchasingId) return;
    if (tokenBalance < item.cost) {
      toast({
        title: 'Not enough tokens',
        description: `You need ${item.cost - tokenBalance} more CC Tokens.`,
        variant: 'destructive',
      });
      return;
    }

    setPurchasingId(item.id);
    const { error } = await supabase.rpc('purchase_shop_item', { p_item_id: item.id });
    setPurchasingId(null);

    if (error) {
      toast({ title: 'Purchase failed', description: error.message, variant: 'destructive' });
      return;
    }

    setUnlockedIds((prev) => [...prev, item.id]);
    await refreshProfile();
    toast({ title: 'Unlocked!', description: `${item.name} is permanently unlocked on your account.` });
  };

  const renderGrid = (list: ShopItem[], tone: 'primary' | 'secondary') => (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {list.map((item, i) => {
        const Icon = iconMap[item.iconKey] ?? Sparkles;
        const unlocked = unlockedIds.includes(item.id);
        const busy = purchasingId === item.id;

        return (
          <motion.div
            key={item.id}
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            className={`p-5 rounded-sm border transition-all ${
              unlocked ? 'border-accent/40 bg-accent/5' : 'border-border/50 bg-card/40 hover:border-primary/30'
            }`}
          >
            <div className="flex items-start justify-between mb-3">
              <div className={`w-12 h-12 rounded-sm flex items-center justify-center border ${
                tone === 'secondary' ? 'bg-secondary/10 border-secondary/20' : 'bg-primary/10 border-primary/20'
              }`}>
                <Icon className={`w-6 h-6 ${tone === 'secondary' ? 'text-secondary' : 'text-primary'}`} />
              </div>
              {unlocked ? (
                <span className="flex items-center gap-1 text-xs text-accent font-mono">
                  <CheckCircle className="w-3.5 h-3.5" /> Unlocked
                </span>
              ) : (
                <span className="flex items-center gap-1 text-xs text-primary font-mono">
                  <Coins className="w-3.5 h-3.5" /> {item.cost} CC
                </span>
              )}
            </div>
            <h3 className="font-display font-semibold text-foreground text-sm">{item.name}</h3>
            <p className="text-sm text-muted-foreground mt-1">{item.description}</p>
            {!unlocked && (
              <button
                onClick={() => void handleUnlock(item)}
                disabled={busy}
                className="mt-4 w-full py-2 rounded-sm text-sm font-medium bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
                {busy ? 'Unlocking...' : `Unlock for ${item.cost} CC`}
              </button>
            )}
          </motion.div>
        );
      })}
    </div>
  );

  const expertItems = items.filter((c) => c.category === 'expert');
  const courseItems = items.filter((c) => c.category === 'course');

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-foreground">Token Shop</h1>
        <p className="text-muted-foreground mt-1">Spend CC Tokens (separate from XP) to permanently unlock content</p>
      </div>

      <div className="glass-card gradient-border p-6 flex flex-wrap items-center gap-5">
        <div className="w-14 h-14 rounded-sm bg-primary/15 flex items-center justify-center border border-primary/20">
          <Coins className="w-7 h-7 text-primary" />
        </div>
        <div>
          <p className="text-sm text-muted-foreground">Your CC Token Balance</p>
          <p className="stat-value text-4xl">{tokenBalance.toLocaleString()}</p>
        </div>
        <div className="sm:ml-auto sm:text-right">
          <p className="text-xs text-muted-foreground">Total XP: <span className="font-mono text-foreground">{user.xp.toLocaleString()}</span></p>
          <p className="text-sm text-accent font-medium">Earn CC Tokens in battles & lessons</p>
        </div>
      </div>

      {loading ? (
        <div className="glass-card p-10 flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
        </div>
      ) : (
        <>
          <div>
            <h2 className="font-display text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
              <Zap className="w-5 h-5 text-secondary" /> Expert Content
            </h2>
            {renderGrid(expertItems, 'secondary')}
          </div>

          <div>
            <h2 className="font-display text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-primary" /> Premium Courses
            </h2>
            {renderGrid(courseItems, 'primary')}
          </div>
        </>
      )}
    </div>
  );
};

export default TokenShop;
