# 标题字体：从思源宋体 Black 里只取界面用到的字
#   python tools/font.py <@fontsource/noto-serif-sc/files 目录>      需要 fonttools brotli
import glob, os, re, sys
from fontTools import subset
HERE = os.path.dirname(os.path.abspath(__file__))
text = ''.join(open(f, encoding='utf8').read() for f in glob.glob(f'{HERE}/../web/**/*.js', recursive=True) + [f'{HERE}/../web/index.html'] if 'voice.js' not in f and 'deco.js' not in f and 'vendor' not in f)
cjk = set(re.findall(r'[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]', text))
latin = set('0123456789 /:-+.%()ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz×')


def cut(name, chars, to):
    opt = subset.Options(flavor='woff2', layout_features=['kern', 'locl'], hinting=False, desubroutinize=True, notdef_outline=True)
    font = subset.load_font(f'{sys.argv[1]}/noto-serif-sc-{name}-900-normal.woff2', opt)
    have = set(font.getBestCmap())
    s = subset.Subsetter(opt)
    s.populate(unicodes=[ord(c) for c in chars])
    s.subset(font)
    out = f'{HERE}/../web/ui/{to}'
    subset.save_font(font, out, opt)
    print(to, len(chars), 'chars, missing:', ''.join(sorted(c for c in chars if ord(c) not in have)) or 'none', os.path.getsize(out) // 1024, 'KB')


cut('chinese-simplified', cjk, 'song.woff2')
cut('latin', latin, 'song-latin.woff2')
