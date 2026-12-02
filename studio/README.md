# Euskaraz Games Studio
Sistema multiagente ejecutable para juegos HTML/JS. No toca main, no publica juegos, no requiere pagar una API cuando se usa Ollama local.
 
## Arranque local (Windows, Linux, macOS)
Instala Python 3.10+, Node.js y Ollama (https://ollama.com/download). Abre una terminal en este repositorio, rama studio/agent-system:
 
    ollama pull qwen2.5-coder:7b
    python studio/run.py --self-test
    git ls-files '*.html' '*.js'
 
Selecciona el archivo del juego y las líneas relevantes (máximo 24.000 caracteres). Ejemplo, sustituye RUTA por la ruta real:
 
    python studio/run.py --target RUTA.html --start 100 --end 250 --task "Gau Beltza: permitir planeo desde el principio sin romper salto ni colisiones" --out studio-output
 
En una máquina con poca memoria, usa qwen2.5-coder:3b (menor calidad), configurando STUDIO_MODEL antes de ejecutar. Si Ollama no está iniciado, ejecuta ollama serve. Para un proveedor compatible opcional, define STUDIO_PROVIDER=compatible, STUDIO_URL (base HTTPS, p.ej. https://api.groq.com/openai/v1), STUDIO_MODEL (modelo disponible en tu cuenta) y STUDIO_API_KEY mediante variables de entorno; no guardes claves en Git. El proveedor remoto recibirá fragmentos del código y puede tener cuotas o costes. GitHub Models no es una opción vigente.
 
## Equipo y ciclo
Director creativo → diseño de sistemas/niveles → dirección artística/cámara → constructor → control sintáctico Node → crítico independiente → QA. Dos rondas por defecto, máximo tres. El crítico recibe el diff real y los resultados de sintaxis; QA distingue prueba estática de prueba jugable. Cada llamada tiene rol y contexto propios, pero comparte modelo por defecto. El equipo no es una simulación de resultados: las llamadas requieren un modelo activo; un error o rechazo bloquea la entrega.
 
## Entregables
- report.json: planes, decisiones, hallazgos, resultados de sintaxis y huella SHA256 del original.
- candidate.patch y candidate.html/js: solo si las puertas de revisión se superan. No se modifican archivos del juego.
- No ejecutar candidatos no revisados en un entorno con secretos. Revisar git apply --check studio-output/candidate.patch y el diff; luego aplicar manualmente en una rama de desarrollo. Las reglas de seguridad por texto son heurísticas, no un sandbox.
 
## Pruebas de aceptación de Gau Beltza
1. Planeo disponible desde el inicio: salto, activación en aire, descenso, aterrizaje, colisión con paredes, recuperación de altura mediante corrientes si ya existen.
2. Cámara en tercera persona: seguimiento suave, sin atravesar terreno, encuadre legible, control táctil y teclado.
3. Guion: cronología de Argizaiola, información que sabe cada personaje, siembra y resolución de pistas, sin contradicciones.
4. Puzles: al menos dos soluciones cuando proceda, feedback claro, sin bloquear el avance; ocarina ocasional, no sistema musical dominante.
5. QA manual: Chrome/Firefox/Safari, teclado y móvil táctil; verificar 10 minutos de partida, capturas comparables, errores de consola, tiempos de frame en dispositivo real. No publicar si hay regresiones.
6. Euskera natural, conservar motor y estética existente. Fal.ai puede producir referencias con aprobación y presupuesto separado; no hay generación de imágenes automatizada en esta versión.
 
## GitHub
El workflow comprueba el runner en pull requests. La ejecución manual de agentes requiere que el workflow exista en la rama por defecto; selecciona la rama de trabajo y especifica archivo, líneas y tarea. Descarga el artefacto con el informe. No hay fusión ni despliegue automático. El tiempo y disponibilidad del runner y del modelo no están garantizados. No usar secretos en ejecuciones de código no confiable.
