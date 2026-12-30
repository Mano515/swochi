package com.swochi.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.io.File;
import org.json.JSONArray;
import org.json.JSONObject;

/** Widget « Prochains épisodes » : une ligne par série, à cocher sans ouvrir l'appli. */
public class WidgetSuivi extends AppWidgetProvider {
    private static final String COCHER = "com.swochi.app.COCHER";
    private static final String ANNULER = "com.swochi.app.ANNULER";
    private static final int HAUTEUR_LIGNE = 68;
    private static final int LIGNES_MAX = 5;

    @Override
    public void onReceive(Context c, Intent i) {
        String action = i.getAction();
        if (COCHER.equals(action)) {
            DonneesWidget.cocher(c, i.getStringExtra("compte"), i.getStringExtra("cle"), i.getIntExtra("s", 0), i.getIntExtra("e", 0));
            rafraichir(c);
        } else if (ANNULER.equals(action)) {
            DonneesWidget.annulerDerniere(c);
            rafraichir(c);
        } else {
            super.onReceive(c, i);
        }
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) dessiner(c, m, id);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle options) {
        dessiner(c, m, id);
    }

    static void rafraichir(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : m.getAppWidgetIds(new ComponentName(c, WidgetSuivi.class))) dessiner(c, m, id);
    }

    static File fichierAffiche(Context c, String chemin) {
        return new File(new File(c.getFilesDir(), "widget"), chemin.replaceAll("[^A-Za-z0-9.]", ""));
    }

    private static void dessiner(Context c, AppWidgetManager m, int id) {
        RemoteViews vue = new RemoteViews(c.getPackageName(), R.layout.widget_suivi);
        JSONObject contenu = DonneesWidget.contenu(c);
        String compte = contenu.optString("compte");
        JSONArray series = contenu.optJSONArray("series");
        JSONArray coches = DonneesWidget.coches(c);
        String jour = DonneesWidget.aujourdhui();

        boolean annulable = coches.length() > 0;
        int hauteur = m.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 150) - 12 - (annulable ? 48 : 0);
        int max = Math.max(1, Math.min(LIGNES_MAX, hauteur / HAUTEUR_LIGNE));

        vue.removeAllViews(R.id.widget_lignes);
        int lignes = 0;
        for (int i = 0; series != null && i < series.length() && lignes < max; i++) {
            JSONObject serie = series.optJSONObject(i);
            JSONObject ep = serie == null ? null : DonneesWidget.prochain(serie, coches, jour);
            if (ep == null) continue;
            vue.addView(R.id.widget_lignes, ligne(c, compte, serie, ep));
            lignes++;
        }
        vue.setViewVisibility(R.id.widget_vide, lignes == 0 ? View.VISIBLE : View.GONE);

        vue.setViewVisibility(R.id.widget_annulation, annulable ? View.VISIBLE : View.GONE);
        if (annulable) {
            JSONObject d = coches.optJSONObject(coches.length() - 1);
            vue.setTextViewText(R.id.widget_fait, titreDe(series, d.optString("cle")) + " S" + d.optInt("s") + " E" + d.optInt("e") + " vu");
            Intent annuler = new Intent(c, WidgetSuivi.class).setAction(ANNULER);
            vue.setOnClickPendingIntent(R.id.widget_annuler, PendingIntent.getBroadcast(c, 0, annuler, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }

        Intent ouvrir = new Intent(c, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        vue.setOnClickPendingIntent(R.id.widget_racine, PendingIntent.getActivity(c, 0, ouvrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        m.updateAppWidget(id, vue);
    }

    private static RemoteViews ligne(Context c, String compte, JSONObject serie, JSONObject ep) {
        RemoteViews l = new RemoteViews(c.getPackageName(), R.layout.widget_ligne);
        String cle = serie.optString("cle"), titre = serie.optString("titre");
        int s = ep.optInt("s"), e = ep.optInt("e");
        l.setTextViewText(R.id.widget_titre, titre);
        l.setTextViewText(R.id.widget_episode, "S" + s + " E" + e + " · " + ep.optString("nom"));
        String affiche = serie.optString("affiche");
        if (!affiche.isEmpty()) {
            Bitmap image = BitmapFactory.decodeFile(fichierAffiche(c, affiche).getPath());
            if (image != null) l.setImageViewBitmap(R.id.widget_affiche, image);
        }
        // L'adresse rend chaque intention distincte : sinon toutes les lignes cocheraient le même épisode.
        Intent cocher = new Intent(c, WidgetSuivi.class).setAction(COCHER)
            .setData(Uri.parse("swochi://widget/" + Uri.encode(cle) + "/" + s + "/" + e))
            .putExtra("compte", compte).putExtra("cle", cle).putExtra("s", s).putExtra("e", e);
        l.setOnClickPendingIntent(R.id.widget_cocher, PendingIntent.getBroadcast(c, 0, cocher, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        l.setContentDescription(R.id.widget_cocher, "Marquer vu : " + titre + ", saison " + s + " épisode " + e);
        return l;
    }

    private static String titreDe(JSONArray series, String cle) {
        for (int i = 0; series != null && i < series.length(); i++) {
            JSONObject s = series.optJSONObject(i);
            if (s != null && cle.equals(s.optString("cle"))) return s.optString("titre");
        }
        return "";
    }
}
