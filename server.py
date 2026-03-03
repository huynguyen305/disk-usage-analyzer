"""
Disk Usage Analyzer — Python HTTP Server
Zero external dependencies. Uses Python's built-in http.server module.
Run with: python server.py
"""

import http.server
import json
import os
import urllib.parse
import socketserver
import threading
import sys

PORT = 3000
PUBLIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'public')


def get_dir_size(dir_path):
    """Recursively compute total size and file count for a directory."""
    total_size = 0
    file_count = 0
    try:
        for entry in os.scandir(dir_path):
            try:
                if entry.is_file(follow_symlinks=False):
                    total_size += entry.stat(follow_symlinks=False).st_size
                    file_count += 1
                elif entry.is_dir(follow_symlinks=False):
                    sub_size, sub_count = get_dir_size(entry.path)
                    total_size += sub_size
                    file_count += sub_count
            except (PermissionError, OSError):
                pass
    except (PermissionError, OSError):
        pass
    return total_size, file_count


def scan_directory(target_path):
    """Scan immediate subfolders of target_path and compute their sizes."""
    resolved = os.path.abspath(target_path)

    if not os.path.isdir(resolved):
        return None, f'"{resolved}" is not a directory.'

    items = []
    loose_size = 0
    loose_count = 0
    subfolder_count = 0

    try:
        entries = list(os.scandir(resolved))
    except (PermissionError, OSError) as e:
        return None, f'Cannot access "{resolved}": {e}'

    for entry in entries:
        try:
            if entry.is_dir(follow_symlinks=False):
                subfolder_count += 1
                size, fcount = get_dir_size(entry.path)
                items.append({
                    'name': entry.name,
                    'path': entry.path,
                    'size': size,
                    'fileCount': fcount,
                })
            elif entry.is_file(follow_symlinks=False):
                loose_size += entry.stat(follow_symlinks=False).st_size
                loose_count += 1
        except (PermissionError, OSError):
            pass

    if loose_count > 0:
        items.append({
            'name': '(files in root)',
            'path': resolved,
            'size': loose_size,
            'fileCount': loose_count,
        })

    # Sort by size descending
    items.sort(key=lambda x: x['size'], reverse=True)

    total_size = sum(i['size'] for i in items)
    total_files = sum(i['fileCount'] for i in items)

    result = {
        'scannedPath': resolved,
        'totalSize': total_size,
        'totalFolders': subfolder_count,
        'totalFiles': total_files,
        'items': items,
    }
    return result, None


class DiskAnalyzerHandler(http.server.SimpleHTTPRequestHandler):
    """HTTP handler that serves static files and the /api/scan endpoint."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=PUBLIC_DIR, **kwargs)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)

        if parsed.path == '/api/scan':
            self.handle_scan(parsed)
        else:
            super().do_GET()

    def handle_scan(self, parsed):
        params = urllib.parse.parse_qs(parsed.query)
        target = params.get('path', [None])[0]

        if not target:
            self.send_json(400, {'error': 'Missing "path" query parameter.'})
            return

        result, error = scan_directory(target)
        if error:
            self.send_json(400, {'error': error})
        else:
            self.send_json(200, result)

    def send_json(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', len(body))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        # Suppress default logging for cleaner output
        pass


class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    """Handle requests in separate threads for concurrent scanning."""
    daemon_threads = True


def main():
    server = ThreadedHTTPServer(('', PORT), DiskAnalyzerHandler)
    print(f'✨ Disk Usage Analyzer running at http://localhost:{PORT}')
    print(f'   Press Ctrl+C to stop')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nShutting down...')
        server.shutdown()


if __name__ == '__main__':
    main()
