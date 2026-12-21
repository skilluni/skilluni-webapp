begin;
-- Apply once to the verified SkillUni schema. Catalog reads stay public.
alter policy "Allow public read access to profiles" on public.profiles
  to authenticated using ((select auth.uid()) = id);
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
alter policy "Allow public read access" on public.testimonials
  to anon, authenticated using (status = 'approved');

revoke execute on function public.get_email_by_username(text), public.handle_new_user()
  from public, anon, authenticated;
grant execute on function public.get_email_by_username(text) to service_role;
alter function public.get_email_by_username(text) set search_path = '';
alter function public.handle_new_user() set search_path = '';
alter function public.check_username_exists(text) set search_path = '';
-- Keep the existing signup form's boolean availability check operational.
revoke execute on function public.check_username_exists(text) from public;
grant execute on function public.check_username_exists(text) to anon, authenticated;
commit;
