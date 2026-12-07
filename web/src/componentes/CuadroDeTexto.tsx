import { useId, useState } from "react";
import { MAXIMO_TEXTO } from "../protocolo";

interface Propiedades {
  alEnviar: (texto: string) => Promise<boolean>;
  ocupado: boolean;
}

export function CuadroDeTexto({ alEnviar, ocupado }: Propiedades) {
  const [texto, setTexto] = useState("");
  const id = useId();
  const vacio = texto.trim() === "";

  const enviar = (): void => {
    alEnviar(texto).then(
      (enviado) => {
        if (enviado) setTexto("");
      },
      () => undefined,
    );
  };

  return (
    <div className="cuadro-texto">
      <label htmlFor={id}>Escribe a Giskard</label>
      <textarea id={id} value={texto} maxLength={MAXIMO_TEXTO} rows={3} onChange={(evento) => setTexto(evento.target.value)} />
      <button type="button" disabled={vacio || ocupado} onClick={enviar}>
        Enviar
      </button>
    </div>
  );
}
