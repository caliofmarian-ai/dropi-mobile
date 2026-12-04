#!/usr/bin/env python3
"""Authorize the DROPi Gmail sender on the mailbox owner's device."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import stat
import subprocess
import sys
import tempfile
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib import error, parse, request
import webbrowser

MAILBOX = 'dropi.deliveries@gmail.com'
SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send'
SCOPES = {'openid', 'email', SEND_SCOPE}
PROJECT = 'dcd6151d-9ee2-49e3-ac77-7cbc32274a70'
ENVIRONMENT = 'd4e87fbe-3281-4208-ae0b-6d97783b3d89'
SERVICE = 'cfc2ec07-4955-4232-9ca1-0f3d056cf1a1'
KEYS = ('GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN')


class SetupError(Exception):
    pass


class RejectRedirects(request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


GOOGLE = request.build_opener(RejectRedirects)


def private_directory():
    directory = Path.home() / '.dropi-gmail'
    directory.mkdir(mode=0o700, exist_ok=True)
    info = directory.lstat()
    if (not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid()
            or stat.S_IMODE(info.st_mode) != 0o700
            or any((p / '.git').exists() for p in (directory, *directory.parents))):
        raise SetupError('Use a private home folder outside any Git checkout (directory mode 0700).')
    return directory


def receive_code(client_id, verifier):
    state = secrets.token_urlsafe(32)
    result = {}

    class Callback(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass  # URLs contain authorization codes.

        def do_GET(self):
            url = parse.urlsplit(self.path)
            query = parse.parse_qs(url.query)
            if url.path != '/callback' or query.get('state') != [state]:
                self.send_error(400)
                return
            if len(query.get('code', [])) == 1 and 'error' not in query:
                result['code'] = query['code'][0]
            else:
                result['denied'] = True
            self.send_response(200)
            self.send_header('Content-Type', 'text/plain; charset=UTF-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Referrer-Policy', 'no-referrer')
            self.end_headers()
            self.wfile.write(b'Return to the DROPi terminal to see the result.')

    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip('=')
    with HTTPServer(('127.0.0.1', 0), Callback) as server:
        redirect = f'http://127.0.0.1:{server.server_port}/callback'
        url = 'https://accounts.google.com/o/oauth2/v2/auth?' + parse.urlencode({
            'client_id': client_id, 'redirect_uri': redirect, 'response_type': 'code',
            'scope': ' '.join(sorted(SCOPES)), 'access_type': 'offline', 'prompt': 'consent',
            'login_hint': MAILBOX, 'state': state, 'code_challenge': challenge, 'code_challenge_method': 'S256',
        })
        opener = shutil.which('termux-open-url')
        if opener:
            opened = subprocess.run([opener, url], check=False).returncode == 0
        else:
            opened = webbrowser.open(url)
        if not opened:
            print('Open this consent URL in a browser on this device:', url)
        print('Waiting for consent from', MAILBOX, flush=True)
        server.timeout = 1
        deadline = time.monotonic() + 300
        while not result and time.monotonic() < deadline:
            server.handle_request()
    if 'code' not in result:
        raise SetupError('Consent was declined or timed out.')
    return result['code'], redirect


def authorize(client_file):
    client = json.loads(client_file.read_text()).get('installed', {})
    if not client.get('client_id') or not client.get('client_secret'):
        raise SetupError('Select the JSON file for a Google Desktop OAuth client.')
    verifier = secrets.token_urlsafe(64)
    code, redirect = receive_code(client['client_id'], verifier)
    values = dict(client_id=client['client_id'], client_secret=client['client_secret'], code=code,
                  redirect_uri=redirect, grant_type='authorization_code', code_verifier=verifier)
    with GOOGLE.open('https://oauth2.googleapis.com/token', parse.urlencode(values).encode(), timeout=20) as res:
        tokens = json.load(res)
    scopes = set(tokens.get('scope', '').replace('https://www.googleapis.com/auth/userinfo.email', 'email').split())
    if scopes != SCOPES or not tokens.get('refresh_token'):
        raise SetupError('Google did not grant the required send and identity permissions with offline access.')
    req = request.Request('https://openidconnect.googleapis.com/v1/userinfo',
                          headers={'Authorization': 'Bearer ' + tokens['access_token']})
    with GOOGLE.open(req, timeout=20) as res:
        account = json.load(res)
    if account.get('email') != MAILBOX or account.get('email_verified') is not True:
        raise SetupError('Google did not confirm the intended DROPi mailbox.')
    return dict(zip(KEYS, (client['client_id'], client['client_secret'], tokens['refresh_token'])))


def save_credentials(path, credentials):
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, delete=False) as out:
        temporary = Path(out.name)
        try:
            json.dump(credentials, out)
            out.flush()
            os.fsync(out.fileno())
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)


def stage_credentials(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o600:
        raise SetupError('The credential file must be owned by this user with mode 0600.')
    credentials = json.loads(path.read_text())
    if any(not isinstance(credentials.get(key), str) or not credentials[key] for key in KEYS):
        raise SetupError('Incomplete DROPi Gmail credential file.')
    with tempfile.TemporaryDirectory() as work:
        target = ['--environment', ENVIRONMENT, '--service', SERVICE]
        subprocess.run(['railway', 'link', '--project', PROJECT, *target, '--json'], cwd=work,
                       check=True, stdout=subprocess.DEVNULL)
        for key in KEYS:
            subprocess.run(['railway', 'variable', 'set', key, '--stdin', '--skip-deploys', *target],
                           cwd=work, input=credentials[key].encode(), check=True,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print('Staged three credentials in DROPi / production / dropi-mobile. The sender selection is unchanged.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument('--client', type=Path, help='Downloaded Google Desktop client JSON for the DROPi project')
    action.add_argument('--stage', action='store_true', help='Stage the saved credentials in Railway without deploying')
    args = parser.parse_args()
    path = private_directory() / 'credentials.json'
    if args.client:
        save_credentials(path, authorize(args.client))
        print(f'Authorized {MAILBOX}. Private credentials saved to {path}.')
    else:
        stage_credentials(path)


if __name__ == '__main__':
    try:
        main()
    except SetupError as exc:
        sys.exit(str(exc))
    except error.HTTPError as exc:
        sys.exit(f'Google authorization request failed (HTTP {exc.code}).')
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as exc:
        # Do not log provider response bodies, JSON, arguments, or credential values.
        sys.exit(f'DROPi setup stopped ({type(exc).__name__}). Check client type, account, consent and Railway CLI login.')
