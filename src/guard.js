
import { supabase } from "./config.js";

const paneles = {
    estudiante: "estudiante.html",
    docente: "docente.html",
    administrador: "administrador.html"
};

export async function requireRole(rolEsperado) {

    // Comprobar si existe una sesión válida.
    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user) {
        window.location.replace("login.html");
        return false;
    }

    // Consultar el rol real del usuario.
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

    // Si intenta abrir un panel que no le corresponde,
    // lo enviamos a su propio panel.
    if (perfil.role !== rolEsperado) {
        window.location.replace(paneles[perfil.role]);
        return false;
    }

    return true;
}

export function setupLogout() {

    const boton = document.getElementById("cerrarSesion");

    if (!boton) return;

    boton.addEventListener("click", async function(event) {
        event.preventDefault();

        await supabase.auth.signOut();

        window.location.replace("login.html");
    });
}
