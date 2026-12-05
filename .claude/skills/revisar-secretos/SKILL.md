---
name: revisar-secretos
description: Antes de subir un proyecto a GitHub, busca claves, archivos de secretos y archivos pesados en sus archivos y en su historial de git. Úsalo en F1.1 y siempre antes de publicar un repositorio.
argument-hint: [ruta de la carpeta del proyecto]
disable-model-invocation: true
---

Carpeta: $ARGUMENTS. Si no se indica, pregúntala.

Solo lee: no borres, no muevas y no reescribas el historial. No abras ni enseñes el contenido de `.env`, `.pem` ni `.key`; basta con su ruta.

1. **Archivos de secretos.** Lista `.env*` (salvo `.env.example`), `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa*`, `credentials*.json`, `*.keystore` y `service-account*.json`, estén o no en `.gitignore`.
2. **Claves en el texto.** Busca en los archivos que se subirían patrones como `sk-`, `sk-ant-`, `ghp_`, `github_pat_`, `AKIA`, `xoxb-`, `AIza`, `-----BEGIN .*PRIVATE KEY`, `xi-api-key`, y asignaciones a `password`, `secret`, `token` o `api_key` con un valor literal. En cada coincidencia, enseña el archivo y la línea con el valor tapado (los 4 primeros caracteres y `…`).
3. **Historial.** Si es un repositorio git, repite el paso 2 sobre `git log -p --all` y dime en qué commit aparece cada clave. Una clave que estuvo en el historial hay que rotarla aunque ya no esté.
4. **Pesados.** Lista los archivos de más de 50 MB y las carpetas de datos, modelos o dependencias (`node_modules`, `.venv`, `data/`, `*.parquet`, `*.csv` grandes) que no estén en `.gitignore`.
5. **`.gitignore`.** Propón las líneas que faltan.
6. **Veredicto.** **LISTO PARA SUBIR** o **NO SUBIR**, con la lista de lo que hay que arreglar y qué claves rotar. Si hay que limpiar el historial, explícame las opciones (`git filter-repo`, repositorio nuevo sin historial) y deja que decida yo.
