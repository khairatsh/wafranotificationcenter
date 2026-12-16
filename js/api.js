// ========================================
// WAFRA CONTROL CENTER — طبقة الاتصال
// إنشاء عميل Supabase + استدعاء Edge Functions
// ========================================

// عميل Supabase (يُستخدم في auth.js و app.js)

if (!window.supabase || typeof window.supabase.createClient !== "function") {

    document.addEventListener("DOMContentLoaded", function () {

        document.body.innerHTML =
            '<div style="direction:rtl;font-family:sans-serif;padding:40px;text-align:center;color:#c0392b">' +
            '<h2>تعذر تحميل مكتبة Supabase</h2>' +
            '<p>تحقق من اتصال الإنترنت ثم أعد تحميل الصفحة.</p>' +
            '</div>';
    });

    throw new Error("Supabase JS library failed to load");
}

const supabaseClient = window.supabase.createClient(
    SUPABASE_CONFIG.URL,
    SUPABASE_CONFIG.KEY,
    {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false
        }
    }
);

const WafraApi = (function () {

    const baseUrl = String(SUPABASE_CONFIG.URL || "").replace(/\/+$/, "");
    const apiKey = SUPABASE_CONFIG.KEY;
    const defaultTimeout = SUPABASE_CONFIG.REQUEST_TIMEOUT_MS || 60000;

    // ----------------------------------------
    // الجلسة
    // ----------------------------------------

    async function getSession(forceRefresh) {

        try {

            if (forceRefresh) {

                const { data, error } =
                    await supabaseClient.auth.refreshSession();

                if (!error && data && data.session) return data.session;
            }

            const { data, error } = await supabaseClient.auth.getSession();

            if (error || !data || !data.session) return null;

            const session = data.session;
            const expiresAt = session.expires_at
                ? session.expires_at * 1000
                : 0;

            // تجديد تلقائي قبل الانتهاء بدقيقة
            if (expiresAt && expiresAt - Date.now() < 60000) {

                const { data: refreshed, error: refreshError } =
                    await supabaseClient.auth.refreshSession();

                if (!refreshError && refreshed && refreshed.session) {
                    return refreshed.session;
                }
            }

            return session;

        } catch (error) {

            console.error("Session error:", error);
            return null;
        }
    }

    // ----------------------------------------
    // استدعاء Edge Function
    // يعيد دائمًا كائنًا واضحًا:
    // { ok, status, code, message, data, raw }
    // بدلًا من رسالة supabase-js المبهمة.
    // ----------------------------------------

    async function callFunction(name, payload, options) {

        const settings = options || {};
        const retryAuth = settings.retryAuth !== false;
        const timeout = settings.timeout || defaultTimeout;

        if (!name) {

            return {
                ok: false,
                status: 0,
                code: "MISSING_FUNCTION_NAME",
                message: "لم يتم تحديد اسم الدالة المطلوبة.",
                data: null,
                raw: ""
            };
        }

        const session = await getSession(false);

        if (!session || !session.access_token) {

            return {
                ok: false,
                status: 401,
                code: "NO_SESSION",
                message: "لا توجد جلسة دخول صالحة. سجّل الدخول من جديد.",
                data: null,
                raw: ""
            };
        }

        const controller = new AbortController();
        const timer = setTimeout(function () {
            controller.abort();
        }, timeout);

        let response;

        try {

            response = await fetch(
                baseUrl + "/functions/v1/" + name,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "apikey": apiKey,
                        "Authorization": "Bearer " + session.access_token
                    },
                    body: JSON.stringify(payload || {}),
                    signal: controller.signal
                }
            );

        } catch (error) {

            clearTimeout(timer);

            const aborted = error && error.name === "AbortError";

            return {
                ok: false,
                status: 0,
                code: aborted ? "TIMEOUT" : "NETWORK_ERROR",
                message: aborted
                    ? "انتهت مهلة الطلب قبل وصول رد من الخادم."
                    : "تعذر الوصول إلى الخادم. تحقق من اتصال الإنترنت.",
                data: null,
                raw: String((error && error.message) || error || "")
            };
        }

        clearTimeout(timer);

        let raw = "";

        try {
            raw = await response.text();
        } catch (error) {
            raw = "";
        }

        let data = null;

        if (raw) {

            try {
                data = JSON.parse(raw);
            } catch (error) {
                data = null;
            }
        }

        // إذا انتهت صلاحية التوكن: جدّد ثم أعد المحاولة مرة واحدة
        if (response.status === 401 && retryAuth) {

            const refreshed = await getSession(true);

            if (
                refreshed &&
                refreshed.access_token &&
                refreshed.access_token !== session.access_token
            ) {

                return callFunction(
                    name,
                    payload,
                    Object.assign({}, settings, { retryAuth: false })
                );
            }
        }

        const serverMessage =
            data && (
                data.message ||
                data.msg ||
                data.error_description ||
                (typeof data.error === "string" ? data.error : "")
            );

        return {
            ok: response.ok,
            status: response.status,
            code: (data && (data.code || data.error_code)) || "",
            message: serverMessage || (
                response.ok
                    ? ""
                    : "فشل الطلب (HTTP " + response.status + ")."
            ),
            data: data,
            raw: raw
        };
    }

    // ----------------------------------------
    // اختصارات الدوال
    // ----------------------------------------

    function worker(payload, options) {

        return callFunction(
            SUPABASE_CONFIG.WORKER_FUNCTION,
            payload,
            options
        );
    }

    function adminCheck() {

        return callFunction(
            SUPABASE_CONFIG.ADMIN_CHECK_FUNCTION,
            {},
            { retryAuth: true }
        );
    }

    // ----------------------------------------
    // توحيد شكل رد المدن
    // (يدعم أكثر من صيغة أسماء الحقول)
    // ----------------------------------------

    function pickCityId(city) {

        if (!city || typeof city !== "object") return "";

        const value =
            city.city_id ??
            city.cityId ??
            city.cityID ??
            city.id ??
            city.value ??
            city.key;

        return value === undefined || value === null ? "" : String(value);
    }

    function pickCityName(city, fallback) {

        if (!city || typeof city !== "object") return fallback;

        const value =
            city.city ??
            city.city_name ??
            city.cityName ??
            city.cityNameAr ??
            city.name ??
            city.label ??
            city.title;

        return value === undefined || value === null
            ? fallback
            : String(value);
    }

    function pickCount(city) {

        if (!city || typeof city !== "object") return 0;

        const value =
            city.count ??
            city.devices ??
            city.device_count ??
            city.devices_count ??
            city.total ??
            city.tokens ??
            0;

        const number = Number(value);

        return Number.isFinite(number) ? number : 0;
    }

    function normalizeCitiesResponse(data) {

        const list =
            Array.isArray(data) ? data :
            (data && Array.isArray(data.cities)) ? data.cities :
            (data && Array.isArray(data.data)) ? data.data :
            (data && Array.isArray(data.result)) ? data.result :
            [];

        const unique = new Map();

        list.forEach(function (item) {

            if (!item || typeof item !== "object") return;

            const id = pickCityId(item);
            const name = pickCityName(item, id);

            if (!id && !name) return;

            const key = id || name;
            const count = pickCount(item);

            if (unique.has(key)) {
                unique.get(key).count += count;
                return;
            }

            unique.set(key, {
                city_id: id || name,
                city: name || id,
                count: count
            });
        });

        const cities = Array.from(unique.values()).sort(function (a, b) {

            if (b.count !== a.count) return b.count - a.count;

            return a.city.localeCompare(b.city, "ar");
        });

        let total = toNumber(
            data && (
                data.total ??
                data.total_devices ??
                data.devices ??
                data.count
            )
        );

        if (total === null || total < 0) {

            total = cities.reduce(function (sum, city) {
                return sum + city.count;
            }, 0);
        }

        return { cities: cities, total: total };
    }

    // ----------------------------------------
    // توحيد شكل رد الإرسال
    // ----------------------------------------

    function toNumber(value) {

        if (typeof value === "number" && Number.isFinite(value)) {
            return value;
        }

        if (typeof value === "string" && value.trim() !== "") {

            const number = Number(value);

            if (Number.isFinite(number)) return number;
        }

        return null;
    }

    function normalizeSendResponse(data) {

        const payload =
            data && data.data && typeof data.data === "object"
                ? data.data
                : (data || {});

        const total = toNumber(
            payload.total ??
            payload.targeted ??
            payload.recipients ??
            payload.count
        );

        const sent = toNumber(
            payload.sent ??
            payload.sent_count ??
            payload.success_count ??
            payload.successCount ??
            payload.delivered
        );

        const failed = toNumber(
            payload.failed ??
            payload.failed_count ??
            payload.failedCount ??
            payload.failure_count ??
            payload.error_count
        );

        const errors =
            (payload.errors && Array.isArray(payload.errors)) ? payload.errors :
            (payload.failures && Array.isArray(payload.failures)) ? payload.failures :
            [];

        return {
            total: total,
            sent: sent,
            failed: failed,
            errors: errors
        };
    }

    return {
        getSession: getSession,
        callFunction: callFunction,
        worker: worker,
        adminCheck: adminCheck,
        normalizeCities: normalizeCitiesResponse,
        normalizeSend: normalizeSendResponse,
        endpoint: function (name) {
            return baseUrl + "/functions/v1/" + name;
        }
    };

})();
