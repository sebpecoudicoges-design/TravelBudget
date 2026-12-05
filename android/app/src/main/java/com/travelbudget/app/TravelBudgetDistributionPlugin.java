package com.travelbudget.app;

import androidx.appcompat.app.AppCompatActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "TravelBudgetDistribution")
public class TravelBudgetDistributionPlugin extends Plugin {
    @PluginMethod public void inspect(PluginCall call) {
        AppCompatActivity activity = getActivity();
        JSObject response = new JSObject();
        response.put("source", activity != null && PlayFlexibleUpdates.isPlayInstall(activity) ? "google_play" : "other");
        call.resolve(response);
    }
}
