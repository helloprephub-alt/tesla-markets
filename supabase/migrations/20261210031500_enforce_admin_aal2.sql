-- Enforce MFA for every authenticated administrator database operation.
-- Non-admin customer sessions are unaffected. Apply only after the owner has
-- enrolled and verified a TOTP factor and the Admin preview login has passed.
do $$
declare
  target record;
  policy_name text := 'Admin sessions require AAL2';
begin
  for target in
    select distinct schemaname, tablename
    from pg_policies
    where schemaname = 'public'
      and (
        coalesce(qual, '') ilike '%is_admin%'
        or coalesce(with_check, '') ilike '%is_admin%'
        or coalesce(qual, '') ilike '%is_tesla_admin%'
        or coalesce(with_check, '') ilike '%is_tesla_admin%'
      )
  loop
    execute format('drop policy if exists %I on %I.%I', policy_name, target.schemaname, target.tablename);
    execute format(
      'create policy %I on %I.%I as restrictive for all to authenticated using (not public.is_tesla_admin() or (select auth.jwt()->>''aal'') = ''aal2'') with check (not public.is_tesla_admin() or (select auth.jwt()->>''aal'') = ''aal2'')',
      policy_name, target.schemaname, target.tablename
    );
  end loop;
end
$$;
