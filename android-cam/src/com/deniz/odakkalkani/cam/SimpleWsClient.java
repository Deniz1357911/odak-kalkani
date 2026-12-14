package com.deniz.odakkalkani.cam;

import android.util.Base64;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.ArrayDeque;
import java.util.Iterator;

import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Lightweight RFC 6455 WebSocket client supporting ws:// (USB ADB tunnel)
 * and wss:// (LAN self-signed TLS) with non-blocking bounded video send queue.
 */
public class SimpleWsClient {

    public interface Listener {
        void onOpen();
        void onTextMessage(String text);
        void onClose(int code, String reason);
        void onError(String message);
        void onFrameDropped();
    }

    private static final int MAX_VIDEO_QUEUE = 6;

    private static final class QueuedFrame {
        final int opcode;
        final byte[] payload;
        final boolean isVideo;
        final boolean isKeyFrame;

        QueuedFrame(int opcode, byte[] payload, boolean isVideo, boolean isKeyFrame) {
            this.opcode = opcode;
            this.payload = payload;
            this.isVideo = isVideo;
            this.isKeyFrame = isKeyFrame;
        }
    }

    private final URI uri;
    private final Listener listener;
    private final SecureRandom random = new SecureRandom();
    private final ArrayDeque<QueuedFrame> sendQueue = new ArrayDeque<>();
    private final Object queueLock = new Object();

    private volatile boolean running = true;
    private volatile boolean connected = false;
    private Socket socket;
    private OutputStream outputStream;
    private Thread ioThread;
    private Thread writerThread;

    public SimpleWsClient(String urlString, Listener listener) {
        this.uri = URI.create(urlString);
        this.listener = listener;
    }

    public boolean isConnected() {
        return running && connected;
    }

    public void connect() {
        ioThread = new Thread(this::runConnection, "OdakWsReader");
        ioThread.start();
    }

    public void sendText(String text) {
        if (!running || !connected || text == null) return;
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        enqueue(new QueuedFrame(0x1, bytes, false, false));
    }

    public void sendVideoFrame(byte[] packet, boolean isKeyFrame) {
        if (!running || !connected || packet == null) return;
        enqueue(new QueuedFrame(0x2, packet, true, isKeyFrame));
    }

    private void enqueue(QueuedFrame frame) {
        boolean dropped = false;
        synchronized (queueLock) {
            if (!running) return;
            if (frame.isVideo) {
                int videoCount = 0;
                for (QueuedFrame q : sendQueue) {
                    if (q.isVideo) videoCount++;
                }
                if (videoCount >= MAX_VIDEO_QUEUE) {
                    if (frame.isKeyFrame) {
                        Iterator<QueuedFrame> it = sendQueue.iterator();
                        while (it.hasNext()) {
                            QueuedFrame q = it.next();
                            if (q.isVideo && !q.isKeyFrame) {
                                it.remove();
                            }
                        }
                    } else {
                        Iterator<QueuedFrame> it = sendQueue.iterator();
                        boolean removedDelta = false;
                        while (it.hasNext()) {
                            QueuedFrame q = it.next();
                            if (q.isVideo && !q.isKeyFrame) {
                                it.remove();
                                removedDelta = true;
                                break;
                            }
                        }
                        if (!removedDelta) {
                            dropped = true;
                        }
                    }
                    if (!dropped) {
                        sendQueue.addLast(frame);
                    }
                } else {
                    sendQueue.addLast(frame);
                }
            } else {
                sendQueue.addLast(frame);
            }
            queueLock.notifyAll();
        }
        if (dropped && listener != null) {
            listener.onFrameDropped();
        }
    }

    public void close() {
        running = false;
        connected = false;
        synchronized (queueLock) {
            sendQueue.clear();
            queueLock.notifyAll();
        }
        try {
            if (socket != null) socket.close();
        } catch (IOException ignored) {}
    }

    private Socket openRawSocket() throws Exception {
        String scheme = uri.getScheme() == null ? "ws" : uri.getScheme().toLowerCase();
        String host = uri.getHost();
        int port = uri.getPort();
        if (port <= 0) {
            port = "wss".equals(scheme) ? 443 : 80;
        }

        Socket base = new Socket();
        base.setTcpNoDelay(true);
        base.setSendBufferSize(512 * 1024);
        base.connect(new InetSocketAddress(host, port), 5000);

        if ("wss".equals(scheme)) {
            TrustManager[] trustAll = new TrustManager[]{
                new X509TrustManager() {
                    @Override public void checkClientTrusted(X509Certificate[] chain, String authType) {}
                    @Override public void checkServerTrusted(X509Certificate[] chain, String authType) {}
                    @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
                }
            };
            SSLContext sslCtx = SSLContext.getInstance("TLS");
            sslCtx.init(null, trustAll, new SecureRandom());
            SSLSocket ssl = (SSLSocket) sslCtx.getSocketFactory().createSocket(base, host, port, true);
            ssl.setTcpNoDelay(true);
            ssl.startHandshake();
            return ssl;
        }
        return base;
    }

    private void runConnection() {
        int closeCode = 1006;
        String closeReason = "Bağlantı kapandı";
        try {
            socket = openRawSocket();
            InputStream rawIn = new BufferedInputStream(socket.getInputStream(), 16384);
            outputStream = socket.getOutputStream();

            String path = uri.getRawPath();
            if (path == null || path.isEmpty()) path = "/";
            if (uri.getRawQuery() != null && !uri.getRawQuery().isEmpty()) {
                path += "?" + uri.getRawQuery();
            }

            byte[] keyBytes = new byte[16];
            random.nextBytes(keyBytes);
            String secKey = Base64.encodeToString(keyBytes, Base64.NO_WRAP);

            String hostHeader = uri.getHost() + (uri.getPort() > 0 ? ":" + uri.getPort() : "");
            String handshake =
                "GET " + path + " HTTP/1.1\r\n" +
                "Host: " + hostHeader + "\r\n" +
                "Upgrade: websocket\r\n" +
                "Connection: Upgrade\r\n" +
                "Sec-WebSocket-Key: " + secKey + "\r\n" +
                "Sec-WebSocket-Version: 13\r\n\r\n";
            outputStream.write(handshake.getBytes(StandardCharsets.US_ASCII));
            outputStream.flush();

            String statusLine = readHttpLine(rawIn);
            if (statusLine == null || !statusLine.contains("101")) {
                throw new IOException("WebSocket el sıkışması reddedildi: " + statusLine);
            }
            while (true) {
                String line = readHttpLine(rawIn);
                if (line == null || line.isEmpty()) break;
            }

            connected = true;
            writerThread = new Thread(this::runWriterLoop, "OdakWsWriter");
            writerThread.start();

            if (listener != null) {
                listener.onOpen();
            }

            ByteArrayOutputStream fragBuf = new ByteArrayOutputStream();
            int fragOpcode = -1;

            while (running) {
                int b1 = rawIn.read();
                if (b1 < 0) break;
                int b2 = rawIn.read();
                if (b2 < 0) break;

                boolean fin = (b1 & 0x80) != 0;
                int opcode = b1 & 0x0F;
                boolean masked = (b2 & 0x80) != 0;
                long len = b2 & 0x7F;

                if (len == 126) {
                    int hi = rawIn.read();
                    int lo = rawIn.read();
                    if (hi < 0 || lo < 0) break;
                    len = ((hi & 0xFF) << 8) | (lo & 0xFF);
                } else if (len == 127) {
                    len = 0;
                    for (int i = 0; i < 8; i++) {
                        int v = rawIn.read();
                        if (v < 0) throw new EOFException();
                        len = (len << 8) | (v & 0xFFL);
                    }
                }

                byte[] maskKey = null;
                if (masked) {
                    maskKey = readExact(rawIn, 4);
                }

                if (len > 4 * 1024 * 1024) {
                    throw new IOException("Aşırı büyük WebSocket paketi: " + len);
                }
                byte[] payload = readExact(rawIn, (int) len);
                if (maskKey != null) {
                    for (int i = 0; i < payload.length; i++) {
                        payload[i] = (byte) (payload[i] ^ maskKey[i & 3]);
                    }
                }

                if (opcode == 0x8) {
                    if (payload.length >= 2) {
                        closeCode = ((payload[0] & 0xFF) << 8) | (payload[1] & 0xFF);
                        closeReason = payload.length > 2
                            ? new String(payload, 2, payload.length - 2, StandardCharsets.UTF_8)
                            : "";
                    } else {
                        closeCode = 1000;
                        closeReason = "";
                    }
                    break;
                } else if (opcode == 0x9) {
                    enqueue(new QueuedFrame(0xA, payload, false, false));
                } else if (opcode == 0xA) {
                    // Pong ignored
                } else {
                    if (opcode != 0x0) {
                        fragBuf.reset();
                        fragOpcode = opcode;
                    }
                    fragBuf.write(payload);
                    if (fin && fragOpcode == 0x1) {
                        String msg = new String(fragBuf.toByteArray(), StandardCharsets.UTF_8);
                        fragBuf.reset();
                        fragOpcode = -1;
                        if (listener != null) {
                            listener.onTextMessage(msg);
                        }
                    } else if (fin) {
                        fragBuf.reset();
                        fragOpcode = -1;
                    }
                }
            }
        } catch (Exception e) {
            if (running && listener != null) {
                listener.onError(e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName());
            }
        } finally {
            connected = false;
            boolean wasRunning = running;
            running = false;
            synchronized (queueLock) {
                sendQueue.clear();
                queueLock.notifyAll();
            }
            try {
                if (socket != null) socket.close();
            } catch (IOException ignored) {}
            if (wasRunning && listener != null) {
                listener.onClose(closeCode, closeReason);
            }
        }
    }

    private void runWriterLoop() {
        byte[] mask = new byte[4];
        byte[] headerBuf = new byte[14];
        while (running) {
            QueuedFrame frame;
            synchronized (queueLock) {
                while (running && sendQueue.isEmpty()) {
                    try {
                        queueLock.wait();
                    } catch (InterruptedException ignored) {
                        return;
                    }
                }
                if (!running) break;
                frame = sendQueue.pollFirst();
            }
            if (frame == null) continue;
            try {
                writeClientFrame(frame.opcode, frame.payload, mask, headerBuf);
            } catch (IOException e) {
                if (running && listener != null) {
                    listener.onError(e.getMessage());
                }
                close();
                break;
            }
        }
    }

    private void writeClientFrame(int opcode, byte[] payload, byte[] mask, byte[] headerBuf) throws IOException {
        OutputStream out = this.outputStream;
        if (out == null) return;

        int len = payload.length;
        int idx = 0;
        headerBuf[idx++] = (byte) (0x80 | (opcode & 0x0F));
        if (len <= 125) {
            headerBuf[idx++] = (byte) (0x80 | len);
        } else if (len <= 65535) {
            headerBuf[idx++] = (byte) (0x80 | 126);
            headerBuf[idx++] = (byte) ((len >>> 8) & 0xFF);
            headerBuf[idx++] = (byte) (len & 0xFF);
        } else {
            headerBuf[idx++] = (byte) (0x80 | 127);
            headerBuf[idx++] = 0;
            headerBuf[idx++] = 0;
            headerBuf[idx++] = 0;
            headerBuf[idx++] = 0;
            headerBuf[idx++] = (byte) ((len >>> 24) & 0xFF);
            headerBuf[idx++] = (byte) ((len >>> 16) & 0xFF);
            headerBuf[idx++] = (byte) ((len >>> 8) & 0xFF);
            headerBuf[idx++] = (byte) (len & 0xFF);
        }

        random.nextBytes(mask);
        System.arraycopy(mask, 0, headerBuf, idx, 4);
        idx += 4;

        byte[] masked = new byte[len];
        for (int i = 0; i < len; i++) {
            masked[i] = (byte) (payload[i] ^ mask[i & 3]);
        }

        out.write(headerBuf, 0, idx);
        if (len > 0) {
            out.write(masked);
        }
        out.flush();
    }

    private static String readHttpLine(InputStream in) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        int prev = -1;
        while (true) {
            int c = in.read();
            if (c < 0) return buf.size() == 0 ? null : new String(buf.toByteArray(), StandardCharsets.US_ASCII);
            if (c == '\n') {
                byte[] arr = buf.toByteArray();
                int end = (prev == '\r' && arr.length > 0) ? arr.length - 1 : arr.length;
                return new String(arr, 0, end, StandardCharsets.US_ASCII);
            }
            buf.write(c);
            prev = c;
        }
    }

    private static byte[] readExact(InputStream in, int len) throws IOException {
        byte[] out = new byte[len];
        int off = 0;
        while (off < len) {
            int r = in.read(out, off, len - off);
            if (r < 0) throw new EOFException("Akış erken kesildi");
            off += r;
        }
        return out;
    }
}
