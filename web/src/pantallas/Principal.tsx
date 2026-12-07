import { useEffect, useState } from "react";
import { api, esSinSesion } from "../api";
import type { ListaDeProyectos } from "../api";
import type { MotivoDeSalida } from "../Aplicacion";
import { BotonHablar } from "../componentes/BotonHablar";
import { SelectorProyecto, useProyecto } from "../componentes/SelectorProyecto";
import type { DependenciasDeVoz } from "../voz/useVoz";

interface Propiedades {
  salir: (motivo: MotivoDeSalida) => void;
  comprobarSesion: () => Promise<void>;
  dependencias?: DependenciasDeVoz;
}

const NO_DISPONIBLE: ListaDeProyectos = { proyectos: [], truncada: false, disponible: false };

export function Principal({ salir, comprobarSesion, dependencias }: Propiedades) {
  const [lista, setLista] = useState<ListaDeProyectos | null>(null);
  const proyecto = useProyecto(lista);

  useEffect(() => {
    let vigente = true;
    api.proyectos().then(
      (leida) => {
        if (vigente) setLista(leida);
      },
      (fallo: unknown) => {
        if (!vigente) return;
        if (esSinSesion(fallo)) salir("sesion");
        else setLista(NO_DISPONIBLE);
      },
    );
    return () => {
      vigente = false;
    };
  }, [salir]);

  return (
    <main className="pantalla principal">
      <h1>Giskard</h1>
      <SelectorProyecto lista={lista} elegido={proyecto.elegido} alElegir={proyecto.elegir} aviso={proyecto.aviso} />
      <BotonHablar
        proyecto={proyecto.elegido}
        alSalir={salir}
        comprobarSesion={comprobarSesion}
        alProyectoDesconocido={proyecto.olvidar}
        {...(dependencias === undefined ? {} : { dependencias })}
      />
    </main>
  );
}
