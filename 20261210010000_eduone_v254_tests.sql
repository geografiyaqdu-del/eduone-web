-- Review in a disposable database before applying. Requires V251 and V252.
-- In place, no data deletion, no new schedule or worker replacement.
begin;
set local lock_timeout = '3s';
create schema edu_v254_private;
revoke all on schema edu_v254_private from public,anon,authenticated,service_role;
alter table edu_pilot_private.quizzes
  add column v254_category text check (v254_category in ('national','attestation','uzbmb','topic','uncategorized')),
  add column v254_nonce uuid,
  add column v254_content_nonce uuid,
  add column v254_content_edited boolean not null default false;
create index edu_v254_questions_source_hash_idx on edu_pilot_private.questions(source_hash);

create function edu_v254_private.assert_admin()
returns void language plpgsql stable set search_path=pg_catalog as $$
begin
 if not edu_pilot_private.is_admin() then raise insufficient_privilege; end if;
end
$$;

create function edu_v254_private.category_hint(p text)
returns text language sql immutable set search_path=pg_catalog as $$
 select case when count(*)=1 then min(t.category) end
 from (values
   ('national','(^|[^[:alnum:]])(national|milliy[[:space:]]+sertifikat)([^[:alnum:]]|$)'),
   ('attestation','(^|[^[:alnum:]])(attestation|attestatsiya[[:alpha:]]*|attestatsion)([^[:alnum:]]|$)'),
   ('uzbmb','(^|[^[:alnum:]])(uzbmb|bmba|dtm|kirish[[:space:]]+imtihon[[:alpha:]]*)([^[:alnum:]]|$)'),
   ('topic','(^|[^[:alnum:]])(topic|mavzulashtirilgan|mavzulashgan|[0-9]+[[:space:]-]*sinf|mavzu[[:space:]]+bo.yicha)([^[:alnum:]]|$)')
 ) t(category,pattern) where p ~* t.pattern
$$;
create function edu_v254_private.category(z edu_pilot_private.quizzes)
returns text language sql immutable set search_path=pg_catalog as $$
 select coalesce(z.v254_category,
   case when nullif(btrim(z.asset->>'category'),'') is not null
        then edu_v254_private.category_hint(z.asset->>'category')
        else edu_v254_private.category_hint(z.title)
   end,'uncategorized')
$$;
-- Version tokens must not expose the underlying digest of the answer-bearing JSON.
create function edu_v254_private.content_revision(z edu_pilot_private.quizzes)
returns text language sql immutable set search_path=pg_catalog as $$
 select encode(sha256(convert_to('edu_v254_content:'||coalesce(z.v254_content_nonce,z.id)::text,'UTF8')),'hex')
$$;
create function edu_v254_private.revision(z edu_pilot_private.quizzes)
returns text language sql stable set search_path=pg_catalog as $$
 select encode(sha256(convert_to(jsonb_build_array(edu_v254_private.content_revision(z),z.title,
   extract(epoch from z.published_at),z.v254_category,z.v254_nonce)::text,'UTF8')),'hex')
$$;
create function edu_v254_private.valid_header(p_title text,p_category text,p_payload jsonb)
returns boolean language sql immutable set search_path=pg_catalog as $$
 select coalesce(char_length(btrim(p_title)) between 1 and 180
   and p_title !~ '[[:cntrl:]<>]'
   and p_category in ('national','attestation','uzbmb','topic','uncategorized')
   and jsonb_typeof(p_payload)='object' and octet_length(p_payload::text)<=512000
   and p_payload->>'language'='uz' and lower(btrim(p_payload->>'subject'))='geografiya'
   and case when jsonb_typeof(p_payload->'questions')='array'
            then jsonb_array_length(p_payload->'questions') between 1 and 150 else false end,false)
$$;
create function edu_v254_private.get_locked(p_quiz_id uuid,p_revision text)
returns edu_pilot_private.quizzes language plpgsql set search_path=pg_catalog as $$
declare z edu_pilot_private.quizzes;
begin
 select q.* into z from edu_pilot_private.quizzes q where id=p_quiz_id for update;
 if not found or p_revision is distinct from edu_v254_private.revision(z) then
   raise exception 'edu_v254_stale_quiz' using errcode='PT409';
 end if;
 return z;
end
$$;

create function edu_v254_private.clean_unreferenced(p_hashes bytea[])
returns jsonb language plpgsql set search_path=pg_catalog as $$
declare target bytea[]; j record; old_n integer; new_n integer;
begin
 -- All question writers hold a lock on quizzes, including V251 (on INSERT) and V252 (wrapper).
 -- Retain hashes referenced by any other published OR unpublished quiz.
 select coalesce(array_agg(distinct h),array[]::bytea[]) into target
 from unnest(p_hashes) as v(h)
 where not exists (select 1 from edu_pilot_private.questions x where x.source_hash=h);
 if cardinality(target)=0 then
   return jsonb_build_object('v251_jobs',0,'v252_jobs',0);
 end if;
 -- Serialize against both workers in their queue order; lock before inspecting lease state.
 for j in select state,lease_until from edu_pilot_private.jobs
         where source_hash=any(target) and locale in ('en','ru') order by available_at,created_at,id for update nowait
 loop
   if j.state='processing' and (j.lease_until is null or j.lease_until>clock_timestamp()) then
     raise exception 'edu_v254_translation_in_progress' using errcode='PT409';
   end if;
 end loop;
 for j in select state,lease_until from edu_v252_private.jobs
         where source_hash=any(target) and locale in ('en','ru') order by available_at,created_at,id for update nowait
 loop
   if j.state='processing' and (j.lease_until is null or j.lease_until>clock_timestamp()) then
     raise exception 'edu_v254_translation_in_progress' using errcode='PT409';
   end if;
 end loop;
 delete from edu_pilot_private.jobs where source_hash=any(target) and locale in ('en','ru');
 get diagnostics old_n=row_count;
 delete from edu_v252_private.jobs where source_hash=any(target) and locale in ('en','ru');
 get diagnostics new_n=row_count;
 return jsonb_build_object('v251_jobs',old_n,'v252_jobs',new_n);
exception when lock_not_available then
 raise exception 'edu_v254_translation_in_progress' using errcode='PT409';
end
$$;

-- Keep the proven V252 implementation; replace only the public import entry point
-- with a wrapper so an old cached app cannot implicitly re-publish a V254-managed draft.
alter function public.edu_v252_import(text,jsonb) set schema edu_v254_private;
alter function edu_v254_private.edu_v252_import(text,jsonb) rename to import_v252_impl;
revoke all on function edu_v254_private.import_v252_impl(text,jsonb) from public,anon,authenticated,service_role;
create function public.edu_v252_import(p_title text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare z edu_pilot_private.quizzes;
begin
 perform edu_v254_private.assert_admin();
 if not edu_v254_private.valid_header(p_title,'uncategorized',p_payload) then
   raise exception 'pilot_invalid_asset' using errcode='22023';
 end if;
 lock table edu_pilot_private.quizzes in share row exclusive mode;
 select q.* into z from edu_pilot_private.quizzes q
   where q.asset_hash=sha256(convert_to(p_payload::text,'UTF8'));
 if found and z.v254_nonce is not null and z.published_at is null then
   return jsonb_build_object('quiz_id',z.id,'inserted',false,'questions',jsonb_array_length(z.asset->'questions'),'is_published',false);
 end if;
 return edu_v254_private.import_v252_impl(p_title,p_payload);
end
$$;

-- Keep V251 publication compatible for unmanaged drafts. Serialize the legacy
-- call with V254 edits, publication, and deletion so a stale admin cannot
-- undo a V254 unpublish, even if both legacy RU/EN approvals still exist.
alter function public.edu_pilot_admin_publish(uuid) set schema edu_v254_private;
alter function edu_v254_private.edu_pilot_admin_publish(uuid) rename to publish_v251_impl;
revoke all on function edu_v254_private.publish_v251_impl(uuid) from public,anon,authenticated,service_role;
create function public.edu_pilot_admin_publish(p_quiz_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare z edu_pilot_private.quizzes;
begin
 perform edu_v254_private.assert_admin();
 lock table edu_pilot_private.quizzes in share row exclusive mode;
 select q.* into z from edu_pilot_private.quizzes q where q.id=p_quiz_id;
 if found and z.v254_nonce is not null and z.published_at is null then
   raise exception 'edu_v254_current_client_required' using errcode='PT409';
 end if;
 return edu_v254_private.publish_v251_impl(p_quiz_id);
end
$$;

create function public.edu_v254_catalog()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 return coalesce((
   select jsonb_agg(jsonb_build_object(
     'id',z.id,'title',z.title,'category',edu_v254_private.category(z),
     'is_published',z.published_at is not null,'question_count',(select count(*) from edu_pilot_private.questions x where x.quiz_id=z.id),
     'content_revision',edu_v254_private.content_revision(z),'content_edited',z.v254_content_edited
   ) order by z.created_at desc,z.id)
   from edu_pilot_private.quizzes z where z.published_at is not null or edu_pilot_private.is_admin()
 ),'[]'::jsonb);
end
$$;

create function public.edu_v254_admin_get(p_quiz_id uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare z edu_pilot_private.quizzes;
begin
 perform edu_v254_private.assert_admin();
 select q.* into z from edu_pilot_private.quizzes q where id=p_quiz_id;
 if not found then raise exception 'edu_v254_missing_quiz' using errcode='PT404'; end if;
 return jsonb_build_object('id',z.id,'title',z.title,'category',edu_v254_private.category(z),
   'is_published',z.published_at is not null,'question_count',(select count(*) from edu_pilot_private.questions x where x.quiz_id=z.id),
   'asset',z.asset,'revision',edu_v254_private.revision(z),'content_revision',edu_v254_private.content_revision(z),
   'content_edited',z.v254_content_edited);
end
$$;

create function public.edu_v254_import(p_title text,p_category text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare z edu_pilot_private.quizzes; receipt jsonb;
begin
 perform edu_v254_private.assert_admin();
 if not edu_v254_private.valid_header(p_title,p_category,p_payload) then
   raise exception 'edu_v254_invalid_asset' using errcode='22023'; end if;
 lock table edu_pilot_private.quizzes in share row exclusive mode;
 select q.* into z from edu_pilot_private.quizzes q
   where q.asset_hash=sha256(convert_to(p_payload::text,'UTF8'));
 if found then
   return jsonb_build_object('quiz_id',z.id,'inserted',false,'questions',
      (select count(*) from edu_pilot_private.questions x where x.quiz_id=z.id),
      'is_published',z.published_at is not null,'category',edu_v254_private.category(z));
 end if;
 receipt:=edu_v254_private.import_v252_impl(p_title,p_payload);
 update edu_pilot_private.quizzes q set v254_category=p_category,v254_nonce=gen_random_uuid()
   where q.id=(receipt->>'quiz_id')::uuid;
 return receipt||jsonb_build_object('category',p_category);
end
$$;

create function public.edu_v254_admin_update(p_quiz_id uuid,p_revision text,p_title text,p_category text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare z edu_pilot_private.quizzes; q jsonb; qa jsonb; n integer; pts numeric; new_hash bytea; v_old_hash bytea;
 old_hashes bytea[]:=array[]::bytea[]; changed_hashes bytea[]:=array[]::bytea[]; seen integer[]:=array[]::integer[];
begin
 perform edu_v254_private.assert_admin();
 if not edu_v254_private.valid_header(p_title,p_category,p_payload) then
   raise exception 'edu_v254_invalid_asset' using errcode='22023'; end if;
 lock table edu_pilot_private.quizzes in share row exclusive mode;
 z:=edu_v254_private.get_locked(p_quiz_id,p_revision);
 if jsonb_array_length(p_payload->'questions')<>(select count(*) from edu_pilot_private.questions x where x.quiz_id=p_quiz_id) then
   raise exception 'edu_v254_question_count_fixed' using errcode='22023'; end if;
 new_hash:=sha256(convert_to(p_payload::text,'UTF8'));
 if exists(select 1 from edu_pilot_private.quizzes x where x.asset_hash=new_hash and x.id<>p_quiz_id) then
   raise exception 'edu_v254_duplicate_asset' using errcode='PT409'; end if;
 for q in select value from jsonb_array_elements(p_payload->'questions') loop
   if jsonb_typeof(q) is distinct from 'object' or jsonb_typeof(q->'options') is distinct from 'object'
      or not(coalesce(q->>'number','') ~ '^[1-9][0-9]{0,5}$') or jsonb_typeof(q->'number') is distinct from 'number'
      or jsonb_typeof(q->'points') is distinct from 'number'
      or coalesce(q->>'correct_answer','') not in ('A','B','C','D')
      or (q ? 'explanation' and jsonb_typeof(q->'explanation') not in ('null','string')) then
     raise exception 'edu_v254_invalid_question' using errcode='22023';
   end if;
   n:=(q->>'number')::integer;
   pts:=(q->>'points')::numeric;
   if n>100000 or n=any(seen) or pts<0 or pts>1000 or scale(pts)>4 then
     raise exception 'edu_v254_invalid_number_or_points' using errcode='22023';
   end if;
   seen:=array_append(seen,n);
   qa:=jsonb_build_array(q->'question',q->'options'->'A',q->'options'->'B',q->'options'->'C',q->'options'->'D');
   if not edu_pilot_private.valid_slots(qa) or (select count(distinct lower(regexp_replace(btrim(val),'[[:space:]]+',' ','g')))
      from jsonb_array_elements_text(qa) with ordinality as t(val,ord) where ord>1)<>4 then
     raise exception 'edu_v254_invalid_question_text' using errcode='22023';
   end if;
   select x.source_hash into v_old_hash from edu_pilot_private.questions x where x.quiz_id=p_quiz_id and x.number=n;
   if not found then raise exception 'edu_v254_question_number_fixed' using errcode='22023'; end if;
   if v_old_hash<>sha256(convert_to(qa::text,'UTF8')) then
     old_hashes:=array_append(old_hashes,v_old_hash);
     changed_hashes:=array_append(changed_hashes,sha256(convert_to(qa::text,'UTF8')));
   end if;
   update edu_pilot_private.questions x
      set source=qa,source_hash=sha256(convert_to(qa::text,'UTF8')),correct=q->>'correct_answer',points=pts
      where x.quiz_id=p_quiz_id and x.number=n;
 end loop;
 perform edu_v254_private.clean_unreferenced(old_hashes);
 insert into edu_v252_private.jobs(source_hash,locale,source)
   select qx.source_hash,l.locale,qx.source
   from (select distinct x.source_hash,x.source from edu_pilot_private.questions x
         where x.quiz_id=p_quiz_id and x.source_hash=any(changed_hashes)) qx
   cross join (values('en'),('ru')) l(locale)
   where not exists (select 1 from edu_pilot_private.jobs old
      where old.source_hash=qx.source_hash and old.locale=l.locale and old.state='approved')
   order by qx.source_hash,l.locale on conflict(source_hash,locale) do nothing;
 update edu_pilot_private.quizzes x set title=btrim(p_title),asset=p_payload,asset_hash=new_hash,
   v254_category=p_category,v254_nonce=gen_random_uuid(),
   v254_content_nonce=case when z.asset_hash<>new_hash then gen_random_uuid() else z.v254_content_nonce end,
   v254_content_edited=z.v254_content_edited or z.asset_hash<>new_hash where x.id=p_quiz_id;
 return public.edu_v254_admin_get(p_quiz_id);
end
$$;

create function public.edu_v254_admin_publish(p_quiz_id uuid,p_revision text,p_published boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare z edu_pilot_private.quizzes;
begin
 perform edu_v254_private.assert_admin();
 if p_published is null then raise exception 'edu_v254_publication_required' using errcode='22023'; end if;
 -- Acquire the same table lock order as import/delete before taking a quiz row lock.
 lock table edu_pilot_private.quizzes in share row exclusive mode;
 z:=edu_v254_private.get_locked(p_quiz_id,p_revision);
 if p_published and not exists (select 1 from edu_pilot_private.questions x where x.quiz_id=p_quiz_id) then
   raise exception 'edu_v254_empty_quiz' using errcode='22023'; end if;
 update edu_pilot_private.quizzes x set published_at=case when p_published then coalesce(z.published_at,statement_timestamp()) else null end,
   v254_nonce=gen_random_uuid() where id=p_quiz_id;
 return public.edu_v254_admin_get(p_quiz_id);
end
$$;

create function public.edu_v254_admin_delete(p_quiz_id uuid,p_revision text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare z edu_pilot_private.quizzes; hashes bytea[]; n integer; cleaned jsonb;
begin
 perform edu_v254_private.assert_admin();
 lock table edu_pilot_private.quizzes in share row exclusive mode;
 z:=edu_v254_private.get_locked(p_quiz_id,p_revision);
 select coalesce(array_agg(distinct source_hash),array[]::bytea[]) into hashes
   from edu_pilot_private.questions where quiz_id=p_quiz_id;
 delete from edu_pilot_private.questions where quiz_id=p_quiz_id;
 get diagnostics n=row_count;
 cleaned:=edu_v254_private.clean_unreferenced(hashes);
 delete from edu_pilot_private.quizzes where id=p_quiz_id;
 return jsonb_build_object('id',p_quiz_id,'deleted',true,'questions',n)||cleaned;
end
$$;

-- Keep original grader behavior for unaffected old clients, but reject anonymous
-- versioning on edited tests to prevent a cached V253 attempt receiving the new key.
alter function public.edu_pilot_grade(uuid,jsonb) set schema edu_v254_private;
alter function edu_v254_private.edu_pilot_grade(uuid,jsonb) rename to grade_impl;
revoke all on function edu_v254_private.grade_impl(uuid,jsonb) from public,anon,authenticated,service_role;
create function public.edu_pilot_grade(p_quiz_id uuid,p_answers jsonb)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 if exists(select 1 from edu_pilot_private.quizzes q where q.id=p_quiz_id and q.v254_content_edited) then
   raise exception 'edu_v254_current_client_required' using errcode='PT409';
 end if;
 return edu_v254_private.grade_impl(p_quiz_id,p_answers);
end
$$;

-- Stable reads use one SQL statement snapshot for version and question/grade data.
create function public.edu_v254_attempt(p_quiz_id uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare z edu_pilot_private.quizzes;
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 select q.* into z from edu_pilot_private.quizzes q where id=p_quiz_id and published_at is not null;
 if not found then raise exception 'edu_v254_unavailable' using errcode='PT404'; end if;
 return jsonb_build_object('revision',edu_v254_private.revision(z),'content_revision',edu_v254_private.content_revision(z),
   'content_edited',z.v254_content_edited,'questions',public.edu_v252_read(p_quiz_id));
end
$$;

create function public.edu_v254_grade(p_quiz_id uuid,p_revision text,p_answers jsonb)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare z edu_pilot_private.quizzes;
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 select q.* into z from edu_pilot_private.quizzes q where id=p_quiz_id and published_at is not null;
 if not found or p_revision is distinct from edu_v254_private.revision(z) then
   raise exception 'edu_v254_stale_attempt' using errcode='PT409'; end if;
 return edu_v254_private.grade_impl(p_quiz_id,p_answers);
end
$$;

revoke all on all functions in schema edu_v254_private from public,anon,authenticated,service_role;
revoke all on function public.edu_v252_import(text,jsonb),public.edu_pilot_grade(uuid,jsonb),public.edu_pilot_admin_publish(uuid),public.edu_v254_catalog(),public.edu_v254_admin_get(uuid),public.edu_v254_import(text,text,jsonb),
 public.edu_v254_admin_update(uuid,text,text,text,jsonb),public.edu_v254_admin_publish(uuid,text,boolean),public.edu_v254_admin_delete(uuid,text),
 public.edu_v254_attempt(uuid),public.edu_v254_grade(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.edu_v252_import(text,jsonb),public.edu_pilot_grade(uuid,jsonb),public.edu_pilot_admin_publish(uuid),public.edu_v254_catalog(),public.edu_v254_admin_get(uuid),public.edu_v254_import(text,text,jsonb),
 public.edu_v254_admin_update(uuid,text,text,text,jsonb),public.edu_v254_admin_publish(uuid,text,boolean),public.edu_v254_admin_delete(uuid,text),
 public.edu_v254_attempt(uuid),public.edu_v254_grade(uuid,text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
