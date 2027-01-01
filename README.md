# مسار — متابعة العملاء

**Live:** https://masar-leads.pages.dev

أداة عربية (RTL) صغيرة لمراكز التدريب ومعارض السيارات والعقارات: كل عميل له خطوة جاية وميعاد متابعة، وشاشة «النهاردة» بتقولك مين مستني رد، ورسالة واتساب جاهزة في ضغطة.

- واجهة ثابتة (HTML/CSS/JS) بدون سيرفر، والبيانات تتحفظ في `localStorage` وبتفضل بعد إعادة التحميل.
- بيانات تجريبية: ٣ نشاطات × ٢٥ عميل، أسماء وأرقام وهمية بالكامل.
- الميعاد محسوب كإزاحة أيام من تاريخ أول فتح، فالبيانات تفضل حيّة.
- النسخة المنشورة: https://masar-leads.pages.dev

## الملفات
`index.html` · `styles.css` · `app.js` · `seed.js` (مولّد بـ `gen_seed.py`)

## What it does not do

This is a demo with sample data. There is no database, no login and no payments; the data resets when you reload.
