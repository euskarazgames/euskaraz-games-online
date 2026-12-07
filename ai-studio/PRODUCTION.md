# Euskaraz Games — Estudio de producción

## Ambición
Crear una cartera de videojuegos originales en euskera con acabado indie sobresaliente y disciplina de producción AAA. Hollow Knight es una referencia de calidad artesanal —cohesión artística, controles, exploración, animación y mundo—, nunca un modelo del que copiar personajes, mapas, música, historia o recursos.

## Cartera completa
Ningún proyecto se descarta ni queda aparcado por defecto. Se mantienen líneas de trabajo independientes, con prioridades explícitas:
1. **Leizeen Deia** — buque insignia y primera vertical slice.
2. **Gau Beltza** — proyecto activo y una de las dos bases tecnológicas.
3. **Kirol Challenge — Txapeldunaren bidaia** — fútbol/deporte, controles precisos, regates y animación.
4. **Metal Sheep Solid III** — sigilo, percepción enemiga y encuentros tácticos.
5. **Bilbao: Itzalen Sarea** — investigación, ciudad, misiones y narrativa.
6. **EH Stories: Paradoxa** — aventura pixel-art, puzles y progresión.
7. **Ocarina of Time · Euskaraz** — vía separada; cualquier distribución o uso de recursos queda bloqueado hasta revisar derechos y licencias.

El orden define la prioridad de producción, no la cancelación de los proyectos posteriores. Cada juego conserva su identidad, su diseño y su rama de desarrollo.

## Tecnología compartida
Gau Beltza y Leizeen Deia se auditarán primero para extraer sistemas reutilizables. Los módulos comunes previstos son movimiento, buffer de entrada, colisiones/físicas, cámara, animación, IA, streaming, NPC y diálogo, misiones/inventario, audio, guardado, accesibilidad, localización, controles móvil/PC, perfilado y pruebas de regresión.

No se impondrá un único motor a todos los juegos: se reutilizará código solo cuando sea técnicamente compatible y supere pruebas. Godot es la opción abierta preferente para proyectos nuevos 2D/2.5D; cada proyecto 3D o prototipo existente se evalúa antes de migrar.

## Recursos y herramientas
- Godot para desarrollo abierto multiplataforma cuando encaje con el proyecto.
- Blender para modelado, rigging, animación, escenarios, iluminación y exportación glTF/GLB.
- Krita/GIMP para arte 2D, texturas y concept art; Inkscape para vectorial.
- Audacity y herramientas abiertas para edición de audio; música y efectos originales o con licencia verificada.
- GitHub para control de versiones, revisión, pruebas y artefactos.
- Cloudflare Workers AI y Hugging Face Spaces públicos como recursos experimentales sujetos a disponibilidad, límites, cambios de API y licencias. No asumir inferencia gratuita ilimitada.
- Generación procedural y herramientas locales como alternativa si falla un servicio externo.

## Proceso por proyecto
Verificar fuentes y licencias → registrar versión base → playtest inicial → auditoría técnica y de diseño → backlog priorizado → prototipo/vertical slice → pruebas automatizadas → playtest humano → correcciones → aprobación.

Cada proyecto tendrá su propio backlog, pruebas y objetivos de calidad. Los sistemas compartidos se prueban en el proyecto de origen y en cada proyecto consumidor antes de integrarlos.

## Estándar de calidad
- Objetivo mínimo de 90/100 en la rúbrica antes de candidato a publicación.
- Primero una vertical slice pequeña y excelente; después ampliar.
- Controles precisos, animaciones con anticipación y recuperación, feedback audiovisual y enemigos legibles.
- Niveles diseñados a mano, secretos, progresión significativa y narrativa ambiental.
- Rendimiento estable, guardado fiable, accesibilidad y localización revisada.
- Pruebas reales en móvil y escritorio; no basta con emulación.

## Límites y protección
- No prometer calidad AAA por activar herramientas de IA: la calidad requiere iteración, dirección, contenido y pruebas.
- No copiar IP de otros estudios ni usar recursos con licencias dudosas.
- Preservar todos los originales y trabajar en ramas aisladas.
- No publicar en la web pública ni en main sin autorización explícita.
- Registrar costes, cuotas, licencias y limitaciones antes de incorporar servicios.
- Un archivo registrado como adjunto no se considera integrado: debe incorporarse realmente al repositorio, auditarse y probarse.
