import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useUser } from '@/contexts/UserContext';
import { supabase } from '@/integrations/supabase/client';
import { motion } from 'framer-motion';
import {
  Coins, BookOpen, Brain, BarChart3, Cpu, Sparkles,
  Lock, CheckCircle, GraduationCap, Zap, Loader2,
  Shield, Terminal, Flame, Award, Crown, Gem,
  Package, ShoppingBag, type LucideIcon,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import type { ShopCategory, ShopRarity } from '@/components/arena/ShopVault3D';

const ShopVault3D = lazy(() => import('@/components/arena/ShopVault3D'));

interface ShopItem {
  id: string;
  name: string;
  description: string;
  cost: number;
  category: ShopCategory;
  rarity: ShopRarity;
  badgeLabel: string;
  iconKey: string;
}

interface OwnedEntry {
  itemId: string;
  costPaid: number;
  unlockedAt: string;
  equipped: boolean;
}

const iconMap: Record<string, LucideIcon> = {
  'bar-chart': BarChart3,
  cpu: Cpu,
  brain: Brain,
  sparkles: Sparkles,
  zap: Zap,
  'graduation-cap': GraduationCap,
  shield: Shield,
  terminal: Terminal,
  flame: Flame,
  award: Award,
  crown: Crown,
  gem: Gem,
};

const rarityStyle: Record<ShopRarity, string> = {
  common: 'text-accent border-accent/40 bg-accent/10',
  rare: 'text-primary border-primary/40 bg-primary/10',
  epic: 'text-glow-purple border-glow-purple/40 bg-glow-purple/10',
  legendary: 'text-secondary border-secondary/40 bg-secondary/10',
};

const categoryFilters: { id: 'all' | ShopCategory; label: string }[] = [
  { id: 'all', label: 'All Items' },
  { id: 'cosmetic', label: 'Cosmetics' },
  { id: 'boost', label: 'Boosts' },
  { id: 'expert', label: 'Expert Packs' },
  { id: 'course', label: 'Courses' },
];

const toCategory = (v: string): ShopCategory =>
  v === 'expert' || v === 'cosmetic' || v === 'boost' ? v : 'course';

const toRarity = (v: string): ShopRarity =>
  v === 'common' || v === 'epic' || v === 'legendary' ? v : 'rare';

const TokenShop = () => {
  const { user, refreshProfile } = useUser();
  const { toast } = useToast();
  const [tab, setTab] = useState<'store' | 'inventory'>('store');
  const [filter, setFilter] = useState<'all' | ShopCategory>('all');
  const [items, setItems] = useState<ShopItem[]>([]);
  const [ownedMap, setOwnedMap] = useState<Map<string, OwnedEntry>>(new Map());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadShop = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const [{ data: shopRows }, { data: unlockRows }] = await Promise.all([
      supabase.from('shop_items').select('*').order('sort_order', { ascending: true }),
      supabase.from('user_unlocks').select('item_id, cost_paid, unlocked_at, equipped').eq('user_id', user.id),
    ]);

    const mappedItems: ShopItem[] = (shopRows ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      cost: row.cost,
      category: toCategory(row.category),
      rarity: toRarity(row.rarity),
      badgeLabel: row.badge_label ?? row.category.toUpperCase(),
      iconKey: row.icon_key,
    }));
    setItems(mappedItems);
    setSelectedId((prev) => prev ?? mappedItems[0]?.id ?? null);

    const nextOwned = new Map<string, OwnedEntry>();
    for (const u of unlockRows ?? []) {
      nextOwned.set(u.item_id, {
        itemId: u.item_id,
        costPaid: u.cost_paid,
        unlockedAt: u.unlocked_at,
        equipped: Boolean(u.equipped),
      });
    }
    setOwnedMap(nextOwned);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void loadShop();
  }, [loadShop]);

  if (!user) return null;

  const tokenBalance = user.tokens;
  const selectedItem = items.find((i) => i.id === selectedId) ?? items[0] ?? null;
  const selectedOwned = selectedItem ? ownedMap.get(selectedItem.id) : undefined;

  const handlePurchase = async (item: ShopItem) => {
    if (ownedMap.has(item.id) || busyId) return;
    if (tokenBalance < item.cost) {
      toast({
        title: 'Not enough CC Tokens',
        description: `You need ${item.cost - tokenBalance} more CC Tokens.`,
        variant: 'destructive',
      });
      return;
    }

    setBusyId(item.id);
    const { error } = await supabase.rpc('purchase_shop_item', { p_item_id: item.id });
    setBusyId(null);

    if (error) {
      toast({ title: 'Purchase failed', description: error.message, variant: 'destructive' });
      return;
    }

    await Promise.all([loadShop(), refreshProfile()]);
    toast({ title: 'Acquired!', description: `${item.name} is now in your Inventory.` });
  };

  const handleToggleEquip = async (item: ShopItem, equip: boolean) => {
    if (busyId) return;
    setBusyId(item.id);
    const { error } = await supabase.rpc('equip_inventory_item', {
      p_item_id: item.id,
      p_equip: equip,
    });
    setBusyId(null);

    if (error) {
      toast({ title: 'Equip failed', description: error.message, variant: 'destructive' });
      return;
    }

    await loadShop();
    toast({
      title: equip ? 'Equipped' : 'Unequipped',
      description: equip ? `${item.name} is now active in your loadout.` : `${item.name} moved back to storage.`,
    });
  };

  const filteredItems = filter === 'all' ? items : items.filter((i) => i.category === filter);
  const ownedItems = items.filter((i) => ownedMap.has(i.id));
  const equippedItems = ownedItems.filter((i) => ownedMap.get(i.id)?.equipped);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-foreground">CC Token Vault</h1>
          <p className="text-muted-foreground mt-1">Circuit Rush 3D store & personal inventory loadout</p>
        </div>
        <div className="glass-card px-5 py-3 flex items-center gap-4 border border-primary/30">
          <Coins className="w-6 h-6 text-secondary" />
          <div>
            <p className="text-[10px] font-mono uppercase text-muted-foreground">Balance</p>
            <p className="font-display text-xl font-bold text-secondary">{tokenBalance.toLocaleString()} CC</p>
          </div>
          <div className="h-8 w-px bg-border" />
          <div>
            <p className="text-[10px] font-mono uppercase text-muted-foreground">Owned</p>
            <p className="font-display text-xl font-bold text-accent">{ownedItems.length}/{items.length}</p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="glass-card p-12 flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
        </div>
      ) : (
        <>
          {/* Interactive 3D Vault Showcase */}
          {selectedItem && (
            <Suspense
              fallback={
                <div className="h-[340px] sm:h-[380px] w-full border border-primary/35 bg-card/80 rounded-sm flex items-center justify-center">
                  <Loader2 className="w-8 h-8 text-primary animate-spin" />
                </div>
              }
            >
              <ShopVault3D
                itemName={selectedItem.name}
                category={selectedItem.category}
                rarity={selectedItem.rarity}
                cost={selectedItem.cost}
                owned={Boolean(selectedOwned)}
                equipped={Boolean(selectedOwned?.equipped)}
                busy={busyId === selectedItem.id}
                canAfford={tokenBalance >= selectedItem.cost}
                onAction={() => {
                  if (selectedOwned) {
                    void handleToggleEquip(selectedItem, !selectedOwned.equipped);
                  } else {
                    void handlePurchase(selectedItem);
                  }
                }}
              />
            </Suspense>
          )}

          {/* Store / Inventory Tabs */}
          <Tabs value={tab} onValueChange={(v) => setTab(v === 'inventory' ? 'inventory' : 'store')}>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <TabsList className="h-auto gap-1">
                <TabsTrigger value="store" className="gap-2 px-4 py-2">
                  <ShoppingBag className="size-4" /> Store ({items.length})
                </TabsTrigger>
                <TabsTrigger value="inventory" className="gap-2 px-4 py-2">
                  <Package className="size-4" /> Inventory ({ownedItems.length})
                </TabsTrigger>
              </TabsList>

              {tab === 'store' && (
                <div className="flex flex-wrap gap-1.5">
                  {categoryFilters.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setFilter(c.id)}
                      className={`px-3 py-1.5 rounded-sm font-mono text-[11px] uppercase border transition-all ${
                        filter === c.id
                          ? 'border-primary bg-primary/15 text-primary font-bold'
                          : 'border-border text-muted-foreground hover:text-foreground hover:border-primary/40'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <TabsContent value="store" className="mt-0">
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredItems.map((item, i) => {
                  const Icon = iconMap[item.iconKey] ?? Sparkles;
                  const owned = ownedMap.get(item.id);
                  const isSelected = selectedItem?.id === item.id;
                  const busy = busyId === item.id;

                  return (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.03 }}
                      onClick={() => setSelectedId(item.id)}
                      className={`cursor-pointer p-5 rounded-sm border transition-all flex flex-col ${
                        isSelected
                          ? 'border-primary bg-primary/10 shadow-[0_0_24px_-10px_hsl(var(--primary)/0.6)]'
                          : owned
                          ? 'border-accent/40 bg-accent/5'
                          : 'border-border/60 bg-card/50 hover:border-primary/40'
                      }`}
                    >
                      <div className="flex items-start justify-between mb-3">
                        <div className={`w-11 h-11 rounded-sm flex items-center justify-center border ${rarityStyle[item.rarity]}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <span className={`font-mono text-[10px] uppercase font-bold px-2 py-0.5 border rounded-sm ${rarityStyle[item.rarity]}`}>
                            {item.rarity}
                          </span>
                          <span className="font-mono text-[10px] uppercase text-muted-foreground">{item.badgeLabel}</span>
                        </div>
                      </div>
                      <h3 className="font-display font-semibold text-foreground text-sm">{item.name}</h3>
                      <p className="text-xs text-muted-foreground mt-1 flex-1">{item.description}</p>
                      <div className="mt-4 flex items-center justify-between gap-2">
                        {owned ? (
                          <span className="flex items-center gap-1.5 text-xs text-accent font-mono font-bold">
                            <CheckCircle className="w-3.5 h-3.5" /> {owned.equipped ? 'EQUIPPED' : 'OWNED'}
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 text-xs text-secondary font-mono font-bold">
                            <Coins className="w-3.5 h-3.5" /> {item.cost} CC
                          </span>
                        )}
                        {!owned ? (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); void handlePurchase(item); }}
                            disabled={busy || tokenBalance < item.cost}
                            className="px-3 py-1.5 rounded-sm text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40 flex items-center gap-1.5"
                          >
                            {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Lock className="w-3 h-3" />}
                            Buy
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); void handleToggleEquip(item, !owned.equipped); }}
                            disabled={busy}
                            className="px-3 py-1.5 rounded-sm text-xs font-semibold border border-accent/40 text-accent hover:bg-accent/15 disabled:opacity-40"
                          >
                            {owned.equipped ? 'Unequip' : 'Equip'}
                          </button>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </TabsContent>

            <TabsContent value="inventory" className="mt-0 space-y-6">
              {/* Active Loadout Strip */}
              <div className="glass-card p-5 border border-accent/30">
                <p className="font-mono text-[10px] uppercase tracking-widest text-accent mb-3">Active Loadout</p>
                {equippedItems.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No items equipped yet. Equip any owned item below to activate it.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {equippedItems.map((item) => (
                      <span key={item.id} className={`inline-flex items-center gap-1.5 px-3 py-1.5 border rounded-sm font-mono text-xs ${rarityStyle[item.rarity]}`}>
                        <CheckCircle className="w-3.5 h-3.5" /> {item.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {ownedItems.length === 0 ? (
                <div className="glass-card p-12 text-center space-y-3">
                  <Package className="w-12 h-12 text-muted-foreground mx-auto" />
                  <p className="text-muted-foreground">Your inventory is empty.</p>
                  <button onClick={() => setTab('store')} className="text-sm font-semibold text-primary hover:underline">
                    Browse the 3D Store →
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {ownedItems.map((item) => {
                    const Icon = iconMap[item.iconKey] ?? BookOpen;
                    const entry = ownedMap.get(item.id)!;
                    const busy = busyId === item.id;
                    return (
                      <div
                        key={item.id}
                        onClick={() => setSelectedId(item.id)}
                        className={`cursor-pointer p-5 rounded-sm border transition-all ${
                          entry.equipped ? 'border-accent bg-accent/10' : 'border-border/60 bg-card/50 hover:border-primary/40'
                        }`}
                      >
                        <div className="flex items-start justify-between mb-3">
                          <div className={`w-11 h-11 rounded-sm flex items-center justify-center border ${rarityStyle[item.rarity]}`}>
                            <Icon className="w-5 h-5" />
                          </div>
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {new Date(entry.unlockedAt).toLocaleDateString()}
                          </span>
                        </div>
                        <h3 className="font-display font-semibold text-foreground text-sm">{item.name}</h3>
                        <p className="text-xs text-muted-foreground mt-1">Paid {entry.costPaid} CC · {item.badgeLabel}</p>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); void handleToggleEquip(item, !entry.equipped); }}
                          disabled={busy}
                          className={`mt-4 w-full py-2 rounded-sm text-xs font-semibold border transition-colors ${
                            entry.equipped
                              ? 'border-accent/50 bg-accent/20 text-accent hover:bg-accent/30'
                              : 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/20'
                          }`}
                        >
                          {busy ? 'Saving...' : entry.equipped ? 'Equipped — Click to Unequip' : 'Equip in Loadout'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
};

export default TokenShop;
