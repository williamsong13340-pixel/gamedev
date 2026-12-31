package com.xiaolang.werewolf;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 在电脑上运行真正的 HttpServer，给 *.test.mjs 用。
 * 用法：DesktopServer 网页文件夹 起始端口 fake|bridge [版本号，默认 v1]
 *   fake    用假的接口回答 /api/
 *   bridge  把 /api/ 请求交给外面的浏览器：标准输出写"JS 代码"，标准输入收回答（代替手机里的 Hub）
 */
public final class DesktopServer {

    private static volatile int port;

    public static void main(String[] args) throws Exception {
        final File web = new File(args[0]);
        port = Integer.parseInt(args[1]);
        HttpServer.AssetSource files = new HttpServer.AssetSource() {
            @Override
            public HttpServer.Asset open(String path) throws IOException {
                File f = new File(web, path);
                return f.isFile() ? new HttpServer.Asset(new FileInputStream(f), f.length()) : null;
            }
        };
        HttpServer server = new HttpServer(files, args[2].equals("bridge") ? new Bridge() : new Fake(),
                args.length > 3 ? args[3] : "v1");
        port = server.start(port, port + 10);
        say("PORT " + port);
    }

    static synchronized void say(String line) {
        System.out.println(line);
        System.out.flush();
    }

    /** 电脑上问不到安卓系统，就当每块网卡都连着 Wi-Fi。 */
    static HttpServer.Reply net() {
        List<NetInfo.Card> cards = NetInfo.read();
        Set<String> joined = new HashSet<>();
        for (NetInfo.Card card : cards) joined.add(card.name);
        return new HttpServer.Reply(200, NetInfo.json(port, NetInfo.pick(cards, joined, Collections.<String>emptySet())));
    }

    static final class Fake implements HttpServer.ApiHandler {
        @Override
        public HttpServer.Reply handle(HttpServer.Request rq) throws Exception {
            switch (rq.path) {
                case "/api/net":
                    return net();
                case "/api/body":
                    return new HttpServer.Reply(200, rq.body);
                case "/api/slow":
                    Thread.sleep(Long.parseLong(rq.query.get("ms")));
                    return new HttpServer.Reply(200, "{\"slept\":true}");
                case "/api/boom":
                    throw new IllegalStateException("故意出错");
                default: // 用 Base64 传回去，免得测试代码里再写一遍 JSON 转义
                    return new HttpServer.Reply(200, "{\"method\":\"" + rq.method + "\",\"path\":\"" + b64(rq.path)
                            + "\",\"query\":\"" + b64(rq.query.toString()) + "\",\"local\":" + rq.local + "}");
            }
        }

        private static String b64(String s) {
            return Base64.getEncoder().encodeToString(s.getBytes(StandardCharsets.UTF_8));
        }
    }

    static final class Bridge implements HttpServer.ApiHandler {
        private final Map<String, BlockingQueue<HttpServer.Reply>> waiting = new ConcurrentHashMap<>();
        private final AtomicLong lastId = new AtomicLong();

        Bridge() {
            Thread t = new Thread() {
                @Override
                public void run() {
                    try {
                        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
                        for (String line; (line = in.readLine()) != null; ) { // "编号 状态码 Base64(JSON)"
                            String[] p = line.split(" ", -1);
                            String json = new String(Base64.getDecoder().decode(p[2]), StandardCharsets.UTF_8);
                            BlockingQueue<HttpServer.Reply> box = waiting.get(p[0]);
                            if (box != null) box.offer(new HttpServer.Reply(Integer.parseInt(p[1]), json));
                        }
                        System.exit(0); // 测试程序结束了
                    } catch (IOException e) {
                        System.exit(1);
                    }
                }
            };
            t.start();
        }

        @Override
        public HttpServer.Reply handle(HttpServer.Request rq) throws Exception {
            if (rq.path.equals("/api/net")) return net();
            String id = Long.toString(lastId.incrementAndGet());
            BlockingQueue<HttpServer.Reply> box = new ArrayBlockingQueue<>(1);
            waiting.put(id, box);
            try {
                String js = Hub.script(id, rq); // 和手机上完全相同的代码
                say("JS " + Base64.getEncoder().encodeToString(js.getBytes(StandardCharsets.UTF_8)));
                HttpServer.Reply reply = box.poll(35, TimeUnit.SECONDS);
                return reply != null ? reply : new HttpServer.Reply(504, "{\"err\":\"timeout\"}");
            } finally {
                waiting.remove(id);
            }
        }
    }
}
