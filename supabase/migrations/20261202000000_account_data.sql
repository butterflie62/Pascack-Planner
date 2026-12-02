alter table public.student_plans
    add column if not exists student_data jsonb not null default '{}'::jsonb
        check (jsonb_typeof(student_data) = 'object'),
    add column if not exists interest_preferences jsonb not null default '[]'::jsonb
        check (jsonb_typeof(interest_preferences) = 'array'),
    add column if not exists student_record_transcript_path text,
    add column if not exists student_record_transcript_name text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'student-transcripts',
    'student-transcripts',
    false,
    15728640,
    array[
        'application/pdf',
        'image/png',
        'image/jpeg',
        'image/webp',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
)
on conflict (id) do update
set public = false,
    file_size_limit = 15728640,
    allowed_mime_types = excluded.allowed_mime_types;
