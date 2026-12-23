# EL D5LA2 — دليل البناء الاحترافي والنشر

## 1) بناء APK تجريبي تلقائياً (GitHub Actions)
1. ارفع كل الملفات على مستودع في GitHub (مع التأكد من وجود `.github/workflows/build-apk.yml`).
2. من تبويب **Actions** انتظر انتهاء مهمة **Build Android APK & Play Release**.
3. حمّل ملف `el-d5la2-apk` من قسم **Artifacts** للتجربة المباشرة على الموبايل.

## 2) إصدار نسخة موقّعة للنشر على Google Play (APK + AAB)
لو عايز تبني نسخة **Release** موقّعة وجاهزة لمتجر Google Play، أنشئ Keystore على جهازك:
```bash
keytool -genkey -v -keystore release-key.jks -keyalg RSA -keysize 2048 -validity 10000 -alias eld5la2
```
ثم من إعدادات المستودع على GitHub: **Settings → Secrets and variables → Actions → New repository secret** أضف:
- `ANDROID_KEYSTORE_BASE64`: ناتج تحويل ملف `release-key.jks` إلى Base64.
- `ANDROID_KEYSTORE_PASS`: كلمة سر الـ Keystore.
- `ANDROID_KEY_ALIAS`: اسم الـ Alias (مثلاً `eld5la2`).
- `ANDROID_KEY_PASS`: كلمة سر المفتاح.

بعد إضافتهم، أي تشغيل جديد للـ Workflow هيطلعلك Artifact إضافي باسم `el-d5la2-release` جواه ملف `.apk` موقّع وملف `.aab` لرفعه على Google Play Console.

## 3) تفعيل المزامنة السحابية وتسجيل Google (Firebase)
في ملف `www/index.html` ابحث عن `FIREBASE_CONFIG` وحط بيانات مشروعك من [Firebase Console](https://console.firebase.google.com/)، وفعّل **Authentication (Google)** و **Cloud Firestore**، لحفظ الكوينز، المستوى، الشعبية، سلسلة الدخول اليومية، الأصدقاء، ولوحة المتصدرين أونلاين.
