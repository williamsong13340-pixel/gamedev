# 把录好的台词（wav）压成 mp3，打包成 web/ui/voice.js，并把每句的真实长度写进 web/core/voice-ms.js
#   python tools/voice.py <wav 目录> <lines.json>（tools/lines.mjs 生成）      需要 ffmpeg、numpy、soundfile
import base64, json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import soundfile as sf

SRC, LINES = sys.argv[1:3]
HERE = os.path.dirname(os.path.abspath(__file__))
keys = list(json.load(open(LINES)))
# 这些台词配了锣鼓（web/ui/fx.js），开头留几秒空白，让锣鼓先响
LEAD = {'begin': .9, 'yes': .5, 'no1': .5, 'no2': .5, 'chaos': .85, 'good': .75, 'bad': .85, 'isxiang': .7, 'wasxiang': .7, 'exiled': .6, 'win_good': 1, 'win_bad': 1}


def one(k):
    x, sr = sf.read(f"{SRC}/{k.replace(':', '_')}.wav", dtype='float32')
    x = x / max(1e-6, np.sqrt(np.mean(x[np.abs(x) > .01] ** 2))) * .13  # 每句音量一致
    x = np.tanh(x * 1.05) if np.abs(x).max() > .95 else x
    x = np.concatenate([np.zeros(int(sr * LEAD.get(k.split(':')[0], .02)), 'float32'), x.astype('float32')])
    mp3 = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '32k',
                          '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', '-'], input=x.tobytes(), capture_output=True, check=True).stdout
    return k, mp3, round(len(x) / sr * 1000)


with ThreadPoolExecutor(4) as ex:
    clips = list(ex.map(one, keys))
at, blob, index = 0, b'', {}
for k, mp3, ms in clips:
    index[k] = [at, len(mp3)]
    blob += mp3
    at += len(mp3)
with open(f'{HERE}/../web/ui/voice.js', 'w') as f:
    f.write('// 主持人配音（Kokoro 中文语音合成，Apache 2.0）。由 tools/voice.py 生成，不要手改\n')
    f.write(f'export const INDEX = {json.dumps(index, separators=(",", ":"))};\nexport const DATA = "{base64.b64encode(blob).decode()}";\n')
with open(f'{HERE}/../web/core/voice-ms.js', 'w') as f:
    f.write('// 每句配音的长度（毫秒）。由 tools/voice.py 生成，不要手改\n')
    f.write(f'export const VOICE_MS = {json.dumps({k: ms for k, _, ms in clips}, separators=(",", ":"))};\n')
print(len(clips), 'clips', round(sum(ms for *_, ms in clips) / 1000), 's', len(blob) // 1024, 'KB mp3')
