// 和房间服务器说话：普通请求 + 长轮询。断网、锁屏、切换应用以后会自己接上
export class Refused extends Error { constructor(msg, status) { super(msg); this.status = status; } }

async function call(path, opt, ms) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  if (opt.onStart) opt.onStart(stop);
  try {
    const r = await fetch(path, { ...opt, cache: 'no-store', signal: stop.signal });
    const d = await r.json();
    if (!r.ok) throw new Refused(d.err || '出错了', r.status);
    return d;
  } finally { clearTimeout(timer); }
}
export const post = (path, body) => call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 9000)
  .catch(e => { throw e instanceof Refused ? e : new Refused('连不上法官的手机，请检查 WiFi', 0); });
export const net = (ms = 4000) => call('/api/net', {}, ms);

// 一直保持和房间同步。on.state(数据) on.gone(说明) on.lost(是否断线)
export class Room {
  constructor(id, on) {
    Object.assign(this, { r: id.r, t: id.t, on, v: -1, live: true, stop: null, skew: [], fails: 0 });
    this.wake = () => { if (document.visibilityState === 'visible') this.kick(); };
    document.addEventListener('visibilitychange', this.wake);
    for (const k of ['online', 'offline']) addEventListener(k, this.wake);
    this.loop();
  }
  now() { return Date.now() + (this.skew.length ? Math.max(...this.skew) : 0); }
  kick() { this.woke = true; if (this.stop) this.stop.abort(); if (this.nap) this.nap(); }
  close() {
    this.live = false;
    document.removeEventListener('visibilitychange', this.wake);
    for (const k of ['online', 'offline']) removeEventListener(k, this.wake);
    this.kick();
  }
  async loop() {
    while (this.live) {
      this.woke = false;
      try {
        const t0 = Date.now();
        // 断过线的话，要求马上回话，不等下一次变化，“正在重新连”才能立刻消失
        const d = await call(`/api/poll?r=${this.r}&t=${this.t}&v=${this.fails ? -1 : this.v}`, { onStart: s => { this.stop = s; } }, 24000);
        if (!this.live) return;
        this.fails = 0;
        this.on.lost(false);
        if (d.now) this.skew = [...this.skew.slice(-7), d.now - Date.now()];
        if (d.claim) this.on.state({ claim: true });
        else if (d.room) { this.v = d.v; this.on.state(d); } else if (Date.now() - t0 < 300) await this.rest(300);
      } catch (e) {
        if (!this.live) return;
        if (e instanceof Refused && (e.status === 403 || e.status === 404)) { this.close(); this.on.gone(e.message, e.status); return; }
        if (this.woke) continue;
        this.fails++;
        if (this.fails > 1) this.on.lost(true);
        await this.rest(Math.min(2500, 300 * this.fails));
      }
    }
  }
  rest(ms) { return new Promise(ok => { this.nap = ok; setTimeout(ok, ms); }); }
  do(a, more) { return post('/api/do', { r: this.r, t: this.t, a, ...more }); }
}
