const adminConfig = window.PASCACK_SUPABASE_CONFIG;
const adminStatus = document.querySelector("#admin-status");
const adminEditor = document.querySelector("#admin-editor");
const adminSaveStatus = document.querySelector("#admin-save-status");
const adminSignInLink = document.querySelector("#admin-sign-in-link");
const adminProgramSelect = document.querySelector("#admin-program-select");
const adminCourseSelect = document.querySelector("#admin-course-select");
const adminCourseForm = document.querySelector("#admin-course-form");
const adminCourseTitle = document.querySelector("#admin-course-title");
const adminCourseGrades = document.querySelector("#admin-course-grades");
const adminCoursePrerequisite = document.querySelector("#admin-course-prerequisite");
const adminCourseRequirement = document.querySelector("#admin-course-requirement");
const adminAddCourseButton = document.querySelector("#admin-add-course");
const adminArchiveCourseButton = document.querySelector("#admin-archive-course");
const adminSaveCatalogButton = document.querySelector("#admin-save-catalog");

let adminClient;
let adminUser;
let catalog;
let catalogUpdatedAt = null;
let hasUnsavedChanges = false;
let selectedCourseIndex = -1;
let adminVerification = 0;

function setAdminStatus(message, isError = false) {
    adminStatus.textContent = message;
    adminStatus.classList.toggle("is-error", isError);
}

function setSaveStatus(message, isError = false) {
    adminSaveStatus.textContent = message;
    adminSaveStatus.classList.toggle("is-error", isError);
}

function cloneCatalog(programs) {
    return programs.map((program) => ({
        ...program,
        courses: program.courses.map((course) => ({ ...course }))
    }));
}

function defaultCatalog() {
    return cloneCatalog(window.PASCACK_PROGRAMS_BUILTIN || []).map((program) => ({
        ...program,
        courses: program.courses.map((course) => ({
            ...course,
            requirement: course.requirement || StudentPlanner.requirementForCourse(program.id, course.title),
            archived: course.archived === true
        }))
    }));
}

function selectedProgram() {
    return catalog.find((program) => program.id === adminProgramSelect.value);
}

function selectedCourse() {
    return selectedProgram()?.courses[selectedCourseIndex] || null;
}

function markCatalogChanged(message = "Unsaved catalog changes.") {
    hasUnsavedChanges = true;
    adminSaveCatalogButton.disabled = false;
    setSaveStatus(message);
}

function updateCourseFromForm() {
    const course = selectedCourse();
    if (!course) return;
    course.title = adminCourseTitle.value;
    course.grades = adminCourseGrades.value;
    course.prerequisite = adminCoursePrerequisite.value;
    course.requirement = adminCourseRequirement.value;

    const option = [...adminCourseSelect.options].find((item) => item.value === String(selectedCourseIndex));
    if (option) {
        option.textContent = `${course.title || "Untitled class"}${course.archived ? " (archived)" : ""}`;
    }
    markCatalogChanged();
}

function renderCourseOptions() {
    const program = selectedProgram();
    adminCourseSelect.replaceChildren();
    for (const [index, course] of (program?.courses || []).entries()) {
        const option = document.createElement("option");
        option.value = String(index);
        option.textContent = `${course.title || "Untitled class"}${course.archived ? " (archived)" : ""}`;
        adminCourseSelect.append(option);
    }

    if (!program?.courses.length) {
        selectedCourseIndex = -1;
    } else if (selectedCourseIndex < 0 || selectedCourseIndex >= program.courses.length) {
        selectedCourseIndex = 0;
    }
    adminCourseSelect.value = selectedCourseIndex < 0 ? "" : String(selectedCourseIndex);
    renderCourseEditor();
}

function renderCourseEditor() {
    const course = selectedCourse();
    adminCourseForm.hidden = !course;
    if (!course) return;

    adminCourseTitle.value = course.title;
    adminCourseGrades.value = course.grades;
    adminCoursePrerequisite.value = course.prerequisite;
    adminCourseRequirement.value = course.requirement;
    adminArchiveCourseButton.textContent = course.archived ? "Restore to program" : "Remove from program";
}

function renderProgramOptions() {
    adminProgramSelect.replaceChildren();
    for (const program of catalog) {
        const option = document.createElement("option");
        option.value = program.id;
        option.textContent = program.name;
        adminProgramSelect.append(option);
    }
}

function populateRequirementOptions() {
    adminCourseRequirement.replaceChildren();
    for (const [id, label] of Object.entries(StudentPlanner.requirementLabels)) {
        const option = document.createElement("option");
        option.value = id;
        option.textContent = label;
        adminCourseRequirement.append(option);
    }
}

function normalizeCatalog(programs) {
    return cloneCatalog(programs).map((program) => ({
        ...program,
        courses: program.courses.map((course) => ({
            ...course,
            requirement: Object.hasOwn(StudentPlanner.requirementLabels, course.requirement)
                ? course.requirement
                : StudentPlanner.requirementForCourse(program.id, course.title),
            archived: course.archived === true
        }))
    }));
}

function validateCatalog() {
    if (!window.PascackProgramCatalogCache.isValid(catalog)) {
        throw new Error("The catalog has invalid or incomplete fields.");
    }

    for (const program of catalog) {
        const titles = new Set();
        for (const course of program.courses) {
            const title = course.title.trim();
            if (!title) throw new Error(`Every class in ${program.name} needs a title.`);
            const normalizedTitle = title.toLocaleLowerCase();
            if (titles.has(normalizedTitle)) {
                throw new Error(`${program.name} contains more than one class named “${title}”.`);
            }
            titles.add(normalizedTitle);

            const grades = course.grades.trim();
            if (grades && !/^(?:\s*(?:9|10|11|12)(?:\s*-\s*(?:9|10|11|12))?\s*)(?:(?:,|and)\s*(?:9|10|11|12)(?:\s*-\s*(?:9|10|11|12))?\s*)*$/i.test(grades)) {
                throw new Error(`Grades for “${title}” must use grade numbers 9–12, separated by commas or “and”.`);
            }
        }
    }
}

function setEditorVisible(visible) {
    adminEditor.hidden = !visible;
    document.querySelector("#admin-gate").hidden = visible;
}

function handleCatalogError(error) {
    setEditorVisible(false);
    setAdminStatus(error.message || "Could not load catalog administration.", true);
}

async function loadAdminCatalog(verification) {
    const { data, error } = await adminClient
        .from("program_catalog")
        .select("programs,updated_at")
        .eq("id", "main")
        .maybeSingle();
    if (verification !== adminVerification || !adminUser) return;
    if (error) throw new Error(`Could not load the shared catalog: ${error.message}`);

    if (data) {
        if (!window.PascackProgramCatalogCache.isValid(data.programs)) {
            throw new Error("The shared catalog contains invalid data. Ask a project administrator to restore it.");
        }
        catalog = normalizeCatalog(data.programs);
        catalogUpdatedAt = data.updated_at;
        hasUnsavedChanges = data.programs.some((program) =>
            program.courses.some((course) => !Object.hasOwn(StudentPlanner.requirementLabels, course.requirement))
        );
    } else {
        catalog = defaultCatalog();
        hasUnsavedChanges = true;
    }

    populateRequirementOptions();
    renderProgramOptions();
    renderCourseOptions();
    setEditorVisible(true);
    if (data) {
        if (hasUnsavedChanges) {
            setSaveStatus("Catalog loaded with missing requirement assignments. Save to apply the defaults.");
            adminSaveCatalogButton.disabled = false;
        } else {
            setSaveStatus("Catalog loaded.");
            adminSaveCatalogButton.disabled = true;
        }
    } else {
        setSaveStatus("The shared catalog is not initialized yet. Review it and save to publish the built-in catalog.");
        adminSaveCatalogButton.disabled = false;
    }
}

async function saveCatalog(event) {
    event.preventDefault();
    updateCourseFromForm();
    adminSaveCatalogButton.disabled = true;
    setSaveStatus("Saving catalog…");

    try {
        validateCatalog();
        const updatedAt = new Date().toISOString();
        const payload = {
            programs: catalog,
            updated_at: updatedAt,
            updated_by: adminUser.id
        };
        let response;
        if (catalogUpdatedAt) {
            response = await adminClient
                .from("program_catalog")
                .update(payload)
                .eq("id", "main")
                .eq("updated_at", catalogUpdatedAt)
                .select("updated_at")
                .maybeSingle();
            if (!response.error && !response.data) {
                throw new Error("Another administrator changed the catalog. Reload the page before saving your changes.");
            }
        } else {
            response = await adminClient
                .from("program_catalog")
                .insert({ id: "main", ...payload })
                .select("updated_at")
                .single();
        }
        if (response.error) throw new Error(`Could not save the catalog: ${response.error.message}`);

        catalogUpdatedAt = response.data.updated_at;
        hasUnsavedChanges = false;
        try {
            window.PascackProgramCatalogCache.save(catalog, catalogUpdatedAt);
            setSaveStatus("Catalog saved. Student-facing pages will use these changes.");
        } catch (cacheError) {
            setSaveStatus(`Catalog saved, but this browser could not cache it: ${cacheError.message}`, true);
        }
    } catch (error) {
        setSaveStatus(error.message || "Could not save the catalog.", true);
    } finally {
        adminSaveCatalogButton.disabled = !hasUnsavedChanges;
    }
}

async function verifyAdminAccess(user) {
    const verification = ++adminVerification;
    const hadUnsavedChanges = hasUnsavedChanges;
    adminUser = user || null;
    setEditorVisible(false);
    if (!adminUser) {
        hasUnsavedChanges = false;
        setAdminStatus(hadUnsavedChanges
            ? "You have been signed out. Unsaved catalog changes were discarded."
            : "Sign in with an administrator account to continue.");
        adminSignInLink.hidden = false;
        return;
    }

    adminSignInLink.hidden = true;
    const { data: role, error: roleError } = await adminClient
        .from("user_roles")
        .select("role")
        .eq("user_id", adminUser.id)
        .eq("role", "admin")
        .maybeSingle();
    if (verification !== adminVerification) return;
    if (roleError) throw new Error(`Could not verify admin permissions: ${roleError.message}`);
    if (!role) {
        setAdminStatus("This account is signed in but does not have administrator access.");
        return;
    }

    await loadAdminCatalog(verification);
}

async function initializeAdminPage() {
    if (!adminConfig?.url || !adminConfig.anonKey || !window.supabase?.createClient) {
        setAdminStatus("Admin access requires the configured Supabase project.", true);
        return;
    }

    adminClient = window.PascackSiteAuthClient;
    if (!adminClient) {
        setAdminStatus("Could not initialize the shared Supabase session.", true);
        return;
    }
    adminClient.auth.onAuthStateChange((_event, session) => {
        void verifyAdminAccess(session?.user).catch(handleCatalogError);
    });
    const { data: sessionData, error: sessionError } = await adminClient.auth.getSession();
    if (sessionError) throw new Error(`Could not verify your sign-in: ${sessionError.message}`);
    await verifyAdminAccess(sessionData.session?.user);
}

adminProgramSelect.addEventListener("change", () => {
    selectedCourseIndex = 0;
    renderCourseOptions();
});
adminCourseSelect.addEventListener("change", () => {
    selectedCourseIndex = Number(adminCourseSelect.value);
    renderCourseEditor();
});
adminCourseForm.addEventListener("input", updateCourseFromForm);
adminCourseRequirement.addEventListener("change", updateCourseFromForm);
adminAddCourseButton.addEventListener("click", () => {
    const program = selectedProgram();
    if (!program) return;
    const course = {
        title: "",
        grades: "9, 10, 11, 12",
        prerequisite: "",
        requirement: "electives",
        archived: false
    };
    program.courses.push(course);
    selectedCourseIndex = program.courses.length - 1;
    renderCourseOptions();
    adminCourseTitle.focus();
    markCatalogChanged("New class added. Complete its details before saving.");
});
adminArchiveCourseButton.addEventListener("click", () => {
    const course = selectedCourse();
    if (!course) return;
    if (!course.archived && !window.confirm(`Remove “${course.title}” from student-facing course lists? Existing student plans will be preserved.`)) {
        return;
    }
    course.archived = !course.archived;
    renderCourseOptions();
    markCatalogChanged(course.archived ? "Class will be removed from student-facing lists when saved." : "Class will be restored when saved.");
});
adminCourseForm.addEventListener("submit", saveCatalog);
window.addEventListener("beforeunload", (event) => {
    if (!hasUnsavedChanges) return;
    event.preventDefault();
    event.returnValue = "";
});

initializeAdminPage().catch(handleCatalogError);
