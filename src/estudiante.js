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

let currentUser = null;
let currentCourse = null;
let modules = [];
let selectedModule = null;
let currentAttempt = null;
let currentQuestions = [];
let assessmentFinished = false;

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

    $("studentName").textContent =
        data.full_name || "Estudiante";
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
    }

    if (sectionId === "modulos") {
        renderModules();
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
        $("totalModules").textContent = "0";
    }
}

// ==================================================
// 7. CARGAR LOS MÓDULOS
// ==================================================

async function loadModules() {

    if (!currentCourse) {

        modulesContainer.innerHTML =
            "<p class='empty'>No se encontró la asignatura principal.</p>";

        return;
    }

    modulesContainer.innerHTML =
        "<p class='loading'>Cargando módulos...</p>";

    const { data, error } = await supabase
        .from("modules")
        .select("id, course_id, title, content, position")
        .eq("course_id", currentCourse.id)
        .order("position");

    if (error) throw error;

    modules = data || [];

    $("totalModules").textContent = modules.length;

    renderModules();
}

// ==================================================
// 8. MOSTRAR LOS MÓDULOS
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

        const title = document.createElement("h3");

        title.textContent =
            `${index + 1}. ${module.title}`;

        const description = document.createElement("p");

        description.textContent =
            "Estudia el contenido y después realiza la evaluación.";

        const studyButton = document.createElement("button");

        studyButton.className = "primary-btn";
        studyButton.textContent = "Estudiar módulo";

        studyButton.addEventListener("click", () => {

            openModule(module);

        });

        card.append(title, description, studyButton);

        modulesContainer.appendChild(card);

    });
}

// ==================================================
// 9. VISUALIZAR CONTENIDO DE UN MÓDULO
// ==================================================

function openModule(module) {

    selectedModule = module;

    modulesContainer.classList.add("hidden");

    moduleViewer.classList.remove("hidden");

    $("moduleTitle").textContent = module.title;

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
                : "Evaluación: " + selectedModule.title;

        $("assessmentDescription").textContent =
            `Responde las ${expectedCount} preguntas y envía tu evaluación cuando termines.`;

        renderQuestions(currentQuestions);

    } catch (error) {

        console.error("Error iniciando evaluación:", error);

        questionsContainer.innerHTML = "";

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

            assessmentResult.innerHTML = `
                <div class="result">
                    <h2>¡Evaluación completada!</h2>

                    <h1 style="margin:15px 0;">
                        ${score.toFixed(2)} / 100
                    </h1>

                    <p>
                        Tu calificación fue guardada correctamente.
                    </p>

                    <p style="margin-top:10px;">
                        Fecha:
                        ${escapeHTML(formatDate(savedAttempt.completed_at))}
                    </p>
                </div>
            `;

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

    if (!currentCourse || modules.length !== 6) {

        showMessage(
            "El curso debe tener sus seis módulos disponibles.",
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

    if (!attempts.length) {

        $("averageScore").textContent = "0/100";
        $("bestScore").textContent = "0/100";

        historyContainer.innerHTML =
            "<p class='empty'>Todavía no has realizado evaluaciones.</p>";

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

        const scoreCell = document.createElement("td");

        scoreCell.className = "score";

        scoreCell.textContent =
            attempt.score === null
                ? "Pendiente"
                : `${Number(attempt.score).toFixed(2)} / 100`;

        const dateCell = document.createElement("td");

        dateCell.textContent =
            formatDate(attempt.completed_at);

        row.append(nameCell, scoreCell, dateCell);

        tbody.appendChild(row);

    });

    historyContainer.innerHTML = "";
    historyContainer.appendChild(table);

}

// ==================================================
// 15. FUNCIONES AUXILIARES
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
// 16. INICIAR APLICACIÓN
// ==================================================

initialize();