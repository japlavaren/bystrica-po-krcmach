"""Serve the game at http://127.0.0.1:8790/ without browser caching."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class NoCacheHandler(SimpleHTTPRequestHandler):
    """Static file handler that forbids caching, so edits show after a reload."""

    def end_headers(self) -> None:
        """Add the no-store header to every response."""
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    handler = partial(NoCacheHandler, directory=str(Path(__file__).parent))
    ThreadingHTTPServer(("127.0.0.1", 8790), handler).serve_forever()
