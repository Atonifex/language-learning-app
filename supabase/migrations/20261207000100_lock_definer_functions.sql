-- Supabase security advisor fix: SECURITY DEFINER functions should not be callable
-- by anonymous users over /rest/v1/rpc.
-- The trigger function must never be callable over the REST API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
-- RLS helper: signed-in users need it (policies run as the caller); anonymous callers don't.
revoke execute on function public.is_partner_of(uuid) from public, anon;
grant execute on function public.is_partner_of(uuid) to authenticated;
