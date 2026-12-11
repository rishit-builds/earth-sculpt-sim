CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_stats (id) VALUES (NEW.id) ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_progress (user_id) VALUES (NEW.id) ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO public.character_customization (user_id) VALUES (NEW.id) ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO public.user_settings (user_id) VALUES (NEW.id) ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$function$;

DROP POLICY IF EXISTS "Users can insert own donations" ON public.donations;
REVOKE INSERT ON TABLE public.donations FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Users can insert own stats" ON public.user_stats;
DROP POLICY IF EXISTS "Users can update own stats" ON public.user_stats;
REVOKE INSERT, UPDATE ON TABLE public.user_stats FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "likes readable by signed in users" ON public.community_likes;
REVOKE SELECT ON TABLE public.community_likes FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_community_like_summaries(_screenshot_ids uuid[])
RETURNS TABLE (screenshot_id uuid, like_count bigint, liked_by_me boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT l.screenshot_id,
         count(*)::bigint,
         COALESCE(bool_or(l.user_id = (select auth.uid())), false)
    FROM public.community_likes AS l
   WHERE l.screenshot_id = ANY (COALESCE(_screenshot_ids, ARRAY[]::uuid[]))
   GROUP BY l.screenshot_id;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_community_like_summaries(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_community_like_summaries(uuid[]) TO authenticated, service_role;