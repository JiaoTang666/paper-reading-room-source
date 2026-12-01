"""Translate a local PDF with PDFMathTranslate and an ephemeral API configuration.

The parent passes credentials through stdin. No provider configuration or translated
text is deliberately written to PDFMathTranslate's persistent configuration/cache.
"""
import collections
import json
import re
import socket
import sys
import threading
import urllib.error

failure_code = 'SETUP'


class FormulaMismatch(ValueError):
    pass


def classify_error(error):
    if isinstance(error, FormulaMismatch):
        return 'FORMULA'
    if isinstance(error, urllib.error.HTTPError):
        return {400: 'BAD_REQUEST', 401: 'AUTH', 403: 'AUTH', 404: 'NOT_FOUND', 429: 'RATE_LIMIT'}.get(error.code, 'SERVICE')
    if isinstance(error, (TimeoutError, socket.timeout)):
        return 'TIMEOUT'
    if isinstance(error, urllib.error.URLError):
        return 'TIMEOUT' if isinstance(error.reason, (TimeoutError, socket.timeout)) else 'NETWORK'
    if isinstance(error, OSError):
        return 'NETWORK'
    if isinstance(error, (ValueError, TypeError, KeyError)):
        return 'RESPONSE'
    return 'SERVICE'


def main():
    settings = json.load(sys.stdin)
    from ai_local_server import api_settings, ask_openai
    from pdf2zh import converter
    from pdf2zh.pdf2zh import main as pdf_main
    from pdf2zh.translator import BaseTranslator, OpenAITranslator
    from tenacity import retry, stop_after_attempt

    original_custom = settings.get('custom', True)
    settings = api_settings(settings)
    settings['custom'] = original_custom
    stop = threading.Event()
    gate = threading.Lock()
    successful = [0]

    class EphemeralTranslator(OpenAITranslator):
        name = 'openai'

        def __init__(self, lang_in, lang_out, model, **kwargs):
            # Avoid OpenAITranslator.set_envs(), which writes provider settings to disk.
            BaseTranslator.__init__(self, lang_in, lang_out, settings['model'], True)
            self.no_cache = True

        def translate(self, text, ignore_cache=False):
            global failure_code
            if stop.is_set():
                raise RuntimeError('Translation stopped after an earlier failure')
            try:
                result = ask_openai(text, 'pdf_translate', settings)
                # Do not silently generate a PDF with missing formula markers.
                pattern = r'\{v\d+\}'
                if collections.Counter(re.findall(pattern, text)) != collections.Counter(re.findall(pattern, result)):
                    raise FormulaMismatch('Formula marker mismatch')
                with gate:
                    successful[0] += 1
                return result
            except Exception as error:
                with gate:
                    if not stop.is_set():
                        failure_code = classify_error(error)
                        stop.set()
                raise

    converter.OpenAITranslator = EphemeralTranslator
    # Do not retry or continue sending queued paragraphs after a failure.
    converter.retry = lambda **kwargs: retry(stop=stop_after_attempt(1), reraise=True)
    result = pdf_main(sys.argv[1:])
    if result == 0 and successful[0] == 0:
        global failure_code
        failure_code = 'NO_TEXT'
        raise ValueError('No text was translated')
    return result


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception:
        # Emit only a fixed code, never credentials, paper text, or provider errors.
        print('PAPER_PDF_ERROR=' + failure_code, flush=True)
        sys.exit(1)
