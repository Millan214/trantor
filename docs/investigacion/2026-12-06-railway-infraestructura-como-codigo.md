# Railway: qué sustituye a `railway.json`

Fecha: 2026-12-06. Pregunta: Railway ha retirado Config as Code (`railway.json`) y recomienda Infrastructure as Code. ¿Qué es, qué cubre y conviene adoptarlo en Trantor, o basta con quitar `despliegue/agente/railway.json` y dejar la configuración en el servicio? (RS2, RS6)

## Respuesta corta

- **Qué es Infrastructure as Code (IaC).** Es un archivo `.railway/railway.ts` dentro del repositorio. Railway no lo lee al desplegar: lo aplica la CLI con `railway config apply`, con una credencial de Railway, a mano o desde GitHub Actions. Puede cambiar variables, dominios y volúmenes, y su referencia aún no documenta el builder, la ruta del Dockerfile, los watch paths ni el número máximo de reinicios.
- **Este servicio nunca leyó el `railway.json`.** Está en una subcarpeta y el servicio no tiene la ruta guardada. Se puede borrar sin perder nada.
- **Recomendación: no adoptar IaC por ahora.** Mejor dejar la configuración en los ajustes del servicio y en variables, que solo cambia la persona.

## Opciones

| Opción | Qué hace | Coste | Límites | Encaje con Railway | Encaje con RS |
| --- | --- | --- | --- | --- | --- |
| **A. Seguir con `railway.json`** | Archivo leído en cada despliegue | Gratis | Deja de leerse en la fecha de corte (2027-01-01 según la documentación, 2026-12-01 según una guía). Los servicios nuevos no pueden activarlo | Ya no se puede activar en este servicio: la ruta no se guarda | Ninguno: deja de funcionar |
| **B. IaC (`.railway/railway.ts`)** | Define proyecto, servicios, variables, dominios y volúmenes en TypeScript. Se aplica con `railway config plan`/`apply` o con la Action `railwayapp/config@v1` al fusionar | Sin cargo propio documentado; se pagan los recursos que crea | Builder, `dockerfilePath`, `watchPatterns` y `restartPolicyMaxRetries` no aparecen en la referencia. `restartPolicyType` solo sale en un ejemplo | Es la vía oficial a futuro. Necesita `npm install railway` y la CLI | **RS2 en contra.** Si vive en este repositorio y se aplica al fusionar, quien fusione puede abrir un dominio público o cambiar variables. Eso rompe RS6 y RS3. Necesita además un `RAILWAY_TOKEN` en Actions, lo que choca con RS4 y con no tocar `.github/` |
| **C. Ajustes del servicio y variables (recomendada)** | `RAILWAY_DOCKERFILE_PATH`, Root Directory vacío, política de reinicio y watch paths desde la interfaz de Railway | Gratis | No queda en git: hay que anotarlo en la documentación. Sin watch paths, cualquier push a `master` redespliega | Ya funciona: v0.3.0 se desplegó así | **RS2 a favor.** Giskard no tiene credencial de Railway, así que no puede tocar su infraestructura. RS6 lo vigila además el arranque, que rechaza `RAILWAY_PUBLIC_DOMAIN` |

## Recomendación (mía)

1. **Borrar `despliegue/agente/railway.json`** y quitar las menciones que lo dan por usado. La documentación solo describe que Railway lea `railway.json` en la raíz del servicio o del repositorio, o en una ruta guardada, y aquí no se cumple ninguna. El despliegue de v0.3.0 con Railpack, antes de poner `RAILWAY_DOCKERFILE_PATH`, lo confirma: no se leía.
2. **Dejar la configuración en el servicio y anotarla en `arquitectura.md`:**
   - variable `RAILWAY_DOCKERFILE_PATH=despliegue/agente/Dockerfile`;
   - Root Directory vacío;
   - política de reinicio *On Failure*;
   - sin dominio público ni proxy TCP;
   - si la interfaz lo permite, watch paths `/despliegue/agente/**` y `/servidor/agente/**`.
3. **No adoptar IaC en este repositorio.** Si algún día hace falta, que viva fuera del código que Giskard modifica, junto a la pieza de RS2, con su propio token y sin aplicarse al fusionar en Trantor. Revisarlo cuando la referencia cubra el builder y la ruta del Dockerfile.

## Sin comprobar

- **La fecha de corte exacta.** La documentación oficial dice 2027-01-01 y la guía de Railway, actualizada el 2026-11-09, dice 2026-12-01. No afecta a la recomendación, porque el archivo no se usa.
- **Que la interfaz permita poner watch paths** a un servicio sin Config as Code. No lo he visto en la documentación leída.
- **Si `rootDirectory` en IaC equivale al Root Directory de la interfaz,** y si IaC acepta la ruta del Dockerfile u otras opciones del builder aunque no estén en la referencia.
- **Si el flujo de IaC puede limitarse** para que no toque dominios ni variables concretas.

## Fuentes

Consultadas el 2026-12-06.

- https://docs.railway.com/infrastructure-as-code
- https://docs.railway.com/infrastructure-as-code/reference
- https://railway.com/guides/railway-infrastructure-as-code
- https://docs.railway.com/config-as-code
- https://docs.railway.com/config-as-code/reference
- https://docs.railway.com/builds/dockerfiles (`RAILWAY_DOCKERFILE_PATH`, por extracto de búsqueda)
- https://docs.railway.com/deployments/restart-policy (por extracto de búsqueda)
- https://station.railway.com/community/infrastructure-as-code-watchpatterns-f162fbad
- https://docs.railway.com/pricing/plans
