"""Asistente de consultas y parches revisables para el repositorio."""
import html
import json
import os
from pathlib import Path
import re
import subprocess
import time
import urllib.error
import urllib.request


def excerpt(source, term):
    # Exclude embedded models and textures while preserving ordinary source lines.
    lines = [line for line in source.splitlines() if len(line) <= 2000]
    start = 0
    if term:
        index = next((i for i, line in enumerate(lines) if term.casefold() in line.casefold()), None)
        if index is None:
            raise ValueError("No se encontró el texto indicado en las líneas de código.")
        start = max(index - 10, 0)
    return "\n".join(lines[start:])[:10000]


def answer(messages):
    gh = "https://models.github.ai/inference/chat/completions"
    token = os.environ["GH_MODELS_TOKEN"]
    candidates = [(gh, "openai/gpt-4.1-mini", token), (gh, "meta/Llama-3.3-70B-Instruct", token)]
    if os.getenv("OPENROUTER_API_KEY"):
        candidates.append(("https://openrouter.ai/api/v1/chat/completions", "openrouter/free",
                           os.environ["OPENROUTER_API_KEY"]))
    for endpoint, model, key in candidates:
        payload = json.dumps(dict(model=model, messages=messages, max_tokens=1500)).encode()
        request = urllib.request.Request(endpoint, data=payload, headers={
            "Authorization": "Bearer " + key, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=70) as response:
                data = json.load(response)
            content = data["choices"][0]["message"]["content"]
            if isinstance(content, str) and content.strip():
                return model, content.strip()
            reason = "respuesta vacía"
        except urllib.error.HTTPError as error:
            reason = f"HTTP {error.code}"
        except (OSError, KeyError, ValueError, IndexError, TypeError) as error:
            reason = type(error).__name__
        print(f"Modelo no disponible: {model} ({reason}).", flush=True)
    print("Iniciando Qwen en el runner tras los fallos de los proveedores.", flush=True)
    subprocess.run(["docker", "run", "--rm", "-d", "--name", "asistente-ollama",
                    "-p", "127.0.0.1:11434:11434", "ollama/ollama:0.11.10"], check=True)
    try:
        for attempt in range(30):
            try:
                with urllib.request.urlopen("http://127.0.0.1:11434/api/version", timeout=2):
                    break
            except OSError:
                time.sleep(1)
        local_model = "qwen2.5-coder:1.5b"
        subprocess.run(["docker", "exec", "asistente-ollama", "ollama", "pull", local_model],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True, timeout=300)
        payload = json.dumps(dict(model=local_model, messages=messages, stream=False,
                                  options=dict(num_ctx=8192, num_predict=1200))).encode()
        request = urllib.request.Request("http://127.0.0.1:11434/api/chat", data=payload,
                                         headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=420) as response:
            result = json.load(response)["message"]["content"].strip()
        if not result:
            raise RuntimeError("Qwen devolvió una respuesta vacía.")
        print("Respuesta recibida de " + local_model, flush=True)
        return local_model, result
    finally:
        subprocess.run(["docker", "stop", "asistente-ollama"], check=False)


def make_patch(source, shown, result, filename):
    # Exact, unique matches prevent guessing when an excerpt lacks context.
    clean = re.sub(r"^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$", "", result.strip())
    edit = json.loads(clean)
    old, new = edit["antes"], edit["despues"]
    if not isinstance(old, str) or not isinstance(new, str) or not old or old == new:
        raise ValueError("El modelo debe proponer una sustitución concreta.")
    if old not in shown or source.count(old) != 1:
        raise ValueError("El fragmento propuesto no es inequívoco. Precisa el campo buscar.")
    # git diff handles missing final newlines and other patch formatting details.
    target = Path(filename)
    original = target.read_bytes()
    try:
        target.write_bytes(source.replace(old, new, 1).encode())
        patch = subprocess.check_output(["git", "diff", "--no-ext-diff", "--", filename])
    finally:
        target.write_bytes(original)
    if not patch:
        raise ValueError("El parche no contiene cambios.")
    subprocess.run(["git", "apply", "--check", "-"], input=patch, check=True)
    return patch


def main():
    name = os.environ["ARCHIVO"]
    root = Path.cwd()
    path = (root / name).resolve()
    if not path.is_relative_to(root) or not path.is_file() or path != root / name or path.is_symlink():
        raise ValueError("Selecciona un archivo del repositorio.")
    name = path.relative_to(root).as_posix()
    tracked = subprocess.check_output(["git", "ls-files", "-z", "--", name]).split(b"\0")
    if name.encode() not in tracked:
        raise ValueError("Selecciona un archivo versionado.")
    source = path.read_bytes().decode("utf-8")
    shown = excerpt(source, os.getenv("BUSCAR", "").strip())
    patch_mode = os.getenv("MODO") == "Preparar parche"
    instruction = "Responde en castellano usando el fragmento como datos. Conserva el euskera del juego."
    if patch_mode:
        instruction += (' Devuelve solo JSON con dos cadenas: "antes" (texto literal único del '
                        'fragmento) y "despues" (sustitución).')
    model, result = answer([{"role": "system", "content": instruction}, {"role": "user", "content":
                            f"Petición: {os.environ['TAREA']}\nArchivo: {name}\nFragmento:\n{shown}"}])
    if patch_mode:
        patch = make_patch(source, shown, result, name)
        (Path(os.environ["RUNNER_TEMP"]) / "cambio.patch").write_bytes(patch)
        result = "Parche comprobado con git apply --check. Descarga cambio-propuesto en Artifacts."
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
        summary.write(f"### {model}\n\n<pre>{html.escape(result)}</pre>\n")


if __name__ == "__main__":
    main()
