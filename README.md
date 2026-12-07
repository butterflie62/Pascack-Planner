# Pascack Planner

A student-friendly course-planning website for Pascack Valley Regional High School District.

Students can build and compare named four-year pathway maps, explore recommended courses, search and filter the full catalog by subject, grade, level, or interest, and keep class history in Student Record. My Pathway provides a guided flow, saves locally, explains estimated graduation progress, and suggests next courses with their listed prerequisites and possible pathways. Catalog search results and subject pages can add a selected course directly to the active map.

Optional cross-device sync and transcript storage use Supabase Google OAuth (with email/password as an alternative), a database table with row-level security, and a private Storage bucket. Building and saving a local draft does not require an account or a configured Supabase project.

## Set up optional account sync

1. Create a Supabase project.
2. Run [`supabase/migrations/20261117000000_student_planner.sql`](./supabase/migrations/20261117000000_student_planner.sql), [`supabase/migrations/20261202000000_account_data.sql`](./supabase/migrations/20261202000000_account_data.sql), [`supabase/migrations/20261202000000_plan_options.sql`](./supabase/migrations/20261202000000_plan_options.sql), and [`supabase/migrations/20261207000000_program_catalog_admin.sql`](./supabase/migrations/20261207000000_program_catalog_admin.sql) in that order in the Supabase SQL Editor.
3. Add the project's **Project URL** and **public publishable key** (or legacy anon key) to [`supabase-config.js`](./supabase-config.js). Never put a `service_role` key in this website.
4. In Supabase Auth, enable the Google provider and add its Google OAuth client ID and client secret. Use the callback URL shown by Supabase in Google Cloud, and allow your deployed HTTPS site in Supabase's redirect URL settings. Keep the Google client secret in Supabase only; never put it in this website.
5. Serve the site over localhost for development or HTTPS in production, open **My Pathway** (`roadmap.html`), and create/sign in to the administrator's account using **Continue with Google** or email/password. Plans, saved pathway maps, and uploaded transcripts are scoped to the signed-in account. Students can also use and save maps locally without signing in.
6. After creating the administrator's account, grant its role through the Supabase SQL Editor using that account's verified email:

   ```sql
   insert into public.user_roles (user_id, role)
   select id, 'admin' from auth.users where email = 'YOUR_VERIFIED_EMAIL'
   on conflict (user_id) do update set role = excluded.role;
   ```

   The role table has no client-side write policy. Do not grant roles based on email formatting or let users assign their own roles.
7. Reload the site. The **Admin** link appears for the authorized account, which can then open the catalog editor.

Administrators with the assigned Supabase role can open **Admin** to edit the shared course catalog. The first catalog save initializes the shared catalog from the built-in program list. Catalog changes are public and synchronized across the course guide, planner, and student records; removing a class archives it so existing student plans remain intact.

Students must sign in before selecting or reading a transcript PDF. The PDF is read in the browser to suggest matching catalog courses. Students must review detected courses and grade assignments; if a grade cannot be read from the transcript, it must be selected before importing. Scanned/image-only PDFs are not supported. The original PDF is uploaded to the private Supabase bucket only when a signed-in student gives permission and saves the plan. Student Record details, class history, pathway/schedule data, and interest choices sync to the signed-in account before sign-out; local copies are cleared on sign-out and restored after sign-in. A separate transcript saved in Student Record is uploaded only after the student checks its account-storage consent. The planner stores course selections and statuses and downloads the four-year sheet as CSV. Requirement progress and course recommendations are estimates, not placement approval or a graduation audit.

Transcripts are sensitive student records. This sample has account-level access controls, but it is not a district-approved records system. Obtain the necessary school/district, legal, and privacy review before using real student transcripts, especially with minors. The public publishable/anon key is intended for browser use; the database and storage policies in the migration are essential and must be applied.
