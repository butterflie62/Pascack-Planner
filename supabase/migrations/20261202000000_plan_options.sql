alter table public.student_plans
    add column if not exists plan_options jsonb not null default '[]'::jsonb,
    add column if not exists active_plan_id text,
    add column if not exists pathway_focus text not null default 'undecided',
    add column if not exists rigor_goal text not null default 'balanced';

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'student_plans_plan_options_array'
          and conrelid = 'public.student_plans'::regclass
    ) then
        alter table public.student_plans
            add constraint student_plans_plan_options_array
            check (jsonb_typeof(plan_options) = 'array');
    end if;

    if not exists (
        select 1
        from pg_constraint
        where conname = 'student_plans_pathway_focus'
          and conrelid = 'public.student_plans'::regclass
    ) then
        alter table public.student_plans
            add constraint student_plans_pathway_focus
            check (pathway_focus in ('undecided', 'stem', 'arts', 'humanities', 'business'));
    end if;

    if not exists (
        select 1
        from pg_constraint
        where conname = 'student_plans_rigor_goal'
          and conrelid = 'public.student_plans'::regclass
    ) then
        alter table public.student_plans
            add constraint student_plans_rigor_goal
            check (rigor_goal in ('balanced', 'explore-advanced', 'prioritize-advanced'));
    end if;
end
$$;
