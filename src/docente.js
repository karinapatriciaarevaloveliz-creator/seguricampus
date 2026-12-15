import { supabase } from "./config.js";
import { requireRole, setupLogout } from "./guard.js";

// ==================================================
// 1. VARIABLES GLOBALES
// ==================================================

let currentUser = null;
let currentProfile = null;

// ==================================================
// 2. NAVEGACIÓN ENTRE SECCIONES
// ==================================================

function showSection(sectionId) {
    document.querySelectorAll(".section").forEach(section => {
        section.classList.remove("active");
    });

    document.querySelectorAll(".nav-btn").forEach(button => {
        button.classList.remove("active");
    });

    const target = document.getElementById(sectionId);
    if (!target) return;

    target.classList.add("active");

    const navBtn = document.querySelector(`.nav-btn[data-section="${sectionId}"]`);
    if (navBtn) {
        navBtn.classList.add("active");
    }

    if (sectionId === "calificaciones") {
        loadTeacherSubmissions();
    }
}

document.querySelectorAll(".nav-btn").forEach(button => {
    button.addEventListener("click", () => {
        showSection(button.dataset.section);
    });
});

document.querySelectorAll("[data-go]").forEach(element => {
    element.addEventListener("click", () => {
        showSection(element.dataset.go);
    });
});

// ==================================================
// 3. INICIALIZACIÓN
// ==================================================

async function initDocente() {
    try {
        const permitido = await requireRole("docente");
        if (!permitido) return;

        setupLogout();

        const { data, error } = await supabase.auth.getUser();

        if (error || !data.user) {
            window.location.href = "./login.html";
            return;
        }

        currentUser = data.user;

        const { data: profile, error: profileError } = await supabase
            .from("profiles")
            .select("id, full_name, role")
            .eq("id", currentUser.id)
            .maybeSingle();

        if (profileError) throw profileError;

        if (!profile || profile.role !== "docente") {
            throw new Error(
                "No tienes autorización para acceder al panel docente."
            );
        }

        currentProfile = profile;

        const teacherName = document.getElementById("teacher-name");
        if (teacherName) {
            teacherName.textContent = profile.full_name || "Docente";
        }

        await loadTeacherSubmissions();

    } catch (error) {
        console.error("Error al inicializar el panel docente:", error);

        const container = document.getElementById("teacher-submissions-list");
        if (container) {
            container.textContent =
                "No se pudo iniciar el panel docente. Comprueba tu sesión y tus permisos.";
        }
    }
}

// ==================================================
// 4. CARGAR TAREAS Y ENTREGAS
// ==================================================

async function loadTeacherSubmissions() {
    const container = document.getElementById("teacher-submissions-list");
    if (!container) return;

    container.innerHTML = "<p>Cargando entregas...</p>";

    try {
        if (!currentUser) {
            throw new Error("No existe una sesión docente activa.");
        }

        const { data: tasks, error: tasksError } = await supabase
            .from("tasks")
            .select(`
                id,
                title,
                description,
                due_date,
                created_at
            `)
            .eq("teacher_id", currentUser.id)
            .order("created_at", { ascending: false });

        if (tasksError) throw tasksError;

        container.innerHTML = "";

        if (!tasks || tasks.length === 0) {
            container.textContent = "Todavía no tienes tareas asignadas.";
            return;
        }

        const taskIds = tasks.map(task => task.id);

        const { data: submissions, error: submissionsError } = await supabase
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
            .in("task_id", taskIds)
            .order("submitted_at", { ascending: false });

        if (submissionsError) throw submissionsError;

        const allSubmissions = submissions || [];

        const studentIds = [
            ...new Set(allSubmissions.map(item => item.student_id))
        ];

        const studentNames = new Map();

        if (studentIds.length > 0) {
            const { data: profiles, error: profilesError } = await supabase
                .from("profiles")
                .select("id, full_name")
                .in("id", studentIds);

            if (profilesError) {
                console.warn(
                    "No se pudieron consultar algunos perfiles:",
                    profilesError
                );
            } else {
                (profiles || []).forEach(profile => {
                    studentNames.set(profile.id, profile.full_name);
                });
            }
        }

        const submissionsByTask = new Map();

        allSubmissions.forEach(submission => {
            if (!submissionsByTask.has(submission.task_id)) {
                submissionsByTask.set(submission.task_id, []);
            }
            submissionsByTask.get(submission.task_id).push(submission);
        });

        tasks.forEach(task => {
            const taskCard = document.createElement("article");
            taskCard.className = "teacher-task-card";
            taskCard.dataset.taskId = task.id;

            const title = document.createElement("h3");
            title.textContent = task.title;

            const description = document.createElement("p");
            description.textContent = task.description || "Sin descripción.";

            const deliveries = submissionsByTask.get(task.id) || [];

            const count = document.createElement("p");
            count.style.fontWeight = "bold";
            count.textContent = "Entregas recibidas: " + deliveries.length;

            taskCard.appendChild(title);
            taskCard.appendChild(description);
            taskCard.appendChild(count);

            if (deliveries.length === 0) {
                const empty = document.createElement("p");
                empty.textContent = "Todavía no hay entregas.";
                taskCard.appendChild(empty);
            } else {
                deliveries.forEach(submission => {
                    const studentName =
                        studentNames.get(submission.student_id) ||
                        submission.student_id;

                    const submissionCard = createTeacherSubmissionCard(
                        submission,
                        studentName
                    );

                    taskCard.appendChild(submissionCard);
                });
            }

            container.appendChild(taskCard);
        });

    } catch (error) {
        console.error("Error al cargar las entregas:", error);
        container.innerHTML = "";

        const message = document.createElement("p");
        message.textContent = "No se pudieron cargar las entregas.";
        container.appendChild(message);
    }
}

// ==================================================
// 5. CREAR TARJETA DE ENTREGA Y CALIFICACIÓN
// ==================================================

function createTeacherSubmissionCard(submission, studentName) {
    const card = document.createElement("div");
    card.className = "submission-card";
    card.dataset.submissionId = submission.id;

    const name = document.createElement("h4");
    name.textContent = studentName;
    card.appendChild(name);

    const date = document.createElement("p");
    date.textContent = submission.submitted_at
        ? "Entregada el: " +
          new Date(submission.submitted_at).toLocaleString("es-EC")
        : "Fecha no disponible.";
    card.appendChild(date);

    if (submission.file_url) {
        try {
            const fileUrl = new URL(submission.file_url);

            if (fileUrl.protocol === "https:") {
                const link = document.createElement("a");
                link.href = fileUrl.href;
                link.textContent = "📎 Abrir archivo del estudiante";
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                card.appendChild(link);
            } else {
                const invalid = document.createElement("p");
                invalid.textContent = "El enlace no utiliza HTTPS.";
                card.appendChild(invalid);
            }
        } catch (error) {
            const invalid = document.createElement("p");
            invalid.textContent = "El enlace del archivo no es válido.";
            card.appendChild(invalid);
        }
    } else {
        const noFile = document.createElement("p");
        noFile.textContent = "No se proporcionó ningún archivo.";
        card.appendChild(noFile);
    }

    const comments = document.createElement("p");
    comments.textContent =
        "Comentarios: " + (submission.comments || "Sin comentarios.");
    card.appendChild(comments);

    const gradeStatus = document.createElement("p");
    gradeStatus.style.fontWeight = "bold";
    gradeStatus.textContent =
        submission.grade !== null
            ? "Calificación actual: " + submission.grade + " / 100"
            : "Pendiente de calificación.";
    card.appendChild(gradeStatus);

    const form = document.createElement("form");
    form.className = "grade-form";

    const label = document.createElement("label");
    label.textContent = "Calificación (0 a 100):";

    const input = document.createElement("input");
    input.type = "number";
    input.name = "grade";
    input.min = "0";
    input.max = "100";
    input.step = "0.01";
    input.required = true;
    input.value = submission.grade !== null ? submission.grade : "";

    const button = document.createElement("button");
    button.type = "submit";
    button.textContent = "Guardar calificación";

    form.appendChild(label);
    form.appendChild(input);
    form.appendChild(button);

    form.addEventListener("submit", async event => {
        event.preventDefault();

        const rawGrade = input.value.trim();
        const grade = Number(rawGrade);

        if (
            rawGrade === "" ||
            !Number.isFinite(grade) ||
            grade < 0 ||
            grade > 100
        ) {
            alert("Introduce una calificación entre 0 y 100.");
            return;
        }

        button.disabled = true;
        button.textContent = "Guardando...";

        try {
            const { data, error } = await supabase
                .from("submissions")
                .update({ grade: grade })
                .eq("id", submission.id)
                .select("id, grade")
                .maybeSingle();

            if (error) throw error;

            if (!data) {
                throw new Error(
                    "La entrega no se actualizó. Comprueba que seas el docente responsable."
                );
            }

            alert("Calificación guardada correctamente.");
            await loadTeacherSubmissions();

        } catch (error) {
            console.error("Error al guardar la calificación:", error);
            alert(
                error.message || "No se pudo guardar la calificación."
            );
            button.disabled = false;
            button.textContent = "Guardar calificación";
        }
    });

    card.appendChild(form);
    return card;
}

// ==================================================
// 6. INICIAR PANEL
// ==================================================

initDocente();