const lista = document.getElementById("comprobaciones");

const anotar = (clave, texto, bien) => {
  let elemento = document.getElementById(clave);
  if (!elemento) {
    elemento = document.createElement("li");
    elemento.id = clave;
    lista.append(elemento);
  }
  elemento.textContent = `${bien ? "✅" : "❌"} ${texto}`;
};

anotar("origen", `Dirección: ${location.origin}`, location.protocol === "https:");
anotar("seguro", `Contexto seguro: ${window.isSecureContext ? "sí" : "no"}`, window.isSecureContext);
anotar(
  "instalada",
  `Abierta como app instalada: ${matchMedia("(display-mode: standalone)").matches ? "sí" : "no"}`,
  matchMedia("(display-mode: standalone)").matches,
);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("/sw.js", { scope: "/" })
    .then(() => anotar("sw", "Service worker registrado", true))
    .catch((error) => anotar("sw", `Service worker: ${error.message}`, false));
} else {
  anotar("sw", "Este navegador no tiene service worker", false);
}

if (window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable) {
  PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then((hay) =>
    anotar("passkey", `Passkeys en este dispositivo: ${hay ? "sí" : "no"}`, hay),
  );
} else {
  anotar("passkey", "Este navegador no tiene WebAuthn", false);
}

document.getElementById("microfono").addEventListener("click", async () => {
  try {
    const flujo = await navigator.mediaDevices.getUserMedia({ audio: true });
    flujo.getTracks().forEach((pista) => pista.stop());
    anotar("micro", "Micrófono: permitido", true);
  } catch (error) {
    anotar("micro", `Micrófono: ${error.name}`, false);
  }
});

let aviso = null;
const botonInstalar = document.getElementById("instalar");
window.addEventListener("beforeinstallprompt", (evento) => {
  evento.preventDefault();
  aviso = evento;
  botonInstalar.hidden = false;
  anotar("aviso", "Chrome ofrece instalarla", true);
});
botonInstalar.addEventListener("click", async () => {
  if (!aviso) return;
  aviso.prompt();
  const { outcome } = await aviso.userChoice;
  anotar("aviso", `Instalación: ${outcome}`, outcome === "accepted");
  aviso = null;
  botonInstalar.hidden = true;
});
