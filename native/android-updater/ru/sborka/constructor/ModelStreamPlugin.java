package ru.sborka.constructor;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "ModelStream")
public class ModelStreamPlugin extends Plugin {
    @PluginMethod
    public void start(PluginCall call) {
        final String url = call.getString("url", "");
        final String key = call.getString("key", "");
        final String id = call.getString("id", "");
        final JSObject body = call.getObject("body");
        if (!url.startsWith("https://") || key.isEmpty() || id.isEmpty() || body == null) {
            call.reject("Неверные настройки потокового запроса."); return;
        }
        new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setInstanceFollowRedirects(false);
                connection.setRequestMethod("POST");
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(180000);
                connection.setRequestProperty("Accept", "text/event-stream, application/json");
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                connection.setRequestProperty("Authorization", "Bearer " + key);
                connection.setDoOutput(true);
                try (OutputStream output = connection.getOutputStream()) { output.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
                int status = connection.getResponseCode();
                if (status < 200 || status >= 300) { call.reject("HTTP " + status, String.valueOf(status)); return; }
                String type = connection.getContentType();
                boolean sse = type != null && type.toLowerCase().contains("text/event-stream");
                if (!sse && (type == null || !type.toLowerCase().contains("json"))) {
                    call.reject("API не вернул поток SSE или JSON. Проверьте поддержку stream у провайдера."); return;
                }
                try (InputStream input = connection.getInputStream(); BufferedReader reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8))) {
                    if (sse) {
                        String line;
                        while ((line = reader.readLine()) != null) {
                            JSObject event = new JSObject(); event.put("id", id); event.put("chunk", line + "\n");
                            notifyListeners("chunk", event);
                        }
                        JSObject result = new JSObject(); result.put("type", "sse"); call.resolve(result);
                    } else {
                        StringBuilder json = new StringBuilder(); char[] buffer = new char[4096]; int count;
                        while ((count = reader.read(buffer)) != -1) { json.append(buffer, 0, count); if (json.length() > 4000000) throw new Exception("Ответ слишком велик"); }
                        JSObject result = new JSObject(); result.put("type", "json"); result.put("data", json.toString()); call.resolve(result);
                    }
                }
            } catch (Exception error) {
                call.reject("Поток прерван: " + error.getClass().getSimpleName());
            } finally { if (connection != null) connection.disconnect(); }
        }).start();
    }
}
