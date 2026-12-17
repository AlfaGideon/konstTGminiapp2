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
import java.util.concurrent.ConcurrentHashMap;

@CapacitorPlugin(name = "ModelStream")
public class ModelStreamPlugin extends Plugin {
    private static final class Request {
        volatile boolean cancelled = false;
        volatile HttpURLConnection connection;
    }
    private final ConcurrentHashMap<String, Request> requests = new ConcurrentHashMap<>();

    @PluginMethod
    public void cancel(PluginCall call) {
        Request request = requests.get(call.getString("id", ""));
        if (request != null) {
            request.cancelled = true;
            HttpURLConnection connection = request.connection;
            if (connection != null) new Thread(connection::disconnect).start();
        }
        call.resolve();
    }

    @PluginMethod
    public void start(PluginCall call) {
        final String url = call.getString("url", ""), key = call.getString("key", ""), id = call.getString("id", "");
        final JSObject body = call.getObject("body");
        if (!url.startsWith("https://") || key.isEmpty() || id.isEmpty() || body == null) { call.reject("Неверные настройки запроса."); return; }
        final Request request = new Request();
        if (requests.putIfAbsent(id, request) != null) { call.reject("Запрос уже запущен."); return; }
        new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                if (request.cancelled) throw new Exception("cancelled");
                connection = (HttpURLConnection) new URL(url).openConnection();
                request.connection = connection;
                if (request.cancelled) throw new Exception("cancelled");
                connection.setInstanceFollowRedirects(false);
                connection.setRequestMethod("POST");
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(180000);
                connection.setRequestProperty("Accept", "text/event-stream, application/json");
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                connection.setRequestProperty("Authorization", "Bearer " + key);
                connection.setDoOutput(true);
                try (OutputStream output = connection.getOutputStream()) { output.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
                if (request.cancelled) throw new Exception("cancelled");
                int status = connection.getResponseCode();
                if (status < 200 || status >= 300) { call.reject("HTTP " + status, String.valueOf(status)); return; }
                String type = connection.getContentType();
                boolean sse = type != null && type.toLowerCase().contains("text/event-stream");
                if (!sse && (type == null || !type.toLowerCase().contains("json"))) { call.reject("API не вернул поток SSE или JSON."); return; }
                try (InputStream input = connection.getInputStream(); BufferedReader reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8))) {
                    if (sse) {
                        // Bounded chunks: do not allocate unbounded lines from an untrusted provider.
                        char[] buffer = new char[4096]; int count; long total = 0;
                        while (!request.cancelled && (count = reader.read(buffer)) != -1) {
                            total += count; if (total > 5000000) throw new Exception("Ответ слишком велик");
                            JSObject event = new JSObject(); event.put("id", id); event.put("chunk", new String(buffer, 0, count)); notifyListeners("chunk", event);
                        }
                        if (request.cancelled) throw new Exception("cancelled");
                        JSObject result = new JSObject(); result.put("type", "sse"); call.resolve(result);
                    } else {
                        StringBuilder json = new StringBuilder(); char[] buffer = new char[4096]; int count;
                        while (!request.cancelled && (count = reader.read(buffer)) != -1) { json.append(buffer, 0, count); if (json.length() > 4000000) throw new Exception("Ответ слишком велик"); }
                        if (request.cancelled) throw new Exception("cancelled");
                        JSObject result = new JSObject(); result.put("type", "json"); result.put("data", json.toString()); call.resolve(result);
                    }
                }
            } catch (Exception error) {
                if (request.cancelled) call.reject("Запрос остановлен", "CANCELLED");
                else call.reject("Запрос прерван: " + error.getClass().getSimpleName());
            } finally { requests.remove(id, request); if (connection != null) connection.disconnect(); }
        }).start();
    }
}
