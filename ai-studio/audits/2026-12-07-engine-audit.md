# Auditoria inicial de los motores — 7 diciembre 2026

Rama de trabajo: `ai-studio`
Fuentes auditadas desde la biblioteca del proyecto (no se han modificado los originales):
- `LEIZEEN_DEIA-19-cinematicas-1(1)-1.html` — 17,125,149 bytes.
- `GauBeltza-24(2).html` — 90,005,086 bytes.

## Hallazgo bloqueante: Leizeen Deia

El último script de juego contiene una condición incompleta justo antes de declarar `CINE_STUDIO`:

```js
if (new URLSearchParams(location.search).has("test"))

const CINE_STUDIO = {
```

Esto provoca `SyntaxError: Unexpected token 'const'` y evita que el script principal se ejecute. La eliminación de esa línea huérfana permite que el script pase `node --check`. Las otras dos comprobaciones de modo test del mismo script (`CALL_TEST` y `OROIT_TEST`) permanecen intactas.

Parche mínimo en `LEIZEEN_DEIA-19-cinematicas-1(1)-1.html`: eliminar únicamente la línea huérfana `if (new URLSearchParams(location.search).has("test"))` que aparece inmediatamente después de `setTimeout(physLoad, 250);`. No eliminar las demás comprobaciones de test ni el bloque `CINE_STUDIO`.

## Gau Beltza

El script principal (script de tipo module, índice 673 en el HTML) pasa `node --check` sin modificaciones. El documento es un HTML autocontenido muy grande con centenares de bloques de recursos embebidos; las búsquedas globales de TODO/FIXME y console.error atraviesan también esos recursos y bibliotecas, por lo que no se consideran incidencias de gameplay sin aislar primero el código ejecutable.

## Estado y límites de esta auditoría

- Se ha comprobado análisis sintáctico estático del script principal, no ejecución WebGL en navegador ni prueba táctil en dispositivo.
- No se ha modificado ni publicado ningún juego.
- Los dos originales permanecen intactos en la biblioteca.
- Próxima fase: aplicar el parche mínimo a una copia de trabajo de Leizeen Deia, validar todos los scripts ejecutables y hacer una prueba de arranque; después aislar los sistemas de movimiento, colisión, interacción y cámara de Gau Beltza con pruebas de regresión.
- No integrar ni distribuir recursos externos sin verificar sus licencias.
