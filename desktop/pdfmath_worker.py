"""Run PDFMathTranslate's Google translator with text received on stdin."""
import json
import sys
from contextlib import redirect_stdout


def main():
    data = json.loads(sys.stdin.buffer.read().decode('utf-8'))
    text = data.get('text')
    if not isinstance(text, str) or not text.strip() or len(text) > 5000:
        raise ValueError('请选择不超过 5000 字的文字。')
    with redirect_stdout(sys.stderr):
        from pdf2zh.translator import GoogleTranslator
        translator = GoogleTranslator('en', 'zh', '', ignore_cache=True)
        # Calling the upstream implementation directly avoids its persistent text cache.
        result = translator.do_translate(text.strip())
    if not isinstance(result, str) or not result.strip():
        raise ValueError('翻译服务没有返回文字。')
    sys.stdout.buffer.write(json.dumps({'text': result}, ensure_ascii=False).encode('utf-8'))


if __name__ == '__main__':
    main()
