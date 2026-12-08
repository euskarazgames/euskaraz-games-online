# UHARTE — integración de Video to Game

Esta carpeta incorpora el kit de trabajo de `lovisdotio/video-to-game` (licencia MIT) como herramienta del estudio Euskaraz Games.

## Qué se incorpora

- Skill de desarrollo y reglas de producción.
- Analizador de vídeo: extracción de fotogramas, hoja de contacto, paleta y cortes.
- Pipeline de assets: registro de generación, descarga y trazabilidad de recursos.
- Plantillas Three.js y escenario de juego automatizado.
- Comparación visual vídeo/juego y selección de la mejor ventana de una grabación.
- Referencias de cámara, bucle jugable, postprocesado, rendimiento y pruebas.

## Aplicación a UHARTE

Se usará para desarrollar la demo Three.js existente sin sustituirla por un juego genérico:
1. Mantener el diseño, controles, diálogos y progresión de UHARTE.
2. Crear referencias visuales propias de Sorgin, la isla, bosque, ruinas, criaturas, magia y efectos.
3. Preparar modelos 3D con pipeline de Blender/GLB y normalizar escala, pivote, orientación y materiales.
4. Integrar animaciones con `AnimationMixer`; no reemplazar el personaje ni el rig existente sin prueba.
5. Aplicar niebla, iluminación, color, partículas y sonido con límites de rendimiento móvil.
6. Ejecutar escenarios de teclado y pruebas táctiles; grabar y comparar capturas antes de publicar.

## Sobre los assets de la galería

La galería contiene 31 juegos de demostración, pero sus README indican que los paquetes completos de imágenes, modelos 3D, audio y música no están incluidos en este repositorio (cada juego completo ocupa aproximadamente 10–100 MB). Por tanto, no es correcto afirmar que se han copiado esos binarios. Los GIF y demos sirven como referencias de diseño; los assets de producción de UHARTE deberán generarse con referencias originales y guardarse en `public/mundu-jolastuak/games/uharte/assets/`.

Ejemplos de referencia visual útiles:
- Fog Shepherd: bosque con niebla, farol y criaturas luminosas.
- Ember Path: bosque quemado que recupera color y vegetación.
- Ink Fox: lenguaje visual de espíritu, tinta y partículas.
No se copiarán personajes, nombres, niveles ni diseños protegidos de terceros.

## Requisitos y límites

- Python 3.9+, ffmpeg, Node 18+ y `playwright-core` para el análisis y las pruebas descritas.
- `fal_asset.py` requiere `FAL_KEY` y consume créditos de fal. No guardar claves en el repositorio.
- Blender es una etapa complementaria para limpiar/riggear/exportar GLB; el kit original produce juegos Three.js y no sustituye Blender.
- Antes de declarar una build validada: ejecutar el juego real, probar móvil, revisar consola, medir FPS y adjuntar capturas/grabación.

## Procedencia

Upstream: https://github.com/lovisdotio/video-to-game
Licencia: MIT. Se conserva el archivo LICENSE original.
