"""给 Robolectric 补空壳类：它引用了比本机开发包更新的安卓类，只要名字存在就能运行。
用法：placeholders.py 输出文件夹 安卓开发包.jar Robolectric的jar..."""
import io, os, re, struct, sys, zipfile

def android_names(data):
    """一个 class 文件里提到的所有安卓类名。"""
    f = io.BytesIO(data); f.seek(8)
    count, i, names = struct.unpack('>H', f.read(2))[0], 1, set()
    while i < count:
        tag = f.read(1)[0]
        if tag == 1:
            text = f.read(struct.unpack('>H', f.read(2))[0]).decode('utf-8', 'replace')
            if re.fullmatch(r'(android|com/android)/[\w/$]+', text): names.add(text)
            names.update(re.findall(r'L((?:android|com/android)/[\w/$]+);', text))
        else:
            f.read({3: 4, 4: 4, 5: 8, 6: 8, 7: 2, 8: 2, 15: 3, 16: 2, 19: 2, 20: 2}.get(tag, 4))
            i += tag in (5, 6)
        i += 1
    return names

def utf8(s): return b'\x01' + struct.pack('>H', len(s)) + s.encode()

out, platform, jars = sys.argv[1], sys.argv[2], sys.argv[3:]
have = {n[:-6] for n in zipfile.ZipFile(platform).namelist()}
need = set()
for jar in jars:
    with zipfile.ZipFile(jar) as z:
        for n in z.namelist():
            if n.endswith('.class'): need |= android_names(z.read(n))
for name in need - have:
    last = re.split(r'[/$]', name)[-1]
    interface = last.endswith(('Listener', 'Callback')) or re.match(r'I[A-Z]', last)
    path = os.path.join(out, name + '.class')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(b'\xca\xfe\xba\xbe' + struct.pack('>HHH', 0, 52, 5) + b'\x07\x00\x02' + utf8(name) + b'\x07\x00\x04' + utf8('java/lang/Object')
                + struct.pack('>7H', 0x0601 if interface else 0x0021, 1, 3, 0, 0, 0, 0))
print(len(need - have), '个空壳类')
