# EUSKARAZ GAMES · plataforma bateratua
Portada nueva en \`public/index.html\`: Kirol Challenge (pilota, zesta, artzain-txakurrak), Basoa Solid eta Basoa Solid II.

La portada nueva no sustituye los motores anteriores:
- \`public/klasiko/index.html\` es copia **exacta del blob del anterior index**, preservando su código sin reconstruirlo.
- \`public/klasiko/bridge.js\` abre automáticamente el deporte/aventura que se solicita con \`?joko=pilota|zesta|artzain|basoa|itsas|kirol\`; si un código legado cambia el selector, el portal clásico sigue siendo navegable.
- El portal incorpora buscador, filtros, favoritos y último juego (guardados en el navegador), selección EU/ES para la interfaz, acceso con teclado y modo pantalla completa.

Cloudflare: \`wrangler.jsonc\` debe enrutar primero \`/klasiko\` y \`/klasiko/*\` para que el Worker inyecte bridge.js. La portada no necesita framework ni build. Conserva \`/garena/\` intacto.
