// ========================================
// WAFRA CONTROL CENTER — الإعدادات
// ========================================

const SUPABASE_CONFIG = {

    // رابط مشروع Supabase
    URL: "https://ndqxvfatuunxjwmirrbh.supabase.co",

    // المفتاح العام (publishable) — آمن للاستخدام في الواجهة
    KEY: "sb_publishable__DYTezNObxb-SCp6rA3iig__j-eeVDf",

    // أسماء الدوال المنشورة على Supabase
    // غيّر الاسم هنا فقط إذا كانت الدالة منشورة باسم مختلف.
    ADMIN_CHECK_FUNCTION: "admin-session-check",
    WORKER_FUNCTION: "bright-worker",

    // مهلة الطلب الافتراضية (مللي ثانية)
    REQUEST_TIMEOUT_MS: 60000,

    // مهلة الإرسال (قد تحتاج وقتًا أطول عند وجود أجهزة كثيرة)
    SEND_TIMEOUT_MS: 120000
};
