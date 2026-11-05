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
                                dispatchAppLifecycleEvent(false);
                                runOnUiThread(() -> moveTaskToBack(true));
                            }
                        }
                    );
                } else {
                    dispatchAppLifecycleEvent(false);
                    moveTaskToBack(true);
                }
            }
        });
    }

    @Override
    public void onPause() {
        dispatchAppLifecycleEvent(false);
        super.onPause();
    }

    @Override
    public void onStop() {
        dispatchAppLifecycleEvent(false);
        super.onStop();
    }

    @Override
    public void onResume() {
        super.onResume();
        dispatchAppLifecycleEvent(true);
    }

    private void dispatchAppLifecycleEvent(boolean isActive) {
        if (getBridge() != null && getBridge().getWebView() != null) {
            final String activeLiteral = isActive ? "true" : "false";
            getBridge().getWebView().post(() -> {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(
                        "(function() {" +
                        "  try {" +
                        "    if (typeof window.__handleAndroidLifecycleChange === 'function') {" +
                        "      window.__handleAndroidLifecycleChange(" + activeLiteral + ");" +
                        "    }" +
                        "    window.dispatchEvent(new CustomEvent('nataly:app-state-change', { detail: { isActive: " + activeLiteral + " } }));" +
                        "  } catch (e) {}" +
                        "})()",
                        null
                    );
                }
            });
        }
    }
}
