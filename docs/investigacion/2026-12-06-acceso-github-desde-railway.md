# Acceso a GitHub desde el agente de Railway

Fecha: 2026-12-06. Responde a F1.5 (clonar la bóveda y los repositorios en el volumen) y toca RS2, RS4, RS5 y RS6.

**Pregunta:** ¿cómo se autentica ante GitHub el contenedor `despliegue/agente` (usuario `agente`, volumen `/datos`) para clonar, hacer pull y hacer push en `Millan214/boveda` y en el repositorio de Trantor, con permisos mínimos, limitado a esos repositorios y rotable (RS4), sin dejar la credencial en el volumen ni en `.git/config`, y sin que pueda escribir en la rama principal?

## Respuesta corta

Hay tres credenciales posibles: un token personal de grano fino, una clave de despliegue SSH por repositorio o una GitHub App propia instalada solo en esos dos repositorios. Solo la GitHub App es un actor distinto de tu usuario y da tokens que caducan en una hora, así que es la única con la que una regla de GitHub puede dejarte a ti fusionar en la principal y al agente no. Esa regla (ruleset) en repositorios privados de una cuenta personal exige GitHub Pro: en Free solo vale para repositorios públicos.

## Opciones

| | Token de grano fino (PAT) | Clave de despliegue SSH | GitHub App propia |
| --- | --- | --- | --- |
| Qué es | Token ligado a tu usuario, con permisos recortados | Clave SSH dada de alta en un solo repositorio | App registrada en tu cuenta e instalada en los repositorios que elijas |
| Alcance | Los repositorios tuyos que elijas | Uno por clave: dos repositorios, dos claves | Los repositorios de la instalación; cada token se puede recortar a menos |
| Permisos | `Contents: write` basta para clonar y hacer push; sin `Administration` no puede tocar las reglas | Lectura o lectura y escritura; con escritura puede hacer en git lo mismo que un colaborador admin | Los que pida la app (`Contents: write` y `Metadata: read`); cada token puede pedir menos |
| Caducidad | La eliges al crearlo; puede no caducar. Se revoca solo si lleva un año sin usarse o se publica | No caduca | El token, una hora. La clave privada de la app no caduca |
| Rotación | A mano: crear otro, cambiar la variable, borrar el viejo | A mano: borrar y crear otra, porque no se editan | Los tokens rotan solos. La clave privada se rota a mano, y la app admite hasta 25 claves para rotar sin cortes |
| Secreto en Railway | El token | La clave privada SSH | La clave privada de la app (PEM), su ID y el de la instalación |
| Si se filtra | Escribe en los dos repositorios como si fueras tú hasta que lo revoques | Escribe en ese repositorio hasta que la borres | El token, una hora como máximo. La clave PEM permite sacar tokens nuevos hasta que la revoques |
| Distinguible de ti en un ruleset | **No**: actúa como tu usuario, y si tú te saltas la regla, lo más probable es que él también | Sí, como actor `DeployKey` (en la web pública de la documentación no aparece en la lista; ver *Sin comprobar*) | **Sí**, como actor `Integration`: le puedes dejar fuera de la lista de excepciones |
| Uso en git | HTTPS con un asistente de credenciales que lee el token del entorno | SSH: la clave tiene que estar en un archivo o en un `ssh-agent` | HTTPS como el PAT, pero hay que generar el token: un script con la clave y la API, o una librería |
| Coste | Gratis | Gratis | Gratis |
| Encaje con Railway | Sencillo: una variable | Hay que volcar la clave a un archivo temporal o a `ssh-agent` al arrancar; dos claves | Una variable con el PEM y un script que genere tokens; más piezas |
| RS4 | Permisos mínimos y por repositorio sí; rotable a mano | Por repositorio sí; no caduca | Lo cumple mejor: mínimo, por repositorio y con tokens cortos |
| RS2 y RS5 | Débil: no se le puede prohibir la principal sin prohibírtela a ti | Aceptable | La mejor: se le prohíbe la principal y te quedas tú como excepción |
| RS6 | La credencial está en el entorno del agente | Igual | La clave PEM puede vivir en otro servicio (el de la web, F1.8) que solo le pase al agente tokens de una hora |

### Cómo usar la credencial sin escribirla en disco

Para las tres opciones por HTTPS:

- Se clona con la URL limpia (`https://github.com/Millan214/boveda.git`), sin el token dentro: así no queda en `.git/config`.
- El asistente de credenciales se configura con variables de entorno de la imagen (`GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_0=credential.helper`, `GIT_CONFIG_VALUE_0=...`), no con `git config`, así que tampoco toca `.gitconfig` en el volumen. Antes va un `credential.helper` vacío, para anular cualquier otro asistente.
- El asistente es un script de la imagen que devuelve `username=x-access-token` y el token, leído de una variable de entorno (PAT) o generado en el momento (GitHub App).
- Nunca `credential.helper store`: guarda las credenciales en texto plano en disco.

Con la clave SSH, la clave tiene que estar en un archivo o en un `ssh-agent` cargado al arrancar. Si se vuelca a un archivo, que sea fuera de `/datos`, con permisos `0600` y a nombre de `agente`.

### Cómo limitar la escritura a la rama del agente

- **Rulesets** en repositorios privados de una cuenta personal: solo con GitHub Pro. En Free, ni rulesets ni ramas protegidas en repositorios privados.
- Con un ruleset sobre `master` (o la rama principal de la bóveda), sin excepciones, nadie escribe directamente en ella, ni tú: todo pasa por una pull request. Con el rol *Repository admin* como excepción puedes seguir fusionando en local y haciendo push, como hace hoy el agente `git-flow`.
- Con un PAT, esa excepción probablemente cubre también al agente, porque actúa como tú. Con una GitHub App, no: es otro actor.
- Sin excepciones y con un PAT, el agente podría seguir fusionando una pull request por la API si nada exige aprobación de otra persona, y tú eres la única persona. Ver *Sin comprobar*.

## Recomendación (mía)

1. **GitHub App propia**, registrada en tu cuenta con "Only on this account", instalada solo en `Millan214/boveda` y en el repositorio de Trantor, con `Contents: write` y `Metadata: read`. Más adelante, `Pull requests: write` si el agente tiene que abrir pull requests para RF6.
2. **La clave PEM, como variable de entorno de Railway** (RS4). En la fase 1 la lee el servicio del agente. Cuando la web y el agente se separen (F1.8, RS6), conviene que la genere el servicio de la web y que el agente solo reciba tokens de una hora.
3. **Asistente de credenciales en la imagen**, configurado con `GIT_CONFIG_*`, y URLs limpias al clonar. Pruebas: tras clonar, ni `.git/config` ni nada en `/datos` contiene el token.
4. **GitHub Pro y un ruleset** en la rama principal de cada repositorio: sin borrado ni force push, cambios solo por pull request y tu rol de admin como única excepción. La app no va en la lista de excepciones. Esto adelanta parte de F3.2 al momento en que el agente empieza a escribir.
5. Si no quieres pagar Pro ahora, la alternativa razonable es la misma app con acceso solo de lectura hasta que haga falta escribir (F2.6 o RF6). La protección de la rama se aplaza a la vez.

Descartaría el PAT: es lo más sencillo, pero ninguna regla de GitHub separa al agente de ti. La clave de despliegue no caduca, hacen falta dos y la documentación no es clara sobre cómo la tratan los rulesets.

## Sin comprobar

- Si un PAT de grano fino sin `Administration` hereda tu excepción de admin en un ruleset. La documentación no lo dice; un análisis de terceros dice que sí. Habría que probarlo en un repositorio de usar y tirar.
- Si la excepción por rol *Repository admin* deja fuera de verdad a una GitHub App y a una clave de despliegue. Lo esperable es que sí, porque no tienen ese rol, pero no lo he visto escrito.
- Si con un ruleset que exige pull request una credencial con `Contents: write` puede fusionarla por la API sin aprobación de otra persona.
- Si la clave de despliegue aparece como actor de excepción en github.com: las páginas de Enterprise y la API la listan; la página pública que encontré, no.
- El precio actual de GitHub Pro. La última cifra oficial que encontré es de 2020: 4 USD al mes. Una fuente no oficial de 2025 da la misma. Compruébalo en github.com/pricing.
- La documentación de GitHub se ha leído a través de resúmenes de búsqueda, no página a página.

## Fuentes

Consultadas el 2026-12-06.

- [Managing your personal access tokens](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)
- [Permissions required for fine-grained personal access tokens](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens)
- [New PAT rotation policies preview and optional expiration for fine-grained PATs](https://github.blog/changelog/2024-10-18-new-pat-rotation-policies-preview-and-optional-expiration-for-fine-grained-pats/)
- [Managing deploy keys](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys)
- [Generating an installation access token for a GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)
- [Authenticating as a GitHub App installation](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-as-a-github-app-installation)
- [Registering a GitHub App](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)
- [Installing your own GitHub App](https://docs.github.com/en/apps/using-github-apps/installing-your-own-github-app)
- [Managing private keys for GitHub Apps](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps)
- [About rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)
- [Creating rulesets for a repository](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository)
- [REST API endpoints for rules](https://docs.github.com/en/rest/repos/rules?apiVersion=2026-03-10)
- [GitHub's plans](https://docs.github.com/en/get-started/learning-about-github/githubs-plans)
- [FAQ about changes to GitHub's plans](https://docs.github.com/en/get-started/learning-about-github/faq-about-changes-to-githubs-plans)
- [gitcredentials](https://git-scm.com/docs/gitcredentials) y [git-config](https://git-scm.com/docs/git-config)
- [Can a repo credential bypass rulesets or branch protection? (olillevik/shield-up#4)](https://github.com/olillevik/shield-up/issues/4), análisis de terceros
