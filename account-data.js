(() => {
    const STUDENT_DATA_KEY = "pascack-planner-student-v1";
    const INTERESTS_KEY = "pascack-planner-interests-v1";
    const TRANSCRIPT_CONSENT_KEY = "pascack-planner-profile-transcript-cloud-consent";
    const DEVICE_DRAFT_KEY = "pascack-planner-device-draft-v1";
    const TRANSCRIPT_DATABASE = "pascack-planner-private-files";
    const TRANSCRIPT_BUCKET = "student-transcripts";
    const MIME_TYPES_BY_EXTENSION = {
        pdf: "application/pdf",
        png: "image/png",
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        webp: "image/webp",
        doc: "application/msword",
        docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    };

    function isRecord(value) {
        return value !== null && typeof value === "object" && !Array.isArray(value);
    }

    function isStudentData(value) {
        return isRecord(value)
            && isRecord(value.profile)
            && isRecord(value.classes)
            && isRecord(value.maps)
            && isRecord(value.schedule);
    }

    function defaultStudentData(currentGrade = 9) {
        return {
            profile: {
                graduationYear: "",
                currentGrade: String(currentGrade),
                math8Course: "",
                math8Grade: ""
            },
            classes: {},
            maps: {},
            schedule: {}
        };
    }

    function accountSyncSchemaMessage(error) {
        const message = typeof error === "string" ? error : error?.message || "";
        const syncColumnMissing = /student_data|interest_preferences|student_record_transcript_(?:path|name)/i.test(message)
            && (/does not exist|could not find|schema cache|not found/i.test(message)
                || error?.code === "42703"
                || error?.code === "PGRST204");
        return syncColumnMissing
            ? "Sign-out is paused because account sync is not set up in Supabase. Apply supabase/migrations/20261202000000_account_data.sql, then try again. Your information has not been cleared."
            : null;
    }

    function openTranscriptDatabase() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(TRANSCRIPT_DATABASE, 1);
            request.onupgradeneeded = () => request.result.createObjectStore("transcripts");
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error("Could not open private transcript storage."));
        });
    }

    async function readLocalTranscript() {
        const database = await openTranscriptDatabase();
        return new Promise((resolve, reject) => {
            const transaction = database.transaction("transcripts");
            const request = transaction.objectStore("transcripts").get("transcript");
            let record = null;
            request.onsuccess = () => { record = request.result || null; };
            transaction.oncomplete = () => {
                database.close();
                resolve(record);
            };
            transaction.onerror = () => {
                database.close();
                reject(transaction.error || new Error("Could not read the saved transcript."));
            };
        });
    }

    async function writeLocalTranscript(record) {
        const database = await openTranscriptDatabase();
        return new Promise((resolve, reject) => {
            const transaction = database.transaction("transcripts", "readwrite");
            transaction.objectStore("transcripts").put(record, "transcript");
            transaction.oncomplete = () => {
                database.close();
                resolve();
            };
            transaction.onerror = () => {
                database.close();
                reject(transaction.error || new Error("Could not restore the saved transcript."));
            };
            transaction.onabort = () => {
                database.close();
                reject(transaction.error || new Error("Transcript restoration was interrupted."));
            };
        });
    }

    async function removeLocalTranscript() {
        const database = await openTranscriptDatabase();
        return new Promise((resolve, reject) => {
            const transaction = database.transaction("transcripts", "readwrite");
            transaction.objectStore("transcripts").delete("transcript");
            transaction.oncomplete = () => {
                database.close();
                resolve();
            };
            transaction.onerror = () => {
                database.close();
                reject(transaction.error || new Error("Could not remove the local transcript."));
            };
        });
    }

    async function markLocalTranscriptSynced(accountPath) {
        const record = await readLocalTranscript();
        if (!record) return;
        await writeLocalTranscript({ ...record, accountPath });
    }

    function readLocalSnapshot() {
        const savedStudentData = localStorage.getItem(STUDENT_DATA_KEY);
        const studentData = savedStudentData ? JSON.parse(savedStudentData) : defaultStudentData();
        if (!isStudentData(studentData)) {
            throw new Error("Saved student data has an unexpected format; it was not synced.");
        }

        const savedInterests = localStorage.getItem(INTERESTS_KEY);
        const interests = savedInterests ? JSON.parse(savedInterests) : [];
        if (!Array.isArray(interests) || interests.some((interest) => typeof interest !== "string")) {
            throw new Error("Saved interest choices have an unexpected format; they were not synced.");
        }
        return { studentData, interests };
    }

    function restoreLocalSnapshot(studentData, interests, currentGrade = 9) {
        const nextStudentData = isStudentData(studentData)
            ? studentData
            : defaultStudentData(currentGrade);
        const nextInterests = Array.isArray(interests)
            && interests.every((interest) => typeof interest === "string")
            ? interests
            : [];
        const nextStudentDataText = JSON.stringify(nextStudentData);
        const nextInterestsText = JSON.stringify(nextInterests);
        const changed = localStorage.getItem(STUDENT_DATA_KEY) !== nextStudentDataText
            || localStorage.getItem(INTERESTS_KEY) !== nextInterestsText;

        localStorage.setItem(STUDENT_DATA_KEY, nextStudentDataText);
        localStorage.setItem(INTERESTS_KEY, nextInterestsText);
        localStorage.removeItem(DEVICE_DRAFT_KEY);
        return changed;
    }

    async function prepareAccountSnapshot(client, userId, transcriptPath, transcriptName) {
        const { studentData, interests } = readLocalSnapshot();
        const localTranscript = await readLocalTranscript();
        let nextTranscriptPath = transcriptPath || null;
        let nextTranscriptName = transcriptName || null;
        let uploadedTranscriptPath = null;
        let hasUnconsentedTranscript = false;

        if (localTranscript?.blob) {
            if (localTranscript.accountPath && localTranscript.accountPath === transcriptPath) {
                nextTranscriptName = localTranscript.name || nextTranscriptName;
            } else if (localStorage.getItem(TRANSCRIPT_CONSENT_KEY) === "true") {
                const fileId = window.crypto?.randomUUID?.();
                if (!fileId) throw new Error("Secure random IDs are unavailable; the transcript was not uploaded.");
                const extension = localTranscript.name?.split(".").pop()?.toLocaleLowerCase();
                const recordedType = localTranscript.type || localTranscript.blob.type;
                const contentType = Object.values(MIME_TYPES_BY_EXTENSION).includes(recordedType)
                    ? recordedType
                    : MIME_TYPES_BY_EXTENSION[extension];
                if (!contentType || !Object.values(MIME_TYPES_BY_EXTENSION).includes(contentType)) {
                    throw new Error("This transcript file type cannot be synced to your account.");
                }
                if (localTranscript.blob.size > 15 * 1024 * 1024) {
                    throw new Error("The Student Record transcript is larger than 15 MB and cannot be synced.");
                }
                uploadedTranscriptPath = `${userId}/student-record/${fileId}`;
                const { error } = await client.storage
                    .from(TRANSCRIPT_BUCKET)
                    .upload(uploadedTranscriptPath, localTranscript.blob, {
                        contentType,
                        cacheControl: "0",
                        upsert: false
                    });
                if (error) throw new Error(`Could not upload the Student Record transcript: ${error.message}`);
                nextTranscriptPath = uploadedTranscriptPath;
                nextTranscriptName = localTranscript.name || "student-transcript";
            } else {
                hasUnconsentedTranscript = true;
            }
        }

        return {
            student_data: studentData,
            interest_preferences: interests,
            student_record_transcript_path: nextTranscriptPath,
            student_record_transcript_name: nextTranscriptName,
            uploadedTranscriptPath,
            previousTranscriptPath: transcriptPath || null,
            hasUnconsentedTranscript
        };
    }

    async function hasUnconsentedTranscript(transcriptPath) {
        const localTranscript = await readLocalTranscript();
        return Boolean(localTranscript?.blob)
            && !(localTranscript.accountPath && localTranscript.accountPath === transcriptPath)
            && localStorage.getItem(TRANSCRIPT_CONSENT_KEY) !== "true";
    }

    async function restoreAccountSnapshot(client, row, currentGrade = 9) {
        const changed = restoreLocalSnapshot(row?.student_data, row?.interest_preferences, currentGrade);
        const transcriptPath = row?.student_record_transcript_path || null;
        const transcriptName = row?.student_record_transcript_name || "student-transcript";
        const localTranscript = await readLocalTranscript();
        const transcriptChanged = Boolean(localTranscript) !== Boolean(transcriptPath)
            || (localTranscript?.accountPath || null) !== transcriptPath;

        if (transcriptPath) {
            if (localTranscript?.accountPath !== transcriptPath) {
                const { data, error } = await client.storage.from(TRANSCRIPT_BUCKET).download(transcriptPath);
                if (error) throw new Error(`Could not download the Student Record transcript: ${error.message}`);
                await writeLocalTranscript({
                    blob: data,
                    name: transcriptName,
                    size: data.size,
                    type: data.type || "application/octet-stream",
                    savedAt: new Date().toISOString(),
                    accountPath: transcriptPath
                });
            }
        } else if (localTranscript) {
            await removeLocalTranscript();
        }
        return changed || transcriptChanged;
    }

    async function clearLocalAccountData() {
        localStorage.removeItem(STUDENT_DATA_KEY);
        localStorage.removeItem(INTERESTS_KEY);
        localStorage.removeItem(TRANSCRIPT_CONSENT_KEY);
        localStorage.removeItem(DEVICE_DRAFT_KEY);
        await removeLocalTranscript();
    }

    window.PascackAccountData = {
        clearLocalAccountData,
        defaultStudentData,
        hasUnconsentedTranscript,
        isStudentData,
        markLocalTranscriptSynced,
        prepareAccountSnapshot,
        readLocalSnapshot,
        readLocalTranscript,
        restoreAccountSnapshot,
        TRANSCRIPT_CONSENT_KEY,
        accountSyncSchemaMessage
    };
})();
