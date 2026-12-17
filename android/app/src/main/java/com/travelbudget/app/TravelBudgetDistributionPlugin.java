package com.travelbudget.app;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;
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
    private static final String PUSH_PERMISSION_TAG = "WLNotificationPermission";
    private boolean pushPermissionRequestInFlight;

    private boolean runtimePushPermissionGranted() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
            || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
    }

    private boolean canDisplayPush() {
        return runtimePushPermissionGranted() && NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
    }

    private boolean canRequestPushPermission(AppCompatActivity activity) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && activity != null && !activity.isFinishing() && !activity.isDestroyed();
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
            // Only the live OS state should gate a request. Cached Capacitor denials
            // and previous installs' attempt markers can survive a permission reset.
            canTryUnresolved = canRequestPushPermission(activity) && !showRationale;
            response.put("receive", showRationale ? "prompt-with-rationale" : "denied");
        }
        response.put("canAttemptFirstTransactionRequest", canTryUnresolved);
        response.put("canAttemptUnresolvedRequest", canTryUnresolved);
        call.resolve(response);
    }

    @PluginMethod public void requestPushPermission(PluginCall call) {
        AppCompatActivity activity = getActivity();
        if (activity == null) { call.reject("Android notification permission is unavailable"); return; }
        activity.runOnUiThread(() -> {
            boolean firstTransaction = Boolean.TRUE.equals(call.getBoolean("firstTransaction", false));
            if (!canRequestPushPermission(activity) || runtimePushPermissionGranted()
                || (firstTransaction && shouldExplainPushPermission(activity))) {
                pushPermission(call);
                return;
            }
            if (pushPermissionRequestInFlight) {
                call.reject("Android notification permission request already in progress");
                return;
            }
            pushPermissionRequestInFlight = true;
            try {
                Log.i(PUSH_PERMISSION_TAG, firstTransaction ? "request:first-transaction" : "request:bell");
                requestPermissionForAlias("postNotifications", call, "onPushPermission");
            } catch (RuntimeException error) {
                pushPermissionRequestInFlight = false;
                call.reject("Android notification permission could not be requested");
            }
        });
    }

    @PermissionCallback private void onPushPermission(PluginCall call) {
        pushPermissionRequestInFlight = false;
        Log.i(PUSH_PERMISSION_TAG, canDisplayPush() ? "result:granted" : "result:not-granted");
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
