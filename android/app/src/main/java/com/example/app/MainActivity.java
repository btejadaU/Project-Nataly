package com.example.app;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeInstallerPlugin.class);
        registerPlugin(NativeNotificationPlugin.class);
        registerPlugin(NativeBiometricPlugin.class);
        super.onCreate(savedInstanceState);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(
                        "(function() {" +
                        "  if (typeof window.__handleAndroidBackButton === 'function') {" +
                        "    return Boolean(window.__handleAndroidBackButton());" +
                        "  }" +
                        "  return false;" +
                        "})()",
                        value -> {
                            if (!"true".equals(value)) {
                                runOnUiThread(() -> moveTaskToBack(true));
                            }
                        }
                    );
                } else {
                    moveTaskToBack(true);
                }
            }
        });
    }
}
