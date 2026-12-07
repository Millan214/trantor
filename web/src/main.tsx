import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Aplicacion } from "./Aplicacion";
import "./estilos.css";

const raiz = document.getElementById("raiz");
if (raiz !== null) {
  createRoot(raiz).render(
    <StrictMode>
      <Aplicacion />
    </StrictMode>,
  );
}
