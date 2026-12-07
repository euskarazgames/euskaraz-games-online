# Segunda pasada de validación — 7 diciembre 2026

## Corrección exacta del parche

El diff inicial se ha afinado tras inspeccionar el contexto real. La línea huérfana está inmediatamente después de:

`if (!/[?&]fisika=0/.test(location.search)) setTimeout(physLoad, 250);`

Se elimina únicamente la condición `if (new URLSearchParams(location.search).has("test"))` y la línea en blanco que la sigue. No se toca el control de carga diferida de física, el bloque cinematográfico ni las pruebas CALL_TEST / OROIT_TEST.

## Resultado de validación reproducible

Se aplicó el cambio a una copia local de trabajo llamada `ARGIZAIOLA-Oihan-working.html` (17,125,084 bytes). Con Node.js v22.16.0 y extracción de scripts HTML:
- Leizeen Deia: 8 etiquetas script; 8 scripts ejecutables comprobados; 0 errores sintácticos después del parche.
- Gau Beltza: 674 etiquetas script. Los primeros 672 bloques son datos de recursos glTF/JSON marcados `text/plain`, no JavaScript y no deben pasarse a Node como scripts. El módulo ejecutable principal (índice 673) pasa `node --check` sin cambios.

## Límites

Esto verifica sintaxis, no arranque del navegador, WebGL, carga de recursos, cinemáticas ni controles táctiles. La copia corregida se ha creado en el entorno de trabajo, pero todavía no está integrada en GitHub. No se ha modificado la web pública, main ni los originales de la biblioteca.
