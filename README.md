# Pascack Planner

A student-friendly course-planning website for Pascack Valley Regional High School District.

Students can build a four-year schedule, explore a personalized course pathway, search and filter the full catalog by subject, grade, level, or interest, and keep class history in Student Record. The planner starts with a short guided flow, saves locally, explains estimated graduation progress, and suggests next courses with their listed prerequisites and possible pathways. Catalog search results and subject pages can add a selected course directly to the schedule draft.

Optional cross-device sync and transcript storage use Supabase Google OAuth (with email/password as an alternative), a database table with row-level security, and a private Storage bucket. Building and saving a local draft does not require an account or a configured Supabase project.

## Set up optional account sync

1. Create a Supabase project.
2. Run [`supabase/migrations/20261117000000_student_planner.sql`](./supabase/migrations/20261117000000_student_planner.sql), then [`supabase/migrations/20261202000000_plan_options.sql`](./supabase/migrations/20261202000000_plan_options.sql), in the Supabase SQL Editor.
3. Add the project's **Project URL** and **public publishable key** (or legacy anon key) to [`supabase-config.js`](./supabase-config.js). Never put a `service_role` key in this website.
4. In Supabase Auth, enable the Google provider and add its Google OAuth client ID and client secret. Use the callback URL shown by Supabase in Google Cloud, and allow your deployed HTTPS site in Supabase's redirect URL settings. Keep the Google client secret in Supabase only; never put it in this website.
5. Serve the site over localhost for development or HTTPS in production, open `planner.html`, and choose **Continue with Google** or use email/password. Plans, saved plan options, and uploaded transcripts are scoped to the signed-in account. Students can also use and save a draft locally without signing in.

The PDF is read in the browser to suggest matching catalog courses. Students must review detected courses and grade assignments; if a grade cannot be read from the transcript, it must be selected before importing. Scanned/image-only PDFs are not supported. The original PDF is uploaded to the private Supabase bucket only when a signed-in student gives permission and saves the plan. The planner stores course selections and statuses, lets students save and compare named plan options, tracks a selected pathway focus and course challenge goal, and downloads the active four-year plan as CSV. Interest selections can influence pathway recommendations. Course credits are not included in the catalog dataset; five credits is an estimate that should be replaced with the school's official value in Student Record. Requirement progress and course recommendations are estimates, not placement approval or a graduation audit.

Transcripts are sensitive student records. This sample has account-level access controls, but it is not a district-approved records system. Obtain the necessary school/district, legal, and privacy review before using real student transcripts, especially with minors. The public publishable/anon key is intended for browser use; the database and storage policies in the migration are essential and must be applied.
