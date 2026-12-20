-- =============================================================================
-- SKILL ARENA — ALL MIGRATIONS COMBINED (Safe / Idempotent)
-- Paste this ENTIRE file into Supabase Dashboard -> SQL Editor -> Run
-- Project: lwzohusqpyljzugguaju
-- =============================================================================

-- ── Base Profiles & Helpers ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  elo INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  xp INTEGER NOT NULL DEFAULT 0,
  total_battles INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  badges TEXT[] NOT NULL DEFAULT '{}',
  assessment_completed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS invite_code TEXT UNIQUE DEFAULT upper(substr(md5(random()::text), 1, 10));

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
CREATE POLICY "Users can view their own profile"
  ON public.profiles FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile"
  ON public.profiles FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (user_id, username)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1)))
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS update_profiles_updated_at ON public.profiles;
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Backfill profiles for any auth users who signed up before this migration
INSERT INTO public.profiles (user_id, username)
SELECT u.id, COALESCE(u.raw_user_meta_data->>'username', split_part(u.email, '@', 1))
FROM auth.users u
LEFT JOIN public.profiles p ON p.user_id = u.id
WHERE p.id IS NULL;

UPDATE public.profiles
SET invite_code = upper(substr(md5(user_id::text || random()::text), 1, 10))
WHERE invite_code IS NULL;

-- ── Battle Rooms, Participants, Invites & Tournaments ────────────────────────
CREATE TABLE IF NOT EXISTS public.battle_rooms (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  room_code TEXT NOT NULL UNIQUE DEFAULT upper(substr(md5(random()::text), 1, 8)),
  name TEXT NOT NULL DEFAULT 'Battle Room',
  creator_id UUID NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'in_progress', 'completed')),
  max_players INTEGER NOT NULL DEFAULT 2,
  is_private BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.battle_rooms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone authenticated can view rooms" ON public.battle_rooms;
CREATE POLICY "Anyone authenticated can view rooms" ON public.battle_rooms FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Users can create rooms" ON public.battle_rooms;
CREATE POLICY "Users can create rooms" ON public.battle_rooms FOR INSERT WITH CHECK (auth.uid() = creator_id);
DROP POLICY IF EXISTS "Creators can update their rooms" ON public.battle_rooms;
CREATE POLICY "Creators can update their rooms" ON public.battle_rooms FOR UPDATE USING (auth.uid() = creator_id);
DROP POLICY IF EXISTS "Creators can delete their rooms" ON public.battle_rooms;
CREATE POLICY "Creators can delete their rooms" ON public.battle_rooms FOR DELETE USING (auth.uid() = creator_id);

DROP TRIGGER IF EXISTS update_battle_rooms_updated_at ON public.battle_rooms;
CREATE TRIGGER update_battle_rooms_updated_at
  BEFORE UPDATE ON public.battle_rooms
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE IF NOT EXISTS public.room_participants (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  room_id UUID NOT NULL REFERENCES public.battle_rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  username TEXT NOT NULL,
  elo INTEGER NOT NULL DEFAULT 0,
  joined_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(room_id, user_id)
);
ALTER TABLE public.room_participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view participants" ON public.room_participants;
CREATE POLICY "Authenticated users can view participants" ON public.room_participants FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Users can join rooms" ON public.room_participants;
CREATE POLICY "Users can join rooms" ON public.room_participants FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can leave rooms" ON public.room_participants;
CREATE POLICY "Users can leave rooms" ON public.room_participants FOR DELETE USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.battle_invites (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  sender_id UUID NOT NULL,
  sender_username TEXT NOT NULL,
  receiver_code TEXT NOT NULL,
  room_id UUID REFERENCES public.battle_rooms(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.battle_invites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can send invites" ON public.battle_invites;
CREATE POLICY "Users can send invites" ON public.battle_invites FOR INSERT WITH CHECK (auth.uid() = sender_id);

CREATE TABLE IF NOT EXISTS public.tournaments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  creator_id UUID NOT NULL,
  max_players INTEGER NOT NULL DEFAULT 8,
  current_players INTEGER NOT NULL DEFAULT 0,
  difficulty TEXT NOT NULL DEFAULT 'medium',
  prize_xp INTEGER NOT NULL DEFAULT 500,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'full', 'in_progress', 'completed')),
  starts_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (now() + interval '1 hour'),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.tournaments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone authenticated can view tournaments" ON public.tournaments;
CREATE POLICY "Anyone authenticated can view tournaments" ON public.tournaments FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Users can create tournaments" ON public.tournaments;
CREATE POLICY "Users can create tournaments" ON public.tournaments FOR INSERT WITH CHECK (auth.uid() = creator_id);
DROP POLICY IF EXISTS "Creators can update tournaments" ON public.tournaments;
CREATE POLICY "Creators can update tournaments" ON public.tournaments FOR UPDATE USING (auth.uid() = creator_id);

CREATE TABLE IF NOT EXISTS public.tournament_participants (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  username TEXT NOT NULL,
  elo INTEGER NOT NULL DEFAULT 0,
  joined_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(tournament_id, user_id)
);
ALTER TABLE public.tournament_participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view tournament participants" ON public.tournament_participants;
CREATE POLICY "Authenticated users can view tournament participants" ON public.tournament_participants FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Users can join tournaments" ON public.tournament_participants;
CREATE POLICY "Users can join tournaments" ON public.tournament_participants FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can leave tournaments" ON public.tournament_participants;
CREATE POLICY "Users can leave tournaments" ON public.tournament_participants FOR DELETE USING (auth.uid() = user_id);

-- ── Match Abandonments ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.match_abandonments (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL,
  session_key text NOT NULL,
  match_type text NOT NULL DEFAULT 'battle',
  progress_percent integer NOT NULL DEFAULT 0,
  tokens_deducted integer NOT NULL DEFAULT 0,
  reason text NOT NULL DEFAULT 'force_exit',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (user_id, session_key)
);
GRANT SELECT ON public.match_abandonments TO authenticated;
GRANT ALL ON public.match_abandonments TO service_role;
ALTER TABLE public.match_abandonments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own abandonments" ON public.match_abandonments;
CREATE POLICY "Users can view their own abandonments"
  ON public.match_abandonments FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Enable realtime on base tables safely
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'battle_rooms') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.battle_rooms;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'room_participants') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.room_participants;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'battle_invites') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.battle_invites;
  END IF;
END $$;

-- =============================================================================
-- Migration: Full-Fledged Skill Arena Overhaul
-- Covers:
--   1. Separate `tokens` balance & anti-cheat trigger on `profiles`
--   2. Scoped `battle_invites` RLS + SECURITY DEFINER invite RPCs
--   3. Tournament player count trigger (no client race / RLS failure)
--   4. Real server-authoritative `matches`, `match_answer_keys`, `match_submissions`
--      + `matchmaking_queue` + Realtime for live PvP & Spectate
--   5. Server-side `apply_abandon_penalty` (derives progress server-side, uses `tokens`)
--   6. Server-graded `complete_assessment` + `elo_history`
--   7. Persistent `learning_topics` + `user_topic_progress`
--   8. Persistent `shop_items` + `user_unlocks` + atomic `purchase_shop_item`
--   9. Persistent `ai_coach_messages`
-- =============================================================================

-- ── 1. Profiles: separate `tokens` balance & protect stat columns ────────────
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS tokens INTEGER NOT NULL DEFAULT 100;

-- Preserve any existing positive XP balances as initial CC Tokens
UPDATE public.profiles
SET tokens = GREATEST(tokens, xp)
WHERE xp > 0 AND tokens = 100;

-- Prevent direct client mutations to protected competitive/economy columns.
-- Server-side SECURITY DEFINER RPCs opt in via transaction-local GUC.
CREATE OR REPLACE FUNCTION public.protect_profile_stats()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_setting('app.allow_profile_stat_update', true) = 'on'
     OR current_setting('role', true) = 'service_role' THEN
    RETURN NEW;
  END IF;

  NEW.elo := OLD.elo;
  NEW.level := OLD.level;
  NEW.xp := OLD.xp;
  NEW.tokens := OLD.tokens;
  NEW.total_battles := OLD.total_battles;
  NEW.wins := OLD.wins;
  NEW.losses := OLD.losses;
  NEW.streak := OLD.streak;
  NEW.badges := OLD.badges;
  NEW.assessment_completed := OLD.assessment_completed;
  NEW.invite_code := OLD.invite_code;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_stats_trigger ON public.profiles;
CREATE TRIGGER protect_profile_stats_trigger
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_stats();

-- ── 2. Scoped battle_invites RLS + SECURITY DEFINER invite RPCs ──────────────
ALTER TABLE public.battle_invites
  ADD COLUMN IF NOT EXISTS receiver_user_id UUID;

-- Backfill receiver_user_id from invite_code where available
UPDATE public.battle_invites bi
SET receiver_user_id = p.user_id
FROM public.profiles p
WHERE bi.receiver_user_id IS NULL
  AND upper(bi.receiver_code) = upper(p.invite_code);

DROP POLICY IF EXISTS "Users can view their invites" ON public.battle_invites;
DROP POLICY IF EXISTS "Users can update invites" ON public.battle_invites;

CREATE POLICY "Participants can view their invites"
  ON public.battle_invites FOR SELECT
  USING (
    sender_id = auth.uid()
    OR receiver_user_id = auth.uid()
    OR upper(receiver_code) = upper(COALESCE((SELECT invite_code FROM public.profiles WHERE user_id = auth.uid()), ''))
  );

CREATE POLICY "Participants can update their invites"
  ON public.battle_invites FOR UPDATE
  USING (
    sender_id = auth.uid()
    OR receiver_user_id = auth.uid()
    OR upper(receiver_code) = upper(COALESCE((SELECT invite_code FROM public.profiles WHERE user_id = auth.uid()), ''))
  );

-- Lookup a player by invite code without loosening profiles SELECT RLS
CREATE OR REPLACE FUNCTION public.find_player_by_invite_code(p_code text)
RETURNS TABLE (username text, elo integer, invite_code text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  RETURN QUERY
  SELECT p.username, p.elo, p.invite_code
  FROM public.profiles p
  WHERE upper(p.invite_code) = upper(trim(p_code))
  LIMIT 1;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.find_player_by_invite_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_player_by_invite_code(text) TO authenticated;

-- Atomically validate target, create private room, join sender, and create invite
CREATE OR REPLACE FUNCTION public.send_battle_invite(
  p_receiver_code text,
  p_difficulty text DEFAULT 'medium'
)
RETURNS TABLE (invite_id uuid, room_id uuid, room_code text, target_username text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sender public.profiles%ROWTYPE;
  v_target public.profiles%ROWTYPE;
  v_room public.battle_rooms%ROWTYPE;
  v_invite_id uuid;
  v_diff text := lower(COALESCE(p_difficulty, 'medium'));
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_diff NOT IN ('easy', 'medium', 'hard') THEN
    v_diff := 'medium';
  END IF;

  SELECT * INTO v_sender FROM public.profiles WHERE user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sender profile not found';
  END IF;

  SELECT * INTO v_target FROM public.profiles
  WHERE upper(invite_code) = upper(trim(p_receiver_code));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid friend code';
  END IF;

  IF v_target.user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot invite yourself';
  END IF;

  INSERT INTO public.battle_rooms (name, creator_id, difficulty, is_private, max_players, status)
  VALUES (v_sender.username || ' vs ' || v_target.username, auth.uid(), v_diff, true, 2, 'waiting')
  RETURNING * INTO v_room;

  INSERT INTO public.room_participants (room_id, user_id, username, elo)
  VALUES (v_room.id, auth.uid(), v_sender.username, v_sender.elo);

  INSERT INTO public.battle_invites (
    sender_id, sender_username, receiver_code, receiver_user_id, room_id, status
  )
  VALUES (
    auth.uid(), v_sender.username, upper(v_target.invite_code), v_target.user_id, v_room.id, 'pending'
  )
  RETURNING id INTO v_invite_id;

  RETURN QUERY SELECT v_invite_id, v_room.id, v_room.room_code, v_target.username;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.send_battle_invite(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_battle_invite(text, text) TO authenticated;

-- Respond to a battle invite (accept joins room atomically)
CREATE OR REPLACE FUNCTION public.respond_battle_invite(
  p_invite_id uuid,
  p_action text
)
RETURNS TABLE (room_id uuid, status text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invite public.battle_invites%ROWTYPE;
  v_me public.profiles%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_me FROM public.profiles WHERE user_id = auth.uid();
  SELECT * INTO v_invite FROM public.battle_invites WHERE id = p_invite_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invite not found';
  END IF;

  IF v_invite.receiver_user_id IS DISTINCT FROM auth.uid()
     AND upper(v_invite.receiver_code) IS DISTINCT FROM upper(COALESCE(v_me.invite_code, '')) THEN
    RAISE EXCEPTION 'Not authorized to respond to this invite';
  END IF;

  IF p_action = 'accept' THEN
    UPDATE public.battle_invites SET status = 'accepted', receiver_user_id = auth.uid()
    WHERE id = p_invite_id;

    IF v_invite.room_id IS NOT NULL THEN
      INSERT INTO public.room_participants (room_id, user_id, username, elo)
      VALUES (v_invite.room_id, auth.uid(), v_me.username, v_me.elo)
      ON CONFLICT (room_id, user_id) DO NOTHING;
    END IF;

    RETURN QUERY SELECT v_invite.room_id, 'accepted'::text;
  ELSIF p_action = 'decline' THEN
    UPDATE public.battle_invites SET status = 'declined', receiver_user_id = auth.uid()
    WHERE id = p_invite_id;
    RETURN QUERY SELECT NULL::uuid, 'declined'::text;
  ELSE
    RAISE EXCEPTION 'Invalid action';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.respond_battle_invite(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_battle_invite(uuid, text) TO authenticated;

-- ── 3. Tournament player count trigger (atomic, no RLS issues) ───────────────
CREATE OR REPLACE FUNCTION public.guard_tournament_join()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tournament public.tournaments%ROWTYPE;
  v_count integer;
BEGIN
  SELECT * INTO v_tournament
  FROM public.tournaments
  WHERE id = NEW.tournament_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tournament not found';
  END IF;

  IF v_tournament.status <> 'open' THEN
    RAISE EXCEPTION 'Tournament is not open for registration';
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.tournament_participants
  WHERE tournament_id = NEW.tournament_id;

  IF v_count >= v_tournament.max_players THEN
    RAISE EXCEPTION 'Tournament is full';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_tournament_join_trigger ON public.tournament_participants;
CREATE TRIGGER guard_tournament_join_trigger
  BEFORE INSERT ON public.tournament_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_tournament_join();

CREATE OR REPLACE FUNCTION public.sync_tournament_player_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tid uuid := COALESCE(NEW.tournament_id, OLD.tournament_id);
  v_count integer;
  v_max integer;
BEGIN
  SELECT COUNT(*) INTO v_count
  FROM public.tournament_participants
  WHERE tournament_id = v_tid;

  SELECT max_players INTO v_max
  FROM public.tournaments
  WHERE id = v_tid;

  UPDATE public.tournaments
  SET
    current_players = v_count,
    status = CASE
      WHEN status IN ('in_progress', 'completed') THEN status
      WHEN v_count >= v_max THEN 'full'
      ELSE 'open'
    END
  WHERE id = v_tid;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS sync_tournament_player_count_trigger ON public.tournament_participants;
CREATE TRIGGER sync_tournament_player_count_trigger
  AFTER INSERT OR DELETE ON public.tournament_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_tournament_player_count();

-- ── 4. Real server-authoritative Matches & Matchmaking Queue ─────────────────
CREATE TABLE IF NOT EXISTS public.matchmaking_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  elo INTEGER NOT NULL DEFAULT 0,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.matchmaking_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view queue" ON public.matchmaking_queue;
CREATE POLICY "Users can view queue"
  ON public.matchmaking_queue FOR SELECT
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Users manage own queue entry" ON public.matchmaking_queue;
CREATE POLICY "Users manage own queue entry"
  ON public.matchmaking_queue FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID REFERENCES public.battle_rooms(id) ON DELETE SET NULL,
  match_type TEXT NOT NULL DEFAULT 'battle' CHECK (match_type IN ('battle', 'room', 'invite', 'tournament')),
  difficulty TEXT NOT NULL DEFAULT 'intermediate',
  topic TEXT NOT NULL DEFAULT 'Mixed DSA',
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('waiting', 'in_progress', 'completed', 'abandoned')),
  is_ai_opponent BOOLEAN NOT NULL DEFAULT false,
  questions_public JSONB NOT NULL DEFAULT '[]'::jsonb,
  player1_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  player1_username TEXT NOT NULL,
  player1_elo INTEGER NOT NULL DEFAULT 0,
  player1_score INTEGER NOT NULL DEFAULT 0,
  player1_correct INTEGER NOT NULL DEFAULT 0,
  player1_elo_delta INTEGER NOT NULL DEFAULT 0,
  player1_tokens_earned INTEGER NOT NULL DEFAULT 0,
  player1_finished_at TIMESTAMPTZ,
  player2_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  player2_username TEXT NOT NULL,
  player2_elo INTEGER NOT NULL DEFAULT 0,
  player2_score INTEGER NOT NULL DEFAULT 0,
  player2_correct INTEGER NOT NULL DEFAULT 0,
  player2_elo_delta INTEGER NOT NULL DEFAULT 0,
  player2_tokens_earned INTEGER NOT NULL DEFAULT 0,
  player2_finished_at TIMESTAMPTZ,
  winner_id UUID,
  duration_seconds INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view matches" ON public.matches;
CREATE POLICY "Authenticated users can view matches"
  ON public.matches FOR SELECT
  USING (auth.uid() IS NOT NULL);

-- Answer keys are strictly hidden from clients (service_role / SECURITY DEFINER only)
CREATE TABLE IF NOT EXISTS public.match_answer_keys (
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  question_index INTEGER NOT NULL,
  correct_index INTEGER NOT NULL CHECK (correct_index BETWEEN 0 AND 3),
  PRIMARY KEY (match_id, question_index)
);

ALTER TABLE public.match_answer_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.match_answer_keys FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.match_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_index INTEGER NOT NULL,
  selected_index INTEGER NOT NULL,
  is_correct BOOLEAN NOT NULL,
  points_awarded INTEGER NOT NULL DEFAULT 0,
  time_remaining INTEGER NOT NULL DEFAULT 0,
  answered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (match_id, user_id, question_index)
);

ALTER TABLE public.match_submissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view submissions" ON public.match_submissions;
CREATE POLICY "Authenticated users can view submissions"
  ON public.match_submissions FOR SELECT
  USING (auth.uid() IS NOT NULL);

-- Server-side answer grading & live score sync
CREATE OR REPLACE FUNCTION public.submit_match_answer(
  p_match_id uuid,
  p_question_index integer,
  p_selected_index integer,
  p_time_remaining integer DEFAULT 0
)
RETURNS TABLE (
  is_correct boolean,
  correct_index integer,
  points_awarded integer,
  my_score integer,
  opponent_score integer,
  completed boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_match public.matches%ROWTYPE;
  v_correct_idx integer;
  v_existing public.match_submissions%ROWTYPE;
  v_is_correct boolean;
  v_points integer := 0;
  v_clamped_time integer := GREATEST(0, LEAST(30, COALESCE(p_time_remaining, 0)));
  v_total_q integer;
  v_my_answered integer;
  v_is_p1 boolean;
  v_my_score integer;
  v_opp_score integer;
  v_completed boolean := false;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match not found';
  END IF;

  IF v_match.player1_id <> v_user AND v_match.player2_id IS DISTINCT FROM v_user THEN
    RAISE EXCEPTION 'You are not a participant in this match';
  END IF;

  v_is_p1 := (v_match.player1_id = v_user);
  v_total_q := COALESCE(jsonb_array_length(v_match.questions_public), 0);

  SELECT correct_index INTO v_correct_idx
  FROM public.match_answer_keys
  WHERE match_id = p_match_id AND question_index = p_question_index;

  IF v_correct_idx IS NULL THEN
    RAISE EXCEPTION 'Question not found for match';
  END IF;

  -- Idempotent re-submit handling
  SELECT * INTO v_existing
  FROM public.match_submissions
  WHERE match_id = p_match_id AND user_id = v_user AND question_index = p_question_index;

  IF FOUND THEN
    SELECT COUNT(*) INTO v_my_answered FROM public.match_submissions
    WHERE match_id = p_match_id AND user_id = v_user;
    RETURN QUERY SELECT
      v_existing.is_correct,
      v_correct_idx,
      v_existing.points_awarded,
      CASE WHEN v_is_p1 THEN v_match.player1_score ELSE v_match.player2_score END,
      CASE WHEN v_is_p1 THEN v_match.player2_score ELSE v_match.player1_score END,
      (v_match.status = 'completed');
    RETURN;
  END IF;

  v_is_correct := (p_selected_index = v_correct_idx);
  IF v_is_correct THEN
    v_points := 100 + v_clamped_time * 3;
  END IF;

  INSERT INTO public.match_submissions (
    match_id, user_id, question_index, selected_index, is_correct, points_awarded, time_remaining
  ) VALUES (
    p_match_id, v_user, p_question_index, p_selected_index, v_is_correct, v_points, v_clamped_time
  );

  IF v_is_p1 THEN
    UPDATE public.matches
    SET
      player1_score = player1_score + v_points,
      player1_correct = player1_correct + (CASE WHEN v_is_correct THEN 1 ELSE 0 END)
    WHERE id = p_match_id
    RETURNING * INTO v_match;
  ELSE
    UPDATE public.matches
    SET
      player2_score = player2_score + v_points,
      player2_correct = player2_correct + (CASE WHEN v_is_correct THEN 1 ELSE 0 END)
    WHERE id = p_match_id
    RETURNING * INTO v_match;
  END IF;

  -- For AI opponent solo matches, score the bot server-side deterministically per question
  IF v_match.is_ai_opponent AND v_is_p1 THEN
    DECLARE
      v_bot_chance float := LEAST(0.8, GREATEST(0.25, v_match.player2_elo::float / 2500.0));
      v_bot_roll float := (('x' || substr(md5(p_match_id::text || p_question_index::text), 1, 8))::bit(32)::bigint % 1000)::float / 1000.0;
      v_bot_pts integer := 0;
    BEGIN
      IF v_bot_roll < 0 THEN v_bot_roll := v_bot_roll + 1.0; END IF;
      IF v_bot_roll < v_bot_chance THEN
        v_bot_pts := 100 + (abs(('x' || substr(md5(p_question_index::text || p_match_id::text), 1, 4))::bit(16)::integer) % 20) * 3;
        UPDATE public.matches
        SET player2_score = player2_score + v_bot_pts, player2_correct = player2_correct + 1
        WHERE id = p_match_id
        RETURNING * INTO v_match;
      END IF;
    END;
  END IF;

  SELECT COUNT(*) INTO v_my_answered
  FROM public.match_submissions
  WHERE match_id = p_match_id AND user_id = v_user;

  IF v_my_answered >= v_total_q AND v_total_q > 0 THEN
    IF v_is_p1 THEN
      UPDATE public.matches SET player1_finished_at = now() WHERE id = p_match_id RETURNING * INTO v_match;
    ELSE
      UPDATE public.matches SET player2_finished_at = now() WHERE id = p_match_id RETURNING * INTO v_match;
    END IF;

    -- Finalize if AI opponent or both players finished
    IF v_match.is_ai_opponent OR (v_match.player1_finished_at IS NOT NULL AND v_match.player2_finished_at IS NOT NULL) THEN
      PERFORM public.finalize_match_internal(p_match_id);
      SELECT * INTO v_match FROM public.matches WHERE id = p_match_id;
      v_completed := true;
    END IF;
  END IF;

  v_my_score := CASE WHEN v_is_p1 THEN v_match.player1_score ELSE v_match.player2_score END;
  v_opp_score := CASE WHEN v_is_p1 THEN v_match.player2_score ELSE v_match.player1_score END;

  RETURN QUERY SELECT v_is_correct, v_correct_idx, v_points, v_my_score, v_opp_score, v_completed;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.submit_match_answer(uuid, integer, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_match_answer(uuid, integer, integer, integer) TO authenticated;

-- Internal match finalizer: awards ELO, XP, CC Tokens, streak, badges, and elo_history
CREATE OR REPLACE FUNCTION public.finalize_match_internal(p_match_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match public.matches%ROWTYPE;
  v_total_q integer;
  v_p1_final integer;
  v_p2_final integer;
  v_p1_expected float;
  v_p1_actual float;
  v_p1_delta integer;
  v_p2_delta integer;
  v_p1_tokens integer;
  v_p2_tokens integer;
  v_p1_profile public.profiles%ROWTYPE;
  v_p2_profile public.profiles%ROWTYPE;
  v_winner uuid := NULL;
  v_duration integer;
BEGIN
  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND OR v_match.status = 'completed' THEN
    RETURN;
  END IF;

  PERFORM set_config('app.allow_profile_stat_update', 'on', true);

  v_total_q := GREATEST(1, COALESCE(jsonb_array_length(v_match.questions_public), 1));
  v_p1_final := v_match.player1_score + (CASE WHEN v_match.player1_correct = v_total_q THEN 200 ELSE 0 END);
  v_p2_final := v_match.player2_score + (CASE WHEN v_match.player2_correct = v_total_q THEN 200 ELSE 0 END);

  IF v_p1_final > v_p2_final THEN
    v_p1_actual := 1.0;
    v_winner := v_match.player1_id;
  ELSIF v_p1_final < v_p2_final THEN
    v_p1_actual := 0.0;
    v_winner := v_match.player2_id;
  ELSE
    v_p1_actual := 0.5;
  END IF;

  v_p1_expected := 1.0 / (1.0 + power(10.0, (v_match.player2_elo - v_match.player1_elo)::float / 400.0));
  v_p1_delta := round(32.0 * (v_p1_actual - v_p1_expected))::integer;
  v_p2_delta := -v_p1_delta;

  SELECT * INTO v_p1_profile FROM public.profiles WHERE user_id = v_match.player1_id;
  v_p1_tokens := (CASE WHEN v_p1_actual = 1.0 THEN 50 WHEN v_p1_actual = 0.5 THEN 20 ELSE 10 END)
               + round((v_match.player1_correct::float / v_total_q::float) * 30.0)::integer
               + (CASE WHEN v_p1_actual = 1.0 THEN LEAST(COALESCE(v_p1_profile.streak, 0) * 5, 25) ELSE 0 END);

  UPDATE public.profiles
  SET
    elo = GREATEST(0, elo + v_p1_delta),
    level = floor(GREATEST(0, elo + v_p1_delta) / 200.0)::integer + 1,
    total_battles = total_battles + 1,
    wins = wins + (CASE WHEN v_p1_actual = 1.0 THEN 1 ELSE 0 END),
    losses = losses + (CASE WHEN v_p1_actual = 0.0 THEN 1 ELSE 0 END),
    streak = CASE WHEN v_p1_actual = 1.0 THEN streak + 1 ELSE 0 END,
    xp = xp + v_p1_tokens,
    tokens = tokens + v_p1_tokens
  WHERE user_id = v_match.player1_id
  RETURNING * INTO v_p1_profile;

  INSERT INTO public.elo_history (user_id, elo, delta, reason, match_id)
  VALUES (v_match.player1_id, v_p1_profile.elo, v_p1_delta, 'battle', p_match_id);

  v_p2_tokens := 0;
  IF v_match.player2_id IS NOT NULL AND NOT v_match.is_ai_opponent THEN
    SELECT * INTO v_p2_profile FROM public.profiles WHERE user_id = v_match.player2_id;
    v_p2_tokens := (CASE WHEN v_p1_actual = 0.0 THEN 50 WHEN v_p1_actual = 0.5 THEN 20 ELSE 10 END)
                 + round((v_match.player2_correct::float / v_total_q::float) * 30.0)::integer
                 + (CASE WHEN v_p1_actual = 0.0 THEN LEAST(COALESCE(v_p2_profile.streak, 0) * 5, 25) ELSE 0 END);

    UPDATE public.profiles
    SET
      elo = GREATEST(0, elo + v_p2_delta),
      level = floor(GREATEST(0, elo + v_p2_delta) / 200.0)::integer + 1,
      total_battles = total_battles + 1,
      wins = wins + (CASE WHEN v_p1_actual = 0.0 THEN 1 ELSE 0 END),
      losses = losses + (CASE WHEN v_p1_actual = 1.0 THEN 1 ELSE 0 END),
      streak = CASE WHEN v_p1_actual = 0.0 THEN streak + 1 ELSE 0 END,
      xp = xp + v_p2_tokens,
      tokens = tokens + v_p2_tokens
    WHERE user_id = v_match.player2_id
    RETURNING * INTO v_p2_profile;

    INSERT INTO public.elo_history (user_id, elo, delta, reason, match_id)
    VALUES (v_match.player2_id, v_p2_profile.elo, v_p2_delta, 'battle', p_match_id);
  END IF;

  v_duration := GREATEST(1, extract(epoch FROM (now() - v_match.created_at))::integer);

  UPDATE public.matches
  SET
    status = 'completed',
    player1_score = v_p1_final,
    player2_score = v_p2_final,
    player1_elo_delta = v_p1_delta,
    player2_elo_delta = v_p2_delta,
    player1_tokens_earned = v_p1_tokens,
    player2_tokens_earned = v_p2_tokens,
    winner_id = v_winner,
    duration_seconds = v_duration,
    completed_at = now()
  WHERE id = p_match_id;

  IF v_match.room_id IS NOT NULL THEN
    UPDATE public.battle_rooms SET status = 'completed' WHERE id = v_match.room_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.finalize_match_internal(uuid) FROM PUBLIC, anon, authenticated;

-- ── 5. ELO History & Server-Graded Assessment ────────────────────────────────
CREATE TABLE IF NOT EXISTS public.elo_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  elo INTEGER NOT NULL,
  delta INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT 'battle',
  match_id UUID REFERENCES public.matches(id) ON DELETE SET NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.elo_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own elo history" ON public.elo_history;
CREATE POLICY "Users can view their own elo history"
  ON public.elo_history FOR SELECT
  USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.assessment_questions (
  id INTEGER PRIMARY KEY,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  topic TEXT NOT NULL,
  question TEXT NOT NULL,
  code TEXT,
  options JSONB NOT NULL,
  correct_index INTEGER NOT NULL CHECK (correct_index BETWEEN 0 AND 3)
);

ALTER TABLE public.assessment_questions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.assessment_questions FROM anon, authenticated;

INSERT INTO public.assessment_questions (id, difficulty, topic, question, code, options, correct_index) VALUES
  (1, 'easy', 'JavaScript Basics', 'What is the output of typeof null?', NULL, '["\"null\"", "\"object\"", "\"undefined\"", "\"boolean\""]'::jsonb, 1),
  (2, 'easy', 'Arrays', 'Which method adds an element to the end of an array?', NULL, '["unshift()", "push()", "shift()", "pop()"]'::jsonb, 1),
  (3, 'medium', 'Closures', 'What does the following code log?', 'for (var i = 0; i < 3; i++) {
  setTimeout(() => console.log(i), 0);
}', '["0, 1, 2", "3, 3, 3", "undefined x3", "Error"]'::jsonb, 1),
  (4, 'medium', 'Promises', 'What is the correct way to handle errors in async/await?', NULL, '["try/catch block", ".catch() only", "if/else", "Error callback"]'::jsonb, 0),
  (5, 'hard', 'Algorithms', 'What is the time complexity of binary search?', NULL, '["O(n)", "O(n²)", "O(log n)", "O(1)"]'::jsonb, 2),
  (6, 'hard', 'Data Structures', 'Which data structure uses LIFO ordering?', NULL, '["Queue", "Stack", "Linked List", "Tree"]'::jsonb, 1),
  (7, 'hard', 'System Design', 'What pattern decouples event producers from consumers?', NULL, '["Singleton", "Observer", "Factory", "Pub/Sub"]'::jsonb, 3)
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.get_assessment_questions()
RETURNS TABLE (id integer, difficulty text, topic text, question text, code text, options jsonb)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT aq.id, aq.difficulty, aq.topic, aq.question, aq.code, aq.options
  FROM public.assessment_questions aq
  ORDER BY aq.id;
$$;

REVOKE EXECUTE ON FUNCTION public.get_assessment_questions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_assessment_questions() TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_assessment(p_answers integer[])
RETURNS TABLE (elo integer, level integer, correct_count integer, total_count integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_rec RECORD;
  v_total integer := 0;
  v_correct integer := 0;
  v_weight_earned integer := 0;
  v_weight_total integer := 0;
  v_w integer;
  v_elo integer;
  v_level integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE user_id = v_user FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;

  IF v_profile.assessment_completed THEN
    RETURN QUERY SELECT v_profile.elo, v_profile.level, 0, 7;
    RETURN;
  END IF;

  FOR v_rec IN SELECT * FROM public.assessment_questions ORDER BY id LOOP
    v_total := v_total + 1;
    v_w := CASE v_rec.difficulty WHEN 'easy' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END;
    v_weight_total := v_weight_total + v_w;
    IF p_answers[v_total] = v_rec.correct_index THEN
      v_correct := v_correct + 1;
      v_weight_earned := v_weight_earned + v_w;
    END IF;
  END LOOP;

  -- Difficulty-weighted ELO placement (800 to 2000)
  v_elo := round(800 + (v_weight_earned::float / GREATEST(1, v_weight_total)::float) * 1200)::integer;
  v_level := floor(v_elo / 200.0)::integer + 1;

  PERFORM set_config('app.allow_profile_stat_update', 'on', true);
  UPDATE public.profiles
  SET
    elo = v_elo,
    level = v_level,
    assessment_completed = true,
    tokens = GREATEST(tokens, 100)
  WHERE user_id = v_user;

  INSERT INTO public.elo_history (user_id, elo, delta, reason)
  VALUES (v_user, v_elo, v_elo, 'assessment');

  RETURN QUERY SELECT v_elo, v_level, v_correct, v_total;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.complete_assessment(integer[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_assessment(integer[]) TO authenticated;

-- ── 6. Harden apply_abandon_penalty (server-side progress + uses `tokens`) ───
CREATE OR REPLACE FUNCTION public.apply_abandon_penalty(
  p_session_key text,
  p_progress integer,
  p_match_type text DEFAULT 'battle'
)
RETURNS TABLE (tokens_deducted integer, remaining_tokens integer, progress_percent integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_progress integer;
  v_penalty integer;
  v_existing public.match_abandonments%ROWTYPE;
  v_balance integer;
  v_match_uuid uuid;
  v_answered integer;
  v_total_q integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_existing FROM public.match_abandonments
  WHERE user_id = v_user AND session_key = p_session_key;

  IF FOUND THEN
    SELECT tokens INTO v_balance FROM public.profiles WHERE user_id = v_user;
    RETURN QUERY SELECT v_existing.tokens_deducted, COALESCE(v_balance, 0), v_existing.progress_percent;
    RETURN;
  END IF;

  -- Derive progress strictly from server-recorded submissions when session_key is a match UUID
  BEGIN
    v_match_uuid := p_session_key::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    v_match_uuid := NULL;
  END;

  IF v_match_uuid IS NOT NULL THEN
    SELECT COALESCE(jsonb_array_length(questions_public), 0) INTO v_total_q
    FROM public.matches
    WHERE id = v_match_uuid AND (player1_id = v_user OR player2_id = v_user);

    SELECT COUNT(*) INTO v_answered
    FROM public.match_submissions
    WHERE match_id = v_match_uuid AND user_id = v_user;

    IF v_total_q > 0 THEN
      v_progress := round((v_answered::float / v_total_q::float) * 100)::integer;
    ELSE
      v_progress := 0;
    END IF;

    UPDATE public.matches SET status = 'abandoned', completed_at = now()
    WHERE id = v_match_uuid AND status = 'in_progress';
  ELSE
    -- Never let untrusted client progress waive a penalty
    v_progress := 0;
  END IF;

  v_penalty := CASE
    WHEN v_progress >= 100 THEN 0
    WHEN v_progress >= 75 THEN 10
    WHEN v_progress >= 50 THEN 15
    WHEN v_progress >= 25 THEN 20
    ELSE 30
  END;

  SELECT tokens INTO v_balance FROM public.profiles WHERE user_id = v_user;
  v_balance := COALESCE(v_balance, 0);
  v_penalty := LEAST(v_penalty, v_balance);

  PERFORM set_config('app.allow_profile_stat_update', 'on', true);
  UPDATE public.profiles
  SET tokens = GREATEST(0, tokens - v_penalty), streak = 0
  WHERE user_id = v_user
  RETURNING tokens INTO v_balance;

  INSERT INTO public.match_abandonments (user_id, session_key, match_type, progress_percent, tokens_deducted)
  VALUES (v_user, p_session_key, COALESCE(p_match_type, 'battle'), v_progress, v_penalty);

  RETURN QUERY SELECT v_penalty, COALESCE(v_balance, 0), v_progress;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.apply_abandon_penalty(text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_abandon_penalty(text, integer, text) TO authenticated;

-- ── 7. Persistent Learning Topics & Mastery ──────────────────────────────────
CREATE TABLE IF NOT EXISTS public.learning_topics (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  suggested_by_ai BOOLEAN NOT NULL DEFAULT false,
  prerequisite_topic_id TEXT REFERENCES public.learning_topics(id)
);

ALTER TABLE public.learning_topics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone authenticated can view topics" ON public.learning_topics;
CREATE POLICY "Anyone authenticated can view topics"
  ON public.learning_topics FOR SELECT
  USING (auth.uid() IS NOT NULL);

INSERT INTO public.learning_topics (id, name, category, description, sort_order, suggested_by_ai, prerequisite_topic_id) VALUES
  ('vars-types', 'Variables & Types', 'Fundamentals', 'Primitives, coercion, typeof, and memory basics.', 1, false, NULL),
  ('functions-scope', 'Functions & Scope', 'Fundamentals', 'Hoisting, lexical scope, and arrow functions.', 2, false, NULL),
  ('closures', 'Closures', 'Advanced JS', 'Lexical environments, private state, and classic loop pitfalls.', 3, true, NULL),
  ('promises-async', 'Promises & Async', 'Advanced JS', 'Event loop, microtasks, async/await, and error handling.', 4, true, NULL),
  ('array-methods', 'Array Methods', 'Fundamentals', 'map, filter, reduce, immutability, and complexity.', 5, false, NULL),
  ('recursion', 'Recursion', 'Algorithms', 'Base cases, call stack reasoning, and memoization.', 6, true, NULL),
  ('binary-search', 'Binary Search', 'Algorithms', 'Search space reduction, invariants, and rotated arrays.', 7, false, 'recursion'),
  ('graph-traversal', 'Graph Traversal', 'Data Structures', 'BFS, DFS, cycle detection, and shortest paths.', 8, false, 'binary-search')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.user_topic_progress (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  topic_id TEXT NOT NULL REFERENCES public.learning_topics(id) ON DELETE CASCADE,
  mastery INTEGER NOT NULL DEFAULT 0 CHECK (mastery BETWEEN 0 AND 100),
  attempts INTEGER NOT NULL DEFAULT 0,
  correct_answers INTEGER NOT NULL DEFAULT 0,
  total_questions INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'in-progress', 'mastered')),
  last_practiced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, topic_id)
);

ALTER TABLE public.user_topic_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their topic progress" ON public.user_topic_progress;
CREATE POLICY "Users can view their topic progress"
  ON public.user_topic_progress FOR SELECT
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.record_learning_practice(
  p_topic_id text,
  p_correct integer,
  p_total integer
)
RETURNS TABLE (mastery integer, status text, tokens_awarded integer, remaining_tokens integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_total integer := GREATEST(1, LEAST(10, COALESCE(p_total, 1)));
  v_correct integer := GREATEST(0, LEAST(v_total, COALESCE(p_correct, 0)));
  v_existing public.user_topic_progress%ROWTYPE;
  v_accuracy float := v_correct::float / v_total::float;
  v_new_mastery integer;
  v_new_status text;
  v_tokens integer := 10 + round(v_accuracy * 20)::integer;
  v_balance integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.learning_topics WHERE id = p_topic_id) THEN
    RAISE EXCEPTION 'Invalid topic';
  END IF;

  SELECT * INTO v_existing FROM public.user_topic_progress
  WHERE user_id = v_user AND topic_id = p_topic_id;

  v_new_mastery := LEAST(100, COALESCE(v_existing.mastery, 0) + GREATEST(5, round(v_accuracy * 25)::integer));
  v_new_status := CASE WHEN v_new_mastery >= 100 THEN 'mastered' ELSE 'in-progress' END;

  INSERT INTO public.user_topic_progress (
    user_id, topic_id, mastery, attempts, correct_answers, total_questions, status, last_practiced_at
  ) VALUES (
    v_user, p_topic_id, v_new_mastery, 1, v_correct, v_total, v_new_status, now()
  )
  ON CONFLICT (user_id, topic_id) DO UPDATE SET
    mastery = v_new_mastery,
    attempts = user_topic_progress.attempts + 1,
    correct_answers = user_topic_progress.correct_answers + v_correct,
    total_questions = user_topic_progress.total_questions + v_total,
    status = v_new_status,
    last_practiced_at = now();

  PERFORM set_config('app.allow_profile_stat_update', 'on', true);
  UPDATE public.profiles
  SET xp = xp + v_tokens, tokens = tokens + v_tokens
  WHERE user_id = v_user
  RETURNING tokens INTO v_balance;

  RETURN QUERY SELECT v_new_mastery, v_new_status, v_tokens, COALESCE(v_balance, 0);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_learning_practice(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_learning_practice(text, integer, integer) TO authenticated;

-- ── 8. Persistent Token Shop & Unlocks ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.shop_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  cost INTEGER NOT NULL CHECK (cost >= 0),
  category TEXT NOT NULL CHECK (category IN ('course', 'expert')),
  icon_key TEXT NOT NULL DEFAULT 'sparkles',
  sort_order INTEGER NOT NULL DEFAULT 0
);

ALTER TABLE public.shop_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone authenticated can view shop items" ON public.shop_items;
CREATE POLICY "Anyone authenticated can view shop items"
  ON public.shop_items FOR SELECT
  USING (auth.uid() IS NOT NULL);

INSERT INTO public.shop_items (id, name, description, cost, category, icon_key, sort_order) VALUES
  ('expert-dsa', 'Expert DSA Questions', 'Unlock hard & expert level algorithm challenges', 300, 'expert', 'zap', 1),
  ('expert-sql', 'Expert SQL Questions', 'Advanced window functions, CTEs & optimization', 250, 'expert', 'graduation-cap', 2),
  ('data-analyst', 'Data Analyst Path', 'Master data cleaning, visualization & SQL queries', 500, 'course', 'bar-chart', 3),
  ('spring-boot', 'Spring Boot Mastery', 'Build production-grade Java microservices', 750, 'course', 'cpu', 4),
  ('machine-learning', 'Machine Learning', 'Neural networks, NLP & computer vision fundamentals', 1000, 'course', 'brain', 5),
  ('system-design', 'System Design', 'Scalable architecture & distributed systems', 800, 'course', 'sparkles', 6)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.user_unlocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES public.shop_items(id) ON DELETE CASCADE,
  cost_paid INTEGER NOT NULL,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, item_id)
);

ALTER TABLE public.user_unlocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own unlocks" ON public.user_unlocks;
CREATE POLICY "Users can view their own unlocks"
  ON public.user_unlocks FOR SELECT
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.purchase_shop_item(p_item_id text)
RETURNS TABLE (unlocked_item_id text, cost_paid integer, remaining_tokens integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_item public.shop_items%ROWTYPE;
  v_balance integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_item FROM public.shop_items WHERE id = p_item_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shop item not found';
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_unlocks WHERE user_id = v_user AND item_id = p_item_id) THEN
    SELECT tokens INTO v_balance FROM public.profiles WHERE user_id = v_user;
    RETURN QUERY SELECT p_item_id, 0, COALESCE(v_balance, 0);
    RETURN;
  END IF;

  SELECT tokens INTO v_balance FROM public.profiles WHERE user_id = v_user FOR UPDATE;
  IF COALESCE(v_balance, 0) < v_item.cost THEN
    RAISE EXCEPTION 'Not enough CC Tokens (need %, have %)', v_item.cost, COALESCE(v_balance, 0);
  END IF;

  PERFORM set_config('app.allow_profile_stat_update', 'on', true);
  UPDATE public.profiles
  SET tokens = tokens - v_item.cost
  WHERE user_id = v_user
  RETURNING tokens INTO v_balance;

  INSERT INTO public.user_unlocks (user_id, item_id, cost_paid)
  VALUES (v_user, p_item_id, v_item.cost);

  RETURN QUERY SELECT p_item_id, v_item.cost, COALESCE(v_balance, 0);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.purchase_shop_item(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_shop_item(text) TO authenticated;

-- ── 9. Persistent AI Coach Messages ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ai_coach_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  mode TEXT NOT NULL DEFAULT 'chat' CHECK (mode IN ('chat', 'code-analysis')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_coach_messages_user_idx
  ON public.ai_coach_messages (user_id, mode, created_at);

ALTER TABLE public.ai_coach_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage their own AI coach messages" ON public.ai_coach_messages;
CREATE POLICY "Users manage their own AI coach messages"
  ON public.ai_coach_messages FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ── 10. Realtime Publication ─────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'matches'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.matches;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'match_submissions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.match_submissions;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'matchmaking_queue'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.matchmaking_queue;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'tournaments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.tournaments;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'tournament_participants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_participants;
  END IF;
END $$;

-- ── Security Advisor Hardening ──────────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION public.guard_tournament_join() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_tournament_player_count() FROM PUBLIC, anon, authenticated;
REVOKE SELECT ON TABLE
  public.ai_coach_messages, public.battle_invites, public.battle_rooms,
  public.elo_history, public.learning_topics, public.match_abandonments,
  public.match_submissions, public.matches, public.matchmaking_queue,
  public.profiles, public.room_participants, public.shop_items,
  public.tournament_participants, public.tournaments,
  public.user_topic_progress, public.user_unlocks
FROM anon;
