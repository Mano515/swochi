package com.swochi.app;

import android.content.Context;
import android.content.SharedPreferences;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Ce que l'appli laisse au widget, et ce que le widget rend à l'appli.
 *   contenu : { compte, series: [{ cle, titre, affiche, file: [{ s, e, nom, date }] }] }
 *   coches  : [{ compte, cle, s, e, date }], épisodes cochés ici, pas encore repris par l'appli
 */
final class DonneesWidget {
    static final long DELAI_ANNULER = 6000;

    private DonneesWidget() {}

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("widget_suivi", Context.MODE_PRIVATE);
    }

    static JSONObject contenu(Context c) {
        try {
            return new JSONObject(prefs(c).getString("contenu", "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    static JSONArray coches(Context c) {
        try {
            return new JSONArray(prefs(c).getString("coches", "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    // commit() et non apply() : le processus peut s'arrêter juste après un appui sur le widget.
    static void ecrireContenu(Context c, String json) {
        prefs(c).edit().putString("contenu", json).commit();
    }

    private static void ecrireCoches(Context c, JSONArray coches) {
        prefs(c).edit().putString("coches", coches.toString()).commit();
    }

    static String aujourdhui() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    static synchronized void cocher(Context c, String compte, String cle, int s, int e) {
        JSONArray coches = coches(c);
        if (estCoche(coches, cle, s, e)) return;
        try {
            coches.put(new JSONObject().put("compte", compte).put("cle", cle).put("s", s).put("e", e).put("date", aujourdhui()).put("t", System.currentTimeMillis()));
            ecrireCoches(c, coches);
        } catch (JSONException ignore) {
            // valeurs simples : n'arrive pas
        }
    }

    /** Dernière coche, tant qu'on peut l'annuler depuis le widget ; sinon null. */
    static JSONObject annulable(JSONArray coches) {
        JSONObject d = coches.optJSONObject(coches.length() - 1);
        return d != null && Math.abs(System.currentTimeMillis() - d.optLong("t")) < DELAI_ANNULER ? d : null;
    }

    static synchronized void annulerDerniere(Context c) {
        JSONArray coches = coches(c);
        JSONObject d = coches.optJSONObject(coches.length() - 1);
        // Un double appui sur la coche ne doit pas l'annuler aussitôt.
        if (d == null || System.currentTimeMillis() - d.optLong("t") < 700) return;
        coches.remove(coches.length() - 1);
        ecrireCoches(c, coches);
    }

    /** Retire les `n` premières : celles que l'appli vient d'enregistrer. */
    static synchronized void retirerPremieres(Context c, int n) {
        JSONArray coches = coches(c);
        for (int i = 0; i < n && coches.length() > 0; i++) coches.remove(0);
        ecrireCoches(c, coches);
    }

    private static boolean estCoche(JSONArray coches, String cle, int s, int e) {
        for (int i = 0; i < coches.length(); i++) {
            JSONObject x = coches.optJSONObject(i);
            if (x != null && cle.equals(x.optString("cle")) && x.optInt("s") == s && x.optInt("e") == e) return true;
        }
        return false;
    }

    /** Premier épisode de la file déjà sorti et pas coché ici, ou null. */
    static JSONObject prochain(JSONObject serie, JSONArray coches, String jour) {
        JSONArray file = serie.optJSONArray("file");
        if (file == null) return null;
        for (int i = 0; i < file.length(); i++) {
            JSONObject ep = file.optJSONObject(i);
            if (ep == null || estCoche(coches, serie.optString("cle"), ep.optInt("s"), ep.optInt("e"))) continue;
            return ep.optString("date").compareTo(jour) <= 0 ? ep : null;
        }
        return null;
    }
}
