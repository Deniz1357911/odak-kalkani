package com.deniz.odakkalkani.cam;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraConstrainedHighSpeedCaptureSession;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.SystemClock;
import android.util.Range;
import android.util.Size;
import android.view.Surface;
import android.view.TextureView;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Camera2 + zero-copy MediaCodec H.264 streamer using Constrained High-Speed Capture
 * when 60 FPS is requested and supported by the device HAL.
 */
public class HighSpeedCameraStreamer {

    public interface Callback {
        void onStarted(int width, int height, int targetFps, boolean highSpeedMode, int sensorOrientation, boolean isFront);
        void onH264Packet(byte[] packet, boolean isKeyFrame, int measuredFps);
        void onFpsTick(int measuredFps);
        void onError(String message);
    }

    private final Context context;
    private final Callback callback;

    private HandlerThread camThread;
    private Handler camHandler;
    private Thread drainThread;

    private CameraDevice cameraDevice;
    private CameraCaptureSession captureSession;
    private MediaCodec codec;
    private Surface encoderSurface;
    private Surface previewSurface;

    private volatile boolean running = false;
    private volatile int width = 1280;
    private volatile int height = 720;
    private volatile int targetFps = 60;
    private volatile int bitrateBps = 8_000_000;
    private volatile boolean useFront = false;
    private volatile boolean activeHighSpeed = false;
    private volatile int sensorOrientation = 90;
    private volatile int measuredFps = 0;

    private final AtomicInteger rotationQuarter = new AtomicInteger(0);
    private byte[] cachedCodecConfig = null;
    private Range<Integer> activeFpsRange = null;

    public HighSpeedCameraStreamer(Context context, Callback callback) {
        this.context = context.getApplicationContext();
        this.callback = callback;
    }

    public void setRotationQuarter(int q) {
        rotationQuarter.set(((q % 4) + 4) % 4);
    }

    public boolean isRunning() {
        return running;
    }

    public int getWidth() {
        return width;
    }

    public int getHeight() {
        return height;
    }

    public int getSensorOrientation() {
        return sensorOrientation;
    }

    public boolean isFrontFacing() {
        return useFront;
    }

    public boolean isHighSpeedActive() {
        return activeHighSpeed;
    }

    public void requestKeyFrame() {
        MediaCodec c = this.codec;
        if (c == null || !running) return;
        try {
            Bundle b = new Bundle();
            b.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0);
            c.setParameters(b);
        } catch (Exception ignored) {}
    }

    @SuppressLint("MissingPermission")
    public synchronized void start(
        TextureView previewView,
        boolean frontCamera,
        int reqWidth,
        int reqHeight,
        int reqFps,
        int reqBitrateBps
    ) {
        stop();

        SurfaceTexture st = previewView != null ? previewView.getSurfaceTexture() : null;
        if (st == null) {
            if (callback != null) callback.onError("Önizleme yüzeyi henüz hazır değil.");
            return;
        }

        running = true;
        useFront = frontCamera;
        targetFps = reqFps;
        bitrateBps = reqBitrateBps;
        cachedCodecConfig = null;
        measuredFps = 0;

        camThread = new HandlerThread("OdakCamera2");
        camThread.start();
        camHandler = new Handler(camThread.getLooper());

        try {
            CameraManager manager = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
            String cameraId = selectCameraId(manager, frontCamera);
            if (cameraId == null) {
                throw new IllegalStateException("Uygun kamera bulunamadı.");
            }

            CameraCharacteristics chars = manager.getCameraCharacteristics(cameraId);
            Integer ori = chars.get(CameraCharacteristics.SENSOR_ORIENTATION);
            sensorOrientation = ori != null ? ori : (frontCamera ? 270 : 90);
            Integer lensFacing = chars.get(CameraCharacteristics.LENS_FACING);
            useFront = lensFacing != null && lensFacing == CameraCharacteristics.LENS_FACING_FRONT;

            StreamConfigurationMap map = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            if (map == null) {
                throw new IllegalStateException("Kamera akış yapılandırması okunamadı.");
            }

            boolean supportsConstrainedHs = hasConstrainedHighSpeedCapability(chars);
            activeHighSpeed = false;
            activeFpsRange = null;

            int effectiveFps = reqWidth >= 3840 ? Math.min(reqFps, 30) : reqFps;
            targetFps = effectiveFps;

            if (effectiveFps >= 50 && supportsConstrainedHs) {
                Size[] hsSizes = map.getHighSpeedVideoSizes();
                Size hsSize = chooseBestSize(hsSizes, reqWidth, reqHeight);
                if (hsSize != null) {
                    Range<Integer>[] hsRanges = map.getHighSpeedVideoFpsRangesFor(hsSize);
                    Range<Integer> bestRange = chooseBestHighSpeedRange(hsRanges, effectiveFps);
                    if (bestRange != null) {
                        width = hsSize.getWidth();
                        height = hsSize.getHeight();
                        activeFpsRange = bestRange;
                        activeHighSpeed = true;
                    }
                }
            }

            if (!activeHighSpeed) {
                Size[] stdSizes = map.getOutputSizes(SurfaceTexture.class);
                Size chosen = chooseBestSize(stdSizes, reqWidth, reqHeight);
                if (chosen != null) {
                    width = chosen.getWidth();
                    height = chosen.getHeight();
                } else {
                    width = reqWidth;
                    height = reqHeight;
                }
                Range<Integer>[] stdRanges = chars.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
                activeFpsRange = chooseBestStandardRange(stdRanges, effectiveFps);
            }

            st.setDefaultBufferSize(width, height);
            previewSurface = new Surface(st);

            initMediaCodec(width, height, effectiveFps, reqBitrateBps, activeFpsRange);

            manager.openCamera(cameraId, new CameraDevice.StateCallback() {
                @Override
                public void onOpened(CameraDevice camera) {
                    if (!running) {
                        camera.close();
                        return;
                    }
                    cameraDevice = camera;
                    createCaptureSession(false);
                }

                @Override
                public void onDisconnected(CameraDevice camera) {
                    camera.close();
                    if (cameraDevice == camera) cameraDevice = null;
                    if (running && callback != null) {
                        callback.onError("Kamera bağlantısı kesildi.");
                    }
                }

                @Override
                public void onError(CameraDevice camera, int error) {
                    camera.close();
                    if (cameraDevice == camera) cameraDevice = null;
                    if (running && callback != null) {
                        callback.onError("Kamera donanım hatası (kod " + error + ")");
                    }
                }
            }, camHandler);
        } catch (Exception e) {
            stop();
            if (callback != null) {
                callback.onError(e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName());
            }
        }
    }

    private void initMediaCodec(
        int w,
        int h,
        int fps,
        int bitrate,
        Range<Integer> fpsRange
    ) throws Exception {
        MediaFormat fmt = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, w, h);
        fmt.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
        fmt.setInteger(MediaFormat.KEY_BIT_RATE, bitrate);
        fmt.setInteger(MediaFormat.KEY_FRAME_RATE, fps);
        fmt.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2);
        fmt.setInteger(MediaFormat.KEY_PROFILE, MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline);
        fmt.setInteger(MediaFormat.KEY_LEVEL, MediaCodecInfo.CodecProfileLevel.AVCLevel51);
        fmt.setInteger(MediaFormat.KEY_COLOR_STANDARD, MediaFormat.COLOR_STANDARD_BT709);
        fmt.setInteger(MediaFormat.KEY_COLOR_TRANSFER, MediaFormat.COLOR_TRANSFER_SDR_VIDEO);
        fmt.setInteger(MediaFormat.KEY_COLOR_RANGE, MediaFormat.COLOR_RANGE_LIMITED);
        fmt.setInteger(MediaFormat.KEY_PRIORITY, 0);
        if (Build.VERSION.SDK_INT >= 29) {
            fmt.setInteger(MediaFormat.KEY_MAX_B_FRAMES, 0);
            fmt.setFloat(MediaFormat.KEY_MAX_FPS_TO_ENCODER, (float) fps);
            fmt.setInteger(MediaFormat.KEY_PREPEND_HEADER_TO_SYNC_FRAMES, 1);
        }
        int opRate = fpsRange != null ? Math.max(fps, fpsRange.getUpper()) : fps;
        fmt.setInteger(MediaFormat.KEY_OPERATING_RATE, opRate);

        codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC);
        try {
            codec.configure(fmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
        } catch (Exception strictEx) {
            MediaFormat noProfileFmt = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, w, h);
            noProfileFmt.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
            noProfileFmt.setInteger(MediaFormat.KEY_BIT_RATE, bitrate);
            noProfileFmt.setInteger(MediaFormat.KEY_FRAME_RATE, fps);
            noProfileFmt.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2);
            noProfileFmt.setInteger(MediaFormat.KEY_COLOR_STANDARD, MediaFormat.COLOR_STANDARD_BT709);
            noProfileFmt.setInteger(MediaFormat.KEY_COLOR_TRANSFER, MediaFormat.COLOR_TRANSFER_SDR_VIDEO);
            noProfileFmt.setInteger(MediaFormat.KEY_COLOR_RANGE, MediaFormat.COLOR_RANGE_LIMITED);
            if (Build.VERSION.SDK_INT >= 29) {
                noProfileFmt.setInteger(MediaFormat.KEY_MAX_B_FRAMES, 0);
                noProfileFmt.setFloat(MediaFormat.KEY_MAX_FPS_TO_ENCODER, (float) fps);
                noProfileFmt.setInteger(MediaFormat.KEY_PREPEND_HEADER_TO_SYNC_FRAMES, 1);
            }
            try {
                codec.reset();
                codec.configure(noProfileFmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            } catch (Exception secondEx) {
                MediaFormat fallback = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, w, h);
                fallback.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
                fallback.setInteger(MediaFormat.KEY_BIT_RATE, bitrate);
                fallback.setInteger(MediaFormat.KEY_FRAME_RATE, fps);
                fallback.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2);
                codec.reset();
                codec.configure(fallback, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            }
        }

        encoderSurface = codec.createInputSurface();
        codec.start();

        drainThread = new Thread(this::drainEncoderLoop, "OdakH264Drain");
        drainThread.start();
    }

    @SuppressWarnings("deprecation")
    private void createCaptureSession(boolean forceStandardFallback) {
        CameraDevice dev = cameraDevice;
        if (!running || dev == null || previewSurface == null || encoderSurface == null) return;

        List<Surface> targets = Arrays.asList(previewSurface, encoderSurface);
        boolean tryHighSpeed = activeHighSpeed && !forceStandardFallback;

        try {
            if (tryHighSpeed) {
                dev.createConstrainedHighSpeedCaptureSession(
                    targets,
                    new CameraCaptureSession.StateCallback() {
                        @Override
                        public void onConfigured(CameraCaptureSession session) {
                            if (!running || cameraDevice == null) {
                                session.close();
                                return;
                            }
                            captureSession = session;
                            startRepeatingCapture(session, true);
                        }

                        @Override
                        public void onConfigureFailed(CameraCaptureSession session) {
                            session.close();
                            if (running) {
                                activeHighSpeed = false;
                                createCaptureSession(true);
                            }
                        }
                    },
                    camHandler
                );
            } else {
                dev.createCaptureSession(
                    targets,
                    new CameraCaptureSession.StateCallback() {
                        @Override
                        public void onConfigured(CameraCaptureSession session) {
                            if (!running || cameraDevice == null) {
                                session.close();
                                return;
                            }
                            captureSession = session;
                            startRepeatingCapture(session, false);
                        }

                        @Override
                        public void onConfigureFailed(CameraCaptureSession session) {
                            session.close();
                            if (running && callback != null) {
                                callback.onError("Kamera oturumu başlatılamadı.");
                            }
                        }
                    },
                    camHandler
                );
            }
        } catch (CameraAccessException e) {
            if (tryHighSpeed) {
                activeHighSpeed = false;
                createCaptureSession(true);
            } else if (running && callback != null) {
                callback.onError("Kamera erişim hatası: " + e.getMessage());
            }
        }
    }

    private void startRepeatingCapture(CameraCaptureSession session, boolean highSpeed) {
        CameraDevice dev = cameraDevice;
        if (!running || dev == null) return;

        try {
            CaptureRequest.Builder builder = dev.createCaptureRequest(CameraDevice.TEMPLATE_RECORD);
            builder.addTarget(previewSurface);
            builder.addTarget(encoderSurface);
            builder.set(CaptureRequest.CONTROL_MODE, CaptureRequest.CONTROL_MODE_AUTO);
            builder.set(CaptureRequest.CONTROL_AE_MODE, CaptureRequest.CONTROL_AE_MODE_ON);
            builder.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO);

            if (activeFpsRange != null) {
                builder.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, activeFpsRange);
            }

            if (highSpeed && session instanceof CameraConstrainedHighSpeedCaptureSession) {
                CameraConstrainedHighSpeedCaptureSession hsSession =
                    (CameraConstrainedHighSpeedCaptureSession) session;
                List<CaptureRequest> burst = hsSession.createHighSpeedRequestList(builder.build());
                hsSession.setRepeatingBurst(burst, null, camHandler);
            } else {
                session.setRepeatingRequest(builder.build(), null, camHandler);
            }

            if (callback != null) {
                callback.onStarted(width, height, targetFps, highSpeed, sensorOrientation, useFront);
            }
        } catch (Exception e) {
            if (highSpeed && running) {
                activeHighSpeed = false;
                createCaptureSession(true);
            } else if (running && callback != null) {
                callback.onError("Kamera yayını başlatılamadı: " + e.getMessage());
            }
        }
    }

    private void drainEncoderLoop() {
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        ByteArrayOutputStream partialFrameBuf = new ByteArrayOutputStream();
        long startBaseUs = -1L;
        int framesInSec = 0;
        long fpsWindowStartMs = SystemClock.elapsedRealtime();

        while (running) {
            MediaCodec c = codec;
            if (c == null) break;
            try {
                int outIndex = c.dequeueOutputBuffer(info, 15_000);
                if (outIndex >= 0) {
                    ByteBuffer buf = c.getOutputBuffer(outIndex);
                    if (buf != null && info.size > 0) {
                        buf.position(info.offset);
                        buf.limit(info.offset + info.size);
                        byte[] chunk = new byte[info.size];
                        buf.get(chunk);

                        if ((info.flags & MediaCodec.BUFFER_FLAG_PARTIAL_FRAME) != 0) {
                            partialFrameBuf.write(chunk);
                            c.releaseOutputBuffer(outIndex, false);
                            continue;
                        }

                        byte[] data;
                        if (partialFrameBuf.size() > 0) {
                            partialFrameBuf.write(chunk);
                            data = partialFrameBuf.toByteArray();
                            partialFrameBuf.reset();
                        } else {
                            data = chunk;
                        }

                        if ((info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) {
                            cachedCodecConfig = data;
                        } else {
                            boolean isKey = (info.flags & MediaCodec.BUFFER_FLAG_KEY_FRAME) != 0;
                            byte[] payload = data;
                            if (isKey && cachedCodecConfig != null && (!containsNalType(data, 7) || !containsNalType(data, 8))) {
                                payload = new byte[cachedCodecConfig.length + data.length];
                                System.arraycopy(cachedCodecConfig, 0, payload, 0, cachedCodecConfig.length);
                                System.arraycopy(data, 0, payload, cachedCodecConfig.length, data.length);
                            }

                            framesInSec++;
                            long nowMs = SystemClock.elapsedRealtime();
                            long elapsed = nowMs - fpsWindowStartMs;
                            if (elapsed >= 1000L) {
                                measuredFps = Math.max(1, Math.round(framesInSec * 1000f / elapsed));
                                framesInSec = 0;
                                fpsWindowStartMs = nowMs;
                                if (callback != null) {
                                    callback.onFpsTick(measuredFps);
                                }
                            }

                            if (startBaseUs < 0) startBaseUs = info.presentationTimeUs;
                            long tsMs = Math.max(0L, (info.presentationTimeUs - startBaseUs) / 1000L);
                            byte[] packet = wrapH264Packet(
                                payload,
                                isKey,
                                rotationQuarter.get(),
                                width,
                                height,
                                measuredFps,
                                tsMs
                            );
                            if (callback != null) {
                                callback.onH264Packet(packet, isKey, measuredFps);
                            }
                        }
                    } else if ((info.flags & MediaCodec.BUFFER_FLAG_PARTIAL_FRAME) == 0 && partialFrameBuf.size() > 0) {
                        partialFrameBuf.reset();
                    }
                    c.releaseOutputBuffer(outIndex, false);
                }
            } catch (IllegalStateException e) {
                break;
            } catch (Exception ignored) {
                partialFrameBuf.reset();
                if (!running) break;
            }
        }
    }

    /**
     * 16-byte header + Annex-B H.264 NAL units:
     * [0..3] = 'H','2','6','4'
     * [4]    = flags (1 = keyframe, 0 = delta)
     * [5]    = rotQuarter (0..3 -> 0/90/180/270 deg)
     * [6..7] = width uint16 BE
     * [8..9] = height uint16 BE
     * [10..11] = encodedFps uint16 BE
     * [12..15] = timestampMs uint32 BE
     */
    private static byte[] wrapH264Packet(
        byte[] nal,
        boolean isKey,
        int rotQ,
        int w,
        int h,
        int fps,
        long tsMs
    ) {
        byte[] out = new byte[16 + nal.length];
        out[0] = 'H';
        out[1] = '2';
        out[2] = '6';
        out[3] = '4';
        out[4] = (byte) (isKey ? 1 : 0);
        out[5] = (byte) (rotQ & 0x03);
        out[6] = (byte) ((w >>> 8) & 0xFF);
        out[7] = (byte) (w & 0xFF);
        out[8] = (byte) ((h >>> 8) & 0xFF);
        out[9] = (byte) (h & 0xFF);
        out[10] = (byte) ((fps >>> 8) & 0xFF);
        out[11] = (byte) (fps & 0xFF);
        out[12] = (byte) ((tsMs >>> 24) & 0xFF);
        out[13] = (byte) ((tsMs >>> 16) & 0xFF);
        out[14] = (byte) ((tsMs >>> 8) & 0xFF);
        out[15] = (byte) (tsMs & 0xFF);
        System.arraycopy(nal, 0, out, 16, nal.length);
        return out;
    }

    private static boolean containsNalType(byte[] buf, int targetType) {
        for (int i = 0; i <= buf.length - 5; i++) {
            if (buf[i] == 0 && buf[i + 1] == 0) {
                int startLen = 0;
                if (buf[i + 2] == 1) startLen = 3;
                else if (buf[i + 2] == 0 && buf[i + 3] == 1) startLen = 4;
                if (startLen > 0 && i + startLen < buf.length) {
                    int nalType = buf[i + startLen] & 0x1F;
                    if (nalType == targetType) return true;
                }
            }
        }
        return false;
    }

    public synchronized void stop() {
        running = false;
        if (captureSession != null) {
            try { captureSession.stopRepeating(); } catch (Exception ignored) {}
            try { captureSession.close(); } catch (Exception ignored) {}
            captureSession = null;
        }
        if (cameraDevice != null) {
            try { cameraDevice.close(); } catch (Exception ignored) {}
            cameraDevice = null;
        }
        if (drainThread != null) {
            try { drainThread.join(400); } catch (InterruptedException ignored) {}
            drainThread = null;
        }
        if (codec != null) {
            try { codec.stop(); } catch (Exception ignored) {}
            try { codec.release(); } catch (Exception ignored) {}
            codec = null;
        }
        if (encoderSurface != null) {
            try { encoderSurface.release(); } catch (Exception ignored) {}
            encoderSurface = null;
        }
        if (previewSurface != null) {
            try { previewSurface.release(); } catch (Exception ignored) {}
            previewSurface = null;
        }
        if (camThread != null) {
            camThread.quitSafely();
            try { camThread.join(300); } catch (InterruptedException ignored) {}
            camThread = null;
            camHandler = null;
        }
        measuredFps = 0;
    }

    private static String selectCameraId(CameraManager manager, boolean wantFront) throws CameraAccessException {
        int desiredFacing = wantFront
            ? CameraCharacteristics.LENS_FACING_FRONT
            : CameraCharacteristics.LENS_FACING_BACK;
        String[] ids = manager.getCameraIdList();
        for (String id : ids) {
            CameraCharacteristics c = manager.getCameraCharacteristics(id);
            Integer facing = c.get(CameraCharacteristics.LENS_FACING);
            if (facing != null && facing == desiredFacing) {
                return id;
            }
        }
        return ids.length > 0 ? ids[0] : null;
    }

    private static boolean hasConstrainedHighSpeedCapability(CameraCharacteristics chars) {
        int[] caps = chars.get(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES);
        if (caps == null) return false;
        for (int cap : caps) {
            if (cap == CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES_CONSTRAINED_HIGH_SPEED_VIDEO) {
                return true;
            }
        }
        return false;
    }

    private static Size chooseBestSize(Size[] sizes, int reqW, int reqH) {
        if (sizes == null || sizes.length == 0) return null;
        for (Size s : sizes) {
            if (s.getWidth() == reqW && s.getHeight() == reqH) return s;
        }
        Size bestLe = null;
        long bestLeArea = -1;
        Size smallest = sizes[0];
        for (Size s : sizes) {
            long area = (long) s.getWidth() * s.getHeight();
            long smallArea = (long) smallest.getWidth() * smallest.getHeight();
            if (area < smallArea) smallest = s;
            if (s.getWidth() <= reqW && s.getHeight() <= reqH && area > bestLeArea) {
                bestLe = s;
                bestLeArea = area;
            }
        }
        return bestLe != null ? bestLe : smallest;
    }

    public static int queryMaxHighSpeedFps(Context ctx, boolean frontCamera) {
        try {
            CameraManager manager = (CameraManager) ctx.getSystemService(Context.CAMERA_SERVICE);
            String cameraId = selectCameraId(manager, frontCamera);
            if (cameraId == null) return 30;
            CameraCharacteristics chars = manager.getCameraCharacteristics(cameraId);
            if (!hasConstrainedHighSpeedCapability(chars)) return 30;
            StreamConfigurationMap map = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            if (map == null) return 30;
            int maxFps = 30;
            Range<Integer>[] ranges = map.getHighSpeedVideoFpsRanges();
            if (ranges != null) {
                for (Range<Integer> r : ranges) {
                    if (r.getUpper() > maxFps) {
                        maxFps = r.getUpper();
                    }
                }
            }
            return maxFps;
        } catch (Exception ignored) {
            return 30;
        }
    }

    public static boolean supportsResolution(Context ctx, boolean frontCamera, int w, int h) {
        try {
            CameraManager manager = (CameraManager) ctx.getSystemService(Context.CAMERA_SERVICE);
            String cameraId = selectCameraId(manager, frontCamera);
            if (cameraId == null) return false;
            CameraCharacteristics chars = manager.getCameraCharacteristics(cameraId);
            StreamConfigurationMap map = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            if (map == null) return false;
            Size[] sizes = map.getOutputSizes(SurfaceTexture.class);
            if (sizes == null) return false;
            for (Size s : sizes) {
                if (s.getWidth() == w && s.getHeight() == h) return true;
            }
            return false;
        } catch (Exception ignored) {
            return false;
        }
    }

    private static Range<Integer> chooseBestHighSpeedRange(Range<Integer>[] ranges, int reqFps) {
        if (ranges == null || ranges.length == 0) return null;
        Range<Integer> best = null;
        int bestScore = -1;
        for (Range<Integer> r : ranges) {
            int lo = r.getLower();
            int hi = r.getUpper();
            int score;
            if (reqFps >= 120) {
                if (lo >= 120 && hi >= 120) score = 100;
                else if (lo >= 60 && hi >= 120) score = 95;
                else if (lo >= 30 && hi >= 120) score = 85;
                else if (hi >= 120) score = 75;
                else score = hi;
            } else {
                if (lo == reqFps && hi == reqFps) score = 100;
                else if (lo == reqFps && hi > reqFps) score = 95;
                else if (lo < reqFps && hi == reqFps) score = 85;
                else if (lo >= 30 && hi >= reqFps) score = 75;
                else if (hi >= 60) score = 60;
                else score = 10;
            }
            if (score > bestScore) {
                bestScore = score;
                best = r;
            }
        }
        return best;
    }

    private static Range<Integer> chooseBestStandardRange(Range<Integer>[] ranges, int reqFps) {
        if (ranges == null || ranges.length == 0) return null;
        Range<Integer> best = null;
        int bestScore = -1;
        int target = Math.min(reqFps, 30);
        for (Range<Integer> r : ranges) {
            int lo = r.getLower();
            int hi = r.getUpper();
            int score = 0;
            if (lo == target && hi == target) score = 100;
            else if (hi == target) score = 80 + lo;
            else if (hi > target) score = 60;
            else score = hi;
            if (score > bestScore) {
                bestScore = score;
                best = r;
            }
        }
        return best;
    }
}
