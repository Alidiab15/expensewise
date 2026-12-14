# ExpenseWise AI

تطبيق PWA: React + Supabase + Gemini، بالعربية والعبرية والإنجليزية.

## التشغيل (حوالي 30 دقيقة)

### 1) Supabase (قاعدة البيانات والحسابات)
1. أنشئ حساباً على supabase.com ثم New project.
2. SQL Editor ← الصق كل محتوى `supabase/schema.sql` ← Run (مرة واحدة).
3. من إعدادات API انسخ **Project URL** و **anon / publishable key**. لا تستخدم service_role أبداً.

### 2) مفتاح Gemini (مجاني)
من aistudio.google.com ← Get API key.

### 3) الرفع على Vercel
1. ارفع هذا المجلد إلى مستودع GitHub (بدون node_modules).
2. vercel.com ← Add New ← Project ← اختر المستودع (Framework: Vite).
3. في Environment Variables أضف:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL` = `gemini-3.6-flash`
4. Deploy. (أي تغيير في المتغيرات يحتاج Redeploy.)

### 4) إعدادات الحسابات في Supabase
- Authentication ← URL Configuration: ضع رابط Vercel في **Site URL** وفي Redirect URLs.
- **مهم:** بريد Supabase الافتراضي يرسل فقط لأعضاء فريق المشروع، وبحد رسالتين بالساعة.
  لمستخدمين حقيقيين اربط Custom SMTP (مثل Brevo أو Resend) من Authentication ← SMTP.
  للتجربة فقط يمكنك إطفاء "Confirm email" (استعادة كلمة المرور تبقى بحاجة إلى SMTP).

### 5) اجعل نفسك أدمن
سجّل في التطبيق، ثم شغّل `supabase/make-admin.sql` في SQL Editor بعد وضع بريدك.
ستظهر صفحة «الإدارة»: المتصلون الآن، المسجلون، النشطون، الجدد.
«متصل» = مستخدم مسجل دخوله والتطبيق ظاهر على شاشته خلال آخر دقيقتين.

## التثبيت على الهاتف
- Android (Chrome): الإعدادات ← ثبّت التطبيق.
- iPhone (Safari): زر المشاركة ← إضافة إلى الشاشة الرئيسية.

## قائمة فحص قبل دعوة الناس
- [ ] تسجيل حساب ووصول رسالة التأكيد
- [ ] استعادة كلمة المرور
- [ ] مسح 10 فواتير حقيقية (عبرية وعربية) ومقارنة المبالغ
- [ ] حسابان مختلفان: كل واحد يرى بياناته فقط
- [ ] التثبيت على iPhone و Android
- [ ] حذف حساب تجريبي

## حدود يجب معرفتها
- Gemini المجاني: حصة مشتركة لكل المستخدمين، و Google قد تستخدم الصور لتحسين خدماتها.
- حد المسح 20 لكل مستخدم كل 24 ساعة (في `consume_scan` داخل schema.sql).
- Supabase المجاني: يتوقف المشروع بعد أسبوع بلا نشاط، بلا نسخ احتياطي يومي، 1GB للصور.
- Vercel Hobby للاستخدام غير التجاري فقط.
- بدون إنترنت يفتح التطبيق، لكن البيانات والمسح يحتاجان اتصالاً.
- العملة: شيكل فقط.
- لا توجد صفحة سياسة خصوصية وشروط استخدام، ويلزم كتابتها قبل الإطلاق العام.

## للمطورين
`npm install` ← انسخ `.env.example` إلى `.env` ← `npm run dev`
(المسح `/api/scan` يعمل محلياً عبر `vercel dev`). الفحوصات: `npm test`، البناء: `npm run build`.
