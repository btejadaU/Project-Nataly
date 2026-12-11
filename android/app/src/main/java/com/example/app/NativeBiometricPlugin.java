package com.example.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.hardware.fingerprint.FingerprintManager;
import android.os.Build;
import android.provider.Settings;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.concurrent.Executor;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

@CapacitorPlugin(name = "NativeBiometric")
public class NativeBiometricPlugin extends Plugin {

    private static final String KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String KEY_ALIAS = "ProjectNatalyBiometricKey";
    private static final String PREFS_NAME = "project_nataly_biometric_vault";
    private static final String PREF_CIPHERTEXT = "encrypted_payload";
    private static final String PREF_IV = "encryption_iv";
    private static final String PREF_ROLE = "saved_role";
    private static final String PREF_IDENTIFIER = "saved_identifier";

    public NativeBiometricPlugin() {
        super();
    }

    private SecretKey getOrCreateSecretKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER);
        keyStore.load(null);
        if (keyStore.containsAlias(KEY_ALIAS)) {
            KeyStore.SecretKeyEntry entry = (KeyStore.SecretKeyEntry) keyStore.getEntry(KEY_ALIAS, null);
            return entry.getSecretKey();
        }

        KeyGenerator keyGenerator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            KEYSTORE_PROVIDER
        );
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build();
        keyGenerator.init(spec);
        return keyGenerator.generateKey();
    }

    private String encryptPayload(String plainText, SharedPreferences.Editor editor) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey());
        byte[] iv = cipher.getIV();
        byte[] encrypted = cipher.doFinal(plainText.getBytes(StandardCharsets.UTF_8));
        editor.putString(PREF_IV, Base64.encodeToString(iv, Base64.NO_WRAP));
        return Base64.encodeToString(encrypted, Base64.NO_WRAP);
    }

    private String decryptPayload(SharedPreferences prefs) throws Exception {
        String cipherTextB64 = prefs.getString(PREF_CIPHERTEXT, null);
        String ivB64 = prefs.getString(PREF_IV, null);
        if (cipherTextB64 == null || ivB64 == null) {
            return null;
        }
        byte[] iv = Base64.decode(ivB64, Base64.NO_WRAP);
        byte[] encrypted = Base64.decode(cipherTextB64, Base64.NO_WRAP);

        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        GCMParameterSpec spec = new GCMParameterSpec(128, iv);
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateSecretKey(), spec);
        byte[] decrypted = cipher.doFinal(encrypted);
        return new String(decrypted, StandardCharsets.UTF_8);
    }

    @SuppressWarnings("deprecation")
    private int evaluateBiometrics(Context context) {
        if (context == null) return BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE;
        try {
            BiometricManager manager = BiometricManager.from(context);

            // 1. Probar autenticadores fuertes (huella clase 3)
            int resStrong = manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);
            if (resStrong == BiometricManager.BIOMETRIC_SUCCESS) return BiometricManager.BIOMETRIC_SUCCESS;

            // 2. Probar autenticadores débiles (sensores ópticos en pantalla / rostro)
            int resWeak = manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK);
            if (resWeak == BiometricManager.BIOMETRIC_SUCCESS) return BiometricManager.BIOMETRIC_SUCCESS;

            // 3. Probar combinación BIOMETRIC_STRONG | BIOMETRIC_WEAK
            int resCombined = manager.canAuthenticate(
                BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.BIOMETRIC_WEAK
            );
            if (resCombined == BiometricManager.BIOMETRIC_SUCCESS) return BiometricManager.BIOMETRIC_SUCCESS;

            // 4. Probar método general sin argumentos
            int resLegacy = manager.canAuthenticate();
            if (resLegacy == BiometricManager.BIOMETRIC_SUCCESS) return BiometricManager.BIOMETRIC_SUCCESS;

            // 5. Respaldo directo con el servicio de hardware FingerprintManager del sistema Android
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                try {
                    FingerprintManager fpManager = (FingerprintManager) context.getSystemService(Context.FINGERPRINT_SERVICE);
                    if (fpManager != null && fpManager.isHardwareDetected()) {
                        if (fpManager.hasEnrolledFingerprints()) {
                            return BiometricManager.BIOMETRIC_SUCCESS;
                        } else {
                            return BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED;
                        }
                    }
                } catch (Exception ignored) {
                }
            }

            if (resStrong == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED ||
                resWeak == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED ||
                resCombined == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED ||
                resLegacy == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) {
                return BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED;
            }

            return resCombined;
        } catch (Exception e) {
            return BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE;
        }
    }

    private boolean canUseBiometrics(Context context) {
        return evaluateBiometrics(context) == BiometricManager.BIOMETRIC_SUCCESS;
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        Context context = getContext();
        JSObject ret = new JSObject();
        int authCode = evaluateBiometrics(context);
        boolean available = (authCode == BiometricManager.BIOMETRIC_SUCCESS);
        boolean hasHardware = (authCode != BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE);
        boolean isEnrolled = (authCode != BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED);

        ret.put("available", available);
        ret.put("authCode", authCode);
        ret.put("hasHardware", hasHardware);
        ret.put("isEnrolled", isEnrolled);
        ret.put("statusReason",
            authCode == BiometricManager.BIOMETRIC_SUCCESS ? "ready" :
            authCode == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED ? "none_enrolled" :
            authCode == BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE ? "no_hardware" : "unavailable"
        );

        if (context != null) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            boolean hasSaved = prefs.contains(PREF_CIPHERTEXT);
            ret.put("hasCredentials", available && hasSaved);
            ret.put("savedRole", prefs.getString(PREF_ROLE, ""));
            ret.put("savedIdentifier", prefs.getString(PREF_IDENTIFIER, ""));
        } else {
            ret.put("hasCredentials", false);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void openBiometricSettings(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Contexto no disponible");
            return;
        }
        try {
            Intent intent = new Intent();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                intent.setAction(Settings.ACTION_BIOMETRIC_ENROLL);
                intent.putExtra(
                    Settings.EXTRA_BIOMETRIC_AUTHENTICATORS_ALLOWED,
                    BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.BIOMETRIC_WEAK
                );
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                intent.setAction(Settings.ACTION_FINGERPRINT_ENROLL);
            } else {
                intent.setAction(Settings.ACTION_SECURITY_SETTINGS);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            try {
                Intent secIntent = new Intent(Settings.ACTION_SECURITY_SETTINGS);
                secIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(secIntent);
                JSObject ret = new JSObject();
                ret.put("opened", true);
                call.resolve(ret);
            } catch (Exception err2) {
                call.reject("No se pudo abrir la configuración: " + err2.getMessage());
            }
        }
    }

    @PluginMethod
    public void saveCredentials(PluginCall call) {
        String role = call.getString("role", "");
        String identifier = call.getString("identifier", "");
        String password = call.getString("password", "");

        if (role.isEmpty() || identifier.isEmpty() || password.isEmpty()) {
            call.reject("Datos incompletos para guardar credencial biométrica");
            return;
        }

        try {
            JSONObject payload = new JSONObject();
            payload.put("role", role);
            payload.put("identifier", identifier);
            payload.put("password", password);

            SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            SharedPreferences.Editor editor = prefs.edit();
            String encrypted = encryptPayload(payload.toString(), editor);
            editor.putString(PREF_CIPHERTEXT, encrypted);
            editor.putString(PREF_ROLE, role);
            editor.putString(PREF_IDENTIFIER, identifier);
            editor.apply();

            JSObject ret = new JSObject();
            ret.put("saved", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Error al cifrar credenciales biométricas: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void clearCredentials(PluginCall call) {
        Context context = getContext();
        if (context != null) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().clear().apply();
        }
        JSObject ret = new JSObject();
        ret.put("cleared", true);
        call.resolve(ret);
    }

    private BiometricPrompt.PromptInfo buildPromptInfo(String title, String subtitle, String negativeButtonText) {
        return new BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setSubtitle(subtitle)
            .setAllowedAuthenticators(
                BiometricManager.Authenticators.BIOMETRIC_STRONG
                    | BiometricManager.Authenticators.BIOMETRIC_WEAK
            )
            .setNegativeButtonText(negativeButtonText)
            .build();
    }

    @PluginMethod
    public void verifyIdentity(final PluginCall call) {
        final FragmentActivity activity = getActivity();
        final Context context = getContext();
        if (activity == null || context == null) {
            call.reject("Actividad no disponible");
            return;
        }

        if (!canUseBiometrics(context)) {
            call.reject("Biometría no disponible o no configurada en este dispositivo");
            return;
        }

        final String title = call.getString("title", "Confirmar huella dactilar");
        final String subtitle = call.getString("subtitle", "Verifica tu huella para activar el ingreso biométrico");
        final String negativeButtonText = call.getString("negativeButtonText", "Cancelar");

        activity.runOnUiThread(() -> {
            Executor executor = ContextCompat.getMainExecutor(context);
            BiometricPrompt biometricPrompt = new BiometricPrompt(
                activity,
                executor,
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                        super.onAuthenticationError(errorCode, errString);
                        call.reject(errString.toString(), String.valueOf(errorCode));
                    }

                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        super.onAuthenticationSucceeded(result);
                        JSObject ret = new JSObject();
                        ret.put("verified", true);
                        call.resolve(ret);
                    }

                    @Override
                    public void onAuthenticationFailed() {
                        super.onAuthenticationFailed();
                    }
                }
            );

            biometricPrompt.authenticate(buildPromptInfo(title, subtitle, negativeButtonText));
        });
    }

    @PluginMethod
    public void authenticateAndGetCredentials(final PluginCall call) {
        final FragmentActivity activity = getActivity();
        final Context context = getContext();
        if (activity == null || context == null) {
            call.reject("Actividad no disponible");
            return;
        }

        if (!canUseBiometrics(context)) {
            call.reject("Biometría no disponible o no configurada en este dispositivo");
            return;
        }

        final SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.contains(PREF_CIPHERTEXT)) {
            call.reject("No hay credenciales biométricas guardadas");
            return;
        }

        final String title = call.getString("title", "Acceso Biométrico");
        final String subtitle = call.getString("subtitle", "Confirma tu identidad para entrar a Project Nataly");

        activity.runOnUiThread(() -> {
            Executor executor = ContextCompat.getMainExecutor(context);
            BiometricPrompt biometricPrompt = new BiometricPrompt(
                activity,
                executor,
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                        super.onAuthenticationError(errorCode, errString);
                        call.reject(errString.toString(), String.valueOf(errorCode));
                    }

                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        super.onAuthenticationSucceeded(result);
                        try {
                            String decryptedJson = decryptPayload(prefs);
                            if (decryptedJson == null) {
                                call.reject("No se encontraron credenciales válidas");
                                return;
                            }
                            JSONObject json = new JSONObject(decryptedJson);
                            JSObject ret = new JSObject();
                            ret.put("role", json.optString("role", ""));
                            ret.put("identifier", json.optString("identifier", ""));
                            ret.put("password", json.optString("password", ""));
                            call.resolve(ret);
                        } catch (Exception e) {
                            call.reject("Error al descifrar credenciales: " + e.getMessage(), e);
                        }
                    }

                    @Override
                    public void onAuthenticationFailed() {
                        super.onAuthenticationFailed();
                    }
                }
            );

            biometricPrompt.authenticate(buildPromptInfo(title, subtitle, "Usar contraseña"));
        });
    }
}

