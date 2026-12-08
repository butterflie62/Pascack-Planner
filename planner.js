const SUPABASE_URL = window.PASCACK_SUPABASE_CONFIG?.url;
const SUPABASE_ANON_KEY = window.PASCACK_SUPABASE_CONFIG?.anonKey;
const TRANSCRIPT_BUCKET = "student-transcripts";
const MAX_TRANSCRIPT_BYTES = 10 * 1024 * 1024;
const MAX_TRANSCRIPT_PAGES = 30;
const AUTOSAVE_DELAY_MS = 700;
const INITIAL_SLOTS_PER_GRADE = 8;
const COURSE_SLOT_SUGGESTIONS = [
    "Math",
    "English",
    "History",
    "Science",
    "Gym / Health",
    "Language or elective",
    "Elective",
    "Elective"
];
const CORE_COURSE_SUBJECTS = new Set([
    "english",
    "social-studies",
    "mathematics",
    "science",
    "health-physical-education",
    "world-languages"
]);
const COURSE_SLOT_SUGGESTED_SUBJECTS = {
    1: "mathematics",
    2: "english",
    3: "social-studies",
    4: "science",
    5: "health-physical-education",
    6: "world-languages"
};

const authPanel = document.querySelector("#auth-panel");
const authForm = document.querySelector("#auth-form");
const authStatus = document.querySelector("#auth-status");
const planStatus = document.querySelector("#plan-status");
const currentGradeSelect = document.querySelector("#current-grade");
const planOptionPicker = document.querySelector("#plan-option-picker");
const planOptionName = document.querySelector("#plan-option-name");
const savePlanOptionButton = document.querySelector("#save-plan-option");
const updatePlanOptionButton = document.querySelector("#update-plan-option");
const loadPlanOptionButton = document.querySelector("#load-plan-option");
const deletePlanOptionButton = document.querySelector("#delete-plan-option");
const planOptionComparison = document.querySelector("#plan-option-comparison");
const planFocusSelect = document.querySelector("#plan-focus");
const planRigorGoalSelect = document.querySelector("#plan-rigor-goal");
const planGoalSummary = document.querySelector("#plan-goal-summary");
const freshmanStartChoice = document.querySelector("#freshman-start-choice");
const freshmanNoPriorClasses = document.querySelector("#freshman-no-prior-classes");
const freshmanCourseSection = document.querySelector("#freshman-course-section");
const freshmanCommonCourseList = document.querySelector("#freshman-common-course-list");
const quickClassHeading = document.querySelector("#add-class-title");
const quickClassIntro = document.querySelector("#quick-class-intro");
const yearPlanGrid = document.querySelector("#year-plan-grid");
const quickClassForm = document.querySelector("#quick-class-form");
const quickSubjectSelect = document.querySelector("#quick-subject");
const quickCourseSelect = document.querySelector("#quick-course");
const quickCourseSearch = document.querySelector("#quick-course-search");
const quickGradeSelect = document.querySelector("#quick-grade");
const quickStatusSelect = document.querySelector("#quick-status");
const requirementProgress = document.querySelector("#requirement-progress");
const requirementSummary = document.querySelector("#requirement-summary");
const suggestedCourseList = document.querySelector("#suggested-course-list");
const recommendationCopy = document.querySelector("#recommendation-copy");
const continuePlanningButton = document.querySelector("#continue-planning");
const transcriptFileInput = document.querySelector("#transcript-file");
const transcriptStatus = document.querySelector("#transcript-status");
const savedTranscriptStatus = document.querySelector("#saved-transcript-status");
const downloadSavedTranscriptButton = document.querySelector("#download-saved-transcript-button");
const transcriptReview = document.querySelector("#transcript-review");
const transcriptMatchesElement = document.querySelector("#transcript-matches");
const transcriptStorageConsent = document.querySelector("#transcript-storage-consent");
const signInButton = document.querySelector("#sign-in-button");
const signUpButton = document.querySelector("#sign-up-button");
const googleSignInButton = document.querySelector("#google-sign-in-button");
const savePlanButton = document.querySelector("#save-plan-button");
const deletePlanButton = document.querySelector("#delete-plan-button");
const signOutButton = document.querySelector("#sign-out-button");
const planStorageLabel = document.querySelector("#plan-storage-label");
const accountAccess = document.querySelector(".planner-account-access");
const ACCOUNT_BACKUP_KEY = "pascack-planner-device-draft-v1";
const coursePickerDialog = document.querySelector("#course-picker-dialog");
const coursePickerSlotLabel = document.querySelector("#course-picker-slot-label");
const coursePickerSearch = document.querySelector("#course-picker-search");
const coursePickerSearchResults = document.querySelector("#course-picker-search-results");
const coursePickerSelect = document.querySelector("#course-picker-select");
const customCourseField = document.querySelector("#custom-course-field");
const customCourseTitle = document.querySelector("#custom-course-title");
const coursePickerError = document.querySelector("#course-picker-error");

const catalogCourses = (window.PASCACK_PROGRAMS || []).flatMap((program) =>
    program.courses.map((course, index) => ({
        id: `${program.id}:${index}`,
        title: course.title,
        subjectId: program.id,
        subject: program.name,
        grades: course.grades || "",
        prerequisite: course.prerequisite || ""
    }))
).concat({
    id: "pascack-period",
    title: "Pascack Period",
    subjectId: "pascack-period",
    subject: "Free period",
    grades: "",
    prerequisite: ""
});
const coursesById = new Map(catalogCourses.map((course) => [course.id, course]));
const TRANSCRIPT_COURSE_ALIASES = new Map([
    ["Advanced Placement Literature and Composition", ["AP English Literature and Composition"]],
    ["Advanced Placement Language and Composition", ["AP Eng Lang/Com"]],
    ["Advanced Placement U.S. History I & II", ["AP US History II"]],
    ["Advanced Topics in Computer Science (Honors)", ["Advanced Topics in Computer Science (H)"]]
]);
const HEALTH_PE_COURSE_IDS = new Set(["health-physical-education:0", "health-physical-education:1", "health-pe"]);
const HEALTH_PE_COMBINED_COURSE = {
    id: "health-pe",
    title: "Health & Physical Education",
    subjectId: "health-physical-education",
    subject: "Health & Physical Education",
    grades: "9, 10, 11, 12",
    prerequisite: ""
};
coursesById.set(HEALTH_PE_COMBINED_COURSE.id, HEALTH_PE_COMBINED_COURSE);

let supabaseClient;
let signedInUser;
let currentGrade = 9;
let planCourses = [];
let currentPlanId = null;
let savedPlanOptions = [];
let pathwayFocus = "undecided";
let rigorGoal = "balanced";
let transcriptPath = null;
let pendingTranscriptFile = null;
let transcriptMatches = [];
let planDirty = false;
let planRevision = 0;
let autosaveTimer = null;
let saveQueue = Promise.resolve();
let activeCoursePicker = null;
const historyEditGrades = new Set();
const FRESHMAN_COURSE_GROUPS = [
    {
        subjectId: "english",
        title: "English",
        courseTitles: ["English I/Honors English I: Foundations of Literature"]
    },
    {
        subjectId: "social-studies",
        title: "History",
        courseTitles: ["World History"]
    },
    {
        subjectId: "mathematics",
        title: "Math",
        courseTitles: ["Algebra I", "Algebra I Enhanced", "Geometry", "Geometry Enhanced", "Honors Geometry"]
    },
    {
        subjectId: "science",
        title: "Science",
        courseTitles: ["Biology", "Biology Enhanced", "Honors Biology"]
    },
    {
        subjectId: "health-physical-education",
        title: "Health & PE",
        courseTitles: ["Health Education", "Physical Education"]
    }
];

function setStatus(element, message, isError = false) {
    element.textContent = message;
    element.classList.toggle("is-error", isError);
}

function newId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    return [...bytes].map((byte, index) => {
        const hex = byte.toString(16).padStart(2, "0");
        return [4, 6, 8, 10].includes(index) ? `-${hex}` : hex;
    }).join("");
}

function createCourseRow(course = {}) {
    const catalogCourse = coursesById.get(course.courseId);
    const isCustomCatalogEntry = course.courseId === "pascack-period";
    return {
        id: course.id || newId(),
        grade: Number(course.grade),
        courseId: catalogCourse && !isCustomCatalogEntry ? course.courseId : "",
        customTitle: isCustomCatalogEntry
            ? catalogCourse.title
            : typeof course.customTitle === "string" ? course.customTitle.slice(0, 160) : "",
        source: ["transcript", "manual"].includes(course.source) ? course.source : "planned",
        status: ["completed", "current", "planned"].includes(course.status)
            ? course.status
            : course.source === "transcript" ? "completed" : "planned",
        credits: Number.isFinite(Number(course.credits)) ? Number(course.credits) : 5,
        requirement: typeof course.requirement === "string" ? course.requirement : "",
        extraSlot: course.extraSlot === true
    };
}

function currentPlanSettings() {
    return { pathwayFocus, rigorGoal, activePlanId: currentPlanId };
}

function renderPlanOptionControls() {
    const savedOptions = savedPlanOptions;
    const selectedId = planOptionPicker.value;
    planOptionPicker.replaceChildren();
    const prompt = document.createElement("option");
    prompt.value = "";
    prompt.textContent = savedOptions.length ? "Choose a saved option" : "No saved options yet";
    planOptionPicker.append(prompt);
    for (const planOption of savedOptions) {
        const option = document.createElement("option");
        option.value = planOption.id;
        option.textContent = `${planOption.name}${planOption.id === currentPlanId ? " · selected" : ""}`;
        planOptionPicker.append(option);
    }
    planOptionPicker.value = savedOptions.some((option) => option.id === selectedId)
        ? selectedId
        : savedOptions.some((option) => option.id === currentPlanId) ? currentPlanId : "";
    loadPlanOptionButton.disabled = !planOptionPicker.value;
    updatePlanOptionButton.disabled = !planOptionPicker.value;
    deletePlanOptionButton.disabled = !planOptionPicker.value;
    planOptionComparison.replaceChildren();
    for (const planOption of savedOptions) {
        const card = document.createElement("article");
        card.className = `plan-option-card${planOption.id === currentPlanId ? " is-active" : ""}`;
        const title = document.createElement("h4");
        title.textContent = planOption.name;
        const courseCount = planOption.courses.length;
        const courseSummary = document.createElement("p");
        courseSummary.textContent = `${courseCount} selected course${courseCount === 1 ? "" : "s"} · Grade ${planOption.currentGrade} student`;
        const focus = document.createElement("p");
        const focusLabels = {
            undecided: "Keep options open",
            stem: "STEM and technology",
            arts: "Arts and creative work",
            humanities: "Humanities and languages",
            business: "Business and applied learning"
        };
        focus.textContent = `Focus: ${focusLabels[planOption.pathwayFocus]}`;
        const advancedCount = planOption.courses.filter((course) => {
            const title = coursesById.get(course.courseId)?.title || course.customTitle || "";
            return /honors|advanced placement|\bAP\b/i.test(title);
        }).length;
        const challenge = document.createElement("p");
        challenge.textContent = `${advancedCount} AP/Honors course${advancedCount === 1 ? "" : "s"} · ${
            planOption.rigorGoal === "balanced" ? "Balanced course mix" :
                planOption.rigorGoal === "explore-advanced" ? "Explore advanced options" : "Prioritize AP/Honors where eligible"
        }`;
        card.append(title, courseSummary, focus, challenge);
        planOptionComparison.append(card);
    }
}

function renderPlanGoals() {
    planFocusSelect.value = pathwayFocus;
    planRigorGoalSelect.value = rigorGoal;
    const focusSubjects = {
        stem: ["mathematics", "science", "technology-education"],
        arts: ["art", "music", "english"],
        humanities: ["english", "social-studies", "world-languages"],
        business: ["business-education", "family-consumer-sciences", "technology-education"]
    };
    const plannedCourses = planCourses.filter((course) => course.courseId || course.customTitle);
    const focusCount = focusSubjects[pathwayFocus]
        ? plannedCourses.filter((course) => focusSubjects[pathwayFocus].includes(coursesById.get(course.courseId)?.subjectId)).length
        : 0;
    const advancedCount = plannedCourses.filter((course) => {
        const title = coursesById.get(course.courseId)?.title || course.customTitle;
        return /honors|advanced placement|\bAP\b/i.test(title);
    }).length;
    const focusLabel = planFocusSelect.selectedOptions[0]?.textContent || "Keep options open";
    const rigorLabel = planRigorGoalSelect.selectedOptions[0]?.textContent || "Balanced course mix";
    planGoalSummary.textContent = pathwayFocus === "undecided"
        ? `${focusLabel}. ${advancedCount} AP/Honors course${advancedCount === 1 ? "" : "s"} in this draft · goal: ${rigorLabel.toLocaleLowerCase()}.`
        : `${focusLabel}: ${focusCount} course${focusCount === 1 ? "" : "s"} in this focus. ${advancedCount} AP/Honors course${advancedCount === 1 ? "" : "s"} in this draft · goal: ${rigorLabel.toLocaleLowerCase()}.`;
}

function normalizeText(text) {
    return text
        .toLocaleLowerCase()
        .replace(/advanced placement/g, "ap")
        .replace(/&/g, " and ")
        .replace(/[^a-z0-9]+/g, " ")
        .trim()
        .replace(/\s+/g, " ");
}

function courseAliases(course) {
    const aliases = new Set([course.title]);
    for (const part of course.title.split(/[\/,]/)) {
        if (part.trim().length >= 8) aliases.add(part.trim());
    }
    for (const alias of TRANSCRIPT_COURSE_ALIASES.get(course.title) || []) {
        aliases.add(alias);
    }
    return [...aliases]
        .map(normalizeText)
        .filter((alias) => alias.length >= 5)
        .sort((left, right) => right.length - left.length);
}

async function extractTextFromPdf(file) {
    if (!window.pdfjsLib) {
        throw new Error("The PDF reader could not load. Check your internet connection and reload the page.");
    }

    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

    const data = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data }).promise;
    try {
        if (pdf.numPages > MAX_TRANSCRIPT_PAGES) {
            throw new Error(`This PDF has ${pdf.numPages} pages. Upload a transcript with ${MAX_TRANSCRIPT_PAGES} pages or fewer.`);
        }

        const lines = [];
        const rawLines = [];
        let activeGrade = null;
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
            const page = await pdf.getPage(pageNumber);
            const content = await page.getTextContent();
            const positionedItems = content.items
                .filter((item) => typeof item.str === "string" && item.str.trim())
                .map((item) => ({
                    text: item.str,
                    x: item.transform[4],
                    y: item.transform[5],
                    width: item.width
                }))
                .sort((left, right) => right.y - left.y || left.x - right.x);
            const pageLines = [];
            for (const item of positionedItems) {
                let line = pageLines[pageLines.length - 1];
                if (!line || Math.abs(line.y - item.y) > 3) {
                    line = { y: item.y, items: [] };
                    pageLines.push(line);
                }
                line.items.push(item);
            }
            for (const line of pageLines) {
                line.items.sort((left, right) => left.x - right.x);
            }
            const quadrantLayout = findGradeQuadrants(pageLines);
            const columnLayout = quadrantLayout ? null : findGradeColumns(pageLines);
            for (const [lineIndex, line] of pageLines.entries()) {
                const text = line.items.map((item) => item.text).join(" ").trim();
                rawLines.push(text);
                const explicitGrade = gradeFromText(text);
                if (!quadrantLayout && explicitGrade) activeGrade = explicitGrade;

                if (quadrantLayout) {
                    const textByGrade = new Map();
                    for (const item of line.items) {
                        const itemText = stripGradeLabels(item.text);
                        if (!itemText) continue;
                        const width = Number.isFinite(item.width) && item.width > 0
                            ? item.width
                            : item.text.length * 5;
                        const grade = gradeAtQuadrant(item.x + width / 2, line.y, quadrantLayout);
                        if (!textByGrade.has(grade)) textByGrade.set(grade, []);
                        textByGrade.get(grade).push(itemText);
                    }
                    for (const [grade, parts] of textByGrade) {
                        lines.push({ text: parts.join(" ").trim(), grade, pageNumber });
                    }
                } else if (columnLayout && lineIndex !== columnLayout.lineIndex) {
                    const textByGrade = new Map();
                    for (const item of line.items) {
                        const itemText = stripGradeLabels(item.text);
                        if (!itemText) continue;
                        const width = Number.isFinite(item.width) && item.width > 0
                            ? item.width
                            : item.text.length * 5;
                        const grade = gradeAtColumn(item.x + width / 2, columnLayout.columns);
                        if (!textByGrade.has(grade)) textByGrade.set(grade, []);
                        textByGrade.get(grade).push(itemText);
                    }
                    for (const [grade, parts] of textByGrade) {
                        lines.push({ text: parts.join(" ").trim(), grade, pageNumber });
                    }
                } else {
                    const cleanText = stripGradeLabels(text);
                    if (cleanText || explicitGrade) {
                        lines.push({ text: cleanText, grade: explicitGrade || activeGrade, pageNumber });
                    }
                }
            }
        }
        return { lines, text: rawLines.join(" ") };
    } finally {
        await pdf.destroy();
    }
}

function gradeHeaderMatches(text) {
    const pattern = /\b(freshman|freshmen|sophomore|sophomores|junior|juniors|senior|seniors)\b|\b(?:grade|gr\.?|year)\s*[:#-]?\s*(0?[9]|1[0-2])(?:st|nd|rd|th)?\b|\b(0?[9]|1[0-2])(?:st|nd|rd|th)?\s+grade\b/gi;
    const gradeByName = {
        freshman: 9,
        freshmen: 9,
        sophomore: 10,
        sophomores: 10,
        junior: 11,
        juniors: 11,
        senior: 12,
        seniors: 12
    };
    return [...text.matchAll(pattern)].map((match) => ({
        grade: gradeByName[match[1]?.toLocaleLowerCase()] || Number(match[2] || match[3]),
        index: match.index,
        length: match[0].length
    }));
}

function gradeFromText(text) {
    const grades = new Set(gradeHeaderMatches(text).map((header) => header.grade));
    return grades.size === 1 ? [...grades][0] : null;
}

function stripGradeLabels(text) {
    const labels = gradeHeaderMatches(text);
    for (const { index, length } of labels.reverse()) {
        text = `${text.slice(0, index)} ${text.slice(index + length)}`;
    }
    return text.replace(/\s+/g, " ").trim();
}

function gradeHeaderPositions(line, lineIndex) {
    let text = "";
    const itemRanges = [];
    for (const item of line.items) {
        if (text) text += " ";
        const start = text.length;
        text += item.text;
        itemRanges.push({ item, start, end: text.length });
    }

    return gradeHeaderMatches(text).map((header) => {
        const centerIndex = header.index + header.length / 2;
        const range = itemRanges.find(({ start, end }) => centerIndex >= start && centerIndex <= end)
            || itemRanges.reduce((closest, candidate) => {
                const candidateDistance = Math.min(
                    Math.abs(centerIndex - candidate.start),
                    Math.abs(centerIndex - candidate.end)
                );
                const closestDistance = Math.min(
                    Math.abs(centerIndex - closest.start),
                    Math.abs(centerIndex - closest.end)
                );
                return candidateDistance < closestDistance ? candidate : closest;
            }, itemRanges[0]);
        const width = Number.isFinite(range.item.width) && range.item.width > 0
            ? range.item.width
            : range.item.text.length * 5;
        const fraction = Math.max(0, Math.min(1, (centerIndex - range.start) / range.item.text.length));
        return {
            grade: header.grade,
            x: range.item.x + width * fraction,
            y: line.y,
            lineIndex
        };
    });
}

function findGradeQuadrants(pageLines) {
    const positionsByGrade = new Map([9, 10, 11, 12].map((grade) => [grade, []]));
    for (const [lineIndex, line] of pageLines.entries()) {
        for (const position of gradeHeaderPositions(line, lineIndex)) {
            const positions = positionsByGrade.get(position.grade);
            if (!positions.some((candidate) =>
                Math.abs(candidate.x - position.x) < 16 && Math.abs(candidate.y - position.y) < 12
            )) {
                positions.push(position);
            }
        }
    }

    if ([...positionsByGrade.values()].some((positions) => !positions.length)) return null;
    const topmost = (grade) => positionsByGrade.get(grade).reduce((top, candidate) =>
        candidate.y > top.y ? candidate : top
    );
    const bottommost = (grade) => positionsByGrade.get(grade).reduce((bottom, candidate) =>
        candidate.y < bottom.y ? candidate : bottom
    );
    const grade9 = topmost(9);
    const grade10 = topmost(10);
    const grade11 = bottommost(11);
    const grade12 = bottommost(12);
    const leftCenter = (grade9.x + grade11.x) / 2;
    const rightCenter = (grade10.x + grade12.x) / 2;
    const topCenter = (grade9.y + grade10.y) / 2;
    const bottomCenter = (grade11.y + grade12.y) / 2;
    const xSplit = (leftCenter + rightCenter) / 2;
    const ySplit = (topCenter + bottomCenter) / 2;

    if (
        rightCenter - leftCenter < 40
        || topCenter - bottomCenter < 24
        || grade9.x >= xSplit
        || grade10.x <= xSplit
        || grade11.x >= xSplit
        || grade12.x <= xSplit
        || grade9.y <= ySplit
        || grade10.y <= ySplit
        || grade11.y >= ySplit
        || grade12.y >= ySplit
    ) {
        return null;
    }
    return { xSplit, ySplit };
}

function findGradeColumns(pageLines) {
    let bestCandidate = null;
    for (const [lineIndex, line] of pageLines.entries()) {
        const headers = gradeHeaderPositions(line, lineIndex);
        const uniqueHeaders = headers.filter((header, index) => !headers.slice(0, index).some((candidate) =>
            candidate.grade === header.grade && Math.abs(candidate.x - header.x) < 16
        ));
        const distinctGrades = new Set(uniqueHeaders.map((header) => header.grade)).size;
        if (distinctGrades < 2) continue;
        if (!bestCandidate || distinctGrades > bestCandidate.distinctGrades) {
            bestCandidate = { columns: uniqueHeaders.sort((left, right) => left.x - right.x), distinctGrades, lineIndex };
        }
    }
    return bestCandidate;
}

function gradeAtQuadrant(x, y, { xSplit, ySplit }) {
    if (y >= ySplit) return x < xSplit ? 9 : 10;
    return x < xSplit ? 11 : 12;
}

function gradeAtColumn(x, columns) {
    for (let index = 0; index < columns.length - 1; index += 1) {
        const boundary = (columns[index].x + columns[index + 1].x) / 2;
        if (x < boundary) return columns[index].grade;
    }
    return columns[columns.length - 1].grade;
}

function findCoursesInLine(text) {
    const candidates = [];
    for (const course of catalogCourses) {
        for (const alias of courseAliases(course)) {
            let start = text.indexOf(alias);
            while (start !== -1) {
                candidates.push({ course, start, end: start + alias.length });
                start = text.indexOf(alias, start + alias.length);
            }
        }
    }

    candidates.sort((left, right) => left.start - right.start || right.end - left.end);
    const selected = [];
    for (const candidate of candidates) {
        if (!selected.some((match) => candidate.start < match.end && match.start < candidate.end)) {
            selected.push(candidate);
        }
    }
    return selected.map(({ course }) => course);
}

function inferTranscriptGrade(lines, targetIndex) {
    const targetPage = lines[targetIndex].pageNumber;
    const labeledLines = lines
        .map((line, index) => ({ line, index }))
        .filter(({ line }) => Number.isInteger(line.grade));
    const samePage = labeledLines.filter(({ line }) => line.pageNumber === targetPage);
    const candidates = samePage.length ? samePage : labeledLines;
    if (!candidates.length) return null;
    candidates.sort((left, right) =>
        Math.abs(left.index - targetIndex) - Math.abs(right.index - targetIndex)
        || Number(left.index > targetIndex) - Number(right.index > targetIndex)
    );
    return candidates[0].line.grade;
}

function findTranscriptCourseRows(lines) {
    const activeTables = new Set();
    const rows = [];
    for (const [lineIndex, line] of lines.entries()) {
        const text = String(line.text || "").trim();
        const normalizedText = normalizeText(text);
        const grade = Number.isInteger(line.grade) ? line.grade : inferTranscriptGrade(lines, lineIndex);
        const tableKey = `${line.pageNumber ?? "unknown"}:${grade ?? "unknown"}`;

        if (/\bcourse title\b/.test(normalizedText)) {
            activeTables.add(tableKey);
            continue;
        }
        if (activeTables.has(tableKey) && /\b(academic g p a|total credits)\b/.test(normalizedText)) {
            activeTables.delete(tableKey);
            continue;
        }
        if (activeTables.has(tableKey) && text) rows.push({ line, lineIndex });
    }
    return rows;
}

function cleanTranscriptCourseTitle(text) {
    return String(text)
        .replace(/\b\d+\.\d{3}\b/g, " ")
        .replace(/^\s*[A-F][+-]?\s+/i, " ")
        .replace(/\s+[A-F][+-]?\s*$/i, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function findTranscriptMatches(lines) {
    const matchesByCourseAndGrade = new Map();
    const courseRows = findTranscriptCourseRows(lines);
    const sourceLines = courseRows.length
        ? courseRows
        : lines.map((line, lineIndex) => ({ line, lineIndex }));

    for (const { line, lineIndex } of sourceLines) {
        const rawText = String(line.text || "").trim();
        const text = normalizeText(rawText);
        if (!text) continue;
        const detectedGrade = Number.isInteger(line.grade) ? line.grade : inferTranscriptGrade(lines, lineIndex);
        const gradeWasInferred = !Number.isInteger(line.grade);
        const grade = Number.isInteger(detectedGrade) ? detectedGrade : currentGrade;
        const courses = findCoursesInLine(text);
        let entries = courses.map((course) => ({ course, customTitle: "" }));
        if (!courses.length && courseRows.length) {
            entries = [{ course: null, customTitle: cleanTranscriptCourseTitle(rawText) }];
        }
        for (const { course, customTitle } of entries) {
            if (!course && normalizeText(customTitle).length < 4) continue;
            const key = `${course?.id || `custom:${normalizeText(customTitle)}`}:${grade}`;
            if (!matchesByCourseAndGrade.has(key)) {
                matchesByCourseAndGrade.set(key, {
                    id: newId(),
                    courseId: course?.id || "",
                    customTitle,
                    grade,
                    gradeWasInferred
                });
            }
        }
    }
    return [...matchesByCourseAndGrade.values()];
}

function courseLevel(course) {
    const title = normalizeText(course.title);
    if (/\bap\b/.test(title)) return "ap";
    if (/\bhonors?\b/.test(title)) return "honors";
    return "other";
}

function courseTitleForRow(row) {
    return coursesById.get(row.courseId)?.title || row.customTitle || "";
}

function isSuggestedCourse(course, slotNumber) {
    const suggestedSubject = COURSE_SLOT_SUGGESTED_SUBJECTS[slotNumber];
    if (suggestedSubject && course.subjectId === suggestedSubject) return true;
    if (slotNumber === 6 || slotNumber >= 7) return !CORE_COURSE_SUBJECTS.has(course.subjectId);
    return false;
}

function appendCourseOptions(parent, courses) {
    const groups = new Map();
    for (const course of courses) {
        if (!groups.has(course.subject)) groups.set(course.subject, []);
        groups.get(course.subject).push(course);
    }
  
    for (const [subject, subjectCourses] of groups) {
        const group = document.createElement("optgroup");
        group.label = subject;
        for (const course of subjectCourses) {
            const option = document.createElement("option");
            option.value = course.id;
            option.textContent = course.title;
            group.append(option);
        }
        parent.append(group);
    }
}

function courseAvailableForGrade(course, grade) {
    if (course.id === "pascack-period") return true;
    return course.grades
        .split(/\s*,\s*|\s+and\s+/i)
        .includes(String(grade));
}

function courseCanBeRepeated(course) {
    if (/\bfinancial literacy\b/i.test(course.title)) return false;
    if (/\b(?:I|II|III|IV|V)\b/i.test(course.title)) return false;
    if (course.id === "pascack-period" || course.id === HEALTH_PE_COMBINED_COURSE.id) return true;
    if (course.subjectId === "health-physical-education" && course.title === "Physical Education") return true;
    if (course.subjectId === "music" && /\b(choir|band|orchestra|ensemble)\b/i.test(course.title)) return true;
    return course.subjectId === "art" && !/advanced placement/i.test(course.title);
}

function courseLevelKey(course) {
    const title = course.title
        .replace(/\bhonors\b/gi, "")
        .replace(/\badvanced placement\b/gi, "")
        .replace(/\bAP\b/gi, "")
        .replace(/\b(?:enhanced|college prep|college-prep)\b/gi, "")
        .replace(/[()]/g, " ")
        .replace(/[^a-z0-9]+/gi, " ")
        .trim()
        .replace(/\s+/g, " ")
        .toLocaleLowerCase();
    return `${course.subjectId}:${title}`;
}

function coursesShareLevel(course, plannedCourse) {
    const planned = coursesById.get(plannedCourse.courseId);
    return Boolean(planned && planned.subjectId === course.subjectId && courseLevelKey(planned) === courseLevelKey(course));
}

function coursesShareHealthAndPeSlot(course, plannedCourse) {
    const planned = coursesById.get(plannedCourse.courseId);
    return Boolean(
        planned
        && HEALTH_PE_COURSE_IDS.has(course.id)
        && HEALTH_PE_COURSE_IDS.has(planned.id)
        && course.id !== planned.id
    );
}

function courseSelectableForRow(course, currentRow) {
    return !planCourses.some((plannedCourse) => {
        if (plannedCourse.id === currentRow.id || !plannedCourse.courseId) return false;
        const sameGrade = plannedCourse.grade === currentRow.grade;
        const earlierGrade = plannedCourse.grade < currentRow.grade;
        if (!sameGrade && !earlierGrade) return false;
        const sameCourseOrLevel = plannedCourse.courseId === course.id || coursesShareLevel(course, plannedCourse);
        const healthAndPeSameYear = sameGrade && coursesShareHealthAndPeSlot(course, plannedCourse);
        return healthAndPeSameYear || (sameCourseOrLevel && (sameGrade || !courseCanBeRepeated(course)));
    });
}

function renderCoursePickerOptions(row, slotNumber) {
    coursePickerSelect.replaceChildren();
    const suggestion = COURSE_SLOT_SUGGESTIONS[slotNumber - 1] || "Elective or other";
    const allDropdownCourses = catalogCourses
        .filter((course) => !HEALTH_PE_COURSE_IDS.has(course.id))
        .concat(HEALTH_PE_COMBINED_COURSE);
    const selectableCourses = allDropdownCourses.filter((course) =>
        courseAvailableForGrade(course, row.grade) && courseSelectableForRow(course, row)
    );
    const suggestedCourses = selectableCourses.filter((course) => isSuggestedCourse(course, slotNumber));
    const suggestedGroup = document.createElement("optgroup");
    suggestedGroup.label = `Suggested: ${suggestion}`;
    for (const course of suggestedCourses) {
        const option = document.createElement("option");
        option.value = course.id;
        option.textContent = course.title;
        suggestedGroup.append(option);
    }
    if (!suggestedCourses.length) {
        const option = document.createElement("option");
        option.disabled = true;
        option.textContent = `No suggested courses available for Grade ${row.grade}`;
        suggestedGroup.append(option);
    }
    coursePickerSelect.append(suggestedGroup);
    appendCourseOptions(
        coursePickerSelect,
        selectableCourses.filter((course) => !isSuggestedCourse(course, slotNumber))
    );

    const currentCourse = coursesById.get(row.courseId);
    if (currentCourse && !selectableCourses.some((course) => course.id === currentCourse.id)) {
        const group = document.createElement("optgroup");
        group.label = "Current selection";
        const option = document.createElement("option");
        option.value = currentCourse.id;
        option.textContent = currentCourse.title;
        group.append(option);
        coursePickerSelect.append(group);
    }

    const customOption = document.createElement("option");
    customOption.value = "__custom";
    customOption.textContent = "Other / custom course";
    coursePickerSelect.append(customOption);
}

function addCourseSelect(row, locked, onCourseChange) {
    const select = document.createElement("select");
    select.setAttribute("aria-label", `Course for grade ${row.grade}`);
    select.disabled = locked;

    const field = document.createElement("div");
    field.className = "sheet-course-field";
    const newCourse = !row.courseId && !row.customTitle;

    if (newCourse) {
        const searchLabel = document.createElement("label");
        searchLabel.className = "sheet-course-filter-field";
        searchLabel.textContent = "Search courses";
        const searchInput = document.createElement("input");
        searchInput.type = "search";
        searchInput.placeholder = "Course title or subject";
        searchInput.setAttribute("aria-label", `Search courses for grade ${row.grade}`);
        searchInput.disabled = locked;
        searchLabel.append(searchInput);
        field.append(searchLabel);

        const filters = document.createElement("div");
        filters.className = "sheet-course-filters";
        const subjectLabel = document.createElement("label");
        subjectLabel.className = "sheet-course-filter-field";
        subjectLabel.textContent = "Subject";
        const subjectFilter = document.createElement("select");
        subjectFilter.setAttribute("aria-label", `Filter courses by subject for grade ${row.grade}`);
        subjectFilter.disabled = locked;
        const allSubjects = document.createElement("option");
        allSubjects.value = "";
        allSubjects.textContent = "All subjects";
        subjectFilter.append(allSubjects);
        for (const subject of new Set(catalogCourses.map((course) => course.subject))) {
            const option = document.createElement("option");
            option.value = subject;
            option.textContent = subject;
            subjectFilter.append(option);
        }
        subjectLabel.append(subjectFilter);

        const levelLabel = document.createElement("label");
        levelLabel.className = "sheet-course-filter-field";
        levelLabel.textContent = "Course type";
        const levelFilter = document.createElement("select");
        levelFilter.setAttribute("aria-label", `Filter courses by level for grade ${row.grade}`);
        levelFilter.disabled = locked;
        for (const [value, label] of [
            ["", "All levels"],
            ["ap", "AP"],
            ["honors", "Honors"],
            ["other", "Other"]
        ]) {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = label;
            levelFilter.append(option);
        }
        levelLabel.append(levelFilter);
        filters.append(subjectLabel, levelLabel);

        const availabilityLabel = document.createElement("label");
        availabilityLabel.className = "sheet-course-filter-field";
        availabilityLabel.textContent = "Course grade availability";
        const availabilityFilter = document.createElement("select");
        availabilityFilter.setAttribute("aria-label", `Filter courses by grade availability for grade ${row.grade}`);
        availabilityFilter.disabled = locked;
        const anyGradeOption = document.createElement("option");
        anyGradeOption.value = "";
        anyGradeOption.textContent = "Any grade";
        availabilityFilter.append(anyGradeOption);
        for (let grade = 9; grade <= 12; grade += 1) {
            const option = document.createElement("option");
            option.value = String(grade);
            option.textContent = `Available for Grade ${grade}`;
            availabilityFilter.append(option);
        }
        availabilityFilter.value = String(row.grade);
        availabilityLabel.append(availabilityFilter);
        filters.append(availabilityLabel);

        const resultsLabel = document.createElement("label");
        resultsLabel.className = "sheet-course-filter-field";
        resultsLabel.textContent = "Matching courses";
        select.setAttribute("aria-label", `Matching courses for grade ${row.grade}`);
        resultsLabel.append(select);
        const resultsStatus = document.createElement("span");
        resultsStatus.className = "sheet-course-search-status";
        resultsStatus.setAttribute("role", "status");
        resultsStatus.setAttribute("aria-live", "polite");
        field.append(filters, resultsLabel, resultsStatus);

        const updateResults = () => {
            const query = normalizeText(searchInput.value);
            const subject = subjectFilter.value;
            const level = levelFilter.value;
            const availableGrade = Number(availabilityFilter.value);
            const filteredCourses = catalogCourses.filter((course) => {
                const searchableText = normalizeText(`${course.title} ${course.subject} ${courseAliases(course).join(" ")}`);
                const courseGrades = String(course.grades || "").match(/\d+/g)?.map(Number) || [];
                return (!query || searchableText.includes(query))
                    && (!subject || course.subject === subject)
                    && (!level || courseLevel(course) === level)
                    && (!availableGrade || !courseGrades.length || courseGrades.includes(availableGrade));
            });
            populateCourseOptions(select, filteredCourses, coursesById.get(row.courseId));
            select.value = row.customTitle ? "__custom" : row.courseId;
            resultsStatus.textContent = filteredCourses.length
                ? `${filteredCourses.length} course${filteredCourses.length === 1 ? "" : "s"} found`
                : "No courses found. Adjust your search or filters, or choose a custom course.";
        };
        searchInput.addEventListener("input", updateResults);
        subjectFilter.addEventListener("change", updateResults);
        levelFilter.addEventListener("change", updateResults);
        availabilityFilter.addEventListener("change", updateResults);
        updateResults();
    } else {
        populateCourseOptions(select, catalogCourses);
        select.value = row.customTitle ? "__custom" : row.courseId;
        field.append(select);
    }

    select.value = row.customTitle ? "__custom" : row.courseId;
    select.addEventListener("change", () => {
        row.courseId = select.value === "__custom" ? "" : select.value;
        row.customTitle = select.value === "__custom" ? row.customTitle : "";
        customInput.hidden = select.value !== "__custom";
        onCourseChange();
        setDirty();
    });
    coursePickerSelect.append(customOption);

    const selectedValue = row.customTitle
        ? "__custom"
        : HEALTH_PE_COURSE_IDS.has(row.courseId)
            ? HEALTH_PE_COMBINED_COURSE.id
            : row.courseId;
    if (selectedValue) coursePickerSelect.value = selectedValue;
    else coursePickerSelect.selectedIndex = -1;
    customCourseField.hidden = selectedValue !== "__custom";
    customCourseTitle.value = row.customTitle || "";
}

function renderCoursePickerSearchResults() {
    const query = coursePickerSearch.value.trim().toLocaleLowerCase();
    coursePickerSearchResults.replaceChildren();
    if (!query) {
        coursePickerSearchResults.hidden = true;
        return;
    }

    const matches = catalogCourses
        .filter((course) =>
            `${course.title} ${course.subject} ${course.grades} Grade ${course.grades} Grades ${course.grades} ${course.prerequisite}`
                .toLocaleLowerCase()
                .includes(query)
        )
        .concat(
            "other / custom course".includes(query)
                ? [{ id: "__custom", title: "Other / custom course", subject: "Custom course" }]
                : []
        );
    coursePickerSearchResults.hidden = false;
    if (!matches.length) {
        const empty = document.createElement("p");
        empty.className = "sheet-course-search-empty";
        empty.textContent = "No matching courses. The dropdown only lists courses available for this grade.";
        coursePickerSearchResults.append(empty);
        return;
    }

    field.append(customInput);
    return field;
}

function scheduleAutosave() {
    if (!signedInUser) return;
    window.clearTimeout(autosaveTimer);
    autosaveTimer = window.setTimeout(() => {
        autosaveTimer = null;
        void savePlan();
    }, AUTOSAVE_DELAY_MS);
}

function setDirty(message = "Changes will save automatically…") {
    planDirty = true;
    planRevision += 1;
    setStatus(planStatus, message);
    scheduleAutosave();
    for (const course of matches.slice(0, 10)) {
        const result = document.createElement("button");
        result.type = "button";
        result.className = "sheet-course-search-result";
        result.textContent = `${course.title} · ${course.subject}`;
        result.addEventListener("click", () => {
            if (![...coursePickerSelect.options].some((option) => option.value === course.id)) {
                let searchGroup = [...coursePickerSelect.querySelectorAll("optgroup")]
                    .find((group) => group.label === "Selected from search");
                if (!searchGroup) {
                    searchGroup = document.createElement("optgroup");
                    searchGroup.label = "Selected from search";
                    coursePickerSelect.append(searchGroup);
                }
                const option = document.createElement("option");
                option.value = course.id;
                option.textContent = `${course.title} · ${course.subject}`;
                searchGroup.append(option);
            }
            coursePickerSelect.value = course.id;
            coursePickerSelect.dispatchEvent(new Event("change"));
            coursePickerSearchResults.hidden = true;
        });
        coursePickerSearchResults.append(result);
    }
    if (matches.length > 10) {
        const more = document.createElement("p");
        more.className = "sheet-course-search-empty";
        more.textContent = `Showing 10 of ${matches.length} matches. Refine your search to see more.`;
        coursePickerSearchResults.append(more);
    }
}

function addCourseSelect(row, locked, slotNumber, onCourseChange) {
    const field = document.createElement("div");
    field.className = "sheet-course-field";

    const courseName = document.createElement("span");
    courseName.className = "sheet-selected-course-name";
    courseName.textContent = courseTitleForRow(row) || "No course selected";

    const chooseButton = document.createElement("button");
    chooseButton.type = "button";
    chooseButton.className = "sheet-course-picker-button";
    chooseButton.textContent = courseTitleForRow(row) ? "Change course" : "Choose a course";
    chooseButton.disabled = locked;
    chooseButton.setAttribute("aria-label", `Choose a course for grade ${row.grade}, slot ${slotNumber}`);
    chooseButton.addEventListener("click", () => {
        activeCoursePicker = { row, onCourseChange, courseName, chooseButton };
        coursePickerSlotLabel.textContent = `Grade ${row.grade} · Slot ${slotNumber} · Suggested: ${COURSE_SLOT_SUGGESTIONS[slotNumber - 1] || "Elective or other"}`;
        coursePickerSearch.value = "";
        coursePickerSearchResults.replaceChildren();
        coursePickerSearchResults.hidden = true;
        coursePickerError.textContent = "";
        renderCoursePickerOptions(row, slotNumber);
        coursePickerDialog.showModal();
        coursePickerSearch.focus();
    });

    field.append(courseName);
    if (!locked) field.append(chooseButton);
    return field;
}

function closeCoursePicker() {
    if (coursePickerDialog.open) coursePickerDialog.close();
}

function confirmCoursePicker() {
    if (!activeCoursePicker) return;
    const selectedValue = coursePickerSelect.value;
    if (!selectedValue) {
        coursePickerError.textContent = "Choose a course from the dropdown or search results.";
        return;
    }

    const { row, onCourseChange, courseName, chooseButton } = activeCoursePicker;
    if (selectedValue === "__custom") {
        const title = customCourseTitle.value.trim();
        if (!title) {
            coursePickerError.textContent = "Enter a title for the custom course.";
            customCourseTitle.focus();
            return;
        }
        row.courseId = "";
        row.customTitle = title.slice(0, 160);
        row.subjectId = "other-programs";
    } else {
        const selectedCourse = coursesById.get(selectedValue);
        if (!selectedCourse) {
            coursePickerError.textContent = "That course is no longer available. Choose another course.";
            return;
        }
        row.courseId = selectedValue;
        row.customTitle = "";
        row.subjectId = selectedCourse.subjectId;
    }

    if (!planCourses.includes(row)) planCourses.push(row);
    courseName.textContent = courseTitleForRow(row);
    chooseButton.textContent = "Change course";
    onCourseChange();
    renderPlan();
    setDirty();
    closeCoursePicker();
}

function setupCoursePicker() {
    document.querySelector("#close-course-picker").addEventListener("click", closeCoursePicker);
    document.querySelector("#cancel-course-picker").addEventListener("click", closeCoursePicker);
    document.querySelector("#confirm-course-picker").addEventListener("click", confirmCoursePicker);
    coursePickerSelect.addEventListener("change", () => {
        customCourseField.hidden = coursePickerSelect.value !== "__custom";
        coursePickerError.textContent = "";
        if (coursePickerSelect.value === "__custom") customCourseTitle.focus();
    });
    coursePickerSearch.addEventListener("input", renderCoursePickerSearchResults);
    coursePickerSearch.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            const firstResult = coursePickerSearchResults.querySelector(".sheet-course-search-result");
            if (firstResult) {
                event.preventDefault();
                firstResult.click();
            }
        } else if (event.key === "Escape") {
            coursePickerSearch.value = "";
            renderCoursePickerSearchResults();
        }
    });
    customCourseTitle.addEventListener("input", () => {
        coursePickerError.textContent = "";
    });
    coursePickerDialog.addEventListener("close", () => {
        activeCoursePicker = null;
    });
}

function populateCourseOptions(subjectSelect, courseSelect) {
    const previousSubject = subjectSelect.value;
    subjectSelect.replaceChildren();
    for (const program of window.PASCACK_PROGRAMS || []) {
        const option = document.createElement("option");
        option.value = program.id;
        option.textContent = program.name;
        subjectSelect.append(option);
    }
    if ([...subjectSelect.options].some((option) => option.value === previousSubject)) {
        subjectSelect.value = previousSubject;
    }

    const program = window.PASCACK_PROGRAMS.find((item) => item.id === subjectSelect.value);
    const selectedCourse = courseSelect.value;
    const query = quickCourseSearch?.value.trim().toLocaleLowerCase() || "";
    courseSelect.replaceChildren();
    const prompt = document.createElement("option");
    prompt.value = "";
    prompt.textContent = query ? "Choose a matching course" : "Choose a course";
    courseSelect.append(prompt);
    for (const [index, course] of (program?.courses || []).entries()) {
        const searchable = `${course.title} ${course.prerequisite || ""}`.toLocaleLowerCase();
        if (query && !searchable.includes(query)) continue;
        const option = document.createElement("option");
        option.value = `${program.id}:${index}`;
        option.textContent = course.title;
        courseSelect.append(option);
    }
    courseSelect.value = selectedCourse && [...courseSelect.options].some((option) => option.value === selectedCourse)
        ? selectedCourse
        : "";
    courseSelect.disabled = courseSelect.options.length <= 1;
    quickClassForm.querySelector('button[type="submit"]').disabled = courseSelect.disabled || !courseSelect.value;
}

function rowCourse(row) {
    const catalogCourse = coursesById.get(row.courseId);
    if (catalogCourse) return catalogCourse;
    return row.customTitle
        ? { title: row.customTitle, subjectId: row.subjectId || "other-programs", subject: "Custom course", prerequisite: "" }
        : null;
}

function requirementForCourse(course) {
    return StudentPlanner.requirementForCourse(course.subjectId, course.title);
}

function normalizedCourseText(value) {
    return value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function subjectIdsInPrerequisite(text) {
    const rules = [
        { pattern: /english|language arts/, id: "english" },
        { pattern: /history|social studies/, id: "social-studies" },
        { pattern: /math|algebra|geometry/, id: "mathematics" },
        { pattern: /science|biology|chemistry|physics/, id: "science" },
        { pattern: /world language|spanish|french|italian|chinese/, id: "world-languages" },
        { pattern: /\bart\b|studio/, id: "art" }
    ];
    return rules.filter((rule) => rule.pattern.test(text)).map((rule) => rule.id);
}

function prerequisiteSatisfied(course) {
    const prerequisite = normalizedCourseText(course.prerequisite);
    if (!prerequisite) return false;
    const earlierClasses = planCourses
        .map((row) => ({ row, course: rowCourse(row) }))
        .filter(({ row, course: prior }) =>
            prior && Number(row.grade) < currentGrade && ["completed", "current"].includes(row.status)
        );
    const gradeReferences = [...prerequisite.matchAll(/\b(\d+)(?:st|nd|rd|th)\s*grade\b/g)];
    if (gradeReferences.length) {
        for (let index = 0; index < gradeReferences.length; index += 1) {
            const reference = gradeReferences[index];
            const end = gradeReferences[index + 1]?.index ?? prerequisite.length;
            const requirementText = prerequisite.slice(reference.index, end).split(";")[0];
            const subjects = subjectIdsInPrerequisite(requirementText);
            if (!subjects.length || Number(reference[1]) >= currentGrade) return false;
            for (const subjectId of subjects) {
                if (!earlierClasses.some(({ row, course: prior }) =>
                    row.grade === Number(reference[1]) && prior.subjectId === subjectId
                )) return false;
            }
        }
        return true;
    }

    if (/\band\b|,|;/.test(prerequisite) || /audition|placement|recommendation|portfolio|average|proficiency/.test(prerequisite)) {
        return false;
    }
    return earlierClasses.some(({ course: prior }) => {
        const title = normalizedCourseText(prior.title);
        return title.length > 5 && prerequisite.includes(title);
    });
}

function commonStartingCourses() {
    const commonCourses = {
        9: [["english", /^english i\b/i], ["social-studies", /^world history$/i], ["science", /^biology$/i]],
        10: [["english", /^english ii\b/i], ["social-studies", /^u\. s\. history i$/i], ["science", /^chemistry$/i]],
        11: [["english", /^english iii\b/i], ["social-studies", /^u\. s\. history ii$/i], ["science", /^physics$/i]],
        12: [["english", /^english iv\b/i]]
    };
    return (commonCourses[currentGrade] || []).flatMap(([subjectId, matcher]) => {
        const course = catalogCourses.find((item) =>
            item.subjectId === subjectId && matcher.test(item.title) &&
            (item.grades || "").split(",").map((grade) => grade.trim()).includes(String(currentGrade))
        );
        return course && !planCourses.some((row) => row.courseId === course.id && row.grade === currentGrade)
            ? [{ course, reason: "A common core starting point" }]
            : [];
    });
}

function selectedInterestPreferences() {
    return StudentPlanner.selectedInterestPreferences();
}

function recommendations() {
    let interests = [];
    try {
        interests = selectedInterestPreferences();
    } catch (error) {
        setStatus(planStatus, error.message, true);
    }
    const focusSubjects = {
        stem: ["mathematics", "science", "technology-education"],
        arts: ["art", "music", "english"],
        humanities: ["english", "social-studies", "world-languages"],
        business: ["business-education", "family-consumer-sciences", "technology-education"]
    };
    const eligible = catalogCourses.filter((course) =>
        (course.grades || "").split(",").map((grade) => grade.trim()).includes(String(currentGrade)) &&
        !planCourses.some((row) => row.courseId === course.id && row.grade === currentGrade)
    ).map((course) => {
        const hasSatisfiedPrerequisite = Boolean(course.prerequisite && prerequisiteSatisfied(course));
        if (course.prerequisite && !hasSatisfiedPrerequisite) return null;
        const matchingInterests = interests.filter((interest) => interest.subjects.includes(course.subjectId));
        const matchesFocus = focusSubjects[pathwayFocus]?.includes(course.subjectId) || false;
        const isAdvanced = /honors|advanced placement|\bAP\b/i.test(course.title);
        const matchesRigor = isAdvanced && rigorGoal !== "balanced";
        if (!hasSatisfiedPrerequisite && !matchingInterests.length && !matchesFocus && !matchesRigor) return null;
        const reasons = [];
        if (hasSatisfiedPrerequisite) reasons.push("matches classes and prerequisites in your plan");
        if (matchingInterests.length) reasons.push(`connects to ${matchingInterests.map((interest) => interest.label).join(" and ")}`);
        if (matchesFocus) reasons.push(`fits your ${planFocusSelect.selectedOptions[0]?.textContent || "selected"} focus`);
        if (matchesRigor) reasons.push("offers an AP/Honors challenge option");
        const rigorScore = rigorGoal === "prioritize-advanced" ? 3 : rigorGoal === "explore-advanced" ? 1 : 0;
        return {
            course,
            reasons,
            score: Number(hasSatisfiedPrerequisite) * 3 + matchingInterests.length +
                Number(matchesFocus) * 2 + (matchesRigor ? rigorScore : 0)
        };
    }).filter(Boolean).sort((left, right) => right.score - left.score);
    const seen = new Set();
    const personalized = eligible.filter(({ course }) => {
        const normalizedTitle = normalizedCourseText(course.title);
        if (seen.has(normalizedTitle)) return false;
        seen.add(normalizedTitle);
        return true;
    }).slice(0, 3).map(({ course, reasons }) => ({ course, reason: reasons.join(" · ") }));
    return personalized.length ? { courses: personalized, personalized: true } :
        { courses: commonStartingCourses(), personalized: false };
}

function renderRequirementProgress() {
    requirementProgress.replaceChildren();
    requirementSummary.replaceChildren();
    let state;
    try {
        state = StudentPlanner.load();
    } catch (error) {
        const message = document.createElement("p");
        message.className = "planner-copy";
        message.textContent = error.message;
        requirementProgress.append(message);
        return;
    }
    const creditsByStatus = { completed: 0, current: 0, planned: 0 };
    for (const course of Object.values(state.classes)) {
        if (Object.hasOwn(creditsByStatus, course.status)) {
            creditsByStatus[course.status] += Number(course.credits) || 0;
        }
    }
    const total = document.createElement("p");
    total.className = "requirement-total";
    total.textContent = `${creditsByStatus.completed.toFixed(1)} completed · ${creditsByStatus.current.toFixed(1)} current · ${creditsByStatus.planned.toFixed(1)} planned / 120 estimated credits`;
    requirementProgress.append(total);
    const essential = ["english", "physicalEducation", "mathematics", "science", "socialStudies", "worldLanguages", "arts", "lifeCareers", "financialLiteracy"];
    const summaryCounts = { met: 0, onTrack: 0, needsPlan: 0, notStarted: 0 };
    for (const id of essential) {
        const target = StudentPlanner.requirementTargets[id];
        const byStatus = { completed: 0, current: 0, planned: 0 };
        for (const course of Object.values(state.classes)) {
            if (course.requirement === id && Object.hasOwn(byStatus, course.status)) {
                byStatus[course.status] += Number(course.credits) || 0;
            }
        }
        const achieved = byStatus.completed + byStatus.current + byStatus.planned;
        const remaining = Math.max(0, target - achieved);
        const status = byStatus.completed >= target
            ? "Likely met"
            : achieved >= target
                ? "On track"
                : achieved > 0
                    ? "Needs more"
                    : "Not started";
        if (status === "Likely met") summaryCounts.met += 1;
        else if (status === "On track") summaryCounts.onTrack += 1;
        else if (status === "Not started") summaryCounts.notStarted += 1;
        else summaryCounts.needsPlan += 1;

        const row = document.createElement("div");
        row.className = "requirement-progress-row";
        const label = document.createElement("span");
        label.textContent = StudentPlanner.requirementLabels[id];
        const amount = document.createElement("small");
        amount.textContent = `${byStatus.completed.toFixed(1)} completed · ${byStatus.current.toFixed(1)} current · ${byStatus.planned.toFixed(1)} planned / ${target} est.`;
        const meter = document.createElement("progress");
        meter.max = target;
        meter.value = Math.min(achieved, target);
        meter.setAttribute("aria-label", `${StudentPlanner.requirementLabels[id]}: ${amount.textContent}`);
        const info = document.createElement("div");
        info.className = "requirement-progress-info";
        info.append(label, amount);
        const statusLabel = document.createElement("span");
        statusLabel.className = `requirement-status requirement-status-${status.toLocaleLowerCase().replace(/\s+/g, "-")}`;
        statusLabel.textContent = status === "Likely met"
            ? "Likely met"
            : status === "On track"
                ? "On track · current/planned"
                : status === "Not started"
                    ? "Add a course"
                    : `${remaining.toFixed(1)} more est. credits`;
        row.append(info, meter, statusLabel);
        requirementProgress.append(row);
    }
    const summary = document.createElement("p");
    summary.className = "requirement-summary-copy";
    summary.textContent = `${summaryCounts.met} likely met · ${summaryCounts.onTrack} on track with current/planned classes · ${summaryCounts.needsPlan + summaryCounts.notStarted} need more planning.`;
    requirementSummary.append(summary);
    const caveat = document.createElement("p");
    caveat.className = "requirement-estimate-note";
    caveat.textContent = "Estimates use default 5-credit course values and approximate course categories. Check exact credits and requirements in your student record and with your counselor.";
    requirementSummary.append(caveat);
}

function matchedPrerequisiteClasses(course) {
    const prerequisite = normalizedCourseText(course.prerequisite);
    const earlierClasses = planCourses
        .map((row) => ({ row, course: rowCourse(row) }))
        .filter(({ row, course: prior }) =>
            prior && Number(row.grade) < currentGrade && ["completed", "current"].includes(row.status)
        );
    const references = [...prerequisite.matchAll(/\b(\d+)(?:st|nd|rd|th)\s*grade\b/g)];
    if (references.length) {
        const matches = [];
        for (let index = 0; index < references.length; index += 1) {
            const reference = references[index];
            const end = references[index + 1]?.index ?? prerequisite.length;
            const requiredSubjects = subjectIdsInPrerequisite(
                prerequisite.slice(reference.index, end).split(";")[0]
            );
            for (const subjectId of requiredSubjects) {
                const match = earlierClasses.find(({ row, course: prior }) =>
                    row.grade === Number(reference[1]) && prior.subjectId === subjectId
                );
                if (match) matches.push(`Grade ${match.row.grade} ${match.course.title}`);
            }
        }
        return [...new Set(matches)];
    }
    return earlierClasses
        .filter(({ course: prior }) => {
            const title = normalizedCourseText(prior.title);
            return title.length > 5 && prerequisite.includes(title);
        })
        .map(({ row, course: prior }) => `Grade ${row.grade} ${prior.title}`);
}

function possibleNextCourses(course) {
    const subjectPattern = {
        english: /\benglish\b|\blanguage arts\b/,
        "social-studies": /\bhistory\b|\bsocial studies\b/,
        mathematics: /\bmath\b|\balgebra\b|\bgeometry\b/,
        science: /\bscience\b|\bbiology\b|\bchemistry\b|\bphysics\b/,
        "world-languages": /\bworld language\b|\bspanish\b|\bfrench\b|\bitalian\b|\bchinese\b/,
        art: /\bart\b|\bstudio\b/
    }[course.subjectId];
    if (!subjectPattern) return [];
    const gradePattern = new RegExp(`\\b${currentGrade}(?:st|nd|rd|th)\\s*grade\\b`);
    return catalogCourses.filter((candidate) =>
        candidate.subjectId === course.subjectId &&
        candidate.id !== course.id &&
        candidate.prerequisite &&
        gradePattern.test(candidate.prerequisite.toLocaleLowerCase()) &&
        subjectPattern.test(candidate.prerequisite) &&
        (candidate.grades || "").split(",").some((grade) => Number(grade.trim()) > currentGrade)
    ).slice(0, 2);
}

function renderRecommendations() {
    suggestedCourseList.replaceChildren();
    const result = recommendations();
    recommendationCopy.textContent = result.personalized
        ? "Suggestions may reflect your classes and prerequisites, saved interests, and the focus you selected."
        : "Add completed/current courses above to unlock suggestions based on your own prerequisites. These common starting points are just examples.";
    if (!result.courses.length) {
        const message = document.createElement("p");
        message.className = "planner-copy";
        message.textContent = "Your schedule already includes these starting points. Browse the catalog to find electives or other pathways.";
        suggestedCourseList.append(message);
        return;
    }
    for (const { course, reason } of result.courses) {
        const card = document.createElement("article");
        card.className = "suggested-course-card";
        const subject = document.createElement("span");
        subject.className = "suggested-course-subject";
        subject.textContent = course.subject;
        const title = document.createElement("h4");
        title.textContent = course.title;
        const note = document.createElement("p");
        note.textContent = `Why it fits: ${reason}. Grade ${currentGrade} option.`;
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        summary.textContent = "Prerequisite and possible next steps";
        const prerequisite = document.createElement("p");
        prerequisite.textContent = course.prerequisite
            ? `Catalog lists this prerequisite: ${course.prerequisite}.`
            : "No prerequisite is listed in the catalog.";
        details.append(summary, prerequisite);
        const nextCourses = possibleNextCourses(course);
        const nextStep = document.createElement("p");
        nextStep.textContent = nextCourses.length
            ? `May lead toward: ${nextCourses.map((nextCourse) => nextCourse.title).join("; ")}.`
            : "The catalog does not list a direct next course. Explore the subject page for related options.";
        details.append(nextStep);
        const guidance = document.createElement("p");
        guidance.className = "suggested-course-guidance";
        guidance.textContent = "Recommendations are planning hints, not placement approval. Confirm course choices with your counselor.";
        const add = document.createElement("button");
        add.type = "button";
        add.className = "button button-outline";
        add.textContent = "Add to my schedule";
        add.addEventListener("click", () => {
            planCourses.push(createCourseRow({
                grade: currentGrade,
                courseId: course.id,
                source: "planned",
                status: "planned",
                requirement: requirementForCourse(course)
            }));
            renderPlan();
            setDirty();
        });
        card.append(subject, title, note, details, guidance, add);
        suggestedCourseList.append(card);
    }
}

function setDirty(message = "Unsaved changes.") {
    planDirty = true;
    try {
        const saved = StudentPlanner.saveSchedulePlan(currentGrade, planCourses, currentPlanSettings());
        savedPlanOptions = saved.planOptions;
        setStatus(planStatus, signedInUser
            ? `${message} Your latest draft is also saved on this device. Save plan to sync it to your account.`
            : "Draft saved on this device. Sign in only if you want to sync it across devices.");
    } catch (error) {
        setStatus(planStatus, error.message, true);
    }
    renderPlanOptionControls();
    renderRequirementProgress();
    renderRecommendations();
    renderPlanGoals();
    updatePlanningGuide();
}

function savePlanOption() {
    try {
        StudentPlanner.saveSchedulePlan(currentGrade, planCourses, currentPlanSettings());
        const savedOption = StudentPlanner.createPlanOption(
            planOptionName.value,
            currentGrade,
            planCourses,
            { pathwayFocus, rigorGoal }
        );
        currentPlanId = savedOption.id;
        savedPlanOptions = StudentPlanner.schedulePlan().planOptions;
        planOptionName.value = "";
        planDirty = true;
        renderPlanOptionControls();
        setStatus(planStatus, `“${savedOption.name}” is saved on this device. Save plan to sync it to your account.`);
    } catch (error) {
        setStatus(planStatus, error.message, true);
    }
}

function updateSelectedPlanOption() {
    const optionId = planOptionPicker.value;
    if (!optionId) return;
    try {
        StudentPlanner.saveSchedulePlan(currentGrade, planCourses, currentPlanSettings());
        const result = StudentPlanner.updatePlanOption(optionId, currentGrade, planCourses, { pathwayFocus, rigorGoal });
        currentPlanId = result.activePlanId;
        savedPlanOptions = result.planOptions;
        planDirty = true;
        renderPlanOptionControls();
        setStatus(planStatus, "The selected plan option was updated on this device. Save plan to sync it to your account.");
    } catch (error) {
        setStatus(planStatus, error.message, true);
    }
}

function switchPlanOption() {
    const optionId = planOptionPicker.value;
    if (!optionId) return;
    try {
        const selectedOption = StudentPlanner.planOption(optionId);
        currentGrade = selectedOption.currentGrade;
        planCourses = selectedOption.courses.map((course) => createCourseRow(course));
        pathwayFocus = selectedOption.pathwayFocus;
        rigorGoal = selectedOption.rigorGoal;
        currentPlanId = selectedOption.id;
        currentGradeSelect.value = String(currentGrade);
        quickGradeSelect.value = String(currentGrade);
        renderPlan();
        setDirty(`Switched to “${selectedOption.name}”.`);
    } catch (error) {
        setStatus(planStatus, error.message, true);
    }
}

function deleteSelectedPlanOption() {
    const optionId = planOptionPicker.value;
    if (!optionId) return;
    try {
        const selectedOption = StudentPlanner.planOption(optionId);
        const result = StudentPlanner.deletePlanOption(optionId);
        if (currentPlanId === optionId) currentPlanId = null;
        savedPlanOptions = result.planOptions;
        StudentPlanner.saveSchedulePlan(currentGrade, planCourses, currentPlanSettings());
        renderPlanOptionControls();
        setStatus(planStatus, `“${selectedOption.name}” was deleted. Your current draft is unchanged.`);
    } catch (error) {
        setStatus(planStatus, error.message, true);
    }
}

function renderPlan() {
    yearPlanGrid.replaceChildren();
    for (let grade = 9; grade <= 12; grade += 1) {
        const history = grade < currentGrade;
        const heading = document.createElement("tr");
        heading.className = "year-plan-group-row";
        const headingCell = document.createElement("th");
        headingCell.scope = "rowgroup";
        headingCell.colSpan = 4;
        headingCell.textContent = `Grade ${grade}`;
        const badge = document.createElement("span");
        badge.className = `year-plan-badge${history ? " is-history" : ""}`;
        badge.textContent = history ? "Transcript history" : grade === currentGrade ? "Current year" : "Plan ahead";
        headingCell.append(badge);
        if (history) {
            const editButton = document.createElement("button");
            const isEditing = historyEditGrades.has(grade);
            editButton.className = "button button-outline";
            editButton.type = "button";
            editButton.textContent = isEditing ? "Done editing" : "Edit courses";
            editButton.setAttribute("aria-label", `${isEditing ? "Finish editing" : "Edit"} Grade ${grade} courses`);
            editButton.addEventListener("click", () => {
                if (isEditing) historyEditGrades.delete(grade);
                else historyEditGrades.add(grade);
                renderPlan();
            });
            headingCell.append(editButton);
        }
        heading.append(headingCell);
        yearPlanGrid.append(heading);

        const coursesForYear = planCourses.filter((course) => course.grade === grade);
        if (!coursesForYear.length) {
            const emptyRow = document.createElement("tr");
            const empty = document.createElement("td");
            empty.className = "sheet-empty";
            empty.textContent = history ? "No courses added for this year yet." : "Add courses to start planning.";
            empty.colSpan = 4;
            emptyRow.append(empty);
            yearPlanGrid.append(emptyRow);
        }
        const regularCourses = coursesForYear.filter((course) => !course.extraSlot);
        const extraSlots = coursesForYear.filter((course) => course.extraSlot);
        const slotsForYear = [...regularCourses];
        const initialSlotCount = Math.max(grade === currentGrade ? INITIAL_SLOTS_PER_GRADE : 1, regularCourses.length);
        const isEditingHistory = history && historyEditGrades.has(grade);
        while ((!history || isEditingHistory) && slotsForYear.length < initialSlotCount) {
            slotsForYear.push(createCourseRow({ grade, source: "planned" }));
        }
        slotsForYear.push(...extraSlots);
        const visibleSlots = history && !isEditingHistory
            ? slotsForYear.filter((course) => course.courseId || course.customTitle)
            : slotsForYear;
        const locked = history && !isEditingHistory;

        for (const [index, course] of visibleSlots.entries()) {
            const row = document.createElement("tr");
            row.className = "year-plan-course-row";
            const isStoredSlot = planCourses.includes(course);
            const isEmptySlot = !course.courseId && !course.customTitle;
            const courseCell = document.createElement("td");
            courseCell.className = "year-plan-course-cell";
            const subjectCell = document.createElement("td");
            const catalogCourse = coursesById.get(course.courseId);
            subjectCell.textContent = catalogCourse?.subject || (course.customTitle ? "Custom course" : "—");
            const gradeCell = document.createElement("td");
            const gradeSelect = document.createElement("select");
            gradeSelect.className = "plan-grade-select";
            gradeSelect.setAttribute("aria-label", `Grade for ${catalogCourse?.title || course.customTitle || "course"}`);
            gradeSelect.disabled = locked || isEmptySlot;
            for (let courseGrade = 9; courseGrade <= 12; courseGrade += 1) {
                const option = document.createElement("option");
                option.value = String(courseGrade);
                option.textContent = `Grade ${courseGrade}`;
                gradeSelect.append(option);
            }
            gradeSelect.value = String(grade);
            gradeSelect.addEventListener("change", () => {
                course.grade = Number(gradeSelect.value);
                course.gradeWasInferred = false;
                renderPlan();
                setDirty();
            });
            gradeCell.append(gradeSelect);

            const sourceCell = document.createElement("td");
            const statusSelect = document.createElement("select");
            statusSelect.className = "plan-status-select";
            statusSelect.setAttribute("aria-label", `Status for ${catalogCourse?.title || course.customTitle || `Grade ${grade} course slot`}`);
            statusSelect.disabled = locked || isEmptySlot;
            for (const [value, label] of [
                ["completed", "Completed"],
                ["current", "Taking now"],
                ["planned", "Plan to take"]
            ]) {
                const option = document.createElement("option");
                option.value = value;
                option.textContent = label;
                statusSelect.append(option);
            }
            statusSelect.value = course.status;
            statusSelect.addEventListener("change", () => {
                course.status = statusSelect.value;
                if (!planCourses.includes(course) && (course.courseId || course.customTitle)) planCourses.push(course);
                renderPlan();
                setDirty();
            });
            sourceCell.append(statusSelect);
            if (course.source === "transcript") {
                const source = document.createElement("small");
                source.className = "sheet-source";
                source.textContent = "Transcript";
                sourceCell.append(source);
            }

            courseCell.append(addCourseSelect(course, locked, index + 1, () => {
                if (!planCourses.includes(course) && (course.courseId || course.customTitle)) {
                    planCourses.push(course);
                }
                const selectedCourse = coursesById.get(course.courseId);
                subjectCell.textContent = selectedCourse?.subject || (course.customTitle ? "Custom course" : "—");
                gradeSelect.disabled = locked;
                gradeSelect.setAttribute("aria-label", `Grade for ${selectedCourse?.title || course.customTitle || "course"}`);
                statusSelect.disabled = locked;
                statusSelect.setAttribute("aria-label", `Status for ${selectedCourse?.title || course.customTitle || "course"}`);
            }));

            const actionCell = document.createElement("td");
            if (isStoredSlot) {
                const removeButton = document.createElement("button");
                removeButton.className = "sheet-remove";
                removeButton.type = "button";
                removeButton.textContent = "Remove";
                removeButton.disabled = locked;
                removeButton.setAttribute("aria-label", `Remove course slot ${index + 1} from grade ${grade}`);
                removeButton.addEventListener("click", () => {
                    planCourses = planCourses.filter((item) => item.id !== course.id);
                    renderPlan();
                    setDirty();
                });
                actionCell.append(removeButton);
            }
            row.append(courseCell, gradeCell, subjectCell, sourceCell, actionCell);
            yearPlanGrid.append(row);
        }

        const addButton = document.createElement("button");
        addButton.className = "sheet-add";
        addButton.type = "button";
        addButton.textContent = "+ Add another slot";
        addButton.disabled = locked;
        addButton.addEventListener("click", () => {
            planCourses.push(createCourseRow({ grade, source: "planned", extraSlot: true }));
            renderPlan();
            setDirty();
        });
        const addRow = document.createElement("tr");
        const addCell = document.createElement("td");
        addCell.colSpan = 5;
        addCell.append(addButton);
        addRow.append(addCell);
        yearPlanGrid.append(addRow);
    }
    renderRequirementProgress();
    renderRecommendations();
    renderPlanOptionControls();
    renderPlanGoals();
    renderFreshmanCourseSection();
    updatePlanningGuide();
}

function addQuickClass(event) {
    event.preventDefault();
    const course = coursesById.get(quickCourseSelect.value);
    if (!course) {
        setStatus(planStatus, "Choose a course before adding it.", true);
        return;
    }

    const grade = Number(quickGradeSelect.value);
    if (planCourses.some((row) => row.courseId === course.id && row.grade === grade)) {
        setStatus(planStatus, `${course.title} is already in your Grade ${grade} plan.`);
        return;
    }

    planCourses.push(createCourseRow({
        grade,
        courseId: course.id,
        subjectId: course.subjectId,
        source: "manual",
        status: quickStatusSelect.value,
        requirement: requirementForCourse(course)
    }));
    renderPlan();
    setDirty(`${course.title} added to Grade ${grade}.`);
    quickClassForm.reset();
    quickSubjectSelect.value = course.subjectId;
    populateCourseOptions(quickSubjectSelect, quickCourseSelect);
    quickCourseSelect.value = course.id;
    quickGradeSelect.value = String(currentGrade);
    quickStatusSelect.value = "current";
}

function updateFreshmanStartChoice() {
    const isFreshman = currentGrade === 9;
    freshmanStartChoice.hidden = !isFreshman;
    if (!isFreshman) freshmanNoPriorClasses.checked = false;

    const startingFresh = isFreshman && freshmanNoPriorClasses.checked;
    freshmanCourseSection.hidden = !startingFresh;
    quickClassForm.hidden = startingFresh;
    quickClassForm.nextElementSibling.hidden = startingFresh;
    quickClassHeading.textContent = startingFresh
        ? "Add classes to your Grade 9 plan"
        : "What classes have you taken?";
    quickClassIntro.textContent = startingFresh
        ? "You can still add completed classes or classes you’re taking. Your selection won’t add or change any transcript entries."
        : "Add completed classes or what you’re taking now. No transcript or account needed. We’ll use these to suggest realistic next courses.";
}

function renderFreshmanCourseSection() {
    freshmanCommonCourseList.replaceChildren();
    if (freshmanCourseSection.hidden) return;

    for (const group of FRESHMAN_COURSE_GROUPS) {
        const courses = group.courseTitles
            .map((title) => catalogCourses.find((course) => course.subjectId === group.subjectId && course.title === title))
            .filter(Boolean);
        if (!courses.length) continue;

        const card = document.createElement("section");
        card.className = "freshman-course-card";
        const heading = document.createElement("h4");
        heading.textContent = group.title;
        card.append(heading);

        for (const course of courses) {
            const option = document.createElement("div");
            option.className = "freshman-course-option";
            const title = document.createElement("p");
            title.className = "freshman-course-name";
            title.textContent = course.title;
            const guidance = document.createElement("p");
            guidance.className = "freshman-course-guidance";
            guidance.textContent = course.prerequisite
                ? `Catalog prerequisite: ${course.prerequisite}`
                : "Confirm course level and placement with your counselor.";

            const addButton = document.createElement("button");
            addButton.className = "button button-outline";
            addButton.type = "button";
            addButton.setAttribute("aria-label", `Add ${course.title} to Grade 9 plan`);
            const alreadyAdded = planCourses.some((planned) => planned.courseId === course.id && planned.grade === 9);
            addButton.disabled = alreadyAdded;
            addButton.textContent = alreadyAdded ? "Already in plan" : "Add to Grade 9";
            addButton.addEventListener("click", () => {
                if (planCourses.some((planned) => planned.courseId === course.id && planned.grade === 9)) return;
                planCourses.push(createCourseRow({
                    grade: 9,
                    courseId: course.id,
                    source: "manual",
                    status: "planned",
                    requirement: requirementForCourse(course)
                }));
                renderPlan();
                setDirty(`${course.title} added to Grade 9.`);
            });

            option.append(title, guidance, addButton);
            card.append(option);
        }

        freshmanCommonCourseList.append(card);
    }
}

function updatePlanningGuide() {
    const enteredCourses = planCourses.filter((course) => course.courseId || course.customTitle);
    const knownCourses = enteredCourses.filter((course) => ["completed", "current"].includes(course.status));
    const plannedCourses = enteredCourses.filter((course) => course.status === "planned");
    const hasSuggestions = suggestedCourseList.querySelector(".suggested-course-card") !== null;
    const states = {
        grade: true,
        classes: knownCourses.length > 0,
        recommendations: hasSuggestions,
        schedule: plannedCourses.length > 0
    };
    for (const [step, complete] of Object.entries(states)) {
        const element = document.querySelector(`[data-planning-step="${step}"]`);
        element?.classList.toggle("is-complete", complete);
        element?.setAttribute("aria-label", `${element?.textContent.trim() || step}${complete ? ", complete" : ""}`);
    }

    if (knownCourses.length === 0) {
        continuePlanningButton.href = "#quick-class-form";
        continuePlanningButton.textContent = enteredCourses.length
            ? "Continue: add a completed/current class"
            : "Continue: add a class";
    } else if (hasSuggestions) {
        continuePlanningButton.href = "#suggested-courses-title";
        continuePlanningButton.textContent = "Continue: review next courses";
    } else {
        continuePlanningButton.href = "#sheet-title";
        continuePlanningButton.textContent = "Continue: shape your schedule";
    }

    const emptyState = document.querySelector("#planner-empty-state");
    if (emptyState) {
        emptyState.hidden = enteredCourses.length > 0
            || (currentGrade === 9 && freshmanNoPriorClasses.checked);
    }
}

function renderTranscriptMatches() {
    transcriptMatchesElement.replaceChildren();
    for (const match of transcriptMatches) {
        const row = document.createElement("div");
        row.className = "transcript-match-row";

        let courseControl;
        if (match.courseId) {
            const courseSelect = document.createElement("select");
            courseSelect.setAttribute("aria-label", "Matched transcript course");
            const groupedCourses = new Map();
            for (const course of catalogCourses) {
                if (!groupedCourses.has(course.subject)) groupedCourses.set(course.subject, []);
                groupedCourses.get(course.subject).push(course);
            }
            for (const [subject, courses] of groupedCourses) {
                const group = document.createElement("optgroup");
                group.label = subject;
                for (const course of courses) {
                    const option = document.createElement("option");
                    option.value = course.id;
                    option.textContent = course.title;
                    group.append(option);
                }
                courseSelect.append(group);
            }
            courseSelect.value = match.courseId;
            courseSelect.addEventListener("change", () => {
                match.courseId = courseSelect.value;
            });
            courseControl = courseSelect;
        } else {
            const customTitleInput = document.createElement("input");
            customTitleInput.type = "text";
            customTitleInput.maxLength = 160;
            customTitleInput.value = match.customTitle;
            customTitleInput.setAttribute("aria-label", "Unmatched transcript course title");
            customTitleInput.addEventListener("input", () => {
                match.customTitle = customTitleInput.value;
            });
            courseControl = customTitleInput;
        }

        const gradeLabel = document.createElement("span");
        gradeLabel.className = "sheet-source";
        gradeLabel.textContent = `Grade ${match.grade}${match.gradeWasInferred ? " (estimated)" : ""}`;

        const removeButton = document.createElement("button");
        removeButton.className = "sheet-remove";
        removeButton.type = "button";
        removeButton.textContent = "Remove";
        removeButton.setAttribute("aria-label", "Remove detected course");
        removeButton.addEventListener("click", () => {
            transcriptMatches = transcriptMatches.filter((item) => item.id !== match.id);
            renderTranscriptMatches();
        });

        row.append(courseControl, gradeLabel, removeButton);
        transcriptMatchesElement.append(row);
    }
}

function updateSavedTranscriptState() {
    downloadSavedTranscriptButton.hidden = !transcriptPath;
    const transcriptCourses = planCourses.filter((course) => course.source === "transcript");
    const estimatedCount = transcriptCourses.filter((course) => course.gradeWasInferred).length;
    const messages = [];
    if (transcriptPath) messages.push("A transcript PDF is saved privately with this account.");
    if (transcriptCourses.length) {
        messages.push(`${transcriptCourses.length} transcript course${transcriptCourses.length === 1 ? "" : "s"} are saved in your four-year plan.`);
    }
    if (estimatedCount) {
        messages.push(`${estimatedCount} grade${estimatedCount === 1 ? " is" : "s are"} estimated.`);
        if (!transcriptPath) messages.push("Upload the original transcript again to correct these placements.");
    }
    setStatus(savedTranscriptStatus, messages.join(" "));
}

async function loadPlan() {
    const user = signedInUser;
    if (!user) return;

    window.clearTimeout(autosaveTimer);
    autosaveTimer = null;
    currentGrade = 9;
    planCourses = [];
    transcriptPath = null;
    planDirty = false;
    planRevision = 0;
    currentGradeSelect.value = "9";
    renderPlan();
    updateSavedTranscriptState();
    setStatus(planStatus, "Loading your saved plan…");
    let response;
    try {
        response = await supabaseClient
            .from("student_plans")
            .select("current_grade,courses,transcript_path")
            .eq("user_id", user.id)
            .maybeSingle();
    } catch (error) {
        if (signedInUser?.id !== user.id) return;
        setStatus(planStatus, `Could not load your plan: ${error.message || "network request failed"}`, true);
        renderPlan();
        return;
    }
    if (signedInUser?.id !== user.id) return;
    const { data, error } = response;

    if (error) {
        setStatus(planStatus, `Could not load your plan: ${error.message}`, true);
        renderPlan();
        return;
    }

    if (data) {
        const savedGrade = Number(data.current_grade);
        if (!Number.isInteger(savedGrade) || savedGrade < 9 || savedGrade > 12 || !Array.isArray(data.courses)) {
            setStatus(planStatus, "The saved plan has invalid data. Contact the site administrator before editing it.", true);
            return;
        }
        const loadedCourses = data.courses.map((course) => createCourseRow(course));
        if (loadedCourses.some((course) => !Number.isInteger(course.grade) || course.grade < 9 || course.grade > 12)) {
            setStatus(planStatus, "The saved plan contains a course with an invalid grade. It was not changed.", true);
            return;
        }
        currentGrade = savedGrade;
        planCourses = loadedCourses;
        transcriptPath = data.transcript_path;
        pathwayFocus = data.pathway_focus || "undecided";
        rigorGoal = data.rigor_goal || "balanced";
        currentPlanId = data.active_plan_id || null;
        planDirty = false;
        try {
            const library = StudentPlanner.restorePlanOptions(data.plan_options || [], currentPlanId);
            savedPlanOptions = library.planOptions;
            const saved = StudentPlanner.saveSchedulePlan(currentGrade, planCourses, currentPlanSettings());
            savedPlanOptions = saved.planOptions;
        } catch (error) {
            setStatus(planStatus, `Your account plan loaded, but the device draft could not be updated: ${error.message}`, true);
            renderPlan();
            return;
        }
        setStatus(planStatus, "Your saved plan is up to date.");
    } else {
        planDirty = planCourses.length > 0;
        transcriptPath = null;
        setStatus(planStatus, planDirty
            ? "Your device draft is ready. Save plan to keep it with this account."
            : "Your plan is ready. Changes save on this device automatically.");
    }

    currentGradeSelect.value = String(currentGrade);
    quickGradeSelect.value = String(currentGrade);
    renderPlan();
    updateSavedTranscriptState();
}

async function showSignedInState(user) {
    signedInUser = user;
    accountAccess.hidden = true;
    signOutButton.hidden = false;
    deletePlanButton.hidden = false;
    planStorageLabel.textContent = "Signed in · save to sync your plan";
    document.querySelector("#signed-in-email").textContent = user.email || "Signed in";
    await loadPlan();
}

function showSignedOutState() {
    window.clearTimeout(autosaveTimer);
    autosaveTimer = null;
    signedInUser = null;
    plannerApp.hidden = true;
    authPanel.hidden = false;
    currentGrade = 9;
    planCourses = [];
    let restoreError = "";
    accountAccess.hidden = false;
    accountAccess.open = false;
    signOutButton.hidden = true;
    deletePlanButton.hidden = true;
    planStorageLabel.textContent = "Private draft on this device";
    document.querySelector("#signed-in-email").textContent = "No account needed to explore and edit this plan.";
    historyEditGrades.clear();
    transcriptPath = null;
    pendingTranscriptFile = null;
    transcriptMatches = [];
    planDirty = false;
    planRevision = 0;
    transcriptFileInput.value = "";
    transcriptStorageConsent.checked = false;
    transcriptReview.hidden = true;
    setStatus(transcriptStatus, "");
    currentGradeSelect.value = "9";
    renderPlan();
    updateSavedTranscriptState();
    try {
        const draft = StudentPlanner.schedulePlan();
        currentGrade = draft.currentGrade;
        planCourses = draft.courses.map((course) => createCourseRow(course));
        currentPlanId = draft.activePlanId;
        savedPlanOptions = draft.planOptions;
        pathwayFocus = draft.pathwayFocus;
        rigorGoal = draft.rigorGoal;
    } catch (error) {
        restoreError = `Could not load the device draft: ${error.message}`;
    }
    currentGradeSelect.value = String(currentGrade);
    quickGradeSelect.value = String(currentGrade);
    quickStatusSelect.value = "current";
    renderPlan();
    setStatus(planStatus, restoreError || "Draft saved on this device. Sign in only if you want to sync it across devices.", Boolean(restoreError));
}

async function handleAuth(mode) {
    if (!authForm.reportValidity()) return;
    if (!supabaseClient) {
        setStatus(authStatus, "Sign-in is not configured yet. Add the Supabase project URL and public publishable/anon key, then enable Google in Supabase Auth.", true);
        return;
    }

    const email = document.querySelector("#auth-email").value.trim();
    const password = document.querySelector("#auth-password").value;
    setStatus(authStatus, mode === "signup" ? "Creating your account…" : "Signing in…");
    signInButton.disabled = true;
    signUpButton.disabled = true;

    try {
        if (mode === "signup") {
            const { data, error } = await supabaseClient.auth.signUp({
                email,
                password,
                options: { emailRedirectTo: window.location.href }
            });
            if (error) throw error;
            if (data.session) {
                await showSignedInState(data.user);
                setStatus(authStatus, "");
            } else {
                setStatus(authStatus, "Account created. Check your email to confirm the address, then sign in.");
            }
        } else {
            const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
            if (error) throw error;
            await showSignedInState(data.user);
            setStatus(authStatus, "");
        }
    } catch (error) {
        setStatus(authStatus, error.message || "Account request failed. Please try again.", true);
    } finally {
        signInButton.disabled = false;
        signUpButton.disabled = false;
    }
}

async function handleGoogleSignIn() {
    if (!supabaseClient) {
        setStatus(authStatus, "Google sign-in is not configured yet. Add the Supabase project URL and public anon key, then enable Google in Supabase Auth.", true);
        return;
    }

    googleSignInButton.disabled = true;
    setStatus(authStatus, "Redirecting to Google…");
    try {
        const { error } = await supabaseClient.auth.signInWithOAuth({
            provider: "google",
            options: {
                redirectTo: new URL("./planner.html", window.location.href).toString()
            }
        });
        if (error) throw error;
    } catch (error) {
        setStatus(authStatus, `Google sign-in failed: ${error.message || "request failed"}`, true);
        googleSignInButton.disabled = false;
    }
}

async function scanTranscript() {
    const file = transcriptFileInput.files?.[0];
    if (!file) {
        setStatus(transcriptStatus, "Choose a PDF transcript first.", true);
        return;
    }
    if (file.type !== "application/pdf" && !file.name.toLocaleLowerCase().endsWith(".pdf")) {
        setStatus(transcriptStatus, "Please choose a PDF file.", true);
        return;
    }
    if (file.size > MAX_TRANSCRIPT_BYTES) {
        setStatus(transcriptStatus, "The PDF is larger than 10 MB. Choose a smaller file.", true);
        return;
    }

    setStatus(transcriptStatus, "Reading course names in your browser…");
    document.querySelector("#scan-transcript-button").disabled = true;
    transcriptReview.hidden = true;

    try {
        const extracted = await extractTextFromPdf(file);
        if (normalizeText(extracted.text).length < 20) {
            throw new Error("No readable text was found. Scanned/image-only PDFs are not supported; use a text-based PDF.");
        }
        transcriptMatches = findTranscriptMatches(extracted.lines);
        pendingTranscriptFile = file;
        renderTranscriptMatches();
        transcriptReview.hidden = false;
        if (transcriptMatches.length) {
            const detectedGrades = [...new Set(transcriptMatches.map((match) => match.grade).filter(Number.isInteger))]
                .sort((left, right) => left - right);
            const gradeSummary = detectedGrades.length ? ` in grades ${detectedGrades.join(", ")}` : "";
            const estimatedCount = transcriptMatches.filter((match) => match.gradeWasInferred).length;
            const estimateNote = estimatedCount
                ? ` ${estimatedCount} grade${estimatedCount === 1 ? " was" : "s were"} estimated; review and adjust after importing.`
                : "";
            setStatus(transcriptStatus, `Found ${transcriptMatches.length} possible catalog matches${gradeSummary}. Check the courses.${estimateNote}`);
        } else {
            setStatus(transcriptStatus, "No catalog matches were found. You can still add courses manually and save the PDF with your plan.");
        }
    } catch (error) {
        pendingTranscriptFile = null;
        setStatus(transcriptStatus, error.message || "Could not read the PDF.", true);
    } finally {
        document.querySelector("#scan-transcript-button").disabled = false;
    }
}

function importTranscriptMatches() {
    if (!pendingTranscriptFile) {
        setStatus(transcriptStatus, "Read a transcript PDF before importing matches.", true);
        return;
    }
    if (transcriptMatches.some((match) => !match.courseId && !match.customTitle.trim())) {
        setStatus(transcriptStatus, "Enter a title for every unmatched course before importing.", true);
        return;
    }
    const updatedTranscriptRows = new Set();
    for (const match of transcriptMatches) {
        const exactMatch = planCourses.find((course) =>
            course.grade === match.grade
            && (match.courseId
                ? course.courseId === match.courseId
                : !course.courseId && normalizeText(course.customTitle) === normalizeText(match.customTitle))
        );
        if (exactMatch) {
            if (exactMatch.source === "transcript") {
                exactMatch.gradeWasInferred = match.gradeWasInferred;
                updatedTranscriptRows.add(exactMatch.id);
            }
            continue;
        }
        const previousTranscriptMatch = planCourses.find((course) =>
            course.source === "transcript"
            && (match.courseId
                ? course.courseId === match.courseId
                : !course.courseId && normalizeText(course.customTitle) === normalizeText(match.customTitle))
            && !updatedTranscriptRows.has(course.id)
        );
        if (previousTranscriptMatch) {
            previousTranscriptMatch.grade = match.grade;
            previousTranscriptMatch.gradeWasInferred = match.gradeWasInferred;
            updatedTranscriptRows.add(previousTranscriptMatch.id);
            continue;
        }
        const newTranscriptRow = createCourseRow({
            grade: match.grade,
            courseId: match.courseId,
            customTitle: match.customTitle,
            source: "transcript",
            gradeWasInferred: match.gradeWasInferred
        });
        planCourses.push(newTranscriptRow);
        updatedTranscriptRows.add(newTranscriptRow.id);
    }
    renderPlan();
    transcriptReview.hidden = true;
    setDirty("Transcript matches added or updated. Your plan saves automatically; click Save plan to upload the PDF.");
}

function savePlan({ uploadTranscript = false } = {}) {
    if (!signedInUser) {
        accountAccess.open = true;
        authPanel.focus();
        setStatus(planStatus, "Your draft is already saved on this device. Sign in if you want to save it across devices.");
        return;
    }
    if (uploadTranscript && pendingTranscriptFile && !transcriptStorageConsent.checked) {
        setStatus(planStatus, "Confirm permission to store the transcript PDF before saving it.", true);
        transcriptStorageConsent.focus();
        return;
    }

    const user = signedInUser;
    const operation = saveQueue.then(() => performSave(user, uploadTranscript));
    saveQueue = operation.catch((error) => {
        planDirty = true;
        setStatus(planStatus, `Could not save your plan: ${error.message || "request failed"}`, true);
    });
    return saveQueue;
}

async function performSave(user, uploadTranscript) {
    if (!signedInUser || signedInUser.id !== user.id) return;

    const revisionAtSave = planRevision;
    const gradeAtSave = currentGrade;
    const coursesAtSave = planCourses.map(({ id, grade, courseId, customTitle, source, gradeWasInferred }) => ({
        id,
        grade,
        courseId: courseId || null,
        customTitle: customTitle || null,
        source,
        gradeWasInferred
    }));
    const fileToUpload = uploadTranscript ? pendingTranscriptFile : null;
    const previousPath = transcriptPath;
    let uploadedPath = null;
    savePlanButton.disabled = true;
    setStatus(planStatus, uploadTranscript ? "Saving your plan…" : "Saving changes to your account…");
    try {
        if (fileToUpload) {
            uploadedPath = `${user.id}/${newId()}.pdf`;
            const { error } = await supabaseClient.storage
                .from(TRANSCRIPT_BUCKET)
                .upload(uploadedPath, fileToUpload, {
                    contentType: "application/pdf",
                    cacheControl: "0",
                    upsert: false
                });
            if (error) throw new Error(`Could not upload the transcript: ${error.message}`);
        }

        const { error } = await supabaseClient.from("student_plans").upsert({
            user_id: signedInUser.id,
            current_grade: currentGrade,
            courses: planCourses.map(({ id, grade, courseId, customTitle, source, extraSlot, status, credits, requirement }) => ({
                id,
                grade,
                courseId: courseId || null,
                customTitle: customTitle || null,
                source,
                extraSlot,
                status,
                credits,
                requirement
            })),
            plan_options: StudentPlanner.schedulePlan().planOptions,
            active_plan_id: currentPlanId,
            pathway_focus: pathwayFocus,
            rigor_goal: rigorGoal,
            transcript_path: uploadedPath || previousPath,
            updated_at: new Date().toISOString()
        }, { onConflict: "user_id" });
        if (error) {
            if (uploadedPath) {
                const cleanup = await supabaseClient.storage.from(TRANSCRIPT_BUCKET).remove([uploadedPath]);
                if (cleanup.error) {
                    throw new Error(`Could not save your plan: ${error.message}. The new PDF could not be removed: ${cleanup.error.message}`);
                }
            }
            throw new Error(`Could not save your plan: ${error.message}`);
        }

        transcriptPath = uploadedPath || previousPath;
        if (fileToUpload && pendingTranscriptFile === fileToUpload) {
            pendingTranscriptFile = null;
            transcriptFileInput.value = "";
            transcriptStorageConsent.checked = false;
        }
        updateSavedTranscriptState();
        planDirty = planRevision !== revisionAtSave;
        if (uploadedPath && previousPath) {
            const { error: removeError } = await supabaseClient.storage.from(TRANSCRIPT_BUCKET).remove([previousPath]);
            if (removeError) {
                setStatus(planStatus, `Plan saved, but the previous PDF could not be deleted: ${removeError.message}`, true);
                return;
            }
        }
        if (planDirty) {
            setStatus(planStatus, "Saved. Newer changes are still being saved…");
            scheduleAutosave();
        } else if (uploadedPath) {
            setStatus(planStatus, "Plan and transcript saved privately to your account.");
        } else if (pendingTranscriptFile) {
            setStatus(planStatus, "Plan saved. Click Save plan to upload the selected transcript PDF.");
        } else {
            setStatus(planStatus, "Changes saved to your account.");
        }
    } catch (error) {
        planDirty = true;
        setStatus(planStatus, error.message || "Could not save your plan.", true);
    } finally {
        savePlanButton.disabled = false;
    }
}

function csvCell(value) {
    let text = String(value ?? "");
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
}

async function downloadSavedTranscript() {
    if (!signedInUser || !transcriptPath) return;

    downloadSavedTranscriptButton.disabled = true;
    setStatus(savedTranscriptStatus, "Downloading saved transcript…");
    try {
        const { data, error } = await supabaseClient.storage
            .from(TRANSCRIPT_BUCKET)
            .download(transcriptPath);
        if (error) throw new Error(`Could not download the transcript: ${error.message}`);

        const url = URL.createObjectURL(data);
        const link = document.createElement("a");
        link.href = url;
        link.download = "pascack-transcript.pdf";
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setStatus(savedTranscriptStatus, "Your saved transcript was downloaded.");
    } catch (error) {
        setStatus(savedTranscriptStatus, error.message || "Could not download the transcript.", true);
    } finally {
        downloadSavedTranscriptButton.disabled = false;
    }
}

function downloadCsv() {
    const rows = [["Grade", "Course", "Subject"]];
    for (let grade = 9; grade <= 12; grade += 1) {
        for (const course of planCourses.filter((item) => item.grade === grade && (item.courseId || item.customTitle))) {
            const catalogCourse = coursesById.get(course.courseId);
            rows.push([
                `Grade ${grade}`,
                catalogCourse?.title || course.customTitle || "",
                catalogCourse?.subject || "",
                course.status === "completed" ? "Completed" :
                    course.status === "current" ? "Taking now" : "Plan to take"
            ]);
        }
    }
    const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "pascack-four-year-plan.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function deletePlan() {
    if (!signedInUser || !window.confirm("Delete your saved plan and its transcript PDF? This cannot be undone.")) return;

    window.clearTimeout(autosaveTimer);
    autosaveTimer = null;
    await saveQueue;
    deletePlanButton.disabled = true;
    setStatus(planStatus, "Deleting your plan…");
    try {
        if (transcriptPath) {
            const { error } = await supabaseClient.storage.from(TRANSCRIPT_BUCKET).remove([transcriptPath]);
            if (error) throw new Error(`Could not delete the transcript PDF: ${error.message}`);
        }
        const { error } = await supabaseClient.from("student_plans").delete().eq("user_id", signedInUser.id);
        if (error) throw new Error(`Could not delete your plan: ${error.message}`);

        currentGrade = 9;
        planCourses = [];
        currentPlanId = null;
        savedPlanOptions = [];
        pathwayFocus = "undecided";
        rigorGoal = "balanced";
        transcriptPath = null;
        pendingTranscriptFile = null;
        planDirty = false;
        planRevision = 0;
        transcriptFileInput.value = "";
        transcriptStorageConsent.checked = false;
        currentGradeSelect.value = "9";
        quickGradeSelect.value = "9";
        StudentPlanner.restorePlanOptions([], null);
        StudentPlanner.saveSchedulePlan(currentGrade, planCourses, currentPlanSettings());
        localStorage.removeItem("pascack-planner-device-draft-v1");
        renderPlan();
        updateSavedTranscriptState();
        setStatus(planStatus, "Your saved plan and transcript PDF were deleted.");
    } catch (error) {
        setStatus(planStatus, error.message || "Could not delete your plan.", true);
    } finally {
        deletePlanButton.disabled = false;
    }
}

function initialize() {
    setupCoursePicker();
    populateCourseOptions(quickSubjectSelect, quickCourseSelect);
    quickGradeSelect.value = String(currentGrade);
    quickStatusSelect.value = "current";
    try {
        const draft = StudentPlanner.schedulePlan();
        currentGrade = draft.currentGrade;
        planCourses = draft.courses.map((course) => createCourseRow(course));
        currentPlanId = draft.activePlanId;
        savedPlanOptions = draft.planOptions;
        pathwayFocus = draft.pathwayFocus;
        rigorGoal = draft.rigorGoal;
        currentGradeSelect.value = String(currentGrade);
        quickGradeSelect.value = String(currentGrade);
        quickStatusSelect.value = "current";
        setStatus(planStatus, "Draft saved on this device. Sign in only if you want to sync it across devices.");
    } catch (error) {
        setStatus(planStatus, `Could not load the device draft: ${error.message}`, true);
    }
    updateFreshmanStartChoice();
    freshmanNoPriorClasses.addEventListener("change", () => {
        updateFreshmanStartChoice();
        renderPlan();
    });
    currentGradeSelect.addEventListener("change", () => {
        currentGrade = Number(currentGradeSelect.value);
        quickGradeSelect.value = String(currentGrade);
        quickStatusSelect.value = "current";
        updateFreshmanStartChoice();
        renderPlan();
        setDirty();
    });
    renderPlan();

    authForm.addEventListener("submit", (event) => {
        event.preventDefault();
        handleAuth("signin");
    });
    signUpButton.addEventListener("click", () => handleAuth("signup"));
    googleSignInButton.addEventListener("click", handleGoogleSignIn);

    quickSubjectSelect.addEventListener("change", () => populateCourseOptions(quickSubjectSelect, quickCourseSelect));
    quickCourseSearch.addEventListener("input", () => populateCourseOptions(quickSubjectSelect, quickCourseSelect));
    planOptionPicker.addEventListener("change", renderPlanOptionControls);
    savePlanOptionButton.addEventListener("click", savePlanOption);
    updatePlanOptionButton.addEventListener("click", updateSelectedPlanOption);
    loadPlanOptionButton.addEventListener("click", switchPlanOption);
    deletePlanOptionButton.addEventListener("click", deleteSelectedPlanOption);
    planFocusSelect.addEventListener("change", () => {
        pathwayFocus = planFocusSelect.value;
        renderPlan();
        setDirty("Pathway focus updated.");
    });
    planRigorGoalSelect.addEventListener("change", () => {
        rigorGoal = planRigorGoalSelect.value;
        renderPlan();
        setDirty("Course challenge goal updated.");
    });
    quickCourseSelect.addEventListener("change", () => {
        quickClassForm.querySelector('button[type="submit"]').disabled = !quickCourseSelect.value;
    });
    quickGradeSelect.addEventListener("change", () => {
        const selectedGrade = Number(quickGradeSelect.value);
        quickStatusSelect.value = selectedGrade < currentGrade
            ? "completed"
            : selectedGrade === currentGrade ? "current" : "planned";
    });
    quickClassForm.addEventListener("submit", addQuickClass);
    document.querySelector("#scan-transcript-button").addEventListener("click", scanTranscript);
    transcriptFileInput.addEventListener("change", () => {
        pendingTranscriptFile = null;
        transcriptMatches = [];
        transcriptReview.hidden = true;
        transcriptStorageConsent.checked = false;
        setStatus(transcriptStatus, "");
    });
    document.querySelector("#import-matches-button").addEventListener("click", importTranscriptMatches);
    savePlanButton.addEventListener("click", () => savePlan({ uploadTranscript: true }));
    downloadSavedTranscriptButton.addEventListener("click", downloadSavedTranscript);
    document.querySelector("#download-csv-button").addEventListener("click", downloadCsv);
    deletePlanButton.addEventListener("click", deletePlan);
    const openAccountForHash = () => {
        if (window.location.hash === "#auth-panel") {
            accountAccess.open = true;
            authPanel.focus();
        }
    };
    openAccountForHash();
    window.addEventListener("hashchange", openAccountForHash);

    if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !window.supabase?.createClient) {
        setStatus(
            authStatus,
            "Sign-in is not configured yet. Add your Supabase project URL and public anon key, apply the SQL migration, and enable Google in Supabase Auth.",
            true
        );
        renderPlan();
        return;
    }

    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    signOutButton.addEventListener("click", async () => {
        window.clearTimeout(autosaveTimer);
        autosaveTimer = null;
        if (planDirty) await savePlan();
        await saveQueue;
        if (planDirty) return;
        if (pendingTranscriptFile && !window.confirm("The selected transcript PDF has not been saved. Sign out and discard the PDF? Your course draft will stay on this device.")) return;
        const { error } = await supabaseClient.auth.signOut();
        if (error) {
            setStatus(planStatus, `Could not sign out: ${error.message}`, true);
            return;
        }
        showSignedOutState();
    });

    supabaseClient.auth.getSession().then(({ data, error }) => {
        if (error) {
            setStatus(authStatus, `Could not restore your sign-in: ${error.message}`, true);
            return;
        }
        if (data.session) showSignedInState(data.session.user);
    }).catch((error) => {
        setStatus(authStatus, `Could not restore your sign-in: ${error.message || "request failed"}`, true);
    });

    supabaseClient.auth.onAuthStateChange((_event, session) => {
        if (session?.user && !signedInUser) showSignedInState(session.user);
    });
}

initialize();
