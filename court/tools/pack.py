#!/usr/bin/env python3
"""把电脑版打成一个压缩包：python3 tools/pack.py  →  dist/谁是奸相-电脑版.zip

解压以后双击启动文件就能玩。文件名用 UTF-8 标记，Windows 和 Mac 都不会乱码。
"""
import pathlib
import zipfile

HERE = pathlib.Path(__file__).resolve().parent.parent
OUT = HERE / 'dist' / '谁是奸相-电脑版.zip'
TOP = '谁是奸相'
files = ['启动-Windows.bat', '启动-Mac.command', 'server.mjs', 'package.json', 'README.md']
files += sorted(str(p.relative_to(HERE)) for p in (HERE / 'web').rglob('*') if p.is_file() and not p.name.startswith('.'))

OUT.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for f in files:
        info = zipfile.ZipInfo(f'{TOP}/{f}', (2027, 1, 1, 0, 0, 0))
        info.create_system = 3  # 让 Mac 认得“可以运行”的标记
        info.external_attr = (0o100755 if f.endswith('.command') else 0o100644) << 16
        info.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(info, (HERE / f).read_bytes())
print(OUT, f'{OUT.stat().st_size / 1e6:.1f} MB', len(files), '个文件')
