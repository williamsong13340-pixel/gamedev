package com.xiaolang.werewolf;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.Closeable;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * 极小的 HTTP/1.1 服务器：一个连接一个线程，答完就断开。
 * 不依赖 android.*，所以能在电脑上用真实的网络连接测试（见 android/test）。
 */
final class HttpServer {

    /** 网页文件从哪里来。 */
    interface AssetSource {
        /** 打开文件，例如 "core/engine.js"；没有这个文件时返回 null。 */
        Asset open(String path) throws IOException;
    }

    static final class Asset {
        final InputStream in;
        final long length;

        Asset(InputStream in, long length) {
            this.in = in;
            this.length = length;
        }
    }

    /** 处理 /api/ 开头的请求。在连接自己的线程里调用，可以一直等到有结果（长轮询）。 */
    interface ApiHandler {
        Reply handle(Request request) throws Exception;
    }

    static final class Request {
        String method;
        String path; // 已解码，以 / 开头
        final Map<String, String> query = new LinkedHashMap<String, String>();
        final Map<String, String> headers = new HashMap<String, String>(); // 名字一律小写
        String body = "";
        boolean local; // 来自本机（127.0.0.1）
    }

    static final class Reply {
        final int status;
        final String json;

        Reply(int status, String json) {
            this.status = status;
            this.json = json;
        }
    }

    static final int MAX_BODY = 64 * 1024;
    private static final int MAX_REQUEST_LINE = 8 * 1024;
    private static final int MAX_HEADERS = 16 * 1024;
    private static final int MAX_CONNECTIONS = 160;
    private static final int LOCAL_RESERVE = 32; // 这些名额只留给本机，外面连得再多法官界面也不卡

    private static final int READ_TIMEOUT_MS = 15000; // 对方多久不出声就放弃
    private static final int REQUEST_TIMEOUT_MS = 20000; // 整个请求必须在这段时间内收完
    private static final int API_TIMEOUT_MS = 70000; // 比 Hub 自己的超时更长，只用来兜底
    private static final int STALL_TIMEOUT_MS = 30000; // 发送时多久没有进展就断开
    private static final int SWEEP_MS = 2000;

    private static final Charset UTF8 = StandardCharsets.UTF_8;
    private static final Charset LATIN1 = StandardCharsets.ISO_8859_1;

    private final AssetSource assets;
    private final ApiHandler api;
    private final String etag;
    private final Set<Connection> connections =
            Collections.newSetFromMap(new ConcurrentHashMap<Connection, Boolean>());
    private final ExecutorService pool = new ThreadPoolExecutor(
            0, MAX_CONNECTIONS, 30, TimeUnit.SECONDS, new SynchronousQueue<Runnable>());
    private volatile ServerSocket listener;
    private volatile int port;
    private volatile boolean stopped;

    /**
     * @param version 网页文件的版本。版本没变时浏览器不用重新下载（304）；传 null 表示不用这个功能。
     */
    HttpServer(AssetSource assets, ApiHandler api, String version) {
        this.assets = assets;
        this.api = api;
        this.etag = version == null ? null : '"' + version + '"';
    }

    /** 在所有网卡上监听，端口被占用就试下一个。返回实际用的端口。 */
    int start(int firstPort, int lastPort) throws IOException {
        IOException problem = null;
        for (int p = firstPort; p <= lastPort; p++) {
            ServerSocket socket = new ServerSocket();
            try {
                socket.setReuseAddress(true);
                socket.bind(new InetSocketAddress(p), 128);
                socket.setSoTimeout(SWEEP_MS);
            } catch (IOException e) {
                problem = e;
                close(socket);
                continue;
            }
            listener = socket;
            port = p;
            new Thread("http-accept") {
                @Override
                public void run() {
                    acceptLoop();
                }
            }.start();
            return p;
        }
        throw problem;
    }

    int port() {
        return port;
    }

    void stop() {
        stopped = true;
        close(listener);
        for (Connection c : connections) close(c.socket);
        pool.shutdownNow();
    }

    private void acceptLoop() {
        while (!stopped) {
            try {
                serve(listener.accept());
            } catch (SocketTimeoutException e) {
                // 没有新连接。accept 每隔几秒醒一次，顺便清理卡住的连接。
            } catch (IOException e) {
                if (!stopped) pause(200); // 例如打开的文件太多：歇一下再试
            }
            long now = now();
            for (Connection c : connections) {
                if (now > c.deadline) close(c.socket); // 会让卡在读写上的线程立刻退出
            }
        }
    }

    private void serve(Socket socket) {
        Connection c = new Connection(socket);
        int limit = c.local ? MAX_CONNECTIONS : MAX_CONNECTIONS - LOCAL_RESERVE;
        if (connections.size() < limit) {
            connections.add(c);
            try {
                pool.execute(c);
                return;
            } catch (RejectedExecutionException | OutOfMemoryError e) {
                connections.remove(c);
            }
        }
        // 太忙了，请对方稍后再来
        try {
            socket.getOutputStream().write(
                    "HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nRetry-After: 1\r\nConnection: close\r\n\r\n"
                            .getBytes(LATIN1));
        } catch (IOException e) {
            // 对方已经走了
        }
        close(socket);
    }

    /** 请求不合格，用这个状态码回绝。 */
    private static final class Refused extends Exception {
        final int status;

        Refused(int status) {
            this.status = status;
        }
    }

    private final class Connection implements Runnable {
        final Socket socket;
        final boolean local;
        volatile long deadline = now() + REQUEST_TIMEOUT_MS; // 过了这个时间 acceptLoop 会强行断开
        private InputStream in;
        private OutputStream out;
        private boolean gotData;

        Connection(Socket socket) {
            this.socket = socket;
            this.local = socket.getInetAddress() != null && socket.getInetAddress().isLoopbackAddress();
        }

        @Override
        public void run() {
            Request request = new Request();
            try {
                socket.setTcpNoDelay(true);
                socket.setSoTimeout(READ_TIMEOUT_MS);
                in = new BufferedInputStream(socket.getInputStream(), 8 * 1024);
                out = new BufferedOutputStream(socket.getOutputStream(), 16 * 1024);
                try {
                    if (!read(request)) return; // 浏览器提前建好但没用上的连接
                    if (request.path.startsWith("/api/")) sendApi(request);
                    else sendFile(request);
                    out.flush();
                } catch (SocketTimeoutException e) {
                    if (gotData) refuse(request, 408);
                } catch (Refused e) {
                    refuse(request, e.status);
                }
            } catch (IOException e) {
                // 对方中途断开，很平常
            } catch (RuntimeException e) {
                System.err.println("HTTP " + request.method + " " + request.path + ": " + e);
            } finally {
                close(socket);
                connections.remove(this);
            }
        }

        // ---- 读请求 ----

        private boolean read(Request rq) throws IOException, Refused {
            String line = readLine(MAX_REQUEST_LINE, 414);
            if (line != null && line.isEmpty()) line = readLine(MAX_REQUEST_LINE, 414); // 允许开头多一个空行
            if (line == null) return false;

            String[] part = line.split(" ", -1);
            if (part.length != 3 || !part[0].matches("[A-Z]{1,16}")) throw new Refused(400);
            if (!part[2].startsWith("HTTP/1.")) throw new Refused(part[2].startsWith("HTTP/") ? 505 : 400);
            rq.method = part[0];
            rq.local = local;
            readTarget(rq, part[1]);
            readHeaders(rq.headers);
            readBody(rq);
            return true;
        }

        private void readTarget(Request rq, String target) throws Refused {
            if (target.startsWith("http://")) { // 经过代理时会带上完整地址
                int slash = target.indexOf('/', 7);
                target = slash < 0 ? "/" : target.substring(slash);
            }
            int mark = target.indexOf('?');
            rq.path = decode(mark < 0 ? target : target.substring(0, mark), false);
            if (!isPlainPath(rq.path)) throw new Refused(400);
            if (mark < 0) return;
            for (String pair : target.substring(mark + 1).split("&")) {
                if (pair.isEmpty()) continue;
                int eq = pair.indexOf('=');
                rq.query.put(decode(eq < 0 ? pair : pair.substring(0, eq), true),
                        eq < 0 ? "" : decode(pair.substring(eq + 1), true));
            }
        }

        private void readHeaders(Map<String, String> headers) throws IOException, Refused {
            int room = MAX_HEADERS;
            while (true) {
                String line = readLine(room, 431);
                if (line == null) throw new EOFException();
                if (line.isEmpty()) return;
                room -= line.length() + 2;
                int colon = line.indexOf(':');
                if (colon < 1) throw new Refused(400);
                String name = line.substring(0, colon).toLowerCase(Locale.ROOT);
                if (name.indexOf(' ') >= 0 || name.indexOf('\t') >= 0) throw new Refused(400);
                String old = headers.put(name, line.substring(colon + 1).trim());
                if (old != null && name.equals("content-length")) throw new Refused(400);
            }
        }

        private void readBody(Request rq) throws IOException, Refused {
            if (rq.headers.containsKey("transfer-encoding")) throw new Refused(411);
            String length = rq.headers.get("content-length");
            if (length == null) return;
            if (!length.matches("[0-9]{1,18}")) throw new Refused(400);
            if (Long.parseLong(length) > MAX_BODY) throw new Refused(413);
            if ("100-continue".equalsIgnoreCase(rq.headers.get("expect"))) {
                out.write("HTTP/1.1 100 Continue\r\n\r\n".getBytes(LATIN1));
                out.flush();
            }
            byte[] body = new byte[Integer.parseInt(length)];
            for (int have = 0; have < body.length; ) {
                int n = in.read(body, have, body.length - have);
                if (n < 0) throw new EOFException();
                if (now() > deadline) throw new Refused(408);
                have += n;
            }
            rq.body = new String(body, UTF8);
        }

        private String readLine(int max, int statusIfTooLong) throws IOException, Refused {
            StringBuilder line = new StringBuilder(80);
            while (true) {
                int b = in.read();
                if (b < 0) {
                    if (line.length() == 0) return null;
                    throw new EOFException();
                }
                if (!gotData) {
                    gotData = true;
                    deadline = now() + REQUEST_TIMEOUT_MS; // 从收到第一个字节开始算
                }
                if (b == '\n') break;
                if (line.length() >= max) throw new Refused(statusIfTooLong);
                if (now() > deadline) throw new Refused(408); // 故意一个字节一个字节慢慢发的
                line.append((char) b);
            }
            int end = line.length();
            if (end > 0 && line.charAt(end - 1) == '\r') line.setLength(end - 1);
            return line.toString();
        }

        // ---- 发回答 ----

        private void sendApi(Request rq) throws IOException, Refused {
            if (rq.method.equals("HEAD") || rq.method.equals("OPTIONS")) throw new Refused(405);
            deadline = now() + API_TIMEOUT_MS;
            Reply reply;
            try {
                reply = api.handle(rq);
            } catch (InterruptedException e) { // 正在退出
                throw new Refused(503);
            } catch (Exception e) {
                System.err.println("API " + rq.method + " " + rq.path + ": " + e);
                throw new Refused(500);
            }
            sendJson(reply.status, reply.json);
        }

        private void sendJson(int status, String json) throws IOException {
            byte[] body = json.getBytes(UTF8);
            deadline = now() + STALL_TIMEOUT_MS;
            sendHead(status, "application/json; charset=utf-8", body.length, "Cache-Control: no-store\r\n");
            out.write(body);
        }

        private void sendFile(Request rq) throws IOException, Refused {
            boolean head = rq.method.equals("HEAD");
            if (!head && !rq.method.equals("GET")) throw new Refused(405);
            String path = rq.path.equals("/") ? "index.html" : rq.path.substring(1);
            if (path.equals("hub.html") && !rq.local) throw new Refused(403); // 游戏大脑只能在本机打开

            Asset file = assets.open(path);
            if (file == null) throw new Refused(404);
            try {
                String extra = "Cache-Control: no-cache\r\nAccept-Ranges: bytes\r\n";
                if (etag != null) {
                    extra += "ETag: " + etag + "\r\n";
                    if (etag.equals(rq.headers.get("if-none-match"))) {
                        sendHead(304, null, -1, extra);
                        return;
                    }
                }
                long from = 0;
                long to = file.length - 1;
                int status = 200;
                // iPhone 的 Safari 播放 mp3 时必须支持"只要一段"
                long[] range = range(rq.headers.get("range"), file.length);
                String ifRange = rq.headers.get("if-range");
                if (range != null && (ifRange == null || ifRange.equals(etag))) {
                    if (range[0] >= file.length) {
                        sendHead(416, null, 0, "Content-Range: bytes */" + file.length + "\r\n");
                        return;
                    }
                    from = range[0];
                    to = range[1];
                    status = 206;
                    extra += "Content-Range: bytes " + from + "-" + to + "/" + file.length + "\r\n";
                }
                deadline = now() + STALL_TIMEOUT_MS;
                sendHead(status, contentType(path), to - from + 1, extra);
                if (!head) copy(file.in, from, to - from + 1);
            } finally {
                close(file.in);
            }
        }

        private void copy(InputStream file, long skip, long length) throws IOException {
            while (skip > 0) {
                long n = file.skip(skip);
                if (n <= 0) throw new EOFException();
                skip -= n;
            }
            byte[] buffer = new byte[16 * 1024];
            while (length > 0) {
                int n = file.read(buffer, 0, (int) Math.min(buffer.length, length));
                if (n < 0) throw new EOFException();
                deadline = now() + STALL_TIMEOUT_MS;
                out.write(buffer, 0, n);
                length -= n;
            }
        }

        private void sendHead(int status, String type, long length, String extra) throws IOException {
            StringBuilder h = new StringBuilder(256);
            h.append("HTTP/1.1 ").append(status).append(' ').append(reason(status)).append("\r\n");
            if (type != null) h.append("Content-Type: ").append(type).append("\r\n");
            if (length >= 0) h.append("Content-Length: ").append(length).append("\r\n");
            h.append(extra).append("X-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n");
            out.write(h.toString().getBytes(LATIN1));
        }

        private void refuse(Request rq, int status) throws IOException {
            deadline = now() + STALL_TIMEOUT_MS;
            if (rq.path != null && rq.path.startsWith("/api/")) {
                sendJson(status, "{\"err\":\"" + reason(status) + "\"}");
            } else {
                byte[] body = (status + " " + reason(status)).getBytes(LATIN1);
                sendHead(status, "text/plain; charset=utf-8", body.length, status == 405 ? "Allow: GET, HEAD\r\n" : "");
                if (!"HEAD".equals(rq.method)) out.write(body);
            }
            out.flush();
            // 对方可能还在发。先读掉一部分再断开，否则它收不到上面的回答。
            socket.shutdownOutput();
            socket.setSoTimeout(1000);
            deadline = now() + 3000;
            byte[] rest = new byte[16 * 1024];
            for (int left = 64; left > 0 && in.read(rest) >= 0; left--) { }
        }
    }

    // ---- 小工具 ----

    /** 路径必须是一层层普通名字：不许有 ..、空的一段、反斜杠或控制字符。 */
    static boolean isPlainPath(String path) {
        if (path.equals("/")) return true;
        if (!path.startsWith("/")) return false;
        for (String name : path.substring(1).split("/", -1)) {
            if (name.isEmpty() || name.equals(".") || name.equals("..")) return false;
        }
        for (int i = 0; i < path.length(); i++) {
            if (path.charAt(i) < ' ' || path.charAt(i) == '\\') return false;
        }
        return true;
    }

    private static String decode(String s, boolean plusIsSpace) throws Refused {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '%') {
                int high = i + 2 < s.length() ? Character.digit(s.charAt(i + 1), 16) : -1;
                int low = i + 2 < s.length() ? Character.digit(s.charAt(i + 2), 16) : -1;
                if (high < 0 || low < 0) throw new Refused(400);
                bytes.write(high * 16 + low);
                i += 2;
            } else {
                bytes.write(c == '+' && plusIsSpace ? ' ' : c);
            }
        }
        return new String(bytes.toByteArray(), UTF8);
    }

    /** 解析 "bytes=a-b"、"bytes=a-"、"bytes=-n"。看不懂就返回 null，照常发整个文件。 */
    static long[] range(String header, long length) {
        if (header == null || !header.matches("bytes=([0-9]{1,15}-[0-9]{0,15}|-[0-9]{1,15})")) return null;
        int dash = header.indexOf('-');
        String a = header.substring(6, dash);
        String b = header.substring(dash + 1);
        if (a.isEmpty()) {
            long n = Long.parseLong(b);
            return new long[] {n == 0 ? length : Math.max(0, length - n), length - 1};
        }
        long from = Long.parseLong(a);
        long to = b.isEmpty() ? length - 1 : Math.min(Long.parseLong(b), length - 1);
        return !b.isEmpty() && Long.parseLong(b) < from ? null : new long[] {from, to};
    }

    static String contentType(String path) {
        String ext = path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        switch (ext) {
            case "html": return "text/html; charset=utf-8";
            case "js":
            case "mjs": return "text/javascript; charset=utf-8";
            case "css": return "text/css; charset=utf-8";
            case "json": return "application/json; charset=utf-8";
            case "webmanifest": return "application/manifest+json; charset=utf-8";
            case "txt": return "text/plain; charset=utf-8";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "jpg":
            case "jpeg": return "image/jpeg";
            case "webp": return "image/webp";
            case "gif": return "image/gif";
            case "ico": return "image/x-icon";
            case "mp3": return "audio/mpeg";
            case "m4a": return "audio/mp4";
            case "ogg": return "audio/ogg";
            case "wav": return "audio/wav";
            case "mp4": return "video/mp4";
            case "woff2": return "font/woff2";
            case "woff": return "font/woff";
            case "ttf": return "font/ttf";
            case "wasm": return "application/wasm";
            default: return "application/octet-stream";
        }
    }

    private static String reason(int status) {
        switch (status) {
            case 200: return "OK";
            case 206: return "Partial Content";
            case 304: return "Not Modified";
            case 400: return "Bad Request";
            case 403: return "Forbidden";
            case 404: return "Not Found";
            case 405: return "Method Not Allowed";
            case 408: return "Request Timeout";
            case 411: return "Length Required";
            case 413: return "Payload Too Large";
            case 414: return "URI Too Long";
            case 416: return "Range Not Satisfiable";
            case 431: return "Request Header Fields Too Large";
            case 500: return "Internal Server Error";
            case 503: return "Service Unavailable";
            case 504: return "Gateway Timeout";
            case 505: return "HTTP Version Not Supported";
            default: return "Status";
        }
    }

    private static long now() {
        return System.nanoTime() / 1000000;
    }

    private static void pause(int ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            // 接着干活
        }
    }

    private static void close(Closeable c) {
        try {
            if (c != null) c.close();
        } catch (IOException e) {
            // 关不上也没关系
        }
    }
}
