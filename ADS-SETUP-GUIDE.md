# دليل ربط الإعلانات (التحميل + جوه اللعبة) — EL D5LA2

## أولاً: إعلانات صفحة التحميل (`download.html`)
1. افتح حساب على **Adsterra** أو **Monetag** وأضف رابط صفحة التحميل الخاصة بك.
2. افتح ملف `download.html` وعدّل فقط الجزء المسمى `window.DOWNLOAD_CONFIG`:
   - `apkUrl`: رابط ملف `EL-D5LA2.apk` (بعد ما ترفعه على GitHub Releases أو Google Drive أو نفس السيرفر).
   - `directLinkUrl`: رابط الـ **Direct Link** من Adsterra/Monetag (بيفتح تلقائي عند الضغط على تحميل).
   - `popunderScriptSrc`: رابط سكربت الـ **Popunder / Social Bar**.
   - `topBannerHtml` و `middleBannerHtml`: الصق كود البانر من Adsterra/Monetag.
3. ارفع `download.html` مجانًا على **GitHub Pages** أو **Vercel** أو **Netlify** وشارك الرابط مع الناس.

## ثانيًا: الإعلانات جوه اللعبة (`www/index.html`)
ابحث عن `window.EL_D5LA2_ADS` في آخر ملف `www/index.html` وعدّل `config`:
- **طريقة سريعة (من غير إضافات أندرويد):**
  - الصق كود بانر Adsterra/Monetag في `adHtmlCode` أو رابط الـ Direct Link في `sponsorClickUrl`.
  - الإعلان هيشتغل **أول مرة يفتح اللعبة** وبعدين **كل 30 دقيقة لعب تراكمية** (حتى لو لعب 15 دقيقة وقفل ورجع لعب 15 دقيقة تاني).
- **طريقة أرباح أعلى (Start.io / Unity Ads داخل الـ APK):**
  - بعد ما تسجل وتاخد `App ID`، حطه في `startIoAppId` أو `unityGameId` واربط دالة العرض في `onShowExternalAd`.
- **إعلان مكافأة اختياري (+100 كوينز):**
  - تقدر تناديه من أي زرار بالكود: `EL_D5LA2_ADS.showRewarded(100)`.
