package com.deniz.odakkalkani.cam;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.SurfaceTexture;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.OrientationEventListener;
import android.view.TextureView;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.Spinner;
import android.widget.TextView;

import org.json.JSONObject;

public class MainActivity extends Activity {

    private static final int REQ_CAMERA = 101;
    private static final String PREFS_NAME = "odak_cam_prefs";

    private View statusDot;
    private TextView statusText;
    private TextView fpsChip;
    private TextView resChip;
    private TextView hintText;
    private TextureView previewView;
    private Button toggleBtn;
    private Button dimBtn;
    private Spinner facingSpinner;
    private Spinner resSpinner;
    private Spinner fpsSpinner;
    private Spinner bitrateSpinner;
    private Spinner rotationSpinner;
    private EditText wsUrlInput;
    private FrameLayout dimOverlay;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private HighSpeedCameraStreamer streamer;
    private SimpleWsClient wsClient;
    private OrientationEventListener orientationListener;

    private boolean streaming = false;
    private boolean pendingAutoStart = false;
    private boolean surfaceReady = false;
    private int deviceOrientationDeg = 0;
    private long lastTapMs = 0L;
    private long lastKeyReqMs = 0L;
    private boolean restoringUi = false;

    private final Runnable reconnectRunnable = new Runnable() {
        @Override
        public void run() {
            if (streaming) {
                connectWebSocket();
            }
        }
    };

    private static final int[] RESOLUTIONS_W = {1920, 1280};
    private static final int[] RESOLUTIONS_H = {1080, 720};
    private static final int[] FPS_VALUES = {60, 30};
    private static final int[] BITRATE_VALUES = {12_000_000, 8_000_000, 4_000_000};

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        bindViews();
        setupSpinners();
        loadPrefs();
        applyIntent(getIntent());

        streamer = new HighSpeedCameraStreamer(this, new HighSpeedCameraStreamer.Callback() {
            @Override
            public void onStarted(int width, int height, int targetFps, boolean highSpeedMode, int sensorOrientation, boolean isFront) {
                mainHandler.post(() -> {
                    String tag = highSpeedMode ? "@" + targetFps + " HS" : "@" + Math.min(targetFps, 30);
                    resChip.setText(width + "x" + height + tag);
                    updateRotationQuarter();
                    configurePreviewTransform(previewView.getWidth(), previewView.getHeight(), width, height, sensorOrientation);
                    SimpleWsClient client = wsClient;
                    if (client != null && client.isConnected()) {
                        sendHelloAndKeyFrame(client);
                    }
                    hintText.setText(
                        highSpeedMode
                            ? "60 FPS donanım modu aktif — telefon sabitlenebilir."
                            : "Standart kamera modu aktif (" + width + "x" + height + ")."
                    );
                });
            }

            @Override
            public void onH264Packet(byte[] packet, boolean isKeyFrame, int measuredFps) {
                SimpleWsClient client = wsClient;
                if (client != null && client.isConnected()) {
                    client.sendVideoFrame(packet, isKeyFrame);
                }
            }

            @Override
            public void onFpsTick(int measuredFps) {
                mainHandler.post(() -> {
                    String modeTag = (wsClient != null && wsClient.isConnected()) ? "H.264" : "Bekliyor";
                    fpsChip.setText(measuredFps + " FPS · " + modeTag);
                });
            }

            @Override
            public void onError(String message) {
                mainHandler.post(() -> {
                    setStatus(R.drawable.dot_err, "Kamera Hatası");
                    hintText.setText("Hata: " + message);
                    stopStreaming();
                });
            }
        });

        orientationListener = new OrientationEventListener(this, SensorManager.SENSOR_DELAY_NORMAL) {
            @Override
            public void onOrientationChanged(int orientation) {
                if (orientation == ORIENTATION_UNKNOWN) return;
                int snapped;
                if (orientation >= 315 || orientation < 45) snapped = 0;
                else if (orientation < 135) snapped = 90;
                else if (orientation < 225) snapped = 180;
                else snapped = 270;
                if (snapped != deviceOrientationDeg) {
                    deviceOrientationDeg = snapped;
                    updateRotationQuarter();
                }
            }
        };
        if (orientationListener.canDetectOrientation()) {
            orientationListener.enable();
        }

        previewView.setSurfaceTextureListener(new TextureView.SurfaceTextureListener() {
            @Override
            public void onSurfaceTextureAvailable(SurfaceTexture surface, int width, int height) {
                surfaceReady = true;
                if (pendingAutoStart && hasCameraPermission()) {
                    pendingAutoStart = false;
                    startStreaming();
                }
            }

            @Override
            public void onSurfaceTextureSizeChanged(SurfaceTexture surface, int width, int height) {
                if (streamer != null && streamer.isRunning()) {
                    configurePreviewTransform(
                        width,
                        height,
                        streamer.getWidth(),
                        streamer.getHeight(),
                        streamer.getSensorOrientation()
                    );
                }
            }

            @Override
            public boolean onSurfaceTextureDestroyed(SurfaceTexture surface) {
                surfaceReady = false;
                return true;
            }

            @Override
            public void onSurfaceTextureUpdated(SurfaceTexture surface) {}
        });

        toggleBtn.setOnClickListener(v -> {
            if (streaming) {
                stopStreaming();
            } else {
                startStreamingWithPermission();
            }
        });

        dimBtn.setOnClickListener(v -> dimOverlay.setVisibility(View.VISIBLE));

        dimOverlay.setOnClickListener(v -> {
            long now = System.currentTimeMillis();
            if (now - lastTapMs < 350L) {
                dimOverlay.setVisibility(View.GONE);
            }
            lastTapMs = now;
        });

        if (pendingAutoStart) {
            startStreamingWithPermission();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        boolean wasRunning = streaming;
        applyIntent(intent);
        if (pendingAutoStart) {
            if (wasRunning) {
                stopStreaming();
            }
            startStreamingWithPermission();
        }
    }

    @Override
    protected void onDestroy() {
        stopStreaming();
        if (orientationListener != null) {
            orientationListener.disable();
        }
        super.onDestroy();
    }

    private void bindViews() {
        statusDot = findViewById(R.id.statusDot);
        statusText = findViewById(R.id.statusText);
        fpsChip = findViewById(R.id.fpsChip);
        resChip = findViewById(R.id.resChip);
        hintText = findViewById(R.id.hintText);
        previewView = findViewById(R.id.previewView);
        toggleBtn = findViewById(R.id.toggleBtn);
        dimBtn = findViewById(R.id.dimBtn);
        facingSpinner = findViewById(R.id.facingSpinner);
        resSpinner = findViewById(R.id.resSpinner);
        fpsSpinner = findViewById(R.id.fpsSpinner);
        bitrateSpinner = findViewById(R.id.bitrateSpinner);
        rotationSpinner = findViewById(R.id.rotationSpinner);
        wsUrlInput = findViewById(R.id.wsUrlInput);
        dimOverlay = findViewById(R.id.dimOverlay);
    }

    private ArrayAdapter<String> makeDarkAdapter(String[] items) {
        return new ArrayAdapter<String>(this, android.R.layout.simple_spinner_item, items) {
            @Override
            public View getView(int position, View convertView, ViewGroup parent) {
                View v = super.getView(position, convertView, parent);
                if (v instanceof TextView) {
                    TextView tv = (TextView) v;
                    tv.setTextColor(Color.parseColor("#F1F5F9"));
                    tv.setTextSize(13f);
                }
                return v;
            }

            @Override
            public View getDropDownView(int position, View convertView, ViewGroup parent) {
                View v = super.getDropDownView(position, convertView, parent);
                v.setBackgroundColor(Color.parseColor("#1E293B"));
                if (v instanceof TextView) {
                    TextView tv = (TextView) v;
                    tv.setTextColor(Color.parseColor("#F1F5F9"));
                    tv.setPadding(24, 22, 24, 22);
                }
                return v;
            }
        };
    }

    private void setupSpinners() {
        facingSpinner.setAdapter(makeDarkAdapter(new String[]{"Arka Kamera", "Ön Kamera"}));
        resSpinner.setAdapter(makeDarkAdapter(new String[]{"1920x1080", "1280x720"}));
        fpsSpinner.setAdapter(makeDarkAdapter(new String[]{"60 FPS", "30 FPS"}));
        bitrateSpinner.setAdapter(makeDarkAdapter(new String[]{"Yüksek (12 Mbps)", "Dengeli (8 Mbps)", "Hızlı (4 Mbps)"}));
        rotationSpinner.setAdapter(makeDarkAdapter(new String[]{"Otomatik", "0°", "90°", "180°", "270°"}));

        AdapterView.OnItemSelectedListener restartListener = new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                if (restoringUi) return;
                savePrefs();
                if (parent == rotationSpinner) {
                    updateRotationQuarter();
                    return;
                }
                if (streaming) {
                    restartCameraOnly();
                }
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {}
        };

        facingSpinner.setOnItemSelectedListener(restartListener);
        resSpinner.setOnItemSelectedListener(restartListener);
        fpsSpinner.setOnItemSelectedListener(restartListener);
        bitrateSpinner.setOnItemSelectedListener(restartListener);
        rotationSpinner.setOnItemSelectedListener(restartListener);
    }

    private void loadPrefs() {
        restoringUi = true;
        try {
            SharedPreferences p = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            facingSpinner.setSelection(Math.min(1, Math.max(0, p.getInt("facing", 0))));
            resSpinner.setSelection(Math.min(1, Math.max(0, p.getInt("res", 0))));
            fpsSpinner.setSelection(Math.min(1, Math.max(0, p.getInt("fps", 0))));
            bitrateSpinner.setSelection(Math.min(2, Math.max(0, p.getInt("bitrate", 1))));
            rotationSpinner.setSelection(Math.min(4, Math.max(0, p.getInt("rotation", 0))));
            String savedUrl = p.getString("ws_url", "");
            if (savedUrl != null && !savedUrl.isEmpty()) {
                wsUrlInput.setText(savedUrl);
            }
        } finally {
            restoringUi = false;
        }
    }

    private void savePrefs() {
        SharedPreferences.Editor ed = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit();
        ed.putInt("facing", facingSpinner.getSelectedItemPosition());
        ed.putInt("res", resSpinner.getSelectedItemPosition());
        ed.putInt("fps", fpsSpinner.getSelectedItemPosition());
        ed.putInt("bitrate", bitrateSpinner.getSelectedItemPosition());
        ed.putInt("rotation", rotationSpinner.getSelectedItemPosition());
        ed.putString("ws_url", wsUrlInput.getText().toString().trim());
        ed.apply();
    }

    private void applyIntent(Intent intent) {
        if (intent == null) return;
        String url = intent.getStringExtra("ws_url");
        if (url != null && !url.trim().isEmpty()) {
            wsUrlInput.setText(url.trim());
            savePrefs();
        }
        if (intent.getBooleanExtra("autostart", false)) {
            pendingAutoStart = true;
        }
    }

    private boolean hasCameraPermission() {
        return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    private void startStreamingWithPermission() {
        if (!hasCameraPermission()) {
            requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
            return;
        }
        if (!surfaceReady && !previewView.isAvailable()) {
            pendingAutoStart = true;
            return;
        }
        startStreaming();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_CAMERA) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                if (surfaceReady || previewView.isAvailable()) {
                    pendingAutoStart = false;
                    startStreaming();
                } else {
                    pendingAutoStart = true;
                }
            } else {
                pendingAutoStart = false;
                setStatus(R.drawable.dot_err, "Kamera İzni Reddedildi");
                hintText.setText("Devam etmek için uygulama ayarlarından kamera izni ver.");
            }
        }
    }

    private void startStreaming() {
        savePrefs();
        streaming = true;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        toggleBtn.setText("Bağlantıyı Kes");
        dimBtn.setEnabled(true);
        setStatus(R.drawable.dot_warn, "Kamera Açılıyor...");

        restartCameraOnly();
        connectWebSocket();
    }

    private void restartCameraOnly() {
        boolean wantFront = facingSpinner.getSelectedItemPosition() == 1;
        int resIdx = Math.min(1, Math.max(0, resSpinner.getSelectedItemPosition()));
        int fpsIdx = Math.min(1, Math.max(0, fpsSpinner.getSelectedItemPosition()));
        int brIdx = Math.min(2, Math.max(0, bitrateSpinner.getSelectedItemPosition()));

        streamer.start(
            previewView,
            wantFront,
            RESOLUTIONS_W[resIdx],
            RESOLUTIONS_H[resIdx],
            FPS_VALUES[fpsIdx],
            BITRATE_VALUES[brIdx]
        );
    }

    private void stopStreaming() {
        streaming = false;
        pendingAutoStart = false;
        mainHandler.removeCallbacks(reconnectRunnable);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        if (wsClient != null) {
            wsClient.close();
            wsClient = null;
        }
        if (streamer != null) {
            streamer.stop();
        }
        dimOverlay.setVisibility(View.GONE);
        toggleBtn.setText("Kamerayı Başlat");
        dimBtn.setEnabled(false);
        fpsChip.setText("0 FPS");
        setStatus(R.drawable.dot_idle, "Bağlı Değil");
    }

    private void connectWebSocket() {
        mainHandler.removeCallbacks(reconnectRunnable);
        if (!streaming) return;
        String url = wsUrlInput.getText().toString().trim();
        if (url.isEmpty()) {
            setStatus(R.drawable.dot_err, "Adres Gerekli");
            hintText.setText("PC'deki USB tabından '60 FPS Uygulamasını Aç' butonuna bas.");
            return;
        }

        if (wsClient != null) {
            wsClient.close();
            wsClient = null;
        }

        setStatus(R.drawable.dot_warn, "PC'ye Bağlanıyor...");
        SimpleWsClient client = new SimpleWsClient(url, new SimpleWsClient.Listener() {
            @Override
            public void onOpen() {
                mainHandler.post(() -> {
                    if (!streaming || wsClient == null) return;
                    setStatus(R.drawable.dot_live, "Canlı Yayın (H.264)");
                    sendHelloAndKeyFrame(wsClient);
                });
            }

            @Override
            public void onTextMessage(String text) {
                try {
                    JSONObject obj = new JSONObject(text);
                    if ("h264-request-keyframe".equals(obj.optString("type")) && streamer != null) {
                        streamer.requestKeyFrame();
                    }
                } catch (Exception ignored) {}
            }

            @Override
            public void onClose(int code, String reason) {
                mainHandler.post(() -> {
                    if (!streaming) {
                        setStatus(R.drawable.dot_idle, "Bağlı Değil");
                        return;
                    }
                    if (code == 4001) {
                        setStatus(R.drawable.dot_err, "Geçersiz PIN");
                        hintText.setText("PIN süresi doldu. PC uygulamasından tekrar Aç butonuna bas.");
                        stopStreaming();
                        return;
                    }
                    setStatus(R.drawable.dot_warn, "Yeniden Bağlanıyor...");
                    mainHandler.postDelayed(reconnectRunnable, 1500L);
                });
            }

            @Override
            public void onError(String message) {
                mainHandler.post(() -> {
                    if (streaming) {
                        setStatus(R.drawable.dot_warn, "Bağlantı Bekleniyor...");
                    }
                });
            }

            @Override
            public void onFrameDropped() {
                long now = System.currentTimeMillis();
                if (now - lastKeyReqMs > 500L && streamer != null) {
                    lastKeyReqMs = now;
                    streamer.requestKeyFrame();
                }
            }
        });
        wsClient = client;
        client.connect();
    }

    private void sendHelloAndKeyFrame(SimpleWsClient client) {
        if (client == null || !client.isConnected() || streamer == null) return;
        try {
            JSONObject hello = new JSONObject();
            hello.put("type", "hello");
            hello.put("device", Build.MODEL + " (APK)");
            hello.put("transport", "h264");
            hello.put("width", streamer.getWidth());
            hello.put("height", streamer.getHeight());
            client.sendText(hello.toString());
        } catch (Exception ignored) {}
        streamer.requestKeyFrame();
    }

    private void updateRotationQuarter() {
        if (streamer == null) return;
        int sel = rotationSpinner.getSelectedItemPosition();
        if (sel > 0) {
            streamer.setRotationQuarter(sel - 1);
            return;
        }
        int sensorOri = streamer.getSensorOrientation();
        int cwDeg;
        if (streamer.isFrontFacing()) {
            cwDeg = (sensorOri - deviceOrientationDeg + 360) % 360;
        } else {
            cwDeg = (sensorOri + deviceOrientationDeg) % 360;
        }
        streamer.setRotationQuarter((cwDeg / 90) & 3);
    }

    private void configurePreviewTransform(int viewW, int viewH, int bufW, int bufH, int sensorOri) {
        if (viewW <= 0 || viewH <= 0 || bufW <= 0 || bufH <= 0) return;
        boolean swapped = (sensorOri == 90 || sensorOri == 270);
        float dispW = swapped ? bufH : bufW;
        float dispH = swapped ? bufW : bufH;

        float scale = Math.min(viewW / dispW, viewH / dispH);
        float targetW = dispW * scale;
        float targetH = dispH * scale;

        Matrix matrix = new Matrix();
        matrix.setScale(targetW / viewW, targetH / viewH, viewW / 2f, viewH / 2f);
        previewView.setTransform(matrix);
    }

    private void setStatus(int dotDrawable, String text) {
        statusDot.setBackgroundResource(dotDrawable);
        statusText.setText(text);
    }
}
