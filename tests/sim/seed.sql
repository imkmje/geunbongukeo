-- 지어낸 자료(실제 학생·시험 아님). 반 3개 72명, 시험 6개.
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000aa','t@geunbongukeo.local');
insert into public.teachers(user_id) values ('00000000-0000-0000-0000-0000000000aa');
insert into public.classes(name,created_at) values ('가상1반',now()-interval '3 min'),('가상2반',now()-interval '2 min'),('소수반',now()-interval '1 min');
insert into public.students(sid,name,class_id)
 select (10100+100*(c.k-1)+g)::text, '모의학생'||chr((44032+28*(g+30*c.k))::int), c.id
 from (select id,row_number() over(order by created_at) k from public.classes) c, generate_series(1,34) g where c.k<3 or g<=4;
insert into public.tests(title,items,created_at)
 select '근본국어 '||n||'차시 · 독서(사회) · 문학(현대시)',
  (select jsonb_agg(jsonb_build_object('no',i::text,'area',case when i<=5 then '독서' else '문학' end,'type',case when i%2=0 then '추론' else '내용 이해' end,'pts',case when i in(3,8) then 3 else 2 end,'set',case when i<=5 then '사회 가상 지문' else '현대시 가상 작품' end) order by i) from generate_series(1,10) i),
  now()+n*interval '1 second' from generate_series(1,6) n;
insert into public.test_keys(test_id,answers,ex) select id,'3152413524',(select jsonb_agg('정답 해설 예시 '||i) from generate_series(1,10) i) from public.tests;
