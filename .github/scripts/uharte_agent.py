"""Review-gated UHARTE coding agent. GitHub Models first, free local Ollama fallback."""
import json, os, re, subprocess, time, urllib.error, urllib.request
from pathlib import Path
API="https://models.github.ai/inference/chat/completions"
MODEL="openai/gpt-4.1-mini"
LOCAL="qwen2.5-coder:1.5b"
LOCAL_READY=False

def local_start():
    global LOCAL_READY
    if LOCAL_READY:return
    subprocess.run(["docker","run","--rm","-d","--name","uharte-ollama","-p","127.0.0.1:11434:11434","ollama/ollama:0.11.10"],check=True,stdout=subprocess.DEVNULL)
    try:
        for _ in range(60):
            try:
                with urllib.request.urlopen("http://127.0.0.1:11434/api/version",timeout=2):break
            except OSError:time.sleep(1)
        subprocess.run(["docker","exec","uharte-ollama","ollama","pull",LOCAL],check=True,timeout=600,stdout=subprocess.DEVNULL)
        LOCAL_READY=True
    except Exception:
        subprocess.run(["docker","stop","uharte-ollama"],check=False,stdout=subprocess.DEVNULL)
        raise

def ask(token, role, prompt, limit=1200):
    body=json.dumps({"model":MODEL,"messages":[{"role":"system","content":role},{"role":"user","content":prompt}],"temperature":0.2,"max_tokens":limit}).encode()
    if token:
        req=urllib.request.Request(API,data=body,headers={"Authorization":"Bearer "+token,"Content-Type":"application/json","Accept":"application/json"})
        try:
            with urllib.request.urlopen(req,timeout=90) as r: raw=r.read()
            if raw:
                data=json.loads(raw); answer=data["choices"][0]["message"]["content"]
                if isinstance(answer,str) and answer.strip():return answer.strip()
            print("GitHub Models returned an empty body; using local Ollama.",flush=True)
        except (urllib.error.HTTPError,urllib.error.URLError,TimeoutError,KeyError,ValueError) as e:
            print("GitHub Models unavailable ("+type(e).__name__+"); using local Ollama.",flush=True)
    local_start()
    payload=json.dumps({"model":LOCAL,"messages":[{"role":"system","content":role},{"role":"user","content":prompt}],"stream":False,"options":{"num_ctx":8192,"num_predict":limit}}).encode()
    req=urllib.request.Request("http://127.0.0.1:11434/api/chat",data=payload,headers={"Content-Type":"application/json"})
    with urllib.request.urlopen(req,timeout=420) as r:data=json.load(r)
    answer=data.get("message",{}).get("content","")
    if not answer.strip():raise RuntimeError("Local model returned an empty response")
    return answer.strip()

def json_reply(raw):
    raw=re.sub(r"^\x60{3}(?:json)?\s*|\s*\x60{3}$","",raw.strip())
    return json.loads(raw)

def run(cmd,cwd,env=None):subprocess.run(cmd,cwd=cwd,env=env,check=True)

def main():
    token=os.getenv("GH_MODELS_TOKEN","")
    repo=Path(os.environ["REPO_PATH"]).resolve()
    source=repo/"ai-studio/prototypes/uharte/game.js"
    if not source.is_file():raise RuntimeError("UHARTE game.js not found")
    original=source.read_text()
    task=os.getenv("STUDIO_TASK") or ("Review the current UHARTE vertical slice. Choose exactly one small, high-value improvement to controls, encounter readability, movement feel, accessibility or mobile usability. Do not invent new story eras or change Sorgin's identity.")
    design=ask(token,"You are the gameplay director of an original Basque game studio. Return a concise implementation task with measurable acceptance criteria. No generic ideas.","TASK:\n"+task+"\nCURRENT SOURCE (first 12000 chars):\n"+original[:12000],700)
    coder=ask(token,"You are a senior JavaScript gameplay engineer. Return ONLY JSON with keys before, after, summary. before must be an exact unique substring from source. after replaces it. One small self-contained change only. No dependencies, network calls, eval, Function, dynamic imports, script tags, HTML injection or storage. Preserve mobile support. If unsafe, return empty before and after.","TASK:\n"+design+"\nSOURCE:\n"+original,1800)
    patch=json_reply(coder);before,after=patch.get("before"),patch.get("after")
    if not isinstance(before,str) or not isinstance(after,str) or not before or before==after:
        print("No safe patch proposed; no changes made.");return
    if len(before)>6000 or len(after)>6000 or original.count(before)!=1:raise RuntimeError("Patch is too large or target is not a unique exact match")
    if any(x in after for x in ["<script","</script","eval(","new Function","fetch(","XMLHttpRequest","import("]):raise RuntimeError("Patch contains a forbidden dynamic or network operation")
    reviewer=ask(token,"You are an independent QA reviewer. Return ONLY JSON {approved:boolean,reason:string}. Reject risky, destructive, scope-expanding or untestable changes. Approve only a clear small improvement preserving mobile controls.","DESIGN TASK:\n"+design+"\nPATCH SUMMARY:\n"+str(patch.get("summary",""))+"\nBEFORE:\n"+before+"\nAFTER:\n"+after,300)
    verdict=json_reply(reviewer)
    if verdict.get("approved") is not True:print("QA rejected patch: "+str(verdict.get("reason","no reason")));return
    source.write_text(original.replace(before,after,1))
    try:
        run(["node","--check","ai-studio/prototypes/uharte/game.js"],repo)
        run(["python","ai-studio/prototypes/uharte/validate.py"],repo)
        diff=subprocess.check_output(["git","diff","--","ai-studio/prototypes/uharte/game.js"],cwd=repo,text=True)
        if not diff.strip():raise RuntimeError("Empty diff")
        branch="studio/uharte-"+os.getenv("GITHUB_RUN_ID","manual")
        run(["git","config","user.name","github-actions[bot]"],repo)
        run(["git","config","user.email","41898282+github-actions[bot]@users.noreply.github.com"],repo)
        run(["git","checkout","-b",branch],repo);run(["git","add","ai-studio/prototypes/uharte/game.js"],repo)
        run(["git","commit","-m","Studio AI: improve UHARTE vertical slice"],repo);run(["git","push","origin",branch],repo)
        env=os.environ.copy();env["GH_TOKEN"]=os.environ["GITHUB_TOKEN"]
        body="## Studio AI proposal\n\n"+str(patch.get("summary","Gameplay improvement"))+"\n\n**Design task:** "+design+"\n\n**QA:** "+str(verdict.get("reason","Approved"))+"\n\nAutomated syntax and static validation passed. Human review required; no public deployment is performed."
        run(["gh","pr","create","--repo","euskarazgames/euskaraz-games-online","--base","ai-studio","--head",branch,"--title","Studio AI: UHARTE gameplay improvement","--body",body],repo,env)
        print("Reviewable UHARTE pull request created.")
    except Exception:
        source.write_text(original);raise
    finally:
        if LOCAL_READY:subprocess.run(["docker","stop","uharte-ollama"],check=False,stdout=subprocess.DEVNULL)

if __name__=="__main__":main()
