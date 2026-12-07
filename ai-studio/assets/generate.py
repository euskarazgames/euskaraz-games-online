import argparse,json,os
from pathlib import Path
from gradio_client import Client,handle_file
p=argparse.ArgumentParser()
p.add_argument("--provider",choices=["trellis","triposr"],default="triposr")
p.add_argument("--endpoint")
p.add_argument("--image")
p.add_argument("--args",default="{}")
a=p.parse_args()
cfg=json.loads(Path("assets/providers.json").read_text())
client=Client(cfg["providers"][a.provider],token=os.getenv("HF_TOKEN") or None)
if not a.endpoint:
    client.view_api()
else:
    args=json.loads(a.args)
    if a.image:
        args["image"]=handle_file(a.image)
    result=client.predict(api_name=a.endpoint,**args)
    Path("generated").mkdir(exist_ok=True)
    import shutil
    def collect(v):
        if isinstance(v,str) and Path(v).is_file():
            shutil.copy2(v,Path("generated")/Path(v).name)
        elif isinstance(v,(list,tuple)):
            for x in v: collect(x)
        elif isinstance(v,dict):
            for x in v.values(): collect(x)
    collect(result)
    if not any(Path("generated").glob("*.glb")):
        raise RuntimeError("No GLB generated; use Blender fallback")
