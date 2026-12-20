-- =============================================================================
-- Migration: 3D CC Token Shop Expansion & Inventory Equip System
-- =============================================================================

ALTER TABLE public.shop_items
  DROP CONSTRAINT IF EXISTS shop_items_category_check;

ALTER TABLE public.shop_items
  ADD CONSTRAINT shop_items_category_check
    CHECK (category IN ('course', 'expert', 'cosmetic', 'boost'));

ALTER TABLE public.shop_items
  ADD COLUMN IF NOT EXISTS rarity TEXT NOT NULL DEFAULT 'rare'
    CHECK (rarity IN ('common', 'rare', 'epic', 'legendary')),
  ADD COLUMN IF NOT EXISTS badge_label TEXT;

ALTER TABLE public.user_unlocks
  ADD COLUMN IF NOT EXISTS equipped BOOLEAN NOT NULL DEFAULT false;

-- Enrich existing 6 items with rarities
UPDATE public.shop_items SET rarity = 'rare', badge_label = 'EXPERT PACK' WHERE id IN ('expert-dsa', 'expert-sql');
UPDATE public.shop_items SET rarity = 'rare', badge_label = 'COURSE' WHERE id = 'data-analyst';
UPDATE public.shop_items SET rarity = 'epic', badge_label = 'COURSE' WHERE id IN ('spring-boot', 'system-design');
UPDATE public.shop_items SET rarity = 'legendary', badge_label = 'COURSE' WHERE id = 'machine-learning';

-- Add Circuit Rush cosmetics & boosts so players can immediately spend starter tokens
INSERT INTO public.shop_items (id, name, description, cost, category, icon_key, rarity, badge_label, sort_order) VALUES
  ('frame-cyber-cyan', 'Neon Cyan Frame', 'Circuit Rush cyan border glow for your arena card', 100, 'cosmetic', 'shield', 'common', 'FRAME', 7),
  ('title-bug-slayer', 'Title: Bug Slayer', 'Display the Bug Slayer tag inside your inventory loadout', 150, 'cosmetic', 'terminal', 'rare', 'TITLE', 8),
  ('boost-xp-2x', '2x XP Surge Core', 'Overclock energy cell ready for upcoming ranked seasons', 180, 'boost', 'flame', 'rare', 'BOOST', 9),
  ('frame-amber-overdrive', 'Overdrive Amber Frame', 'High-voltage amber border inspired by Battle Mode', 250, 'cosmetic', 'award', 'epic', 'FRAME', 10),
  ('title-grid-architect', 'Title: Grid Architect', 'Reserved for masters of distributed systems & design', 400, 'cosmetic', 'crown', 'epic', 'TITLE', 11),
  ('theme-plasma-core', 'Plasma Core Aura', 'Signature legendary Circuit Rush aura for your profile', 600, 'cosmetic', 'gem', 'legendary', 'AURA', 12)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  cost = EXCLUDED.cost,
  category = EXCLUDED.category,
  icon_key = EXCLUDED.icon_key,
  rarity = EXCLUDED.rarity,
  badge_label = EXCLUDED.badge_label,
  sort_order = EXCLUDED.sort_order;

-- Equip / unequip an owned inventory item (single active item per category)
CREATE OR REPLACE FUNCTION public.equip_inventory_item(p_item_id text, p_equip boolean DEFAULT true)
RETURNS TABLE (item_id text, equipped boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_category text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT s.category INTO v_category
  FROM public.user_unlocks u
  JOIN public.shop_items s ON s.id = u.item_id
  WHERE u.user_id = v_user AND u.item_id = p_item_id;

  IF v_category IS NULL THEN
    RAISE EXCEPTION 'Item not owned';
  END IF;

  IF p_equip THEN
    UPDATE public.user_unlocks u
    SET equipped = false
    FROM public.shop_items s
    WHERE u.user_id = v_user
      AND u.item_id = s.id
      AND s.category = v_category;
  END IF;

  UPDATE public.user_unlocks
  SET equipped = COALESCE(p_equip, true)
  WHERE user_id = v_user AND user_unlocks.item_id = p_item_id;

  RETURN QUERY SELECT p_item_id, COALESCE(p_equip, true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.equip_inventory_item(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.equip_inventory_item(text, boolean) TO authenticated;
