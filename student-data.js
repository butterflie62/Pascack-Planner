(() => {
    const STORAGE_KEY = "pascack-planner-student-v1";
    const grades = ["9", "10", "11", "12"];
    const requirementLabels = {
        english: "English",
        physicalEducation: "Physical Education & Health",
        mathematics: "Mathematics",
        science: "Science",
        socialStudies: "Social Studies",
        worldLanguages: "World Language",
        arts: "Visual or Performing Arts",
        lifeCareers: "21st Century Life & Careers",
        financialLiteracy: "Financial Literacy",
        electives: "Other electives"
    };
    const requirementTargets = {
        english: 20,
        physicalEducation: 20,
        mathematics: 15,
        science: 15,
        socialStudies: 15,
        worldLanguages: 10,
        arts: 5,
        lifeCareers: 5,
        financialLiteracy: 2.5,
        electives: 12.5
    };
    const pathwayFoci = ["undecided", "stem", "arts", "humanities", "business"];
    const rigorGoals = ["balanced", "explore-advanced", "prioritize-advanced"];
    const interestProfiles = {
        make: {
            label: "making and creating",
            subjects: ["art", "music", "english", "technology-education"],
            keywords: /art|design|creative|photograph|ceramic|sculpt|music|theater|writing|journal|video|graphic|fashion/i
        },
        solve: {
            label: "solving problems",
            subjects: ["mathematics", "science", "technology-education"],
            keywords: /computer|math|calculus|statistics|science|engineering|robot|design|physics|chemistry|biology/i
        },
        people: {
            label: "understanding people",
            subjects: ["social-studies", "english", "world-languages"],
            keywords: /history|psychology|sociology|community|culture|government|language|literature|policy/i
        },
        communicate: {
            label: "communicating and storytelling",
            subjects: ["english", "world-languages", "social-studies"],
            keywords: /english|language|writing|journal|public speaking|theater|literature|culture|communication/i
        },
        business: {
            label: "business and careers",
            subjects: ["business-education", "other-programs"],
            keywords: /business|entrepreneur|marketing|account|management|career|teacher|internship/i
        },
        "hands-on": {
            label: "hands-on skills",
            subjects: ["family-consumer-sciences", "technology-education", "art"],
            keywords: /culinary|food|clothing|fashion|interior|design|architecture|robot|video|ceramic|sculpt/i
        },
        perform: {
            label: "performing and participating",
            subjects: ["music", "english", "health-physical-education"],
            keywords: /choir|band|guitar|theater|dance|physical|health|performance|acting|music/i
        },
        explore: {
            label: "exploring the world",
            subjects: ["science", "world-languages", "social-studies"],
            keywords: /science|environment|astronomy|world|language|culture|history|community|geography/i
        }
    };

    function createState() {
        return {
            profile: {
                graduationYear: "",
                currentGrade: "9",
                math8Course: "",
                math8Grade: "",
                pathwayFocus: "undecided",
                rigorGoal: "balanced"
            },
            classes: {},
            maps: {},
            schedule: {},
            planOptions: [],
            activePlanId: null
        };
    }

    function isRecord(value) {
        return value !== null && typeof value === "object" && !Array.isArray(value);
    }

    function validatePlanOptions(options, activePlanId) {
        if (!Array.isArray(options)) throw new Error("Saved plan options have an unexpected format.");
        const ids = new Set();
        for (const option of options) {
            if (!isRecord(option) || typeof option.id !== "string" || !option.id ||
                ids.has(option.id) || typeof option.name !== "string" || !option.name.trim() ||
                option.name.length > 40 || !grades.includes(String(option.currentGrade)) ||
                !Array.isArray(option.courses) ||
                !pathwayFoci.includes(option.pathwayFocus) || !rigorGoals.includes(option.rigorGoal)) {
                throw new Error("A saved plan option has an unexpected format.");
            }
            ids.add(option.id);
            for (const course of option.courses) {
                if (!isRecord(course) || !grades.includes(String(course.grade)) ||
                    !["planned", "current", "completed"].includes(course.status) ||
                    (course.courseId !== null && typeof course.courseId !== "string") ||
                    (course.customTitle !== null && typeof course.customTitle !== "string") ||
                    !Number.isFinite(Number(course.credits))) {
                    throw new Error(`Plan option "${option.name}" contains an invalid course.`);
                }
            }
        }
        if (activePlanId !== null && (!ids.has(activePlanId) || typeof activePlanId !== "string")) {
            throw new Error("The selected plan option does not exist.");
        }
    }

    function selectedInterestPreferences() {
        const saved = localStorage.getItem("pascack-planner-interests-v1");
        if (!saved) return [];
        const selected = JSON.parse(saved);
        if (!Array.isArray(selected) || selected.some((interest) => !Object.hasOwn(interestProfiles, interest))) {
            throw new Error("Saved interests have an unexpected format. Update them on Explore Interests.");
        }
        return selected.map((id) => ({ id, ...interestProfiles[id] }));
    }

    function validateState(parsed) {
        if (!isRecord(parsed) || !isRecord(parsed.profile) || !isRecord(parsed.classes) ||
            !isRecord(parsed.maps) || !isRecord(parsed.schedule)) {
            throw new Error("Saved student data has an unexpected format.");
        }
        const validGrades = new Set(grades);
        for (const [key, course] of Object.entries(parsed.classes)) {
            if (!isRecord(course) || typeof course.title !== "string" ||
                typeof course.subjectId !== "string" || !validGrades.has(String(course.grade)) ||
                !["planned", "current", "completed"].includes(course.status) ||
                !Number.isFinite(Number(course.credits))) {
                throw new Error("A saved class has an unexpected format. Review the student plan data.");
            }
            if (course.key && course.key !== key) {
                throw new Error("A saved class identifier does not match its course record.");
            }
        }
        for (const [grade, departments] of Object.entries(parsed.maps)) {
            if (!validGrades.has(grade) || !isRecord(departments)) {
                throw new Error("A saved road map has an unexpected format.");
            }
            for (const keys of Object.values(departments)) {
                if (!Array.isArray(keys) || keys.some((key) => typeof key !== "string")) {
                    throw new Error("A saved road-map department has an unexpected format.");
                }
            }
        }
        for (const [grade, schedule] of Object.entries(parsed.schedule)) {
            if (!validGrades.has(grade) || !isRecord(schedule) ||
                Object.entries(schedule).some(([slot, key]) =>
                    !/^[1-8]-(monday|tuesday|wednesday|thursday|friday)$/.test(slot) ||
                    typeof key !== "string" || !parsed.classes[key]
                )) {
                throw new Error("A saved schedule has an unexpected format.");
            }
        }
        const profile = parsed.profile;
        if (profile.currentGrade !== undefined && !validGrades.has(String(profile.currentGrade))) {
            throw new Error("The saved current grade is invalid.");
        }
        if (profile.planningGrade !== undefined && !validGrades.has(String(profile.planningGrade))) {
            throw new Error("The saved planning grade is invalid.");
        }
        for (const field of ["graduationYear", "math8Course", "math8Grade"]) {
            if (profile[field] !== undefined && typeof profile[field] !== "string") {
                throw new Error(`The saved ${field} value is invalid.`);
            }
        }
        if (profile.pathwayFocus !== undefined && !pathwayFoci.includes(profile.pathwayFocus)) {
            throw new Error("The saved pathway focus is invalid.");
        }
        if (profile.rigorGoal !== undefined && !rigorGoals.includes(profile.rigorGoal)) {
            throw new Error("The saved course challenge goal is invalid.");
        }
        validatePlanOptions(parsed.planOptions || [], parsed.activePlanId ?? null);
    }

    function load() {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (!saved) return createState();
        const parsed = JSON.parse(saved);
        validateState(parsed);
        return {
            profile: { ...createState().profile, ...parsed.profile },
            classes: parsed.classes,
            maps: parsed.maps,
            schedule: parsed.schedule,
            planOptions: parsed.planOptions || [],
            activePlanId: parsed.activePlanId ?? null
        };
    }

    function save(state) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
            return true;
        } catch (error) {
            throw new Error(`Could not save your student data: ${error.message}`);
        }
    }

    function courseKey(course, grade) {
        return `${course.subjectId}::${encodeURIComponent(course.title)}::${grade}`;
    }

    function catalogCourseId(course) {
        const programs = window.PASCACK_PROGRAMS || [];
        for (const program of programs) {
            if (program.id !== course.subjectId) continue;
            const index = program.courses.findIndex((entry) => entry.title === course.title);
            if (index >= 0) return `${program.id}:${index}`;
        }
        return "";
    }

    function requirementForCourse(subjectId, title) {
        const catalogCourse = (window.PASCACK_PROGRAMS || [])
            .find((program) => program.id === subjectId)
            ?.courses.find((course) => course.title === title);
        if (Object.hasOwn(requirementLabels, catalogCourse?.requirement)) {
            return catalogCourse.requirement;
        }

        const text = title.toLocaleLowerCase();
        if (subjectId === "english") return "english";
        if (subjectId === "social-studies") return "socialStudies";
        if (subjectId === "mathematics") return "mathematics";
        if (subjectId === "science") return "science";
        if (subjectId === "world-languages") return "worldLanguages";
        if (subjectId === "health-physical-education") {
            return /health/.test(text) ? "physicalEducation" : "physicalEducation";
        }
        if (subjectId === "art" || subjectId === "music") return "arts";
        if (subjectId === "business-education" && /financial literacy/.test(text)) return "financialLiteracy";
        if (["business-education", "family-consumer-sciences", "technology-education"].includes(subjectId)) {
            return "lifeCareers";
        }
        return "electives";
    }

    function schedulePlan() {
        const state = load();
        return {
            currentGrade: Number(state.profile.currentGrade || "9"),
            pathwayFocus: state.profile.pathwayFocus || "undecided",
            rigorGoal: state.profile.rigorGoal || "balanced",
            planOptions: state.planOptions,
            activePlanId: state.activePlanId,
            courses: Object.entries(state.classes).map(([key, course]) => ({
                id: key,
                key,
                grade: Number(course.grade),
                courseId: catalogCourseId(course),
                customTitle: catalogCourseId(course) ? "" : course.title,
                subjectId: course.subjectId,
                source: course.source === "transcript" ? "transcript" :
                    course.source === "manual" ? "manual" : "planned",
                status: course.status,
                mark: course.mark || "",
                credits: Number(course.credits) || 5,
                requirement: course.requirementOverride
                    ? course.requirement
                    : requirementForCourse(course.subjectId, course.title),
                requirementOverride: course.requirementOverride === true
            }))
        };
    }

    function serializePlanCourses(courses) {
        return courses.filter((row) => row.courseId || row.customTitle).map((row) => ({
            id: row.id,
            grade: Number(row.grade),
            courseId: row.courseId || null,
            customTitle: row.customTitle || null,
            source: row.source,
            extraSlot: row.extraSlot === true,
            status: row.status,
            credits: Number.isFinite(Number(row.credits)) ? Number(row.credits) : 5,
            requirement: row.requirement || "",
            requirementOverride: row.requirementOverride === true
        }));
    }

    function saveSchedulePlan(currentGrade, courses, settings = {}) {
        if (!grades.includes(String(currentGrade)) || !Array.isArray(courses)) {
            throw new Error("The schedule plan has an invalid grade or course list.");
        }
        const state = load();
        const pathwayFocus = settings.pathwayFocus ?? state.profile.pathwayFocus ?? "undecided";
        const rigorGoal = settings.rigorGoal ?? state.profile.rigorGoal ?? "balanced";
        const activePlanId = Object.hasOwn(settings, "activePlanId") ? settings.activePlanId : state.activePlanId;
        if (!pathwayFoci.includes(pathwayFocus) || !rigorGoals.includes(rigorGoal)) {
            throw new Error("The plan focus or course challenge goal is invalid.");
        }
        validatePlanOptions(state.planOptions, activePlanId);
        const nextClasses = {};
        const nextMaps = {};
        const programs = window.PASCACK_PROGRAMS || [];
        for (const row of courses) {
            const grade = String(row.grade);
            if (!grades.includes(grade)) continue;
            const [subjectIdFromId, indexText] = String(row.courseId || "").split(/:(.*)/s);
            const catalogCourse = programs
                .find((program) => program.id === subjectIdFromId)
                ?.courses[Number(indexText)];
            const subjectId = catalogCourse ? subjectIdFromId : row.subjectId || "other-programs";
            const program = programs.find((item) => item.id === subjectId);
            const title = catalogCourse?.title || String(row.customTitle || "").trim();
            if (!title) continue;
            const key = courseKey({ subjectId, title }, grade);
            const status = ["planned", "current", "completed"].includes(row.status)
                ? row.status
                : row.source === "transcript" ? "completed" : "planned";
            nextClasses[key] = {
                key,
                title,
                subjectId,
                subjectName: program?.name || "Custom course",
                grade,
                status,
                mark: typeof row.mark === "string" ? row.mark.slice(0, 12) : "",
                credits: Number.isFinite(Number(row.credits)) ? Number(row.credits) : 5,
                requirement: row.requirementOverride === true && Object.hasOwn(requirementLabels, row.requirement)
                    ? row.requirement
                    : requirementForCourse(subjectId, title),
                requirementOverride: row.requirementOverride === true
                    && Object.hasOwn(requirementLabels, row.requirement),
                source: row.source === "transcript" ? "transcript" :
                    row.source === "manual" ? "manual" : "planned"
            };
            if (status === "planned") {
                nextMaps[grade] ||= {};
                nextMaps[grade][subjectId] ||= [];
                nextMaps[grade][subjectId].push(key);
            }
        }

        state.profile.currentGrade = String(currentGrade);
        state.profile.pathwayFocus = pathwayFocus;
        state.profile.rigorGoal = rigorGoal;
        state.classes = nextClasses;
        state.maps = nextMaps;
        state.activePlanId = activePlanId;
        for (const [grade, schedule] of Object.entries(state.schedule)) {
            for (const [slot, key] of Object.entries(schedule)) {
                if (!nextClasses[key]) delete schedule[slot];
            }
            if (!Object.keys(schedule).length) delete state.schedule[grade];
        }
        save(state);
        return schedulePlan();
    }

    function createPlanOption(name, currentGrade, courses, settings = {}) {
        const cleanName = String(name || "").trim();
        if (!cleanName || cleanName.length > 40) {
            throw new Error("Enter a plan name between 1 and 40 characters.");
        }
        const state = load();
        if (state.planOptions.some((option) => option.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) {
            throw new Error("A plan option with that name already exists.");
        }
        const option = {
            id: globalThis.crypto && typeof globalThis.crypto.randomUUID === "function"
                ? crypto.randomUUID()
                : `plan-${Date.now()}-${Math.random().toString(36).slice(2)}`,
            name: cleanName,
            currentGrade: Number(currentGrade),
            courses: serializePlanCourses(courses),
            pathwayFocus: settings.pathwayFocus || state.profile.pathwayFocus || "undecided",
            rigorGoal: settings.rigorGoal || state.profile.rigorGoal || "balanced",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };
        state.planOptions.push(option);
        state.activePlanId = option.id;
        validatePlanOptions(state.planOptions, state.activePlanId);
        save(state);
        return option;
    }

    function planOption(id) {
        const option = load().planOptions.find((item) => item.id === id);
        if (!option) throw new Error("That plan option could not be found.");
        return option;
    }

    function updatePlanOption(id, currentGrade, courses, settings = {}) {
        const state = load();
        const option = state.planOptions.find((item) => item.id === id);
        if (!option) throw new Error("That plan option could not be found.");
        if (!grades.includes(String(currentGrade)) || !Array.isArray(courses)) {
            throw new Error("The schedule plan has an invalid grade or course list.");
        }
        option.currentGrade = Number(currentGrade);
        option.courses = serializePlanCourses(courses);
        option.pathwayFocus = settings.pathwayFocus || state.profile.pathwayFocus || "undecided";
        option.rigorGoal = settings.rigorGoal || state.profile.rigorGoal || "balanced";
        option.updatedAt = new Date().toISOString();
        state.activePlanId = id;
        state.profile.currentGrade = String(currentGrade);
        state.profile.pathwayFocus = option.pathwayFocus;
        state.profile.rigorGoal = option.rigorGoal;
        validatePlanOptions(state.planOptions, state.activePlanId);
        save(state);
        return { planOptions: state.planOptions, activePlanId: state.activePlanId };
    }

    function deletePlanOption(id) {
        const state = load();
        const remaining = state.planOptions.filter((option) => option.id !== id);
        if (remaining.length === state.planOptions.length) throw new Error("That plan option could not be found.");
        state.planOptions = remaining;
        if (state.activePlanId === id) state.activePlanId = null;
        save(state);
        return { planOptions: state.planOptions, activePlanId: state.activePlanId };
    }

    function restorePlanOptions(options, activePlanId) {
        const state = load();
        validatePlanOptions(options, activePlanId);
        state.planOptions = options;
        state.activePlanId = activePlanId;
        save(state);
        return { planOptions: state.planOptions, activePlanId: state.activePlanId };
    }

    function addScheduleCourse(subjectId, title, grade, status = "planned") {
        const program = (window.PASCACK_PROGRAMS || []).find((item) => item.id === subjectId);
        const course = program?.courses.find((item) => item.title === title && !item.archived);
        if (!program || !course || !grades.includes(String(grade))) {
            throw new Error("That course could not be added to your plan.");
        }
        const state = load();
        const key = courseKey({ subjectId, title }, String(grade));
        if (!state.classes[key]) {
            state.classes[key] = {
                key,
                title,
                subjectId,
                subjectName: program.name,
                grade: String(grade),
                status: ["planned", "current", "completed"].includes(status) ? status : "planned",
                mark: "",
                credits: 5,
                requirement: requirementForCourse(subjectId, title)
            };
        }
        if (state.classes[key].status === "planned") {
            state.maps[grade] ||= {};
            state.maps[grade][subjectId] ||= [];
            if (!state.maps[grade][subjectId].includes(key)) state.maps[grade][subjectId].push(key);
        }
        save(state);
        return key;
    }

    function findCourse(subjectId, title) {
        const program = (window.PASCACK_PROGRAMS || []).find((item) => item.id === subjectId);
        return program?.courses.find((item) => item.title === title && !item.archived);
    }

    function creditTotals(state) {
        const totals = { earned: 0, planned: 0, requirements: {} };
        for (const id of Object.keys(requirementLabels)) totals.requirements[id] = { earned: 0, planned: 0 };
        for (const course of Object.values(state.classes)) {
            const credits = Number(course.credits) || 0;
            const bucket = course.status === "planned" ? "planned" : "earned";
            totals[bucket] += credits;
            const requirement = course.requirementOverride && Object.hasOwn(requirementLabels, course.requirement)
                ? course.requirement
                : requirementForCourse(course.subjectId, course.title);
            if (requirement && totals.requirements[requirement]) {
                totals.requirements[requirement][bucket] += credits;
            }
        }
        return totals;
    }

    window.StudentPlanner = {
        STORAGE_KEY,
        grades,
        requirementLabels,
        requirementTargets,
        pathwayFoci,
        rigorGoals,
        interestProfiles,
        selectedInterestPreferences,
        createState,
        load,
        save,
        courseKey,
        requirementForCourse,
        schedulePlan,
        saveSchedulePlan,
        createPlanOption,
        planOption,
        updatePlanOption,
        deletePlanOption,
        restorePlanOptions,
        addScheduleCourse,
        findCourse,
        creditTotals
    };
})();
