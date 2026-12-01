const SUPABASE_URL = window.PASCACK_SUPABASE_CONFIG?.url;
const SUPABASE_ANON_KEY = window.PASCACK_SUPABASE_CONFIG?.anonKey;
const TRANSCRIPT_BUCKET = "student-transcripts";
const MAX_TRANSCRIPT_BYTES = 10 * 1024 * 1024;
const MAX_TRANSCRIPT_PAGES = 30;
const AUTOSAVE_DELAY_MS = 700;

const authPanel = document.querySelector("#auth-panel");
const authForm = document.querySelector("#auth-form");
const authStatus = document.querySelector("#auth-status");
const plannerApp = document.querySelector("#planner-app");
const planStatus = document.querySelector("#plan-status");
const currentGradeSelect = document.querySelector("#current-grade");
const yearPlanGrid = document.querySelector("#year-plan-grid");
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

const catalogCourses = (window.PASCACK_PROGRAMS || []).flatMap((program) =>
    program.courses.map((course, index) => ({
        id: `${program.id}:${index}`,
        title: course.title,
        subjectId: program.id,
        subject: program.name,
        grades: course.grades
    }))
);
const coursesById = new Map(catalogCourses.map((course) => [course.id, course]));
const TRANSCRIPT_COURSE_ALIASES = new Map([
    ["Advanced Placement Literature and Composition", ["AP English Literature and Composition"]],
    ["Advanced Placement Language and Composition", ["AP Eng Lang/Com"]],
    ["Advanced Placement U.S. History I & II", ["AP US History II"]],
    ["Advanced Topics in Computer Science (Honors)", ["Advanced Topics in Computer Science (H)"]]
]);

let supabaseClient;
let signedInUser;
let currentGrade = 9;
let planCourses = [];
let transcriptPath = null;
let pendingTranscriptFile = null;
let transcriptMatches = [];
let planDirty = false;
let planRevision = 0;
let autosaveTimer = null;
let saveQueue = Promise.resolve();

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
    return {
        id: course.id || newId(),
        grade: Number(course.grade),
        courseId: coursesById.has(course.courseId) ? course.courseId : "",
        customTitle: typeof course.customTitle === "string" ? course.customTitle.slice(0, 160) : "",
        source: course.source === "transcript" ? "transcript" : "planned",
        gradeWasInferred: course.gradeWasInferred === true
    };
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

function populateCourseOptions(select, courses, currentCourse = null) {
    select.replaceChildren();

    const prompt = document.createElement("option");
    prompt.value = "";
    prompt.textContent = "Choose a course";
    select.append(prompt);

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
        select.append(group);
    }

    if (currentCourse && !courses.some((course) => course.id === currentCourse.id)) {
        const group = document.createElement("optgroup");
        group.label = "Current selection";
        const option = document.createElement("option");
        option.value = currentCourse.id;
        option.textContent = currentCourse.title;
        group.append(option);
        select.append(group);
    }

    const customOption = document.createElement("option");
    customOption.value = "__custom";
    customOption.textContent = "Other / custom course";
    select.append(customOption);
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

    const customInput = document.createElement("input");
    customInput.type = "text";
    customInput.maxLength = 160;
    customInput.placeholder = "Enter course title";
    customInput.value = row.customTitle;
    customInput.setAttribute("aria-label", `Custom course title for grade ${row.grade}`);
    customInput.hidden = !row.customTitle;
    customInput.disabled = locked;
    customInput.addEventListener("input", () => {
        row.customTitle = customInput.value;
        onCourseChange();
        setDirty();
    });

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

        for (const course of coursesForYear) {
            const row = document.createElement("tr");
            row.className = "year-plan-course-row";
            const courseCell = document.createElement("td");
            courseCell.className = "year-plan-course-cell";
            const subjectCell = document.createElement("td");
            const catalogCourse = coursesById.get(course.courseId);
            subjectCell.textContent = catalogCourse?.subject || (course.customTitle ? "Custom course" : "Choose a course");
            courseCell.append(addCourseSelect(course, false, () => {
                const selectedCourse = coursesById.get(course.courseId);
                subjectCell.textContent = selectedCourse?.subject || (course.customTitle ? "Custom course" : "Choose a course");
            }));

            const gradeCell = document.createElement("td");
            const gradeSelect = document.createElement("select");
            gradeSelect.className = "plan-grade-select";
            gradeSelect.setAttribute("aria-label", `Grade for ${catalogCourse?.title || course.customTitle || "course"}`);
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

            const deleteButton = document.createElement("button");
            deleteButton.className = "sheet-delete";
            deleteButton.type = "button";
            deleteButton.textContent = "Delete";
            deleteButton.setAttribute("aria-label", `Delete ${catalogCourse?.title || course.customTitle || "course"} from grade ${grade}`);
            deleteButton.addEventListener("click", () => {
                planCourses = planCourses.filter((item) => item.id !== course.id);
                renderPlan();
                setDirty();
            });
            const actionCell = document.createElement("td");
            actionCell.append(deleteButton);
            row.append(courseCell, gradeCell, subjectCell, actionCell);
            yearPlanGrid.append(row);
        }

        const addButton = document.createElement("button");
        addButton.className = "sheet-add";
        addButton.type = "button";
        addButton.textContent = "+ Add a course";
        addButton.addEventListener("click", () => {
            planCourses.push(createCourseRow({ grade, source: "planned" }));
            renderPlan();
            setDirty();
        });
        const addRow = document.createElement("tr");
        const addCell = document.createElement("td");
        addCell.colSpan = 4;
        addCell.append(addButton);
        addRow.append(addCell);
        yearPlanGrid.append(addRow);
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
        return;
    }
    if (signedInUser?.id !== user.id) return;
    const { data, error } = response;

    if (error) {
        setStatus(planStatus, `Could not load your plan: ${error.message}`, true);
        return;
    }

    if (data) {
        currentGrade = Number(data.current_grade);
        if (!Number.isInteger(currentGrade) || currentGrade < 9 || currentGrade > 12 || !Array.isArray(data.courses)) {
            currentGrade = 9;
            setStatus(planStatus, "The saved plan has invalid data. Contact the site administrator before editing it.", true);
            return;
        }
        planCourses = data.courses.map((course) => createCourseRow(course)).filter((course) =>
            Number.isInteger(course.grade) && course.grade >= 9 && course.grade <= 12
        );
        transcriptPath = data.transcript_path;
        planDirty = false;
        setStatus(planStatus, "Your saved plan is up to date.");
    } else {
        setStatus(planStatus, "Start a plan by choosing your current grade or importing a transcript.");
    }

    currentGradeSelect.value = String(currentGrade);
    renderPlan();
    updateSavedTranscriptState();
}

async function showSignedInState(user) {
    signedInUser = user;
    authPanel.hidden = true;
    plannerApp.hidden = false;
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
        setStatus(planStatus, "Sign in before saving a plan.", true);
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
            user_id: user.id,
            current_grade: gradeAtSave,
            courses: coursesAtSave,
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
        for (const course of planCourses.filter((item) => item.grade === grade)) {
            const catalogCourse = coursesById.get(course.courseId);
            rows.push([
                `Grade ${grade}`,
                catalogCourse?.title || course.customTitle || "",
                catalogCourse?.subject || ""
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
        transcriptPath = null;
        pendingTranscriptFile = null;
        planDirty = false;
        planRevision = 0;
        transcriptFileInput.value = "";
        transcriptStorageConsent.checked = false;
        currentGradeSelect.value = "9";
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
    authForm.addEventListener("submit", (event) => {
        event.preventDefault();
        handleAuth("signin");
    });
    signUpButton.addEventListener("click", () => handleAuth("signup"));
    googleSignInButton.addEventListener("click", handleGoogleSignIn);

    if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !window.supabase?.createClient) {
        setStatus(
            authStatus,
            "Sign-in is not configured yet. Add your Supabase project URL and public publishable/anon key, apply the SQL migration, and enable Google in Supabase Auth.",
            true
        );
        return;
    }

    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    document.querySelector("#sign-out-button").addEventListener("click", async () => {
        window.clearTimeout(autosaveTimer);
        autosaveTimer = null;
        if (planDirty) await savePlan();
        await saveQueue;
        if (planDirty) return;
        if (pendingTranscriptFile && !window.confirm("Sign out and discard the selected, not-yet-uploaded transcript PDF?")) return;
        const { error } = await supabaseClient.auth.signOut();
        if (error) {
            setStatus(planStatus, `Could not sign out: ${error.message}`, true);
            return;
        }
        showSignedOutState();
    });
    currentGradeSelect.addEventListener("change", () => {
        currentGrade = Number(currentGradeSelect.value);
        renderPlan();
        setDirty();
    });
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

    supabaseClient.auth.getSession().then(({ data, error }) => {
        if (error) {
            setStatus(authStatus, `Could not restore your sign-in: ${error.message}`, true);
            return;
        }
        if (data.session) showSignedInState(data.session.user);
    });
}

initialize();
