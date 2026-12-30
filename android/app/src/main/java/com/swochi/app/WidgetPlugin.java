package com.swochi.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/** Pont entre l'appli et le widget (voir src/widget.js). */
@CapacitorPlugin(name = "WidgetSuivi")
public class WidgetPlugin extends Plugin {
    private final ExecutorService file = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void definir(PluginCall call) {
        final Context c = getContext().getApplicationContext();
        final JSObject contenu = call.getObject("contenu", new JSObject());
        DonneesWidget.ecrireContenu(c, contenu.toString());
        WidgetSuivi.rafraichir(c);
        call.resolve();
        file.execute(() -> {
            if (telechargerAffiches(c, contenu.optJSONArray("series"))) WidgetSuivi.rafraichir(c);
        });
    }

    @PluginMethod
    public void lireCoches(PluginCall call) {
        try {
            JSObject r = new JSObject();
            r.put("coches", new JSArray(DonneesWidget.coches(getContext()).toString()));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Coches illisibles", e);
        }
    }

    @PluginMethod
    public void retirerCoches(PluginCall call) {
        DonneesWidget.retirerPremieres(getContext(), call.getInt("nombre", 0));
        WidgetSuivi.rafraichir(getContext());
        call.resolve();
    }

    @PluginMethod
    public void epingler(PluginCall call) {
        boolean propose = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AppWidgetManager m = AppWidgetManager.getInstance(getContext());
            propose = m.isRequestPinAppWidgetSupported() && m.requestPinAppWidget(new ComponentName(getContext(), WidgetSuivi.class), null, null);
        }
        JSObject r = new JSObject();
        r.put("propose", propose);
        call.resolve(r);
    }

    /** Garde les affiches des séries affichées, jette les autres. Vrai si une nouvelle est arrivée. */
    private static boolean telechargerAffiches(Context c, JSONArray series) {
        File dossier = new File(c.getFilesDir(), "widget");
        dossier.mkdirs();
        Set<String> utiles = new HashSet<>();
        boolean nouvelle = false;
        for (int i = 0; series != null && i < series.length(); i++) {
            JSONObject s = series.optJSONObject(i);
            String chemin = s == null ? "" : s.optString("affiche");
            if (!chemin.matches("/[A-Za-z0-9]+\\.jpg")) continue;
            File f = WidgetSuivi.fichierAffiche(c, chemin);
            utiles.add(f.getName());
            if (f.exists()) continue;
            File partiel = new File(dossier, f.getName() + ".tmp");
            try {
                HttpURLConnection cx = (HttpURLConnection) new URL("https://image.tmdb.org/t/p/w154" + chemin).openConnection();
                cx.setConnectTimeout(8000);
                cx.setReadTimeout(8000);
                try (InputStream in = cx.getInputStream(); FileOutputStream out = new FileOutputStream(partiel)) {
                    byte[] tampon = new byte[8192];
                    for (int n; (n = in.read(tampon)) > 0; ) out.write(tampon, 0, n);
                }
                nouvelle |= partiel.renameTo(f);
            } catch (Exception e) {
                partiel.delete(); // sans réseau : la ligne s'affiche sans affiche
            }
        }
        File[] presents = dossier.listFiles();
        if (presents != null) for (File f : presents) if (!utiles.contains(f.getName())) f.delete();
        return nouvelle;
    }
}
