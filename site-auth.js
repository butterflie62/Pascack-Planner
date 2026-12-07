const siteAuthNavigation = document.querySelector(".site-nav");
const siteAuthConfig = window.PASCACK_SUPABASE_CONFIG;
const siteAuthStatus = document.createElement("span");
siteAuthStatus.className = "nav-auth-status";
siteAuthStatus.setAttribute("role", "status");
siteAuthStatus.setAttribute("aria-live", "polite");
siteAuthNavigation.append(siteAuthStatus);
const adminNavigationLink = document.createElement("a");
adminNavigationLink.className = "nav-admin";
adminNavigationLink.href = "./admin.html";
adminNavigationLink.textContent = "Admin";
adminNavigationLink.hidden = true;
siteAuthNavigation.append(adminNavigationLink);

function updateSiteNavAuth(isSignedIn) {
    const control = siteAuthNavigation.querySelector(".nav-signin");
    if (!control) return;

    if (isSignedIn && control.tagName !== "BUTTON") {
        const signOutButton = document.createElement("button");
        signOutButton.type = "button";
        signOutButton.className = "nav-signin";
        signOutButton.textContent = "Sign out";
        siteAuthStatus.textContent = "";
        control.replaceWith(signOutButton);
    } else if (!isSignedIn && control.tagName !== "A") {
        const signInLink = document.createElement("a");
        signInLink.className = "nav-signin";
        signInLink.href = "./planner.html#auth-panel";
        signInLink.textContent = "Sign in / Sign up";
        control.replaceWith(signInLink);
    }
}

if (siteAuthConfig?.url && siteAuthConfig.anonKey && window.supabase?.createClient) {
    const adminAccessClient = window.supabase.createClient(siteAuthConfig.url, siteAuthConfig.anonKey);
    window.PascackSiteAuthClient = adminAccessClient;
    let adminAccessCheck = 0;

    async function updateAdminNavigation(user) {
        const check = ++adminAccessCheck;
        adminNavigationLink.hidden = true;
        if (!user) return;

        try {
            const { data, error } = await adminAccessClient
                .from("user_roles")
                .select("role")
                .eq("user_id", user.id)
                .eq("role", "admin")
                .maybeSingle();
            if (check !== adminAccessCheck) return;
            if (error) {
                siteAuthStatus.textContent = `Could not verify admin access: ${error.message}`;
                return;
            }
            adminNavigationLink.hidden = !data;
        } catch (error) {
            if (check === adminAccessCheck) {
                siteAuthStatus.textContent = `Could not verify admin access: ${error.message || "request failed"}`;
            }
        }
    }

    adminAccessClient.auth.getSession().then(({ data, error }) => {
        if (error) {
            siteAuthStatus.textContent = `Could not check admin access: ${error.message}`;
            return;
        }
        void updateAdminNavigation(data.session?.user);
    }).catch((error) => {
        siteAuthStatus.textContent = `Could not check admin access: ${error.message || "request failed"}`;
    });

    adminAccessClient.auth.onAuthStateChange((_event, session) => {
        void updateAdminNavigation(session?.user);
    });
}

if (!document.querySelector("#planner-app")
    && siteAuthConfig?.url
    && siteAuthConfig.anonKey
    && window.supabase?.createClient) {
    const siteAuthClient = window.PascackSiteAuthClient;
    let activeUserId = null;
    let signedOutCleanup = null;
    let reloadAfterCleanup = false;

    function clearDataAfterSignOut() {
        if (!signedOutCleanup) {
            signedOutCleanup = window.PascackAccountData.clearLocalAccountData();
        }
        return signedOutCleanup.then(() => {
            if (!reloadAfterCleanup) {
                reloadAfterCleanup = true;
                window.location.reload();
            }
        });
    }

    async function restoreSignedInData(user) {
        if (activeUserId === user.id) return;
        activeUserId = user.id;
        try {
            const { data, error } = await siteAuthClient
                .from("student_plans")
                .select("current_grade,courses,transcript_path,student_data,interest_preferences,student_record_transcript_path,student_record_transcript_name")
                .eq("user_id", user.id)
                .maybeSingle();
            if (error) throw error;
            if (!data) return;
            if (!window.PascackAccountData.isStudentData(data.student_data)
                && !data.student_record_transcript_path) return;
            const changed = await window.PascackAccountData.restoreAccountSnapshot(
                siteAuthClient,
                data,
                data.current_grade
            );
            if (changed) window.location.reload();
        } catch (error) {
            siteAuthStatus.textContent = window.PascackAccountData.accountSyncSchemaMessage(error)
                || `Could not restore your saved information: ${error.message || "request failed"}`;
        }
    }

    async function signOutFromNavigation(control) {
        control.disabled = true;
        control.textContent = "Saving and signing out…";
        siteAuthStatus.textContent = "";
        let uploadedTranscriptPath = null;
        let snapshotSaved = false;
        let signedOut = false;
        try {
            const user = (await siteAuthClient.auth.getUser()).data.user;
            if (!user) throw new Error("Your sign-in has expired. Reload the page and try again.");
            const { data: existing, error: loadError } = await siteAuthClient
                .from("student_plans")
                .select("current_grade,courses,transcript_path,student_record_transcript_path,student_record_transcript_name")
                .eq("user_id", user.id)
                .maybeSingle();
            if (loadError) throw loadError;

            const snapshot = await window.PascackAccountData.prepareAccountSnapshot(
                siteAuthClient,
                user.id,
                existing?.student_record_transcript_path,
                existing?.student_record_transcript_name
            );
            uploadedTranscriptPath = snapshot.uploadedTranscriptPath;
            if (snapshot.hasUnconsentedTranscript && !window.confirm(
                "A transcript saved in Student Record has not been approved for account storage. Sign out and remove that local file? It will not be restored on another device."
            )) {
                control.disabled = false;
                control.textContent = "Sign out";
                return;
            }

            const savedGrade = Number(snapshot.student_data.profile.currentGrade);
            const { error: saveError } = await siteAuthClient.from("student_plans").upsert({
                user_id: user.id,
                current_grade: Number.isInteger(savedGrade) && savedGrade >= 9 && savedGrade <= 12
                    ? savedGrade
                    : Number(existing?.current_grade) || 9,
                courses: existing?.courses || [],
                transcript_path: existing?.transcript_path || null,
                student_data: snapshot.student_data,
                interest_preferences: snapshot.interest_preferences,
                student_record_transcript_path: snapshot.student_record_transcript_path,
                student_record_transcript_name: snapshot.student_record_transcript_name,
                updated_at: new Date().toISOString()
            }, { onConflict: "user_id" });
            if (saveError) throw saveError;
            snapshotSaved = true;

            if (snapshot.uploadedTranscriptPath) {
                await window.PascackAccountData.markLocalTranscriptSynced(snapshot.uploadedTranscriptPath);
            }
            if (snapshot.previousTranscriptPath
                && snapshot.previousTranscriptPath !== snapshot.student_record_transcript_path) {
                const { error } = await siteAuthClient.storage
                    .from("student-transcripts")
                    .remove([snapshot.previousTranscriptPath]);
                if (error) throw new Error(`Account data saved, but the previous transcript could not be removed: ${error.message}`);
            }

            const { error: signOutError } = await siteAuthClient.auth.signOut();
            if (signOutError) throw signOutError;
            signedOut = true;
            await clearDataAfterSignOut();
        } catch (error) {
            if (uploadedTranscriptPath && !snapshotSaved) {
                try {
                    const { error: cleanupError } = await siteAuthClient.storage
                        .from("student-transcripts")
                        .remove([uploadedTranscriptPath]);
                    if (cleanupError) {
                        siteAuthStatus.textContent = `Could not sign out: ${error.message}. The new transcript copy could not be removed: ${cleanupError.message}`;
                    }
                } catch (cleanupError) {
                    siteAuthStatus.textContent = `Could not sign out: ${error.message}. The new transcript copy could not be removed: ${cleanupError.message || "request failed"}`;
                }
            }
            if (!siteAuthStatus.textContent) {
                siteAuthStatus.textContent = window.PascackAccountData.accountSyncSchemaMessage(error)
                    || (signedOut
                    ? `Signed out, but some local information could not be removed: ${error.message || "request failed"}`
                    : snapshotSaved
                        ? `Your information was saved, but sign-out failed: ${error.message || "request failed"}`
                        : `Could not save your information or sign out: ${error.message || "request failed"}`);
            }
            control.disabled = false;
            control.textContent = signedOut ? "Local data cleanup failed" : "Sign out failed";
            control.title = error.message || "The request failed.";
        }
    }

    siteAuthNavigation.addEventListener("click", (event) => {
        const control = event.target.closest(".nav-signin");
        if (control?.tagName === "BUTTON") void signOutFromNavigation(control);
    });

    siteAuthClient.auth.getSession().then(({ data, error }) => {
        if (error) {
            siteAuthStatus.textContent = `Could not check sign-in status: ${error.message}`;
            return;
        }
        if (data.session?.user) {
            updateSiteNavAuth(true);
            void restoreSignedInData(data.session.user);
        }
    }).catch((error) => {
        siteAuthStatus.textContent = `Could not check sign-in status: ${error.message || "request failed"}`;
    });

    siteAuthClient.auth.onAuthStateChange((_event, session) => {
        updateSiteNavAuth(Boolean(session));
        if (session?.user) {
            void restoreSignedInData(session.user);
        } else {
            const wasSignedIn = Boolean(activeUserId);
            activeUserId = null;
            if (wasSignedIn) {
                void clearDataAfterSignOut().catch((error) => {
                    siteAuthStatus.textContent = `Signed out, but some local information could not be removed: ${error.message}`;
                });
            }
        }
    });
}
