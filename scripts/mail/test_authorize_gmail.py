import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest import mock
from urllib import error, parse, request

spec = importlib.util.spec_from_file_location('setup_gmail', Path(__file__).with_name('authorize-gmail.py'))
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)


class AuthorizationTests(unittest.TestCase):
    def test_loopback_requires_state_and_pkce(self):
        results = []
        threads = []
        def browser(url):
            args = parse.parse_qs(parse.urlsplit(url).query)
            self.assertEqual(args['code_challenge_method'], ['S256'])
            self.assertEqual(args['code_challenge'], ['8Dw_rXYDuMBDOofOjlxvMNEALsULmI6c47hS_o9Dkqg'])
            self.assertEqual(args['access_type'], ['offline'])
            callback = args['redirect_uri'][0]
            self.assertEqual(parse.urlsplit(callback).hostname, '127.0.0.1')
            self.assertEqual(parse.urlsplit(callback).path, '')
            def visit():
                local = request.build_opener(request.ProxyHandler({}))
                try:
                    local.open(callback + '?code=fixture&state=wrong').close()
                except error.HTTPError as exc:
                    results.append(exc.code)
                with local.open(callback + '?' + parse.urlencode({'code': 'fixture', 'state': args['state'][0]})) as page:
                    results.append(page.status)
            threads.append(threading.Thread(target=visit))
            threads[-1].start()
            return True
        with mock.patch.object(setup.shutil, 'which', return_value=None), mock.patch.object(setup.webbrowser, 'open', browser):
            self.assertEqual(setup.receive_code('client', 'fixture-verifier')[0], 'fixture')
        threads[0].join()
        self.assertEqual(results, [400, 200])

    def test_checks_google_identity_and_scopes_before_saving_credentials(self):
        tokens = {'access_token': 'access', 'refresh_token': 'refresh', 'scope': ' '.join(setup.SCOPES)}
        client = mock.Mock()
        client.read_text.return_value = json.dumps({'installed': {'client_id': 'id', 'client_secret': 'secret'}})
        for email, verified, scope, permitted in [
            (setup.MAILBOX, True, tokens['scope'], True),
            ('different@example.com', True, tokens['scope'], False),
            (setup.MAILBOX, False, tokens['scope'], False),
            (setup.MAILBOX, True, tokens['scope'] + ' https://mail.google.com/', False),
        ]:
            with self.subTest(email=email, scope=scope, verified=verified):
                responses = [io.BytesIO(json.dumps({**tokens, 'scope': scope}).encode()),
                             io.BytesIO(json.dumps({'email': email, 'email_verified': verified}).encode())]
                with mock.patch.object(setup, 'receive_code', return_value=('code', 'loopback')), mock.patch.object(setup.GOOGLE, 'open', side_effect=responses):
                    if permitted:
                        self.assertEqual(setup.authorize(client), dict(zip(setup.KEYS, ['id', 'secret', 'refresh'])))
                    else:
                        with self.assertRaises(setup.SetupError):
                            setup.authorize(client)

    def test_protects_files_and_stages_only_the_three_secrets_via_stdin(self):
        secrets = dict(zip(setup.KEYS, ['client-fixture', 'secret-fixture', 'refresh-fixture']))
        with tempfile.TemporaryDirectory() as home, mock.patch.object(Path, 'home', return_value=Path(home)):
            directory = setup.private_directory()
            self.assertEqual(directory.stat().st_mode & 0o777, 0o700)
            path = directory / 'credentials.json'
            setup.save_credentials(path, secrets)
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            with mock.patch.object(setup.subprocess, 'run') as cli, contextlib.redirect_stdout(io.StringIO()) as out:
                setup.stage_credentials(path)
                self.assertIn(setup.PROJECT, cli.call_args_list[0].args[0])
                self.assertEqual(len(cli.call_args_list), 4)
                for call, (key, value) in zip(cli.call_args_list[1:], secrets.items()):
                    args = call.args[0]
                    self.assertIn('--stdin', args)
                    self.assertIn('--skip-deploys', args)
                    self.assertIn(setup.ENVIRONMENT, args)
                    self.assertIn(setup.SERVICE, args)
                    self.assertIn(key, args)
                    self.assertNotIn(value, args)
                    self.assertEqual(call.kwargs['input'], value.encode())
                    self.assertNotIn(value, out.getvalue())
            path.chmod(0o644)
            with self.assertRaises(setup.SetupError):
                setup.stage_credentials(path)
