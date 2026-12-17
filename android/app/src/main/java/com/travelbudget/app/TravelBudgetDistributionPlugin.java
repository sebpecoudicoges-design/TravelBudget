package com.travelbudget.app;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.appcompat.app.AppCompatActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.firebase.messaging.FirebaseMessaging;

@CapacitorPlugin(name = "TravelBudgetDistribution", permissions = @Permission(alias = "postNotifications", strings = { Manifest.permission.POST_NOTIFICATIONS }))
public class TravelBudgetDistributionPlugin extends Plugin {
    private static final String PUSH_OWNER = "active_owner";
    private static final String NO_OWNER = "none";
    private static final String PUSH_PERMISSION_PREFS = "tb_native_push_permission";
    private static final String SYSTEM_REQUEST_ATTEMPTED = "system_request_attempted";

    private boolean runtimePushPermissionGranted() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
            || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
    }

    private boolean canDisplayPush() {
        return runtimePushPermissionGranted() && NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
    }

    private SharedPreferences pushPermissionPreferences() {
        return getContext().getSharedPreferences(PUSH_PERMISSION_PREFS, 0);
    }

    private boolean canTryUnresolvedPushPermission(AppCompatActivity activity, boolean showRationale) {
        return activity != null && !activity.isFinishing() && !activity.isDestroyed()
            && !showRationale && !pushPermissionPreferences().getBoolean(SYSTEM_REQUEST_ATTEMPTED, false);
    }

    private boolean shouldExplainPushPermission(AppCompatActivity activity) {
        return activity != null && ActivityCompat.shouldShowRequestPermissionRationale(activity,
            Manifest.permission.POST_NOTIFICATIONS);
    }

    @PluginMethod public void pushPermission(PluginCall call) {
        JSObject response = new JSObject();
        boolean canTryUnresolved = false;
        if (runtimePushPermissionGranted()) {
            response.put("receive", canDisplayPush() ? "granted" : "denied");
        } else {
            AppCompatActivity activity = getActivity();
            boolean showRationale = shouldExplainPushPermission(activity);
            com.getcapacitor.PermissionState state = getPermissionState("postNotifications");
            // Capacitor's cached denial can outlive a reset of the OS permission.
            // Android, not that cache, decides whether a one-time request shows a dialog.
            // A rationale reflects a prior refusal: only an explicit tap may request again.
            canTryUnresolved = canTryUnresolvedPushPermission(activity, showRationale);
            String receive = "denied";
            if (showRationale) receive = "prompt-with-rationale";
            else if (canTryUnresolved && state == com.getcapacitor.PermissionState.PROMPT) receive = "prompt";
            response.put("receive", receive);
        }
        response.put("canAttemptFirstTransactionRequest", canTryUnresolved);
        response.put("canAttemptUnresolvedRequest", canTryUnresolved);
        call.resolve(response);
    }

    @PluginMethod public void requestPushPermission(PluginCall call) {
        AppCompatActivity activity = getActivity();
        if (activity == null) { call.reject("Android notification permission is unavailable"); return; }
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) {
                call.reject("Android notification permission is unavailable");
                return;
            }
            boolean rationale = shouldExplainPushPermission(activity);
            boolean firstTransaction = Boolean.TRUE.equals(call.getBoolean("firstTransaction", false));
            boolean canRequest = canTryUnresolvedPushPermission(activity, rationale)
                || (!firstTransaction && rationale);
            if (runtimePushPermissionGranted() || !canRequest) {
                pushPermission(call);
                return;
            }
            SharedPreferences history = pushPermissionPreferences();
            boolean alreadyAttempted = history.getBoolean(SYSTEM_REQUEST_ATTEMPTED, false);
            history.edit().putBoolean(SYSTEM_REQUEST_ATTEMPTED, true).apply();
            try {
                requestPermissionForAlias("postNotifications", call, "onPushPermission");
            } catch (RuntimeException error) {
                if (!alreadyAttempted) history.edit().remove(SYSTEM_REQUEST_ATTEMPTED).apply();
                call.reject("Android notification permission could not be requested");
            }
        });
    }

    @PermissionCallback private void onPushPermission(PluginCall call) {
        pushPermission(call);
    }

    @PluginMethod public void preparePushAccount(PluginCall call) {
        String owner = call.getString("owner", "");
        if (!owner.isEmpty() && !owner.matches("[0-9a-fA-F-]{36}")) {
            call.reject("Invalid push account");
            return;
        }
        final String key = owner.isEmpty() ? NO_OWNER : owner;
        SharedPreferences prefs = getContext().getSharedPreferences("tb_native_push_account", 0);
        if (key.equals(prefs.getString(PUSH_OWNER, ""))) {
            call.resolve();
            return;
        }
        try {
            FirebaseMessaging messaging = FirebaseMessaging.getInstance();
            // Rotation, not transfer: never overwrite the previous account's
            // server token and never register until Firebase confirms deletion.
            messaging.setAutoInitEnabled(false);
            messaging.deleteToken().addOnCompleteListener(task -> {
                if (!task.isSuccessful() || !prefs.edit().putString(PUSH_OWNER, key).commit()) {
                    call.reject("Could not reset notifications for this account");
                    return;
                }
                call.resolve();
            });
        } catch (IllegalStateException e) {
            call.reject("Firebase is unavailable");
        }
    }

    @PluginMethod public void scopedPushToken(PluginCall call) {
        if (!canDisplayPush()) {
            call.reject("Android notification permission is not granted");
            return;
        }
        String owner = call.getString("owner", "");
        SharedPreferences prefs = getContext().getSharedPreferences("tb_native_push_account", 0);
        if (owner.isEmpty() || !owner.equals(prefs.getString(PUSH_OWNER, ""))) {
            call.reject("Push account not prepared");
            return;
        }
        try {
            FirebaseMessaging messaging = FirebaseMessaging.getInstance();
            messaging.setAutoInitEnabled(true);
            messaging.getToken().addOnCompleteListener(task -> {
                if (!task.isSuccessful() || !canDisplayPush() || !owner.equals(prefs.getString(PUSH_OWNER, ""))) {
                    call.reject("Could not register notifications");
                    return;
                }
                JSObject response = new JSObject();
                response.put("value", task.getResult());
                call.resolve(response);
            });
        } catch (IllegalStateException e) {
            call.reject("Firebase is unavailable");
        }
    }

    @PluginMethod public void inspect(PluginCall call) {
        AppCompatActivity activity = getActivity();
        JSObject response = new JSObject();
        response.put("source", activity != null && PlayFlexibleUpdates.isPlayInstall(activity) ? "google_play" : "other");
        try {
            String packageName = getContext().getPackageName();
            response.put("packageName", packageName);
            response.put("versionName", getContext().getPackageManager().getPackageInfo(packageName, 0).versionName);
        } catch (PackageManager.NameNotFoundException ignored) {}
        call.resolve(response);
    }
    @PluginMethod public void openNotificationSettings(PluginCall call) {
        AppCompatActivity activity = getActivity();
        if (activity == null) { call.reject("Settings unavailable"); return; }
        activity.runOnUiThread(() -> {
            try {
                Intent intent = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, activity.getPackageName())
                    : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + activity.getPackageName()));
                activity.startActivity(intent);
                call.resolve();
            } catch (RuntimeException ex) { call.reject("Settings unavailable"); }
        });
    }
}
