package ru.sborka.constructor;

import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@CapacitorPlugin(name = "UpdateInstaller")
public class UpdateInstallerPlugin extends Plugin {
    private static final String APK_NAME = "app-latest.apk";
    private static final String APK_MIME = "application/vnd.android.package-archive";

    private Set<String> signatures(PackageInfo info) {
        Signature[] signatures;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            if (info.signingInfo == null) return new HashSet<>();
            signatures = info.signingInfo.getApkContentsSigners();
        } else {
            signatures = info.signatures;
        }
        Set<String> result = new HashSet<>();
        if (signatures != null) for (Signature signature : signatures) result.add(signature.toCharsString());
        return result;
    }

    @PluginMethod
    public void install(PluginCall call) {
        try {
            File apk = new File(getContext().getCacheDir(), APK_NAME);
            if (!apk.isFile() || apk.length() < 100000) {
                call.reject("В кеше нет полного APK. Загрузите обновление ещё раз.", "APK_MISSING"); return;
            }
            PackageManager pm = getContext().getPackageManager();
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
            PackageInfo archive = pm.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
            PackageInfo installed = pm.getPackageInfo(getContext().getPackageName(), flags);
            if (archive == null || !getContext().getPackageName().equals(archive.packageName)) {
                call.reject("Скачанный файл не является обновлением этого приложения.", "APK_INVALID"); return;
            }
            Set<String> apkSignatures = signatures(archive);
            if (apkSignatures.isEmpty() || !apkSignatures.equals(signatures(installed))) {
                call.reject("Подпись APK не совпадает с установленным приложением.", "APK_SIGNATURE"); return;
            }
            long newVersion = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? archive.getLongVersionCode() : archive.versionCode;
            long currentVersion = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? installed.getLongVersionCode() : installed.versionCode;
            if (newVersion < currentVersion) {
                call.reject("Скачанный APK старее установленной версии.", "APK_OLDER"); return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !pm.canRequestPackageInstalls()) {
                Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName()));
                getActivity().startActivity(settings);
                JSObject result = new JSObject(); result.put("status", "permission_required");
                call.resolve(result); return;
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
            Intent installer = new Intent(Intent.ACTION_INSTALL_PACKAGE);
            installer.setDataAndType(uri, APK_MIME);
            installer.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            List<ResolveInfo> candidates = pm.queryIntentActivities(installer, PackageManager.MATCH_DEFAULT_ONLY);
            ResolveInfo systemInstaller = null;
            for (ResolveInfo candidate : candidates) {
                if (candidate.activityInfo != null && candidate.activityInfo.applicationInfo != null &&
                    (candidate.activityInfo.applicationInfo.flags & (ApplicationInfo.FLAG_SYSTEM | ApplicationInfo.FLAG_UPDATED_SYSTEM_APP)) != 0) {
                    systemInstaller = candidate; break;
                }
            }
            if (systemInstaller == null) {
                call.reject("Системный установщик APK не найден или недоступен.", "INSTALLER_MISSING"); return;
            }
            installer.setClassName(systemInstaller.activityInfo.packageName, systemInstaller.activityInfo.name);
            getActivity().startActivity(installer);
            JSObject result = new JSObject(); result.put("status", "opened"); call.resolve(result);
        } catch (Exception error) {
            call.reject("Не удалось открыть системный установщик: " + error.getMessage(), "INSTALLER_ERROR", error);
        }
    }
}
