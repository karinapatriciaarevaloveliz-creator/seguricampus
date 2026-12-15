import { supabase } from "./config.js";

const paneles = {
    estudiante: "estudiante.html",
    docente: "docente.html",
    administrador: "administrador.html"
};

export async function requireRole(rolEsperado) {

    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user) {
        window.location.replace("login.html");
        return false;
    }

    const { data: perfil, error: errorPerfil } =
        await supabase
            .from("profiles")
            .select("role")
            .eq("id", data.user.id)
            .single();

    if (errorPerfil || !perfil || !paneles[perfil.role]) {
        await supabase.auth.signOut();
        window.location.replace("login.html");
        return false;
    }

    if (perfil.role !== rolEsperado) {
        window.location.replace(paneles[perfil.role]);
        return false;
    }

    return true;
}

export function setupLogout() {

    const boton =
        document.getElementById("cerrarSesion") ||
        document.getElementById("logoutBtn");

    if (!boton) return;

    boton.addEventListener("click", async function(event) {
        event.preventDefault();

        await supabase.auth.signOut();

        window.location.replace("login.html");
    });
}