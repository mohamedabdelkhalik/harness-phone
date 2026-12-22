# harness-phone — واجهة الموبايل لهارنيس كيرا

PWA عربية (RTL) لتشغيل هارنيس الاختبار من التليفون من غير كمبيوتر ومن غير npm.

**اللينك:** https://mohamedabdelkhalik.github.io/harness-phone/

## إزاي تشتغل

التليفون مش بيشغّل متصفح، فالتطبيق بيعمل الآتي:
1. بتبعت `workflow_dispatch` للـworkflow `cycles.yml` في المستودع الخاص **harness-kira-system**،
   وبتبعت معاه لينك الموقع والمستخدم والباسورد والسايكلات. الـworkflow بيعمل `::add-mask::`
   لبيانات الدخول قبل أي خطوة، فمابتظهرش في اللوج.
2. بتتابع حالة الرن كل 5 ثواني.
3. لما الرن يخلص، بتقرا `results/latest.json` من المستودع الخاص (الـworkflow بيكتبه في آخر كل رن)
   وبتعرض لكل دورة: سليمة / فيها فشل / متعطلة + عدد التحققات + سبب الفشل.
4. زرار «تحميل التقرير» بيفتح صفحة الرن على GitHub، ومنها التقرير (xlsx) والـartifact.

## الإعداد (مرة واحدة)

1. اعمل **fine-grained token** من GitHub: Settings ← Developer settings ← Personal access tokens ←
   Fine-grained tokens ← Generate new token.
2. Repository access: **Only select repositories** ← `harness-kira-system` بس.
3. Permissions: **Actions: Read and write** · **Contents: Read-only** · **Metadata: Read-only**.
4. حط التوكن في التطبيق. التوكن بيتخزن على التليفون بس (localStorage) ومش بيتبعت لأي مكان غير `api.github.com`.

## التثبيت على الشاشة الرئيسية

- **iPhone (Safari):** افتح اللينك ← زر المشاركة ← «إضافة إلى الشاشة الرئيسية».
- **Android (Chrome):** افتح اللينك ← قائمة ⋮ ← «تثبيت التطبيق» / «إضافة إلى الشاشة الرئيسية».

## إيه اللي public هنا

الكود بتاع الواجهة بس (HTML/CSS/JS + أيقونات). مفيش أي credentials ولا بيانات عملاء ولا تقارير —
كل التقارير واللقطات بتفضل جوه المستودع الخاص `harness-kira-system`.
