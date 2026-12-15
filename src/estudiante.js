import { supabase } from "./config.js";

import {
    requireRole,
    setupLogout
} from "./guard.js";

// ==================================================
// 1. CONFIGURACIÓN
// ==================================================

const COURSE_TITLE =
    "Ética, Legislación y Ciudadanía Digital";
const MIN_PASS_SCORE = 70;

let currentUser = null;
let studentFullName = "Estudiante";
let currentCourse = null;
let modules = [];
let selectedModule = null;
let currentAttempt = null;
let currentQuestions = [];
let assessmentFinished = false;
let finalExamPassed = false;
let bestFinalScore = null;
let existingCertificate = null;

// ==================================================
// 2. ELEMENTOS HTML
// ==================================================

const $ = (id) => document.getElementById(id);

const coursesContainer = $("coursesContainer");
const modulesContainer = $("modulesContainer");
const moduleViewer = $("moduleViewer");

const assessmentContainer = $("assessmentContainer");
const questionsContainer = $("questionsContainer");
const assessmentResult = $("assessmentResult");

const historyContainer = $("historyContainer");

// ==================================================
// 3. INICIALIZACIÓN Y PROTECCIÓN
// ==================================================

async function initialize() {
    try {
        await requireRole("estudiante");
        setupLogout();

        const { data, error } =
            await supabase.auth.getUser();

        if (error || !data.user) {
            throw new Error(
                "No se pudo verificar la sesión del estudiante."
            );
        }

        currentUser = data.user;

        await loadStudentProfile();
        await loadCourses();
        await loadHistory();
        await loadExistingCertificate();
        await loadAnnouncements();
        await loadTasks();

        showSection("inicio");

    } catch (error) {
        console.error("Error inicializando:", error);

        showMessage(
            error.message || "No se pudo cargar el panel.",
            true
        );
    }
}

// ==================================================
// 4. PERFIL DEL ESTUDIANTE
// ==================================================

async function loadStudentProfile() {

    const { data, error } = await supabase
        .from("profiles")
        .select("full_name, role")
        .eq("id", currentUser.id)
        .single();

    if (error) {
        throw error;
    }

    if (data.role !== "estudiante") {
        throw new Error("Acceso no autorizado.");
    }

    studentFullName = data.full_name || "Estudiante";
    $("studentName").textContent = studentFullName;
}

// ==================================================
// 5. NAVEGACIÓN ENTRE SECCIONES
// ==================================================

function showSection(sectionId) {

    document.querySelectorAll(".section")
        .forEach(section => {
            section.classList.remove("active");
        });

    document.querySelectorAll(".nav-btn")
        .forEach(button => {
            button.classList.remove("active");
        });

    const section = $(sectionId);

    if (!section) return;

    section.classList.add("active");

    const navButton = document.querySelector(
        `.nav-btn[data-section="${sectionId}"]`
    );

    if (navButton) {
        navButton.classList.add("active");
    }

    if (sectionId === "progreso") {
        loadHistory();
        loadExistingCertificate();
    }

    if (sectionId === "modulos") {
        renderModules();
    }

    if (sectionId === "announcements-section") {
        loadAnnouncements();
    }

    if (sectionId === "tasks-section") {
        loadTasks();
    }
}

document.querySelectorAll(".nav-btn")
    .forEach(button => {

        button.addEventListener("click", () => {
            showSection(button.dataset.section);
        });

    });

document.querySelectorAll("[data-go]")
    .forEach(button => {

        button.addEventListener("click", () => {
            showSection(button.dataset.go);
        });

    });

// ==================================================
// 6. CATÁLOGO DE ASIGNATURAS
// ==================================================

async function loadCourses() {

    coursesContainer.innerHTML =
        "<p class='loading'>Cargando asignaturas...</p>";

    const { data, error } = await supabase
        .from("courses")
        .select("id, title, description, is_published")
        .eq("is_published", true)
        .order("title");

    if (error) throw error;

    const courses = data || [];

    $("totalCourses").textContent = courses.length;

    const mainCourse = courses.find(
        course => course.title.trim().toLowerCase() ===
        COURSE_TITLE.toLowerCase()
    );

    currentCourse = mainCourse || null;

    if (!courses.length) {
        coursesContainer.innerHTML =
            "<p class='empty'>No hay asignaturas disponibles.</p>";

        return;
    }

    coursesContainer.innerHTML = "";

    courses.forEach(course => {

        const card = document.createElement("article");

        card.className = "course-card";

        const title = document.createElement("h3");
        title.textContent = course.title;

        const description = document.createElement("p");
        description.textContent =
            course.description || "Asignatura disponible en SeguriCampus.";

        const tag = document.createElement("span");
        tag.className = "area-tag";

        tag.textContent =
            course.title === COURSE_TITLE
                ? "Asignatura principal"
                : "Asignatura";

        const button = document.createElement("button");

        button.className = "primary-btn";

        if (course.id === currentCourse?.id) {

            button.textContent = "Explorar módulos";

            button.addEventListener("click", async () => {

                await loadModules();

                showSection("modulos");

            });

        } else {

            button.textContent = "Contenido próximamente";
            button.className = "disabled-btn";
            button.disabled = true;

        }

        card.append(title, description, tag, button);

        coursesContainer.appendChild(card);

    });

    if (currentCourse) {
        await loadModules();
    } else {
        modules = [];
        $("totalModules").textContent = "0 / 6";
    }
}

// ==================================================
// 7. CARGAR LOS MÓDULOS Y SU PROGRESO (RPC)
// ==================================================

async function loadModules() {

    if (!currentCourse) {

        modulesContainer.innerHTML =
            "<p class='empty'>No se encontró la asignatura principal.</p>";

        return;
    }

    modulesContainer.innerHTML =
        "<p class='loading'>Cargando módulos y progreso...</p>";

    const [modulesRes, progressRes] = await Promise.all([
        supabase
            .from("modules")
            .select("id, course_id, title, content, position")
            .eq("course_id", currentCourse.id)
            .order("position"),
        supabase.rpc("get_module_progress")
    ]);

    if (modulesRes.error) throw modulesRes.error;
    if (progressRes.error) throw progressRes.error;

    const rawModules = modulesRes.data || [];
    const progressList = progressRes.data?.modules || [];
    const progressMap = new Map(
        progressList.map(item => [Number(item.id), item])
    );

    modules = rawModules.map((mod, idx) => {
        const prog = progressMap.get(Number(mod.id));
        return {
            ...mod,
            best_score: prog?.best_score ?? null,
            passed: Boolean(prog?.passed),
            unlocked: prog ? Boolean(prog.unlocked) : idx === 0
        };
    });

    updateProgressionUI();
    renderModules();
}

function updateProgressionUI() {
    const totalCount = modules.length || 6;
    const passedCount = modules.filter(m => m.passed).length;

    $("totalModules").textContent = `${passedCount} / ${totalCount}`;
    $("certModulesStatus").textContent = `${passedCount} / ${totalCount} aprobados`;

    const finalBtn = $("startFinalExam");
    const finalStatus = $("finalExamStatus");

    if (totalCount === 6 && passedCount === 6) {
        finalStatus.textContent =
            "✅ ¡Has aprobado los 6 módulos con al menos 70/100! Ya puedes rendir el examen final.";
        finalBtn.disabled = false;
        finalBtn.className = "secondary-btn";
        finalBtn.textContent = "Comenzar examen final (20 preguntas)";
    } else {
        const remaining = Math.max(0, totalCount - passedCount);
        finalStatus.textContent =
            `Progreso actual: ${passedCount} de ${totalCount} módulos aprobados. Te faltan ${remaining} módulo(s) con nota mínima de 70/100.`;
        finalBtn.disabled = true;
        finalBtn.className = "disabled-btn";
        finalBtn.textContent = "🔒 Examen final bloqueado";
    }

    updateCertificateUI();
}

// ==================================================
// 8. MOSTRAR LOS MÓDULOS CON BLOQUEO PROGRESIVO
// ==================================================

function renderModules() {

    moduleViewer.classList.add("hidden");
    modulesContainer.classList.remove("hidden");

    if (!modules.length) {

        modulesContainer.innerHTML =
            "<p class='empty'>No hay módulos disponibles.</p>";

        return;
    }

    modulesContainer.innerHTML = "";

    modules.forEach((module, index) => {

        const card = document.createElement("article");
        card.className = "module-card";

        if (module.passed) {
            card.classList.add("passed");
        } else if (!module.unlocked) {
            card.classList.add("locked");
        }

        const badge = document.createElement("span");
        badge.className = "status-badge";

        if (module.passed) {
            badge.classList.add("passed");
            badge.textContent = "✅ Aprobado";
        } else if (module.unlocked) {
            badge.textContent = "🔓 Disponible";
        } else {
            badge.classList.add("locked");
            badge.textContent = "🔒 Bloqueado";
        }

        const title = document.createElement("h3");
        title.textContent = `${index + 1}. ${module.title}`;

        const description = document.createElement("p");

        if (module.passed) {
            description.textContent =
                "Módulo aprobado. Puedes volver a leerlo o mejorar tu calificación.";
        } else if (module.unlocked) {
            description.textContent =
                "Estudia el contenido y aprueba su evaluación con mínimo 70/100.";
        } else {
            description.textContent =
                "Aprueba el módulo anterior con al menos 70/100 para desbloquear este contenido.";
        }

        const scoreInfo = document.createElement("div");
        scoreInfo.className = "score-note";

        if (module.best_score !== null && module.best_score !== undefined) {
            scoreInfo.textContent =
                `Mejor calificación: ${Number(module.best_score).toFixed(2)} / 100`;
        } else if (module.unlocked) {
            scoreInfo.textContent = "Sin intentos registrados";
        }

        const studyButton = document.createElement("button");

        if (module.unlocked) {
            studyButton.className = "primary-btn";
            studyButton.textContent = module.passed
                ? "Repasar módulo"
                : "Estudiar módulo";

            studyButton.addEventListener("click", () => {
                openModule(module);
            });
        } else {
            studyButton.className = "disabled-btn";
            studyButton.disabled = true;
            studyButton.textContent = "🔒 Bloqueado";
        }

        card.append(badge, title, description);
        if (scoreInfo.textContent) {
            card.appendChild(scoreInfo);
        }
        card.appendChild(studyButton);

        modulesContainer.appendChild(card);

    });
}

// ==================================================
// 9. VISUALIZAR CONTENIDO DE UN MÓDULO
// ==================================================

function openModule(module) {

    if (!module.unlocked) {
        showMessage(
            "Debes aprobar el módulo anterior con al menos 70/100 para acceder.",
            true
        );
        return;
    }

    selectedModule = module;

    modulesContainer.classList.add("hidden");

    moduleViewer.classList.remove("hidden");

    $("moduleTitle").textContent = module.title;

    const bestBadge = $("moduleBestScore");
    if (module.best_score !== null && module.best_score !== undefined) {
        bestBadge.classList.remove("hidden");
        bestBadge.className = module.passed
            ? "status-badge passed"
            : "status-badge";
        bestBadge.textContent =
            `Mejor nota: ${Number(module.best_score).toFixed(2)} / 100`;
    } else {
        bestBadge.classList.add("hidden");
    }

    $("moduleContent").textContent =
        module.content || "Este módulo todavía no tiene contenido.";

}

$("backModules").addEventListener("click", () => {

    selectedModule = null;

    moduleViewer.classList.add("hidden");

    modulesContainer.classList.remove("hidden");

});

$("evaluateModule").addEventListener("click", async () => {

    if (!selectedModule) return;

    await startAssessment(selectedModule.id);

});

// ==================================================
// 10. INICIAR EVALUACIONES CON RPC
// ==================================================

async function startAssessment(moduleId = null) {

    try {

        assessmentContainer.classList.remove("hidden");

        assessmentResult.innerHTML = "";

        questionsContainer.innerHTML =
            "<p class='loading'>Preparando evaluación...</p>";

        $("assessmentTitle").textContent =
            moduleId === null
                ? "Examen final"
                : "Evaluación del módulo";

        $("assessmentDescription").textContent =
            moduleId === null
                ? "20 preguntas aleatorias."
                : "5 preguntas aleatorias.";

        showSection("evaluaciones");

        currentAttempt = null;
        currentQuestions = [];
        assessmentFinished = false;

        const { data, error } = await supabase.rpc(
            "start_assessment",
            {
                p_module_id: moduleId
            }
        );

        if (error) throw error;

        if (!data || !data.attempt_id || !Array.isArray(data.questions)) {
            throw new Error(
                "La función de evaluación devolvió datos incompletos."
            );
        }

        currentAttempt = data.attempt_id;
        currentQuestions = data.questions;

        const expectedCount =
            moduleId === null ? 20 : 5;

        if (currentQuestions.length !== expectedCount) {
            throw new Error(
                `Se esperaban ${expectedCount} preguntas y se recibieron ${currentQuestions.length}.`
            );
        }

        if (data.total_questions !== expectedCount) {
            throw new Error(
                "La cantidad de preguntas informada por el servidor no coincide."
            );
        }

        $("assessmentTitle").textContent =
            moduleId === null
                ? "Examen final del curso"
                : "Evaluación: " + (selectedModule?.title || "Módulo");

        $("assessmentDescription").textContent =
            `Responde las ${expectedCount} preguntas y envía tu evaluación cuando termines (mínimo 70/100 para aprobar).`;

        renderQuestions(currentQuestions);

    } catch (error) {

        console.error("Error iniciando evaluación:", error);

        questionsContainer.innerHTML = "";
        $("assessmentForm").classList.add("hidden");

        assessmentResult.innerHTML =
            `<div class="error">${escapeHTML(error.message)}</div>`;

    }

}

// ==================================================
// 11. MOSTRAR PREGUNTAS Y OPCIONES
// ==================================================

function renderQuestions(questions) {

    questionsContainer.innerHTML = "";

    const options = [
        ["A", "option_a"],
        ["B", "option_b"],
        ["C", "option_c"],
        ["D", "option_d"]
    ];

    questions.forEach((question, index) => {

        const card = document.createElement("article");

        card.className = "question-card";

        const title = document.createElement("h3");

        title.textContent =
            `${index + 1}. ${question.question_text}`;

        card.appendChild(title);

        options.forEach(([letter, field]) => {

            const label = document.createElement("label");

            label.className = "option";

            const radio = document.createElement("input");

            radio.type = "radio";
            radio.name = `question_${question.id}`;
            radio.value = letter;
            radio.required = true;

            const text = document.createElement("span");

            text.textContent =
                `${letter}) ${question[field] ?? ""}`;

            label.append(radio, text);

            card.appendChild(label);

        });

        questionsContainer.appendChild(card);

    });

    $("submitAssessment").disabled = false;
    $("submitAssessment").textContent = "Enviar respuestas";

    $("assessmentForm").classList.remove("hidden");

}

// ==================================================
// 12. ENVIAR RESPUESTAS Y CALIFICAR CON RPC
// ==================================================

$("assessmentForm").addEventListener(
    "submit",
    async (event) => {

        event.preventDefault();

        if (!currentAttempt || assessmentFinished) {
            return;
        }

        const answers = [];

        for (const question of currentQuestions) {

            const selected = document.querySelector(
                `input[name="question_${question.id}"]:checked`
            );

            if (!selected) {

                showMessage(
                    "Debes responder todas las preguntas.",
                    true
                );

                return;
            }

            answers.push({

                question_id: question.id,

                selected_option: selected.value

            });

        }

        const submitButton = $("submitAssessment");

        try {

            submitButton.disabled = true;
            submitButton.textContent = "Calificando...";

            const { data, error } = await supabase.rpc(
                "submit_assessment",
                {
                    p_attempt_id: currentAttempt,

                    p_answers: answers
                }
            );

            if (error) throw error;

            assessmentFinished = true;

            const { data: savedAttempt, error: historyError } =
                await supabase
                    .from("attempts")
                    .select("id, score, completed_at")
                    .eq("id", currentAttempt)
                    .eq("student_id", currentUser.id)
                    .single();

            if (historyError) throw historyError;

            if (savedAttempt.score === null ||
                savedAttempt.score === undefined) {

                throw new Error(
                    "El servidor no devolvió una calificación válida."
                );

            }

            $("assessmentForm").classList.add("hidden");

            const score = Number(savedAttempt.score);

            if (!Number.isFinite(score)) {
                throw new Error("La calificación recibida no es válida.");
            }

            const passed = score >= MIN_PASS_SCORE;

            assessmentResult.innerHTML = `
                <div class="result ${passed ? "" : "warning"}">
                    <h2>${passed ? "¡Evaluación aprobada!" : "Evaluación no aprobada"}</h2>

                    <h1 style="margin:15px 0;">
                        ${score.toFixed(2)} / 100
                    </h1>

                    <p>
                        ${passed
                            ? "Alcanzaste la nota mínima de 70/100. Tu avance se ha actualizado."
                            : "Necesitas al menos 70/100 para aprobar. Puedes repasar el contenido e intentarlo nuevamente."}
                    </p>

                    <p style="margin-top:10px;">
                        Fecha:
                        ${escapeHTML(formatDate(savedAttempt.completed_at))}
                    </p>
                </div>
            `;

            await loadModules();
            await loadHistory();

            console.log(
                "Respuesta RPC de calificación:",
                data
            );

        } catch (error) {

            console.error("Error enviando evaluación:", error);

            if (!assessmentFinished) {
                submitButton.disabled = false;
                submitButton.textContent = "Reintentar envío";
            }

            assessmentResult.innerHTML =
                `<div class="error">${escapeHTML(error.message)}</div>`;

        }

    }
);

// ==================================================
// 13. EXAMEN FINAL DE 20 PREGUNTAS
// ==================================================

$("startFinalExam").addEventListener("click", async () => {

    const passedCount = modules.filter(m => m.passed).length;

    if (!currentCourse || modules.length !== 6 || passedCount !== 6) {

        showMessage(
            "Debes aprobar los seis módulos con al menos 70/100 antes de iniciar el examen final.",
            true
        );

        return;
    }

    const confirmed = window.confirm(
        "¿Deseas comenzar el examen final de 20 preguntas?"
    );

    if (!confirmed) return;

    await startAssessment(null);

});

// ==================================================
// 14. HISTORIAL DE INTENTOS
// ==================================================

async function loadHistory() {

    if (!currentUser) return;

    historyContainer.innerHTML =
        "<p class='loading'>Cargando historial...</p>";

    const { data, error } = await supabase
        .from("attempts")
        .select(`
            id,
            module_id,
            score,
            completed_at,
            modules (
                title
            )
        `)
        .eq("student_id", currentUser.id)
        .not("completed_at", "is", null)
        .order("completed_at", {
            ascending: false
        });

    if (error) {

        console.error("Error historial:", error);

        historyContainer.innerHTML =
            "<p class='error'>No se pudo cargar el historial.</p>";

        return;
    }

    const attempts = data || [];

    $("totalAttempts").textContent = attempts.length;
    $("historyCount").textContent = attempts.length;

    const finalScores = attempts
        .filter(a => a.module_id === null && a.score !== null)
        .map(a => Number(a.score))
        .filter(s => Number.isFinite(s));

    bestFinalScore = finalScores.length
        ? Math.max(...finalScores)
        : null;
    finalExamPassed = bestFinalScore !== null && bestFinalScore >= MIN_PASS_SCORE;

    updateCertificateUI();

    if (!attempts.length) {

        $("averageScore").textContent = "0/100";
        $("bestScore").textContent = "0/100";

        historyContainer.innerHTML =
            "<p class='empty'>Todavía no has completado evaluaciones.</p>";

        return;
    }

    const validScores = attempts
        .filter(attempt =>
            attempt.score !== null &&
            attempt.score !== undefined
        )
        .map(attempt => Number(attempt.score))
        .filter(score => Number.isFinite(score));

    const average = validScores.length
        ? validScores.reduce((sum, score) => sum + score, 0)
            / validScores.length
        : 0;

    const best = validScores.length
        ? Math.max(...validScores)
        : 0;

    $("averageScore").textContent =
        average.toFixed(2) + "/100";

    $("bestScore").textContent =
        best.toFixed(2) + "/100";

    const table = document.createElement("table");

    table.innerHTML = `
        <thead>
            <tr>
                <th>Evaluación</th>
                <th>Calificación</th>
                <th>Estado</th>
                <th>Fecha</th>
            </tr>
        </thead>
        <tbody></tbody>
    `;

    const tbody = table.querySelector("tbody");

    attempts.forEach(attempt => {

        const row = document.createElement("tr");

        const name = attempt.module_id === null
            ? "Examen final"
            : attempt.modules?.title || "Evaluación de módulo";

        const nameCell = document.createElement("td");
        nameCell.textContent = name;

        const scoreNum = Number(attempt.score);
        const passed = Number.isFinite(scoreNum) && scoreNum >= MIN_PASS_SCORE;

        const scoreCell = document.createElement("td");
        scoreCell.className = passed ? "score" : "score low";
        scoreCell.textContent = `${scoreNum.toFixed(2)} / 100`;

        const statusCell = document.createElement("td");
        statusCell.textContent = passed ? "Aprobado" : "No aprobado";

        const dateCell = document.createElement("td");
        dateCell.textContent = formatDate(attempt.completed_at);

        row.append(nameCell, scoreCell, statusCell, dateCell);

        tbody.appendChild(row);

    });

    historyContainer.innerHTML = "";
    historyContainer.appendChild(table);

}

// ==================================================
// 15. CERTIFICADO OFICIAL Y VERIFICACIÓN POR CÓDIGO
// ==================================================

async function loadExistingCertificate() {
    if (!currentUser || !currentCourse) return;

    const { data, error } = await supabase
        .from("certificates")
        .select("id, certificate_code, issued_at")
        .eq("student_id", currentUser.id)
        .eq("course_id", currentCourse.id)
        .maybeSingle();

    if (!error && data) {
        existingCertificate = data;
        renderCertificateCard(data);
    }

    updateCertificateUI();
}

function updateCertificateUI() {
    const passedCount = modules.filter(m => m.passed).length;
    const allModulesPassed = modules.length === 6 && passedCount === 6;

    const finalStatusEl = $("certFinalStatus");
    if (finalExamPassed) {
        finalStatusEl.textContent = `Aprobado (${bestFinalScore.toFixed(2)} / 100)`;
    } else if (bestFinalScore !== null) {
        finalStatusEl.textContent = `No aprobado (${bestFinalScore.toFixed(2)} / 100)`;
    } else {
        finalStatusEl.textContent = "Pendiente";
    }

    const issueBtn = $("issueCertificateBtn");

    if (existingCertificate) {
        issueBtn.disabled = false;
        issueBtn.className = "primary-btn";
        issueBtn.textContent = "🎓 Certificado emitido (ver abajo)";
        return;
    }

    if (allModulesPassed && finalExamPassed) {
        issueBtn.disabled = false;
        issueBtn.className = "secondary-btn";
        issueBtn.textContent = "🎓 Emitir mi certificado oficial";
    } else {
        issueBtn.disabled = true;
        issueBtn.className = "disabled-btn";
        issueBtn.textContent = "🔒 Completa los requisitos para emitir certificado";
    }
}

function renderCertificateCard(certData) {
    $("certStudentName").textContent = studentFullName;
    $("certCourseTitle").textContent =
        currentCourse?.title || COURSE_TITLE;
    $("certCodeDisplay").textContent = certData.certificate_code;
    $("certIssuedDate").textContent = formatDate(certData.issued_at);

    $("certificatePreview").classList.remove("hidden");
}

$("issueCertificateBtn").addEventListener("click", async () => {
    try {
        const btn = $("issueCertificateBtn");
        btn.disabled = true;
        btn.textContent = "Validando aprobación en Supabase...";

        const { data, error } = await supabase.rpc(
            "issue_course_certificate"
        );

        if (error) throw error;

        if (!data || !data.certificate_code) {
            throw new Error("No se recibió un código de certificado válido.");
        }

        existingCertificate = data;
        renderCertificateCard(data);
        updateCertificateUI();

        showMessage(
            `¡Certificado emitido correctamente! Código: ${data.certificate_code}`,
            false
        );
    } catch (error) {
        console.error("Error emitiendo certificado:", error);
        updateCertificateUI();
        showMessage(error.message, true);
    }
});

$("printCertificateBtn").addEventListener("click", () => {
    window.print();
});

$("verifyCodeBtn").addEventListener("click", async () => {
    const rawCode = $("verifyCodeInput").value.trim();
    const resultBox = $("verifyCodeResult");

    if (!rawCode) {
        resultBox.innerHTML =
            `<div class="error">Ingresa un código de certificado para verificar.</div>`;
        return;
    }

    try {
        resultBox.innerHTML =
            `<p class="loading">Consultando autenticidad...</p>`;

        const { data, error } = await supabase.rpc(
            "validate_certificate",
            { p_certificate_code: rawCode }
        );

        if (error) throw error;

        if (data && data.valid) {
            resultBox.innerHTML = `
                <div class="result">
                    <strong>✅ Certificado auténtico y verificado</strong><br>
                    Código: <strong>${escapeHTML(data.certificate_code)}</strong><br>
                    Curso: ${escapeHTML(data.course_title)}<br>
                    Emitido el: ${escapeHTML(formatDate(data.issued_at))}
                </div>
            `;
        } else {
            resultBox.innerHTML = `
                <div class="error">
                    ❌ El código ingresado no corresponde a ningún certificado emitido en SeguriCampus.
                </div>
            `;
        }
    } catch (error) {
        console.error("Error verificando código:", error);
        resultBox.innerHTML =
            `<div class="error">${escapeHTML(error.message)}</div>`;
    }
});

// ==================================================
// 16. FUNCIONES AUXILIARES
// ==================================================

function formatDate(value) {

    if (!value) return "No disponible";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Fecha no disponible";
    }

    return date.toLocaleString("es-EC", {
        dateStyle: "short",
        timeStyle: "short"
    });

}

function escapeHTML(value) {

    return String(value ?? "").replace(
        /[&<>"']/g,
        character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[character]
    );

}

function showMessage(message, isError = false) {

    const element = $("globalMessage");

    element.className = isError
        ? "error"
        : "info";

    element.textContent = message;

    element.scrollIntoView({
        behavior: "smooth",
        block: "nearest"
    });

}

// ==================================================
// FASE 3: ANUNCIOS DEL CURSO
// ==================================================

async function loadAnnouncements() {

    const announcementsList =
        document.getElementById("announcements-list");

    if (!announcementsList) return;

    announcementsList.innerHTML =
        "<p class='loading'>Cargando anuncios...</p>";

    try {

        const { data, error } = await supabase
            .from("announcements")
            .select(`
                id,
                author_id,
                title,
                content,
                created_at
            `)
            .order("created_at", { ascending: false });

        if (error) {
            throw error;
        }

        if (!data || data.length === 0) {

            announcementsList.innerHTML = `
                <p class="empty">No hay anuncios publicados todavía.</p>
            `;

            return;
        }

        announcementsList.innerHTML = "";

        data.forEach(announcement => {

            const article = document.createElement("article");
            article.className = "card";
            article.style.marginBottom = "16px";

            const title = document.createElement("h3");
            title.style.color = "var(--azul)";
            title.style.marginBottom = "8px";
            title.textContent = announcement.title;

            const content = document.createElement("p");
            content.style.lineHeight = "1.6";
            content.style.marginBottom = "10px";
            content.style.whiteSpace = "pre-wrap";
            content.textContent = announcement.content;

            const date = document.createElement("small");
            date.style.color = "#718096";
            date.textContent = "Publicado: " + new Date(
                announcement.created_at
            ).toLocaleString("es-EC", {
                dateStyle: "long",
                timeStyle: "short"
            });

            article.append(title, content, date);

            announcementsList.appendChild(article);

        });

    } catch (error) {

        console.error(
            "Error al cargar anuncios:",
            error
        );

        announcementsList.innerHTML = `
            <p class="error">No se pudieron cargar los anuncios. Inténtalo nuevamente.</p>
        `;

    }

}

// ==================================================
// FASE 3: CONSULTA DE TAREAS Y ENTREGAS
// ==================================================

async function loadTasks() {

    const tasksList =
        document.getElementById("tasks-list");

    if (!tasksList) return;

    tasksList.innerHTML =
        "<p class='loading'>Cargando tareas...</p>";

    try {

        if (!currentUser || !currentCourse) {
            tasksList.innerHTML =
                "<p class='empty'>No se encontró el curso activo.</p>";
            return;
        }

        // 1. Consultar tareas del curso
        const { data: tasks, error: tasksError } =
            await supabase
                .from("tasks")
                .select(`
                    id,
                    course_id,
                    teacher_id,
                    title,
                    description,
                    due_date,
                    created_at
                `)
                .eq("course_id", currentCourse.id)
                .order("created_at", {
                    ascending: false
                });

        if (tasksError) {
            throw tasksError;
        }

        // 2. Consultar entregas del estudiante
        const { data: submissions, error: submissionsError } =
            await supabase
                .from("submissions")
                .select(`
                    id,
                    task_id,
                    student_id,
                    file_url,
                    comments,
                    grade,
                    submitted_at
                `)
                .eq("student_id", currentUser.id)
                .order("submitted_at", {
                    ascending: false
                });

        if (submissionsError) {
            throw submissionsError;
        }

        // 3. Comprobar si existen tareas
        if (!tasks || tasks.length === 0) {
            tasksList.innerHTML = `
                <p class="empty">No hay tareas asignadas actualmente.</p>
            `;
            return;
        }

        // 4. Indexar entrega más reciente por tarea
        const submissionsByTask = new Map();

        (submissions || []).forEach(submission => {
            if (!submissionsByTask.has(submission.task_id)) {
                submissionsByTask.set(
                    submission.task_id,
                    submission
                );
            }
        });

        // 5. Mostrar tareas
        tasksList.innerHTML = "";

        tasks.forEach(task => {

            const submission =
                submissionsByTask.get(task.id);

            const article =
                document.createElement("article");
            article.className = "card task-card";
            article.dataset.taskId = task.id;
            article.style.marginBottom = "16px";

            // Badge de estado
            const statusBadge =
                document.createElement("span");
            statusBadge.className = submission
                ? "status-badge passed"
                : "status-badge";
            statusBadge.textContent = submission
                ? "✅ Entregada"
                : "⏳ Pendiente de entrega";
            statusBadge.style.marginBottom = "10px";
            article.appendChild(statusBadge);

            // Título
            const title =
                document.createElement("h3");
            title.style.color = "var(--azul)";
            title.style.marginBottom = "8px";
            title.textContent = task.title;
            article.appendChild(title);

            // Descripción
            const description =
                document.createElement("p");
            description.style.lineHeight = "1.6";
            description.style.marginBottom = "10px";
            description.style.whiteSpace = "pre-wrap";
            description.textContent =
                task.description || "Sin descripción.";
            article.appendChild(description);

            // Fecha límite
            const dueDate =
                document.createElement("p");
            dueDate.style.fontSize = "14px";
            dueDate.style.color = "#64748b";
            dueDate.style.marginBottom = "10px";

            if (task.due_date) {
                dueDate.textContent =
                    "Fecha límite: " +
                    new Date(task.due_date)
                        .toLocaleString("es-EC", {
                            dateStyle: "long",
                            timeStyle: "short"
                        });
            } else {
                dueDate.textContent =
                    "Sin fecha límite establecida.";
            }

            article.appendChild(dueDate);

            // Información de la entrega si existe
            if (submission) {

                const detailsBox =
                    document.createElement("div");
                detailsBox.className = "info";

                const submittedDate =
                    document.createElement("p");
                submittedDate.textContent =
                    "Entregada el: " +
                    new Date(submission.submitted_at)
                        .toLocaleString("es-EC");
                detailsBox.appendChild(submittedDate);

                if (submission.file_url) {
                    try {
                        const parsedUrl =
                            new URL(submission.file_url);

                        if (
                            parsedUrl.protocol === "https:" ||
                            parsedUrl.protocol === "http:"
                        ) {
                            const linkWrapper =
                                document.createElement("p");
                            linkWrapper.style.marginTop = "6px";

                            const fileLink =
                                document.createElement("a");
                            fileLink.href = parsedUrl.href;
                            fileLink.textContent =
                                "📎 Consultar archivo entregado";
                            fileLink.target = "_blank";
                            fileLink.rel =
                                "noopener noreferrer";
                            fileLink.style.fontWeight = "bold";
                            fileLink.style.color = "var(--azul)";

                            linkWrapper.appendChild(fileLink);
                            detailsBox.appendChild(linkWrapper);
                        }
                    } catch (err) {
                        console.warn("URL de entrega no válida.");
                    }
                }

                if (submission.comments) {
                    const comments =
                        document.createElement("p");
                    comments.style.marginTop = "6px";
                    comments.textContent =
                        "Tus comentarios: " +
                        submission.comments;
                    detailsBox.appendChild(comments);
                }

                const grade =
                    document.createElement("p");
                grade.style.marginTop = "6px";
                grade.style.fontWeight = "bold";
                grade.textContent = submission.grade !== null
                    ? "Calificación: " + submission.grade + " / 100"
                    : "Calificación pendiente.";
                detailsBox.appendChild(grade);

                article.appendChild(detailsBox);
            }

            // Formulario de entrega de la tarea
            const submissionForm =
                createTaskSubmissionForm(task.id, Boolean(submission));

            article.appendChild(submissionForm);

            tasksList.appendChild(article);

        });

    } catch (error) {

        console.error(
            "Error al cargar tareas:",
            error
        );

        tasksList.innerHTML = `
            <p class="error">No se pudieron cargar las tareas. Inténtalo nuevamente.</p>
        `;

    }

}

// ==================================================
// FASE 3: FORMULARIO DE ENTREGA DE TAREAS
// ==================================================

function createTaskSubmissionForm(taskId, isResubmission = false) {

    const form = document.createElement("form");
    form.className = "task-submission-form";
    form.style.marginTop = "14px";
    form.style.paddingTop = "14px";
    form.style.borderTop = "1px solid #e2e8f0";
    form.style.display = "flex";
    form.style.flexDirection = "column";
    form.style.gap = "8px";

    // Campo: URL del archivo
    const fileLabel = document.createElement("label");
    fileLabel.textContent = "Enlace del archivo:";
    fileLabel.style.fontWeight = "600";
    fileLabel.style.fontSize = "14px";

    const fileInput = document.createElement("input");
    fileInput.type = "url";
    fileInput.name = "file_url";
    fileInput.placeholder = "https://...";
    fileInput.required = true;
    fileInput.style.width = "100%";
    fileInput.style.padding = "10px";
    fileInput.style.border = "1px solid #cbd5e1";
    fileInput.style.borderRadius = "8px";
    fileInput.style.fontFamily = "inherit";
    fileInput.style.fontSize = "14px";

    // Campo: Comentarios
    const commentsLabel = document.createElement("label");
    commentsLabel.textContent = "Comentarios (opcional):";
    commentsLabel.style.fontWeight = "600";
    commentsLabel.style.fontSize = "14px";

    const commentsInput = document.createElement("textarea");
    commentsInput.name = "comments";
    commentsInput.placeholder =
        "Escribe alguna observación sobre tu entrega...";
    commentsInput.rows = 3;
    commentsInput.maxLength = 2000;
    commentsInput.style.width = "100%";
    commentsInput.style.padding = "10px";
    commentsInput.style.border = "1px solid #cbd5e1";
    commentsInput.style.borderRadius = "8px";
    commentsInput.style.fontFamily = "inherit";
    commentsInput.style.fontSize = "14px";

    // Botón de envío
    const defaultButtonText = isResubmission
        ? "Enviar nueva entrega"
        : "Enviar tarea";

    const submitButton = document.createElement("button");
    submitButton.type = "submit";
    submitButton.className = "primary-btn";
    submitButton.textContent = defaultButtonText;
    submitButton.style.alignSelf = "flex-start";
    submitButton.style.marginTop = "4px";

    form.appendChild(fileLabel);
    form.appendChild(fileInput);
    form.appendChild(commentsLabel);
    form.appendChild(commentsInput);
    form.appendChild(submitButton);

    // Procesar envío
    form.addEventListener("submit", async (event) => {

        event.preventDefault();

        if (!currentUser || !currentUser.id) {
            alert("Tu sesión no es válida. Inicia sesión nuevamente.");
            return;
        }

        const fileUrl = fileInput.value.trim();
        const comments = commentsInput.value.trim();

        let parsedUrl;

        try {
            parsedUrl = new URL(fileUrl);
        } catch (error) {
            alert("Introduce un enlace válido.");
            return;
        }

        if (parsedUrl.protocol !== "https:") {
            alert("El enlace debe utilizar HTTPS.");
            return;
        }

        submitButton.disabled = true;
        submitButton.textContent = "Enviando...";

        try {

            const { error } = await supabase
                .from("submissions")
                .insert({
                    task_id: taskId,
                    student_id: currentUser.id,
                    file_url: parsedUrl.href,
                    comments: comments || null
                });

            if (error) {
                throw error;
            }

            alert("¡Tu tarea se envió correctamente!");

            form.reset();

            await loadTasks();

        } catch (error) {

            console.error(
                "Error al enviar la tarea:",
                error
            );

            alert(
                "No se pudo enviar la tarea. " +
                "Comprueba tu conexión e inténtalo nuevamente."
            );

            submitButton.disabled = false;
            submitButton.textContent = defaultButtonText;

        }

    });

    return form;

}

// ==================================================
// 17. INICIAR APLICACIÓN
// ==================================================

initialize();