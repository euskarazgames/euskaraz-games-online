"""Review-gated GitHub Models coding agent for the UHARTE prototype."""
import json, os, re, subprocess, sys, urllib.request
from pathlib import Path

API="https://models.github.ai/inference/chat/completions"
MODEL="openai/gpt-4.1-mini"

def ask(token, role, prompt, limit=1200):
    body=json.dumps({"model":MODEL,"messages":[
      {"role":"system","content":role},
      {"role":"user","content":prompt}
    ],"temperature":0.2,"max_tokens":limit}).encode()
    req=urllib.request.Request(API,data=body,headers={
      "Authorization":"Bearer "+token,"Content-Type":"application/json"})
    with urllib.request.urlopen(req,timeout=90) as r:
      data=json.load(r)
    answer=data["choices"][0]["message"]["content"]
    if not isinstance(answer,str) or not answer.strip():
      raise RuntimeError("The model returned an empty response")
    return answer.strip()

def json_reply(raw):
    raw=re.sub(r"^\x60{3}(?:json)?\s*|\s*\x60{3}$","",raw.strip())
    return json.loads(raw)

def run(cmd,cwd,env=None):
    subprocess.run(cmd,cwd=cwd,env=env,check=True)

def main():
    token=os.environ["GH_MODELS_TOKEN"]
    repo=Path(os.environ["REPO_PATH"]).resolve()
    source=repo/"ai-studio/prototypes/uharte/game.js"
    if not source.is_file(): raise RuntimeError("UHARTE game.js not found")
    original=source.read_text()
    task=os.getenv("STUDIO_TASK") or (
      "Review the current UHARTE vertical slice. Choose exactly one small, high-value "
      "improvement to controls, encounter readability, movement feel, accessibility, "
      "or mobile usability. Do not invent new story eras or change Sorgin's identity.")
    design=ask(token,
      "You are the gameplay director of an original Basque game studio. Read the current source and task. "
      "Return a concise implementation task with acceptance criteria. No generic ideas.",
      "TASK:\n"+task+"\nCURRENT SOURCE (first 12000 chars):\n"+original[:12000],700)
    coder=ask(token,
      "You are a senior JavaScript gameplay engineer. Return ONLY valid JSON with keys "
      "before, after, summary. before must be an exact unique substring from the supplied source. "
      "after replaces it. Make one small self-contained change only. Do not add dependencies, network "
      "calls, eval, Function, dynamic imports, script tags, HTML injection, or storage. Preserve "
      "mobile support and all existing gameplay. If a safe improvement is not possible, return "
      "{\"before\":\"\",\"after\":\"\",\"summary\":\"no safe patch\"}.",
      "TASK:\n"+design+"\nSOURCE:\n"+original,1800)
    patch=json_reply(coder)
    before,after=patch.get("before"),patch.get("after")
    if not isinstance(before,str) or not isinstance(after,str) or not before or before==after:
      print("No safe patch proposed; no changes made."); return
    if len(before)>6000 or len(after)>6000 or original.count(before)!=1:
      raise RuntimeError("Patch is too large or the target is not a unique exact match")
    forbidden=["<script","</script","eval(","new Function","fetch(","XMLHttpRequest","import("]
    if any(x in after for x in forbidden):
      raise RuntimeError("Patch contains a forbidden dynamic or network operation")
    reviewer=ask(token,
      "You are an independent QA reviewer. Return ONLY JSON {approved:boolean,reason:string}. "
      "Reject syntax-risky, scope-expanding, destructive, insecure, or untestable changes. "
      "Approve only a small clear improvement that preserves mobile controls and existing features.",
      "DESIGN TASK:\n"+design+"\nPATCH SUMMARY:\n"+str(patch.get("summary",""))+
      "\nBEFORE:\n"+before+"\nAFTER:\n"+after,300)
    verdict=json_reply(reviewer)
    if verdict.get("approved") is not True:
      print("QA rejected patch: "+str(verdict.get("reason","no reason"))); return
    source.write_text(original.replace(before,after,1))
    try:
      run(["node","--check","ai-studio/prototypes/uharte/game.js"],repo)
      run(["python","ai-studio/prototypes/uharte/validate.py"],repo)
      diff=subprocess.check_output(["git","diff","--","ai-studio/prototypes/uharte/game.js"],cwd=repo,text=True)
      if not diff.strip(): raise RuntimeError("Empty diff")
      branch="studio/uharte-"+os.getenv("GITHUB_RUN_ID","manual")
      run(["git","config","user.name","github-actions[bot]"],repo)
      run(["git","config","user.email","41898282+github-actions[bot]@users.noreply.github.com"],repo)
      run(["git","checkout","-b",branch],repo)
      run(["git","add","ai-studio/prototypes/uharte/game.js"],repo)
      run(["git","commit","-m","Studio AI: improve UHARTE vertical slice"],repo)
      run(["git","push","origin",branch],repo)
      env=os.environ.copy()
      env["GH_TOKEN"]=os.environ["GITHUB_TOKEN"]
      body="## Studio AI proposal\n\n"+str(patch.get("summary","Small gameplay improvement"))+"\n\n**Design task:** "+design+"\n\n**QA:** "+str(verdict.get("reason","Approved"))+"\n\nAutomated syntax and static validation passed. Human review required; no public deployment is performed."
      run(["gh","pr","create","--repo","euskarazgames/euskaraz-games-online",
           "--base","ai-studio","--head",branch,"--title","Studio AI: UHARTE gameplay improvement",
           "--body",body],repo,env)
      print("Reviewable UHARTE pull request created.")
    except Exception:
      source.write_text(original)
      raise

if __name__=="__main__": main()
