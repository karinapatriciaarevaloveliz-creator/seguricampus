
// ==================================
// SEGURICAMPUS - APLICACIÓN PRINCIPAL
// ==================================

// Obtenemos el año actual del navegador.
const yearElement = document.getElementById("current-year");

// Mostramos el año automáticamente.
if (yearElement) {
    yearElement.textContent = new Date().getFullYear();
}

// Mensaje en la consola para comprobar que funciona.
console.log("SeguriCampus se ha iniciado correctamente.");
