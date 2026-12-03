"""Local dev server with live reload.

    python3 tools/serve.py        # serves the repo at http://localhost:4173
    python3 tools/serve.py 4174   # another port (or PORT=4174)

Serves the repo folder like `python3 -m http.server`, with no caching, and
refreshes open pages when a file changes: an edited .css file is swapped in
place (the page keeps its state, e.g. a survey half filled in); any other
change reloads the page. Local only: tools/ isn't uploaded to Vercel.
"""

import http.server
import os
import sys
import threading
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get('PORT') or (sys.argv[1] if len(sys.argv) > 1 else 4173))
POLL_SECONDS = 0.3

# Added before </body> in every HTML page served.
CLIENT = b"""<script>/* live reload (tools/serve.py, local only) */
(() => {
  const es = new EventSource('/__livereload');
  es.onmessage = (e) => {
    if (e.data !== 'css') return location.reload();
    for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
      const url = new URL(link.href);
      if (url.origin !== location.origin) continue;
      url.searchParams.set('livereload', Date.now());
      link.href = url.href;
    }
  };
})();
</script>
"""

changed = threading.Condition()
version = 0      # bumped on every change
change_kind = ''  # 'css' when only stylesheets changed, else 'reload'


def snapshot():
    """Modification times of every file in the repo, skipping dot folders."""
    times = {}
    for folder, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if not d.startswith('.')]
        for name in files:
            if name.startswith('.'):
                continue
            path = os.path.join(folder, name)
            try:
                times[path] = os.stat(path).st_mtime_ns
            except OSError:
                pass
    return times


def watch():
    global version, change_kind
    before = snapshot()
    while True:
        time.sleep(POLL_SECONDS)
        now = snapshot()
        if now == before:
            continue
        paths = {p for p in now.keys() | before.keys() if now.get(p) != before.get(p)}
        before = now
        with changed:
            version += 1
            change_kind = 'css' if all(p.endswith('.css') for p in paths) else 'reload'
            changed.notify_all()
        names = ', '.join(sorted(os.path.relpath(p, ROOT) for p in paths))
        print(f'[livereload] {change_kind}: {names}', flush=True)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_GET(self):
        if self.path == '/__livereload':
            return self.stream_changes()
        path = self.translate_path(self.path)
        if os.path.isdir(path) and self.path.split('?')[0].endswith('/'):
            path = os.path.join(path, 'index.html')
        if path.endswith('.html') and os.path.isfile(path):
            return self.send_html(path)
        return super().do_GET()

    def send_html(self, path):
        with open(path, 'rb') as f:
            body = f.read()
        i = body.lower().rfind(b'</body>')
        body = body[:i] + CLIENT + body[i:] if i != -1 else body + CLIENT
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def stream_changes(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.end_headers()
        with changed:
            seen = version
        try:
            while True:
                with changed:
                    changed.wait_for(lambda: version != seen, timeout=15)
                    news, kind = version != seen, change_kind
                    seen = version
                # a comment line every 15s keeps the connection open and
                # notices when the tab has gone away
                self.wfile.write(f'data: {kind}\n\n'.encode() if news else b': ping\n\n')
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, format, *args):
        if '/__livereload' not in self.requestline:
            super().log_message(format, *args)


if __name__ == '__main__':
    threading.Thread(target=watch, daemon=True).start()
    server = http.server.ThreadingHTTPServer(('', PORT), Handler)
    print(f'Serving {ROOT} at http://localhost:{PORT} (live reload on)', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
