"""Serve the SALT Viewer on loopback and cache its public datasets on demand."""

import argparse
import gzip
from http.client import HTTPException
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import tempfile
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parent
DOCS = ROOT / "docs"
CACHE = ROOT / ".cache"
VIEWER_REV = "37328919100527ad25859f8ca8f6fb8d984cf784"
TRACE_REV = "2eba8f3771e8fbcc0f49f6cbbfd2111b939a117a"
VIEWER = f"https://raw.githubusercontent.com/SALT-NLP/agent-collusion-website/{VIEWER_REV}/docs"
TRACES = f"https://huggingface.co/datasets/SALT-NLP/agent-collusion/resolve/{TRACE_REV}/traces"
DATA_ROUTE = re.compile(r"/data/(viewer|context)/([a-z0-9_-]+)/(rep[0-9]{3}\.json\.gz)")


def read_catalog():
    data = json.loads((DOCS / "data/index.json").read_bytes())
    return {
        (c["id"], f"rep{r['s']:03d}.json.gz"): (c["experiment"], r["id"], r["n"])
        for r in data["runs"]
        for c in [data["conditions"][r["c"]]]
    }


def fetch_bundle(url, target, run_id, expected_count, kind):
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.is_file():
        return
    request = Request(url, headers={"User-Agent": "MAS-Collusion-local-SALT-Viewer"})
    last_error = None
    for _ in range(2):
        try:
            with tempfile.TemporaryDirectory(dir=target.parent) as work:
                staged = Path(work) / target.name
                with urlopen(request, timeout=25) as response, staged.open("wb") as out:
                    while chunk := response.read(256 * 1024):
                        out.write(chunk)
                with gzip.open(staged, "rt", encoding="utf-8") as contents:
                    data = json.load(contents)
                if kind == "context":
                    valid = data.get("run_id") == run_id and len(data["results"]) == expected_count
                else:
                    valid = len(data["episodes"]) == expected_count
                if not valid:
                    raise ValueError("SALT bundle does not match the index")
                staged.replace(target)
                return
        except HTTPError as error:
            if 400 <= error.code < 500 and error.code not in (408, 429):
                raise
            last_error = error
        except (OSError, HTTPException, EOFError, ValueError, KeyError) as error:
            last_error = error
    raise last_error


class ViewerHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DOCS, **kwargs)

    def do_GET(self):
        path = urlsplit(self.path).path
        route = DATA_ROUTE.fullmatch(path)
        if not route:
            return super().do_GET()
        kind, condition, filename = route.groups()
        match = self.server.catalog.get((condition, filename))
        if match is None:
            self.send_error(404, "Trace is absent from the published SALT index")
            return
        experiment, run_id, count = match
        filename_path = f"{condition}/{filename}"
        revision = VIEWER_REV if kind == "viewer" else TRACE_REV
        target = CACHE / kind / revision / filename_path
        url = (f"{VIEWER}/data/viewer/{filename_path}" if kind == "viewer"
               else f"{TRACES}/{experiment}/{filename_path}?download=true")
        try:
            fetch_bundle(url, target, run_id, count, kind)
        except (OSError, HTTPException, EOFError, ValueError, KeyError):
            self.send_error(502, "Could not load the published SALT bundle. Please retry.")
            return
        with target.open("rb") as stream:
            self.send_response(200)
            self.send_header("Content-Type", "application/gzip")
            self.send_header("Content-Length", str(target.stat().st_size))
            self.end_headers()
            self.copyfile(stream, self.wfile)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8068)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), ViewerHandler) as server:
        server.catalog = read_catalog()
        print(f"SALT Viewer · http://127.0.0.1:{server.server_port}/#/explore", flush=True)
        server.serve_forever()
