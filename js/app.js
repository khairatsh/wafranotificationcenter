// ========================================
// WAFRA CONTROL CENTER
// لوحة تحكم لإرسال الإشعارات وإدارة الأجهزة
// ========================================

const pageNames = {
    dashboard: ["الرئيسية", "نظرة عامة على نشاط الإشعارات والأجهزة"],
    notifications: ["إرسال الإشعارات", "إرسال إشعارات لمستخدمي وفرة حسب المدينة"],
    devices: ["الأجهزة والمدن", "تحليل الأجهزة المسجلة موزعة حسب المدينة"],
    "data-health": ["جودة البيانات", "فحص اكتمال وتوزيع بيانات الأجهزة"],
    audit: ["سجل العمليات", "متابعة جميع العمليات داخل مركز التحكم"],
    settings: ["الإعدادات", "إعدادات الحساب والاتصال والتفضيلات"]
};

const STORAGE_KEYS = {
    ACTIVITY: "wafra_control_activity",
    SETTINGS: "wafra_control_settings",
    LAST_SEND: "wafra_control_last_send",
    LOGIN_FLAG: "wafra_control_login_logged"
};

const DEFAULT_SETTINGS = {
    confirmSend: true,
    autoRefresh: true,
    defaultCity: "all"
};

const ACTIVITY_TYPES = {
    send: { label: "إرسال إشعار", tone: "orange" },
    refresh: { label: "تحديث بيانات", tone: "blue" },
    login: { label: "تسجيل دخول", tone: "green" },
    settings: { label: "إعدادات", tone: "purple" },
    export: { label: "تصدير", tone: "blue" },
    system: { label: "النظام", tone: "muted" }
};

const CHART_COLORS = [
    "#3970bd",
    "#16a36a",
    "#d98532",
    "#8065c7",
    "#a4afbd"
];

const notifyState = {
    cities: [],
    total: 0,
    citiesLoaded: false,
    sending: false,
    selectedCityId: "all",
    userSelected: false,
    lastResult: null
};

const dataState = {
    cities: [],
    total: 0,
    loadedAt: null,
    loading: false,
    error: null,
    lastResult: null,
    promise: null
};

let currentPage = "dashboard";
let currentAdminEmail = "";
let authenticated = false;

let devicesView = { search: "", sort: "count" };
let auditFilter = "all";
let toastHost = null;

// ========================================
// التهيئة العامة
// ========================================

document.addEventListener("DOMContentLoaded", () => {

    setCurrentDate();
    initSidebar();
    initActivityStore();
    ensureToastHost();
    initNavigation();

    document.addEventListener("wafra:auth-success", handleAuthSuccess);
});

function setCurrentDate() {

    const dateElement = document.getElementById("currentDate");

    if (!dateElement) return;

    dateElement.textContent = new Date().toLocaleDateString("ar-EG", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric"
    });
}

function initSidebar() {

    const menuButton = document.getElementById("menuToggle");
    const sidebar = document.getElementById("sidebar");

    if (menuButton && sidebar) {

        menuButton.addEventListener("click", () => {
            sidebar.classList.toggle("open");
        });
    }
}

function initNavigation() {

    const initialPage =
        new URLSearchParams(location.search).get("page");

    currentPage = pageNames[initialPage] ? initialPage : "dashboard";

    setActiveNav(currentPage);
    openPage(currentPage);

    // تنظيف الرابط من صفحات قديمة/غير معروفة (منتجات، متاجر، أسعار...).
    updateUrl(currentPage);

    document.addEventListener("click", event => {

        const trigger = event.target.closest("[data-page]");

        if (!trigger) return;

        const page = trigger.getAttribute("data-page");

        if (!page || !pageNames[page]) return;

        event.preventDefault();

        openPage(page);

        const sidebar = document.getElementById("sidebar");

        if (sidebar) sidebar.classList.remove("open");

        updateUrl(page);
    });
}

function updateUrl(page) {

    try {

        const url = new URL(location.href);

        if (page === "dashboard") {
            url.searchParams.delete("page");
        } else {
            url.searchParams.set("page", page);
        }

        history.replaceState(null, "", url);

    } catch (error) {
        // تجاهل: بعض المتصفحات تمنع تعديل الرابط من file://
    }
}

function setActiveNav(page) {

    document.querySelectorAll(".nav-link").forEach(item => {
        item.classList.toggle(
            "active",
            item.getAttribute("data-page") === page
        );
    });
}

function handleAuthSuccess(event) {

    const email = event && event.detail && event.detail.email;

    authenticated = true;
    currentAdminEmail = email || "";

    if (email) {

        const adminInfo = document.querySelector(".admin-info");
        const emailElement = adminInfo
            ? adminInfo.querySelector("span")
            : null;

        if (emailElement) emailElement.textContent = email;
    }

    try {

        if (!sessionStorage.getItem(STORAGE_KEYS.LOGIN_FLAG)) {

            logActivity({
                type: "login",
                title: "تسجيل دخول ناجح",
                details: currentAdminEmail || "حساب إداري"
            });

            sessionStorage.setItem(STORAGE_KEYS.LOGIN_FLAG, "1");
        }

    } catch (error) {
        // تجاهل: قد يكون التخزين المؤقت معطلًا
    }

    openPage(currentPage);
}

function openPage(page) {

    if (!pageNames[page]) page = "dashboard";

    currentPage = page;

    const title = document.getElementById("pageTitle");
    const subtitle = document.getElementById("pageSubtitle");
    const content = document.getElementById("pageContent");

    if (!content) return;

    const pageInfo = pageNames[page];

    if (title) title.textContent = pageInfo[0];
    if (subtitle) subtitle.textContent = pageInfo[1];

    setActiveNav(page);

    if (page === "notifications") {
        renderNotificationsPage(content);
        return;
    }

    if (page === "devices") {
        renderDevicesPage(content);
        return;
    }

    if (page === "data-health") {
        renderDataHealthPage(content);
        return;
    }

    if (page === "audit") {
        renderAuditPage(content);
        return;
    }

    if (page === "settings") {
        renderSettingsPage(content);
        return;
    }

    renderDashboardPage(content);
}

// ========================================
// أدوات مساعدة
// ========================================

function escapeHtml(value) {

    const map = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    };

    return String(value === null || value === undefined ? "" : value)
        .replace(/[&<>"']/g, character => map[character]);
}

function formatNumber(value) {

    if (value === null || value === undefined || value === "") {
        return "—";
    }

    const number = Number(value);

    if (!Number.isFinite(number)) return "—";

    return number.toLocaleString("ar-EG");
}

function formatPercent(value) {

    const number = Number(value);

    if (!Number.isFinite(number)) return "—";

    return (number * 100).toLocaleString("ar-EG", {
        maximumFractionDigits: 1
    }) + "٪";
}

function formatDateTime(value) {

    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleString("ar-EG", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function formatTime(value) {

    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleTimeString("ar-EG", {
        hour: "2-digit",
        minute: "2-digit"
    });
}

function truncate(text, maxLength) {

    const value = String(text || "");

    if (value.length <= maxLength) return value;

    return value.slice(0, maxLength) + "\n… (تم قصّ النص)";
}

function describeRequest(result) {

    if (!result) return "خطأ غير معروف";

    const parts = [];

    if (result.status) parts.push("HTTP " + result.status);
    if (result.code) parts.push(result.code);
    if (result.message) parts.push(result.message);

    let description = parts.join(" — ") || "خطأ غير معروف";

    if (result.status === 401 && result.code !== "NO_SESSION") {
        description += " (انتهت الجلسة أو الحساب غير مصرّح له — أعد تسجيل الدخول)";
    }

    return description;
}

function makeRequestError(result, label) {

    const error = new Error(
        (label ? label + ": " : "") + describeRequest(result)
    );

    error.status = result ? result.status : 0;
    error.code = result ? result.code : "";
    error.result = result;

    return error;
}

function setText(id, value) {

    const element = document.getElementById(id);

    if (element) element.textContent = value;
}

function updateServiceStatus(baseId, state, label) {

    const dot = document.getElementById(baseId + "Dot");
    const labelElement = document.getElementById(baseId + "Label");

    if (!dot || !labelElement) return;

    let dotClass = "gray-dot";

    if (state === "ok") dotClass = "green-dot";
    else if (state === "error") dotClass = "red-dot";
    else if (state === "warn") dotClass = "orange-dot";

    dot.className = "service-dot " + dotClass;
    labelElement.textContent = label;

    labelElement.className = "service-label" +
        (state === "pending" ? " pending" : "");
}

function updateSystemStatus(ok) {

    const box = document.getElementById("systemStatus");
    const label = document.getElementById("systemStatusText");

    if (!box || !label) return;

    box.classList.toggle("error", !ok);
    label.textContent = ok ? "النظام يعمل" : "تعذر الاتصال";
}

function emptyInline(icon, title, text) {

    return `
        <div class="empty-inline">
            <div class="empty-icon">${icon}</div>
            <strong>${escapeHtml(title)}</strong>
            <p>${escapeHtml(text)}</p>
        </div>
    `;
}

function errorBanner(message, retryId) {

    return `
        <div class="error-banner">
            <div>
                <strong>تعذر تحميل البيانات</strong>
                <p>${escapeHtml(message || "حدث خطأ غير معروف.")}</p>
            </div>
            ${retryId ? `<button class="btn btn-small" id="${retryId}">إعادة المحاولة</button>` : ""}
        </div>
    `;
}

// ========================================
// التنبيهات السريعة (Toast)
// ========================================

function ensureToastHost() {

    if (toastHost && document.body.contains(toastHost)) return;

    toastHost = document.createElement("div");
    toastHost.className = "toast-container";
    toastHost.id = "toastHost";

    document.body.appendChild(toastHost);
}

function showToast(message, type) {

    ensureToastHost();

    const toast = document.createElement("div");

    toast.className = "toast" + (type ? " " + type : "");
    toast.textContent = message;

    toastHost.appendChild(toast);

    setTimeout(() => {
        toast.classList.add("hide");
        setTimeout(() => toast.remove(), 260);
    }, 3800);
}

// ========================================
// التخزين المحلي — سجل العمليات والتفضيلات
// ========================================

function readActivityRaw() {

    try {

        const raw = localStorage.getItem(STORAGE_KEYS.ACTIVITY);

        if (!raw) return [];

        const parsed = JSON.parse(raw);

        return Array.isArray(parsed) ? parsed : [];

    } catch (error) {
        return [];
    }
}

function writeActivity(list) {

    try {
        localStorage.setItem(
            STORAGE_KEYS.ACTIVITY,
            JSON.stringify(list.slice(0, 300))
        );
    } catch (error) {
        // تجاهل: التخزين المحلي قد يكون ممتلئًا أو معطلًا
    }
}

function readActivity() {

    return readActivityRaw()
        .filter(item => item && typeof item === "object")
        .sort((a, b) => new Date(b.at) - new Date(a.at));
}

function logActivity(entry) {

    const item = {
        id: "act_" + Date.now() + "_" +
            Math.random().toString(36).slice(2, 7),
        at: new Date().toISOString(),
        actor: currentAdminEmail || "—",
        type: entry.type || "system",
        title: entry.title || "عملية",
        details: entry.details || "",
        meta: entry.meta || {}
    };

    const list = readActivityRaw();

    list.unshift(item);
    writeActivity(list);

    return item;
}

function getSendEntries() {

    return readActivity().filter(item => item.type === "send");
}

function getSettings() {

    try {

        const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
        const parsed = raw ? JSON.parse(raw) : null;

        return Object.assign(
            {},
            DEFAULT_SETTINGS,
            parsed && typeof parsed === "object" ? parsed : {}
        );

    } catch (error) {

        return Object.assign({}, DEFAULT_SETTINGS);
    }
}

function saveSettings(settings) {

    try {
        localStorage.setItem(
            STORAGE_KEYS.SETTINGS,
            JSON.stringify(settings)
        );

        return true;

    } catch (error) {

        return false;
    }
}

function readLastSend() {

    try {

        const raw = localStorage.getItem(STORAGE_KEYS.LAST_SEND);

        if (!raw) return null;

        const parsed = JSON.parse(raw);

        return parsed && typeof parsed === "object" ? parsed : null;

    } catch (error) {
        return null;
    }
}

function writeLastSend(info) {

    try {
        localStorage.setItem(STORAGE_KEYS.LAST_SEND, JSON.stringify(info));
    } catch (error) {
        // تجاهل: التخزين المحلي قد يكون ممتلئًا أو معطلًا
    }
}

function initActivityStore() {

    const legacy = readLastSend();

    if (!legacy || !legacy.at) return;

    const list = readActivityRaw();

    // لا نضيف سجلًا قديمًا إذا كان السجل يحتوي بالفعل على عمليات إرسال
    // (يمنع تكرار آخر إرسال في اللوحة والسجل).
    if (list.some(item => item && item.type === "send")) return;

    const exists = list.some(item =>
        item &&
        item.meta &&
        item.meta.legacyAt === legacy.at
    );

    if (exists) return;

    list.push({
        id: "legacy_" + String(legacy.at),
        at: legacy.at,
        actor: "—",
        type: "send",
        title: "إشعار سابق (بيانات محلية)",
        details:
            (legacy.city || "جميع المدن") +
            " • ناجح " + formatNumber(legacy.sent) +
            " من أصل " + formatNumber(legacy.total),
        meta: {
            legacyAt: legacy.at,
            city: legacy.city || "",
            total: legacy.total,
            sent: legacy.sent,
            failed: legacy.failed,
            notificationTitle: ""
        }
    });

    writeActivity(list);
}

function downloadCsv(filename, rows) {

    const csv = rows.map(row => row.map(cell => {

        const value = String(
            cell === null || cell === undefined ? "" : cell
        );

        return '"' + value.replace(/"/g, '""') + '"';

    }).join(",")).join("\r\n");

    const blob = new Blob(
        ["\ufeff" + csv],
        { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = filename;

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);
}

function fileDate() {

    const now = new Date();

    return now.getFullYear() + "-" +
        String(now.getMonth() + 1).padStart(2, "0") + "-" +
        String(now.getDate()).padStart(2, "0");
}

// ========================================
// تحميل البيانات المشتركة
// ========================================

async function fetchCities(force, options) {

    const opts = options || {};

    if (!authenticated) {

        return {
            ok: false,
            code: "NO_SESSION",
            message: "لم يتم تسجيل الدخول بعد."
        };
    }

    if (!force && dataState.loadedAt && !dataState.error) {

        return {
            ok: true,
            cached: true,
            cities: dataState.cities,
            total: dataState.total
        };
    }

    if (dataState.promise) return dataState.promise;

    dataState.loading = true;
    dataState.error = null;

    dataState.promise = (async () => {

        try {

            const result = await WafraApi.worker(
                { action: "get_cities" },
                { timeout: 30000 }
            );

            dataState.lastResult = result;

            if (!result.ok || (result.data && result.data.success === false)) {
                throw makeRequestError(result, "تعذر تحميل بيانات الأجهزة");
            }

            const normalized = WafraApi.normalizeCities(result.data);

            dataState.cities = normalized.cities;
            dataState.total = normalized.total;
            dataState.loadedAt = new Date();
            dataState.error = null;

            updateSystemStatus(true);

            if (opts.log) {

                logActivity({
                    type: "refresh",
                    title: "تحديث بيانات الأجهزة",
                    details:
                        formatNumber(normalized.total) + " جهاز في " +
                        formatNumber(normalized.cities.length) + " مدينة"
                });
            }

            return {
                ok: true,
                cached: false,
                cities: dataState.cities,
                total: dataState.total
            };

        } catch (error) {

            dataState.error = error;

            updateSystemStatus(false);

            return {
                ok: false,
                error: error,
                message: error.message || "خطأ غير معروف"
            };

        } finally {

            dataState.loading = false;
            dataState.promise = null;
        }

    })();

    return dataState.promise;
}

async function refreshCurrentData() {

    if (!authenticated) return;

    const result = await fetchCities(true, { log: true });

    if (result.ok) {

        showToast("تم تحديث بيانات الأجهزة بنجاح.", "success");

    } else {

        showToast(
            "تعذر تحديث البيانات: " + (result.message || "خطأ غير معروف"),
            "error"
        );
    }

    if (
        currentPage === "dashboard" ||
        currentPage === "devices" ||
        currentPage === "data-health"
    ) {
        openPage(currentPage);
    }
}

// ========================================
// لوحة التحكم — البيانات الحقيقية
// ========================================

function renderDashboardPage(container) {

    const sendsCount = getSendEntries().length;

    container.innerHTML = `
        <section class="welcome-banner">
            <div>
                <span>WAFRA CONTROL CENTER</span>
                <h2>مرحباً بك في مركز التحكم 👋</h2>
                <p>إدارة الإشعارات ومتابعة الأجهزة من مكان واحد.</p>
            </div>

            <div class="banner-actions">
                <button class="btn btn-light btn-small" id="dashboardRefresh">
                    تحديث البيانات ↻
                </button>
                <span class="banner-updated" id="dashboardUpdated">
                    جارٍ تحميل البيانات...
                </span>
            </div>

            <div class="welcome-decoration">وفرة</div>
        </section>

        <div id="dashboardError"></div>

        <section class="stats-grid">

            <div class="stat-card">
                <div class="stat-top">
                    <span>الأجهزة المسجلة</span>
                    <div class="stat-icon blue">▣</div>
                </div>
                <h3 id="statDevices">…</h3>
                <span class="stat-note">إجمالي الأجهزة في قاعدة البيانات</span>
            </div>

            <div class="stat-card">
                <div class="stat-top">
                    <span>المدن المغطاة</span>
                    <div class="stat-icon green">⌖</div>
                </div>
                <h3 id="statCities">…</h3>
                <span class="stat-note">مدن بها أجهزة مسجلة</span>
            </div>

            <div class="stat-card">
                <div class="stat-top">
                    <span>متوسط الأجهزة</span>
                    <div class="stat-icon purple">∅</div>
                </div>
                <h3 id="statAvg">…</h3>
                <span class="stat-note">متوسط الأجهزة لكل مدينة</span>
            </div>

            <div class="stat-card">
                <div class="stat-top">
                    <span>عمليات الإرسال</span>
                    <div class="stat-icon orange">♧</div>
                </div>
                <h3 id="statSends">${formatNumber(sendsCount)}</h3>
                <span class="stat-note" id="statSendsNote">من هذا المتصفح</span>
            </div>

        </section>

        <section class="content-grid">

            <div class="panel chart-panel">
                <div class="panel-header">
                    <div>
                        <h3>توزيع الأجهزة حسب المدينة</h3>
                        <p>أعلى 8 مدن من حيث عدد الأجهزة المسجلة</p>
                    </div>
                    <button class="text-btn" data-page="devices">عرض الكل</button>
                </div>

                <div class="bar-list" id="citiesChart">
                    <div class="loading-inline">جارٍ تحميل البيانات...</div>
                </div>
            </div>

            <div class="panel">
                <div class="panel-header">
                    <div>
                        <h3>حصة المدن</h3>
                        <p>نسبة الأجهزة في أكبر المدن مقارنة بالإجمالي</p>
                    </div>
                </div>

                <div id="citiesDonut">
                    <div class="loading-inline">جارٍ تحميل البيانات...</div>
                </div>
            </div>

        </section>

        <section class="content-grid">

            <div class="panel">
                <div class="panel-header">
                    <div>
                        <h3>آخر عمليات الإرسال</h3>
                        <p>سجل الإشعارات المرسلة من هذا المتصفح</p>
                    </div>
                    <button class="text-btn" data-page="audit">عرض الكل</button>
                </div>

                <div id="recentSends">
                    <div class="loading-inline">جارٍ التحميل...</div>
                </div>
            </div>

            <div class="panel">
                <div class="panel-header">
                    <div>
                        <h3>حالة الخدمات</h3>
                        <p>حالة الاتصال بالخدمات الأساسية</p>
                    </div>
                </div>

                <div class="service-list">

                    <div class="service-item">
                        <div>
                            <span class="service-dot green-dot" id="serviceSupabaseDot"></span>
                            Supabase Database
                        </div>
                        <span class="service-label" id="serviceSupabaseLabel">متصل</span>
                    </div>

                    <div class="service-item">
                        <div>
                            <span class="service-dot gray-dot" id="serviceFirebaseDot"></span>
                            Firebase Cloud Messaging
                        </div>
                        <span class="service-label pending" id="serviceFirebaseLabel">لم يتم الفحص</span>
                    </div>

                    <div class="service-item">
                        <div>
                            <span class="service-dot gray-dot" id="serviceFunctionsDot"></span>
                            Edge Functions
                        </div>
                        <span class="service-label pending" id="serviceFunctionsLabel">لم يتم الفحص</span>
                    </div>

                </div>

                <div class="service-footer" id="servicesFooter">
                    سيتم تحديث حالة الاتصال بعد جلب البيانات.
                </div>

            </div>

        </section>

        <section class="panel recent-panel">
            <div class="panel-header">
                <div>
                    <h3>الإجراءات السريعة</h3>
                    <p>الوصول السريع إلى المهام الرئيسية</p>
                </div>
            </div>

            <div class="quick-actions">

                <button class="action-card" data-page="notifications">
                    <span class="action-icon orange">♧</span>
                    <strong>إرسال إشعار</strong>
                    <small>إرسال تنبيه للمستخدمين</small>
                </button>

                <button class="action-card" data-page="devices">
                    <span class="action-icon blue">▣</span>
                    <strong>الأجهزة والمدن</strong>
                    <small>تحليل توزيع الأجهزة</small>
                </button>

                <button class="action-card" data-page="data-health">
                    <span class="action-icon green">✓</span>
                    <strong>جودة البيانات</strong>
                    <small>فحص اكتمال البيانات</small>
                </button>

                <button class="action-card" data-page="audit">
                    <span class="action-icon purple">≡</span>
                    <strong>سجل العمليات</strong>
                    <small>متابعة كل العمليات</small>
                </button>

            </div>
        </section>
    `;

    const refreshButton = document.getElementById("dashboardRefresh");

    if (refreshButton) {
        refreshButton.addEventListener("click", refreshCurrentData);
    }

    hydrateDashboard();
}

async function hydrateDashboard() {

    updateServiceStatus("serviceSupabase", "ok", "متصل");

    const settings = getSettings();
    const stale = !dataState.loadedAt ||
        (Date.now() - new Date(dataState.loadedAt).getTime() > 120000);

    const result = await fetchCities(settings.autoRefresh && stale);

    const errorBox = document.getElementById("dashboardError");

    if (!result.ok) {

        if (errorBox) {
            errorBox.innerHTML = errorBanner(
                result.message,
                "dashboardRetry"
            );
        }

        const retry = document.getElementById("dashboardRetry");

        if (retry) {
            retry.addEventListener("click", refreshCurrentData);
        }

        setText("statDevices", "—");
        setText("statCities", "—");
        setText("statAvg", "—");

        const chart = document.getElementById("citiesChart");
        const donut = document.getElementById("citiesDonut");

        if (chart) {
            chart.innerHTML = emptyInline(
                "⚠",
                "لا توجد بيانات",
                "تعذر تحميل بيانات الأجهزة من الخادم."
            );
        }

        if (donut) {
            donut.innerHTML = emptyInline(
                "⚠",
                "لا توجد بيانات",
                "تعذر تحميل بيانات الأجهزة من الخادم."
            );
        }

        updateServiceStatus("serviceFunctions", "error", "خطأ اتصال");

        setText(
            "dashboardUpdated",
            "فشل التحديث: " + formatDateTime(new Date())
        );

        return;
    }

    if (errorBox) errorBox.innerHTML = "";

    const cities = dataState.cities;
    const total = dataState.total;
    const average = cities.length
        ? Math.round(total / cities.length)
        : 0;

    setText("statDevices", formatNumber(total));
    setText("statCities", formatNumber(cities.length));
    setText("statAvg", formatNumber(average));

    const sends = getSendEntries();

    setText("statSends", formatNumber(sends.length));

    const lastSend = sends[0];

    setText(
        "statSendsNote",
        lastSend
            ? "آخر إرسال: " + formatDateTime(lastSend.at)
            : "من هذا المتصفح"
    );

    renderCityBars(cities);
    renderCityDonut(cities);
    renderRecentSends();

    updateServiceStatus("serviceFunctions", "ok", "متصل");

    updateServiceStatus(
        "serviceFirebase",
        "pending",
        "جاهز عبر الدالة"
    );

    const footer = document.getElementById("servicesFooter");

    if (footer) {

        footer.textContent = lastSend
            ? "آخر عملية إرسال ناجحة: " + formatDateTime(lastSend.at)
            : "لم يتم تنفيذ أي إرسال من هذا المتصفح بعد.";
    }

    setText(
        "dashboardUpdated",
        "آخر تحديث: " + formatDateTime(dataState.loadedAt)
    );
}

function renderCityBars(cities) {

    const host = document.getElementById("citiesChart");

    if (!host) return;

    if (!cities.length) {

        host.innerHTML = emptyInline(
            "⌖",
            "لا توجد مدن",
            "لم يتم العثور على أجهزة مسجلة حتى الآن."
        );

        return;
    }

    const top = cities.slice(0, 8);
    const max = Math.max.apply(
        null,
        top.map(city => city.count).concat([1])
    );

    host.innerHTML = top.map((city, index) => {

        const width = Math.max((city.count / max) * 100, 2);

        return `
            <div class="bar-row">
                <span class="bar-rank">${index + 1}</span>
                <span class="bar-label" title="${escapeHtml(city.city)}">
                    ${escapeHtml(city.city)}
                </span>
                <div class="bar-track">
                    <div class="bar-fill" style="width:${width.toFixed(1)}%"></div>
                </div>
                <span class="bar-value">${formatNumber(city.count)}</span>
            </div>
        `;

    }).join("");
}

function renderCityDonut(cities) {

    const host = document.getElementById("citiesDonut");

    if (!host) return;

    if (!cities.length) {

        host.innerHTML = emptyInline(
            "◔",
            "لا توجد بيانات",
            "ستظهر حصة المدن بعد توفر أجهزة مسجلة."
        );

        return;
    }

    const sorted = cities.slice().sort((a, b) => b.count - a.count);
    const topCities = sorted.slice(0, 4);
    const restTotal = sorted.slice(4).reduce(
        (sum, city) => sum + city.count,
        0
    );

    const segments = topCities.map(city => ({
        label: city.city,
        count: city.count
    }));

    if (restTotal > 0) {
        segments.push({ label: "مدن أخرى", count: restTotal });
    }

    const segmentTotal = segments.reduce(
        (sum, segment) => sum + segment.count,
        0
    );

    const gradientTotal = segmentTotal || 1;
    let cursor = 0;

    const gradient = segmentTotal
        ? segments.map((segment, index) => {

            const start = (cursor / gradientTotal) * 100;
            cursor += segment.count;

            const end = (cursor / gradientTotal) * 100;
            const color = CHART_COLORS[index % CHART_COLORS.length];

            return color + " " + start.toFixed(2) + "% " + end.toFixed(2) + "%";

        }).join(", ")
        : "#edf0f5 0% 100%";

    const total = segmentTotal;

    host.innerHTML = `
        <div class="donut-wrap">
            <div class="donut" style="background: conic-gradient(from -90deg, ${gradient})">
                <div class="donut-hole">
                    <strong>${formatNumber(total)}</strong>
                    <span>جهاز</span>
                </div>
            </div>

            <div class="donut-legend">
                ${segments.map((segment, index) => {
                    const percent = total
                        ? (segment.count / total) * 100
                        : 0;

                    return `
                        <div class="legend-item">
                            <span class="legend-dot" style="background:${CHART_COLORS[index % CHART_COLORS.length]}"></span>
                            <span class="legend-label">${escapeHtml(segment.label)}</span>
                            <strong>${formatPercent(percent / 100)}</strong>
                        </div>
                    `;
                }).join("")}
            </div>
        </div>
    `;
}

function renderRecentSends() {

    const host = document.getElementById("recentSends");

    if (!host) return;

    const sends = getSendEntries().slice(0, 5);

    if (!sends.length) {

        host.innerHTML = emptyInline(
            "♧",
            "لا توجد عمليات إرسال",
            "ستظهر عمليات الإرسال هنا بعد إرسال أول إشعار."
        );

        return;
    }

    host.innerHTML = `
        <div class="table-wrap">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>الوقت</th>
                        <th>الإشعار</th>
                        <th>الوجهة</th>
                        <th>النتيجة</th>
                    </tr>
                </thead>
                <tbody>
                    ${sends.map(item => {

                        const meta = item.meta || {};
                        const failed = Number(meta.failed) || 0;
                        const sent = Number(meta.sent) || 0;

                        let badge = '<span class="badge badge-green">ناجح</span>';

                        if (failed > 0 && sent > 0) {
                            badge = '<span class="badge badge-orange">جزئي</span>';
                        } else if (sent === 0) {
                            badge = '<span class="badge badge-muted">بدون أجهزة</span>';
                        }

                        return `
                            <tr>
                                <td class="num">${escapeHtml(formatTime(item.at))}</td>
                                <td>
                                    <div class="cell-title">
                                        ${escapeHtml(meta.notificationTitle || item.title)}
                                    </div>
                                    <div class="cell-sub">
                                        ${escapeHtml(formatNumber(meta.sent))}
                                        ناجح من ${escapeHtml(formatNumber(meta.total))}
                                    </div>
                                </td>
                                <td>${escapeHtml(meta.city || "—")}</td>
                                <td>${badge}</td>
                            </tr>
                        `;

                    }).join("")}
                </tbody>
            </table>
        </div>
    `;
}

// ========================================
// صفحة الإشعارات
// ========================================

function renderNotificationsPage(container) {

    container.innerHTML = `
        <div class="notification-layout">

            <div class="notification-form-card">

                <div class="section-heading">
                    <div>
                        <h2>إرسال إشعار جديد</h2>
                        <p>اكتب رسالتك وحدد الجمهور المستهدف.</p>
                    </div>
                    <span class="live-badge">FCM</span>
                </div>

                <div class="form-group">
                    <label for="notificationTitle">عنوان الإشعار</label>
                    <input
                        id="notificationTitle"
                        type="text"
                        maxlength="100"
                        placeholder="مثال: عروض جديدة في مدينتك"
                    >
                    <div class="field-hint">
                        <span id="titleCounter">0</span>/100 حرف
                    </div>
                </div>

                <div class="form-group">
                    <label for="notificationBody">نص الإشعار</label>
                    <textarea
                        id="notificationBody"
                        maxlength="500"
                        rows="4"
                        placeholder="اكتب نص الإشعار هنا..."
                    ></textarea>
                    <div class="field-hint">
                        <span id="bodyCounter">0</span>/500 حرف
                    </div>
                </div>

                <div class="form-group">
                    <label for="notificationCity">المدينة المستهدفة</label>

                    <select id="notificationCity">
                        <option value="all">جميع المدن</option>
                    </select>

                    <div class="field-hint">
                        سيتم الإرسال فقط إلى أجهزة المدينة المحددة.
                    </div>
                </div>

                <div class="audience-box">
                    <div>
                        <span class="audience-label">الأجهزة المستهدفة</span>
                        <strong id="targetCount">—</strong>
                        <span class="audience-city" id="targetCityLabel">جميع المدن</span>
                    </div>

                    <button type="button" id="refreshCities" class="refresh-btn">
                        تحديث المدن ↻
                    </button>
                </div>

                <button id="sendNotification" class="send-notification-btn">
                    إرسال الإشعار
                </button>

                <div id="notificationMessage" class="notification-message"></div>

                <details class="diagnostics" id="diagnostics">
                    <summary>تشخيص الاتصال — افتحه عند حدوث خطأ</summary>

                    <div class="diagnostics-body">
                        <div class="diagnostics-actions">
                            <button type="button" id="runDiagnostics" class="diag-btn">
                                تشغيل التشخيص
                            </button>
                            <button type="button" id="copyDiagnostics" class="diag-btn secondary">
                                نسخ النتيجة
                            </button>
                        </div>

                        <pre id="diagnosticsOutput" class="diag-output" dir="ltr">لم يتم التشخيص بعد.</pre>
                    </div>
                </details>

            </div>

            <div class="notification-preview-card">

                <h3>معاينة الإشعار</h3>
                <p class="preview-description">
                    هكذا سيظهر الإشعار على هاتف المستخدم.
                </p>

                <div class="phone-preview">
                    <div class="phone-status">
                        <span>وفرة</span>
                        <span>الآن</span>
                    </div>

                    <div class="preview-notification">
                        <div class="preview-app">
                            <span class="preview-logo">و</span>
                            <div>
                                <strong>وفرة</strong>
                                <small>إشعار جديد</small>
                            </div>
                        </div>

                        <h4 id="previewTitle">عنوان الإشعار</h4>
                        <p id="previewBody">
                            سيظهر نص الإشعار هنا عند كتابته.
                        </p>
                    </div>
                </div>

                <div class="send-result" id="sendResult" hidden>
                    <h3>نتيجة آخر عملية إرسال</h3>

                    <div class="result-target">
                        <span>الوجهة</span>
                        <strong id="resultTarget">—</strong>
                    </div>

                    <div class="result-grid">
                        <div>
                            <span>المستهدف</span>
                            <strong id="resultTotal">0</strong>
                        </div>

                        <div>
                            <span>ناجح</span>
                            <strong id="resultSent" class="success-text">0</strong>
                        </div>

                        <div>
                            <span>فاشل</span>
                            <strong id="resultFailed" class="failed-text">0</strong>
                        </div>
                    </div>

                    <div id="resultDetails" class="result-details"></div>
                </div>

            </div>

        </div>
    `;

    initializeNotifications();
}

function initializeNotifications() {

    const titleInput = document.getElementById("notificationTitle");
    const bodyInput = document.getElementById("notificationBody");
    const citySelect = document.getElementById("notificationCity");
    const refreshButton = document.getElementById("refreshCities");
    const sendButton = document.getElementById("sendNotification");

    if (!titleInput || !bodyInput || !citySelect || !sendButton) return;

    titleInput.addEventListener("input", updatePreview);
    bodyInput.addEventListener("input", updatePreview);

    citySelect.addEventListener("change", () => {

        notifyState.selectedCityId = citySelect.value || "all";
        notifyState.userSelected = true;

        updateTargetCount();
    });

    if (refreshButton) {
        refreshButton.addEventListener(
            "click",
            () => loadNotificationCities(true)
        );
    }

    sendButton.addEventListener("click", sendNotification);

    const runButton = document.getElementById("runDiagnostics");

    if (runButton) runButton.addEventListener("click", runDiagnostics);

    const copyButton = document.getElementById("copyDiagnostics");

    if (copyButton) copyButton.addEventListener("click", copyDiagnostics);

    setSendButtonLabel();

    loadNotificationCities(false);
}

async function loadNotificationCities(force) {

    const select = document.getElementById("notificationCity");
    const count = document.getElementById("targetCount");
    const refreshButton = document.getElementById("refreshCities");

    if (!select) return;

    if (refreshButton) {
        refreshButton.disabled = true;
        refreshButton.textContent = "جارٍ التحديث...";
    }

    showNotificationMessage("جارٍ تحميل المدن والأجهزة...", "loading");

    try {

        const result = await fetchCities(Boolean(force));

        if (!result.ok) {

            writeDiagnostics(
                "get_cities",
                dataState.lastResult || {
                    status: 0,
                    ok: false,
                    code: result.code || "",
                    message: result.message || "",
                    raw: ""
                },
                "action: get_cities"
            );

            throw new Error(result.message || "تعذر تحميل المدن.");
        }

        notifyState.cities = dataState.cities;
        notifyState.total = dataState.total;
        notifyState.citiesLoaded = true;

        renderCityOptions(select);

        const settings = getSettings();

        if (
            !notifyState.userSelected &&
            settings.defaultCity &&
            settings.defaultCity !== "all" &&
            notifyState.cities.some(
                city => String(city.city_id) === String(settings.defaultCity)
            )
        ) {
            select.value = String(settings.defaultCity);
        }

        notifyState.selectedCityId = select.value || "all";

        updateTargetCount();

        if (!notifyState.cities.length) {

            showNotificationMessage(
                "لا توجد مدن لديها أجهزة مسجّلة حتى الآن. يمكنك الإرسال إلى جميع المدن.",
                "warning"
            );

        } else {

            showNotificationMessage("", "");
        }

        updateServiceStatus("serviceFunctions", "ok", "متصل");

    } catch (error) {

        console.error("Cities loading error:", error);

        // لا نمسح قائمة المدن السابقة عند فشل التحديث، حتى لا يتحول
        // اختيار مدينة إلى "جميع المدن" ثم يُرسل للجميع بالخطأ.
        const hadCities = notifyState.cities.length > 0;

        notifyState.citiesLoaded = false;

        if (!hadCities) {

            notifyState.total = 0;

            renderCityOptions(select);

            if (count) count.textContent = "—";
        }

        showNotificationMessage(
            "تعذر تحديث قائمة المدن: " +
            (error.message || "خطأ غير معروف") +
            (hadCities
                ? " — تم الاحتفاظ بقائمة المدن واختيارك السابق."
                : " — يمكنك الإرسال إلى جميع المدن فقط حتى تعود القائمة."),
            "error"
        );

        openDiagnostics();

    } finally {

        if (refreshButton) {
            refreshButton.disabled = false;
            refreshButton.textContent = "تحديث المدن ↻";
        }
    }
}

function renderCityOptions(select) {

    const previous = notifyState.selectedCityId ||
        select.value ||
        "all";

    select.innerHTML = "";

    const allOption = document.createElement("option");

    allOption.value = "all";
    allOption.textContent = "جميع المدن";

    select.appendChild(allOption);

    notifyState.cities.forEach(city => {

        const option = document.createElement("option");

        option.value = String(city.city_id);
        option.textContent = city.city + " (" + city.count + " جهاز)";

        select.appendChild(option);
    });

    // إعادة الاختيار السابق إن كان ما زال متاحًا، حتى لا يعود
    // الاختيار إلى "جميع المدن" بعد أي تحديث للقائمة.
    const canRestore = Array.from(select.options).some(
        option => option.value === String(previous)
    );

    if (!canRestore && previous !== "all") {

        // المدينة المختارة لم تعد ضمن القائمة (فشل تحديث أو اختفت).
        // نُبقي عليها كنقطة اختيار محمية حتى لا يتحول الإرسال إلى الكل،
        // وسيرفض الإرسال نفسه لأن المدينة غير معروفة في القائمة.
        const placeholder = document.createElement("option");

        placeholder.value = String(previous);
        placeholder.textContent = "المدينة المختارة (غير متاحة في القائمة الحالية)";
        placeholder.disabled = true;

        select.appendChild(placeholder);
        select.value = String(previous);

    } else {

        select.value = canRestore ? String(previous) : "all";
    }

    notifyState.selectedCityId = select.value || "all";
}

function updateTargetCount() {

    const select = document.getElementById("notificationCity");
    const count = document.getElementById("targetCount");
    const cityLabel = document.getElementById("targetCityLabel");

    if (!select || !count) return;

    const value = select.value || notifyState.selectedCityId || "all";

    notifyState.selectedCityId = value;

    if (value === "all") {

        count.textContent = formatNumber(notifyState.total);

        if (cityLabel) cityLabel.textContent = "جميع المدن";

        setSendButtonLabel();

        return;
    }

    const city = notifyState.cities.find(
        item => String(item.city_id) === String(value)
    );

    count.textContent = city ? formatNumber(city.count) : "—";

    if (cityLabel) {
        cityLabel.textContent = city ? city.city : "مدينة غير معروفة";
    }

    setSendButtonLabel();
}

function setSendButtonLabel() {

    const button = document.getElementById("sendNotification");
    const select = document.getElementById("notificationCity");

    if (!button || notifyState.sending) return;

    const value = notifyState.selectedCityId ||
        (select ? select.value : "all") ||
        "all";

    if (value === "all") {

        button.textContent = "إرسال الإشعار إلى جميع المدن";
        return;
    }

    const city = notifyState.cities.find(
        item => String(item.city_id) === String(value)
    );

    button.textContent = city
        ? "إرسال الإشعار إلى " + city.city
        : "إرسال الإشعار";
}

function updatePreview() {

    const titleInput = document.getElementById("notificationTitle");
    const bodyInput = document.getElementById("notificationBody");

    const title = titleInput ? titleInput.value.trim() : "";
    const body = bodyInput ? bodyInput.value.trim() : "";

    const previewTitle = document.getElementById("previewTitle");
    const previewBody = document.getElementById("previewBody");

    if (previewTitle) {
        previewTitle.textContent = title || "عنوان الإشعار";
    }

    if (previewBody) {
        previewBody.textContent =
            body || "سيظهر نص الإشعار هنا عند كتابته.";
    }

    setText(
        "titleCounter",
        titleInput ? String(titleInput.value.length) : "0"
    );

    setText(
        "bodyCounter",
        bodyInput ? String(bodyInput.value.length) : "0"
    );
}

function showNotificationMessage(message, type) {

    const element = document.getElementById("notificationMessage");

    if (!element) return;

    element.textContent = message || "";

    element.className = message
        ? "notification-message " + (type || "")
        : "notification-message";
}

// ========================================
// إرسال الإشعار
// ========================================

async function sendNotification() {

    if (notifyState.sending) return;

    const titleInput = document.getElementById("notificationTitle");
    const bodyInput = document.getElementById("notificationBody");
    const citySelect = document.getElementById("notificationCity");
    const button = document.getElementById("sendNotification");

    if (!titleInput || !bodyInput || !citySelect || !button) return;

    const title = titleInput.value.trim();
    const body = bodyInput.value.trim();

    // نعتمد على الاختيار المثبّت في الحالة، لا على قيمة القائمة وحدها،
    // حتى لا يتحول الإرسال إلى "جميع المدن" إذا أُعيد بناء القائمة.
    const cityId = notifyState.selectedCityId ||
        citySelect.value ||
        "all";

    citySelect.value = cityId;

    if (!title || !body) {

        showNotificationMessage(
            "من فضلك اكتب عنوان الإشعار ونص الرسالة.",
            "error"
        );

        return;
    }

    const city = notifyState.cities.find(
        item => String(item.city_id) === String(cityId)
    );

    if (cityId !== "all" && !city) {

        showNotificationMessage(
            "المدينة المحددة غير معروفة. اضغط «تحديث المدن» ثم أعد المحاولة.",
            "error"
        );

        return;
    }

    const isAllCities = cityId === "all";
    const targetName = isAllCities ? "جميع المدن" : city.city;
    const knownCount = isAllCities
        ? notifyState.total
        : city.count;

    // تحذير فقط عند التأكد من أن العدد صفر (بعد تحميل ناجح)
    if (knownCount === 0 && notifyState.citiesLoaded) {

        const proceed = confirm(
            "لا توجد أجهزة مسجّلة في النطاق المحدد حسب آخر تحديث.\n\n" +
            "هل تريد إرسال الإشعار رغم ذلك؟"
        );

        if (!proceed) return;
    }

    const settings = getSettings();

    if (settings.confirmSend) {

        const confirmed = confirm(
            "هل أنت متأكد من إرسال الإشعار؟\n\n" +
            "الوجهة: " + targetName +
            (isAllCities ? "" : " (معرّف المدينة: " + cityId + ")") + "\n" +
            "عدد الأجهزة: " + (knownCount === null ? "غير معروف" : knownCount) + "\n\n" +
            "سيتم إرسال الإشعار فقط إلى الأجهزة المطابقة لهذه الوجهة."
        );

        if (!confirmed) return;
    }

    notifyState.sending = true;

    button.disabled = true;
    button.textContent = "جارٍ إرسال الإشعار...";

    showNotificationMessage(
        "يتم إرسال الإشعار الآن، برجاء الانتظار...",
        "loading"
    );

    const sendResultBox = document.getElementById("sendResult");

    if (sendResultBox) sendResultBox.hidden = true;

    setResultDetails("");

    try {

        const payload = {
            action: "send",
            title: title,
            body: body,
            city_id: cityId
        };

        // بعض إصدارات الدالة تفلتر بالاسم، والبعض بالمعرّف.
        // إرسال الحقلين معًا يضمن تطبيق فلترة المدينة في الحالتين.
        if (!isAllCities && city) {
            payload.city = city.city;
        }

        const result = await WafraApi.worker(
            payload,
            { timeout: SUPABASE_CONFIG.SEND_TIMEOUT_MS || 120000 }
        );

        writeDiagnostics(
            "send",
            result,
            JSON.stringify(payload, null, 2)
        );

        if (!result.ok) {
            throw makeRequestError(result, "فشل الإرسال");
        }

        const data = result.data || {};

        if (data.success === false) {

            throw makeRequestError(
                {
                    status: result.status,
                    code: data.code || "",
                    message: data.message || "رفض الخادم عملية الإرسال."
                },
                "فشل الإرسال"
            );
        }

        const outcome = WafraApi.normalizeSend(data);

        const total = outcome.total === null
            ? knownCount
            : outcome.total;

        const sent = outcome.sent;
        const failed = outcome.failed === null
            ? (sent === null || total === null ? null : Math.max(total - sent, 0))
            : outcome.failed;

        setText("resultTarget", targetName + (isAllCities ? " (الكل)" : " (" + cityId + ")"));

        setText("resultTotal", formatNumber(total));
        setText("resultSent", formatNumber(sent));
        setText("resultFailed", formatNumber(failed));

        if (sendResultBox) sendResultBox.hidden = false;

        const errorLines = (outcome.errors || [])
            .slice(0, 5)
            .map(item => {
                if (!item) return "";
                if (typeof item === "string") return item;

                return item.message ||
                    item.error ||
                    item.reason ||
                    JSON.stringify(item);
            })
            .filter(Boolean);

        setResultDetails(errorLines.join("\n"));

        // رسالة الخادم إن وُجدت (مثل: No devices found for this selection)
        const serverMessage = typeof data.message === "string"
            ? data.message.trim()
            : "";

        let message;

        if (total === 0 && sent === 0) {

            message = serverMessage ||
                "لم يتم إرسال أي إشعار: لا توجد أجهزة مسجّلة في النطاق المحدد.";

        } else if (sent === null && total === null && failed === null) {

            message =
                "قبل الخادم الطلب لكنه لم يُرجع أعدادًا. راجع تفاصيل الاستجابة في قسم التشخيص.";

        } else {

            message =
                "انتهى الإرسال: " +
                (sent === null ? "غير معروف" : sent) + " ناجح، " +
                (failed === null ? "غير معروف" : failed) + " فاشل" +
                (total === null ? "" : " من أصل " + total) + ".";

            if (serverMessage) {
                message += " " + serverMessage;
            }
        }

        if (errorLines.length) {
            message += " أول الأخطاء: " + errorLines[0];
        } else if (failed && failed > 0) {
            message +=
                " تفاصيل أخطاء FCM تجدها في سجلات الدالة (Supabase → Edge Functions → bright-worker → Logs).";
        }

        // كشف حالة أرسل فيها الخادم لعدد أكبر بكثير من أجهزة المدينة المختارة.
        const allDevices = Number(notifyState.total) || 0;
        const cityDevices = Number(knownCount) || 0;

        const echoedCity = data && (data.city_id ?? data.cityId);

        const cityMismatch =
            !isAllCities &&
            echoedCity !== undefined &&
            echoedCity !== null &&
            String(echoedCity) !== String(cityId);

        const targetingWarning =
            cityMismatch ||
            (
                !isAllCities &&
                allDevices > cityDevices &&
                (
                    (
                        Number.isFinite(total) &&
                        total > cityDevices * 1.25 &&
                        total >= allDevices * 0.8
                    ) ||
                    (
                        Number.isFinite(sent) &&
                        sent > cityDevices * 1.25 &&
                        sent >= allDevices * 0.8
                    )
                )
            );

        if (targetingWarning) {

            if (cityMismatch) {

                message +=
                    " ⚠️ تنبيه: الخادم أرجع المدينة المستهدفة \"" + echoedCity +
                    "\" بينما المطلوب \"" + cityId +
                    "\" — تحقق من فلترة المدينة داخل الدالة bright-worker.";

            } else {

                const serverTargeted = Number.isFinite(total) ? total : sent;

                message +=
                    " ⚠️ تنبيه: الخادم استهدف " + serverTargeted +
                    " جهازًا، بينما أجهزة " + targetName + " = " + cityDevices +
                    " فقط (إجمالي كل المدن " + allDevices + ")." +
                    " يبدو أن الخادم لم يطبّق فلترة المدينة — راجع الدالة bright-worker.";
            }
        }

        showNotificationMessage(
            message,
            targetingWarning ? "warning" :
                (failed && failed > 0 ? "warning" :
                    (total === 0 && sent === 0 ? "warning" : "success"))
        );

        writeLastSend({
            at: new Date().toISOString(),
            city: targetName,
            cityId: cityId,
            total: total,
            sent: sent,
            failed: failed
        });

        logActivity({
            type: "send",
            title: "إرسال إشعار",
            details:
                targetName +
                (isAllCities ? "" : " [" + cityId + "]") +
                " • ناجح " + formatNumber(sent) +
                " من أصل " + formatNumber(total) +
                (failed ? " • فشل " + formatNumber(failed) : "") +
                (targetingWarning ? " • تحذير: التحقق من فلترة المدينة" : ""),
            meta: {
                city: targetName,
                cityId: cityId,
                serverCityId: echoedCity ?? null,
                targetingWarning: targetingWarning,
                total: total,
                sent: sent,
                failed: failed,
                notificationTitle: title,
                notificationBody: body
            }
        });

        updateServiceStatus(
            "serviceFirebase",
            "ok",
            total === 0 && sent === 0 ? "لا أجهزة مستهدفة" : "تم الإرسال"
        );

    } catch (error) {

        console.error("Notification sending error:", error);

        showNotificationMessage(
            "حدث خطأ أثناء الإرسال: " +
            (error.message || "خطأ غير معروف") +
            " — راجع قسم التشخيص بالأسفل لمعرفة رد الخادم الكامل.",
            "error"
        );

        openDiagnostics();

        updateServiceStatus("serviceFirebase", "error", "فشل الإرسال");

    } finally {

        notifyState.sending = false;

        button.disabled = false;
        setSendButtonLabel();
    }
}

function setResultDetails(text) {

    const element = document.getElementById("resultDetails");

    if (!element) return;

    element.textContent = text || "";

    element.style.display = text ? "block" : "none";
}

// ========================================
// صفحة الأجهزة والمدن
// ========================================

function renderDevicesPage(container) {

    container.innerHTML = `
        <div class="page-toolbar">
            <div>
                <h2>الأجهزة والمدن</h2>
                <p>جميع المدن التي تحتوي على أجهزة مسجلة مع نسب التوزيع.</p>
            </div>

            <div class="toolbar-actions">
                <button class="btn btn-ghost" id="devicesRefresh">تحديث ↻</button>
                <button class="btn btn-primary" id="exportDevices">تصدير CSV</button>
            </div>
        </div>

        <div class="mini-stats">
            <div class="mini-stat">
                <span>إجمالي الأجهزة</span>
                <strong id="deviceChipTotal">…</strong>
            </div>
            <div class="mini-stat">
                <span>عدد المدن</span>
                <strong id="deviceChipCities">…</strong>
            </div>
            <div class="mini-stat">
                <span>أكبر مدينة</span>
                <strong id="deviceChipTop">…</strong>
            </div>
            <div class="mini-stat">
                <span>متوسط الأجهزة</span>
                <strong id="deviceChipAvg">…</strong>
            </div>
        </div>

        <div class="panel">
            <div class="panel-header">
                <div>
                    <h3>توزيع الأجهزة حسب المدينة</h3>
                    <p>ابحث أو رتّب القائمة ثم صدّر النتائج.</p>
                </div>
            </div>

            <div class="table-toolbar">
                <input
                    type="search"
                    class="search-input"
                    id="devicesSearch"
                    placeholder="ابحث عن مدينة..."
                    autocomplete="off"
                >

                <select class="filter-input" id="devicesSort">
                    <option value="count">الأكثر أجهزة</option>
                    <option value="name">الاسم أبجديًا</option>
                </select>
            </div>

            <div id="devicesTable">
                <div class="loading-inline">جارٍ تحميل البيانات...</div>
            </div>
        </div>
    `;

    const refreshButton = document.getElementById("devicesRefresh");
    const exportButton = document.getElementById("exportDevices");
    const searchInput = document.getElementById("devicesSearch");
    const sortSelect = document.getElementById("devicesSort");

    if (refreshButton) {
        refreshButton.addEventListener("click", refreshCurrentData);
    }

    if (exportButton) {
        exportButton.addEventListener("click", exportDevicesCsv);
    }

    if (searchInput) {

        searchInput.value = devicesView.search;

        searchInput.addEventListener("input", () => {

            devicesView.search = searchInput.value;
            renderDevicesTable();
        });
    }

    if (sortSelect) {

        sortSelect.value = devicesView.sort;

        sortSelect.addEventListener("change", () => {

            devicesView.sort = sortSelect.value;
            renderDevicesTable();
        });
    }

    hydrateDevicesPage();
}

async function hydrateDevicesPage() {

    const result = await fetchCities(false);

    if (!result.ok) {

        const host = document.getElementById("devicesTable");

        if (host) {
            host.innerHTML = errorBanner(
                result.message,
                "devicesRetry"
            );

            const retry = document.getElementById("devicesRetry");

            if (retry) {
                retry.addEventListener("click", refreshCurrentData);
            }
        }

        return;
    }

    updateDeviceChips();
    renderDevicesTable();
}

function updateDeviceChips() {

    const cities = dataState.cities;
    const total = dataState.total;
    const top = cities.length ? cities[0] : null;

    setText("deviceChipTotal", formatNumber(total));
    setText("deviceChipCities", formatNumber(cities.length));
    setText(
        "deviceChipTop",
        top ? top.city + " (" + formatNumber(top.count) + ")" : "—"
    );
    setText(
        "deviceChipAvg",
        formatNumber(cities.length ? Math.round(total / cities.length) : 0)
    );
}

function getFilteredCities() {

    const search = devicesView.search.trim().toLowerCase();

    const list = dataState.cities.filter(city => {

        if (!search) return true;

        return String(city.city).toLowerCase().includes(search) ||
            String(city.city_id).toLowerCase().includes(search);
    });

    if (devicesView.sort === "name") {

        list.sort((a, b) => a.city.localeCompare(b.city, "ar"));

    } else {

        list.sort((a, b) => b.count - a.count);
    }

    return list;
}

function renderDevicesTable() {

    const host = document.getElementById("devicesTable");

    if (!host) return;

    if (!dataState.loadedAt) return;

    const cities = getFilteredCities();
    const total = dataState.total;

    if (!cities.length) {

        host.innerHTML = emptyInline(
            "⌖",
            "لا توجد نتائج",
            devicesView.search
                ? "لا توجد مدينة مطابقة لبحثك."
                : "لم يتم العثور على أجهزة مسجلة حتى الآن."
        );

        return;
    }

    host.innerHTML = `
        <div class="table-wrap">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>#</th>
                        <th>المدينة</th>
                        <th>الأجهزة</th>
                        <th>الحصة</th>
                        <th>المعرّف</th>
                    </tr>
                </thead>
                <tbody>
                    ${cities.map((city, index) => {

                        const share = total ? city.count / total : 0;

                        return `
                            <tr>
                                <td class="num">${index + 1}</td>
                                <td>
                                    <div class="cell-title">${escapeHtml(city.city)}</div>
                                </td>
                                <td class="num">${formatNumber(city.count)}</td>
                                <td>
                                    <div class="share-cell">
                                        <div class="share-track">
                                            <div class="share-fill" style="width:${(share * 100).toFixed(1)}%"></div>
                                        </div>
                                        <span class="share-text">${formatPercent(share)}</span>
                                    </div>
                                </td>
                                <td>
                                    <code class="id-code">${escapeHtml(city.city_id)}</code>
                                </td>
                            </tr>
                        `;

                    }).join("")}
                </tbody>
            </table>
        </div>

        <div class="table-footnote">
            عرض ${formatNumber(cities.length)} مدينة من أصل
            ${formatNumber(dataState.cities.length)}.
        </div>
    `;
}

function exportDevicesCsv() {

    if (!dataState.loadedAt) {

        showToast("لا توجد بيانات جاهزة للتصدير بعد.", "warning");
        return;
    }

    const cities = getFilteredCities();
    const total = dataState.total;

    const rows = [
        ["المدينة", "عدد الأجهزة", "الحصة", "المعرّف"]
    ];

    cities.forEach(city => {

        rows.push([
            city.city,
            city.count,
            formatPercent(total ? city.count / total : 0),
            city.city_id
        ]);
    });

    downloadCsv("wafra-devices-" + fileDate() + ".csv", rows);

    logActivity({
        type: "export",
        title: "تصدير بيانات الأجهزة",
        details: formatNumber(cities.length) + " مدينة"
    });

    showToast("تم تصدير بيانات الأجهزة.", "success");
}

// ========================================
// صفحة جودة البيانات
// ========================================

function renderDataHealthPage(container) {

    container.innerHTML = `
        <div class="page-toolbar">
            <div>
                <h2>جودة البيانات</h2>
                <p>فحص اكتمال وتوزيع بيانات الأجهزة المسجلة.</p>
            </div>

            <div class="toolbar-actions">
                <button class="btn btn-ghost" id="healthRefresh">إعادة الفحص ↻</button>
            </div>
        </div>

        <div id="healthError"></div>
        <div id="healthSummary"></div>
        <div class="health-grid" id="healthChecks">
            <div class="loading-inline">جارٍ فحص البيانات...</div>
        </div>

        <div class="panel">
            <div class="panel-header">
                <div>
                    <h3>تفصيل المدن</h3>
                    <p>أعلى المدن من حيث عدد الأجهزة مع حالة التغطية.</p>
                </div>
            </div>

            <div id="healthCities">
                <div class="loading-inline">جارٍ التحميل...</div>
            </div>
        </div>
    `;

    const refreshButton = document.getElementById("healthRefresh");

    if (refreshButton) {
        refreshButton.addEventListener("click", refreshCurrentData);
    }

    hydrateDataHealthPage();
}

async function hydrateDataHealthPage() {

    const result = await fetchCities(false);

    const errorHost = document.getElementById("healthError");

    if (!result.ok) {

        if (errorHost) {
            errorHost.innerHTML = errorBanner(
                result.message,
                "healthRetry"
            );

            const retry = document.getElementById("healthRetry");

            if (retry) {
                retry.addEventListener("click", refreshCurrentData);
            }
        }

        const checks = document.getElementById("healthChecks");

        if (checks) {
            checks.innerHTML = emptyInline(
                "⚠",
                "تعذر الفحص",
                "لا يمكن تقييم جودة البيانات دون الاتصال بالخادم."
            );
        }

        return;
    }

    if (errorHost) errorHost.innerHTML = "";

    const analysis = analyzeDataHealth();

    renderHealthSummary(analysis);
    renderHealthChecks(analysis.checks);
    renderHealthCities();
}

function analyzeDataHealth() {

    const cities = dataState.cities;
    const total = dataState.total;
    const top = cities.length ? cities[0] : null;
    const topShare = total && top ? top.count / total : 0;
    const zeroCities = cities.filter(city => !city.count).length;
    const missingIds = cities.filter(
        city => !String(city.city_id || "").trim()
    ).length;

    const checks = [
        {
            label: "الاتصال بالخادم",
            value: dataState.error ? "فشل" : "متصل",
            state: dataState.error ? "error" : "ok",
            hint: dataState.error
                ? dataState.error.message
                : "تم جلب البيانات من Edge Function بنجاح."
        },
        {
            label: "أجهزة مسجلة",
            value: formatNumber(total),
            state: total > 0 ? "ok" : "error",
            hint: total > 0
                ? "توجد أجهزة قابلة لاستقبال الإشعارات."
                : "لا توجد أجهزة مسجلة، ولن يصل أي إشعار."
        },
        {
            label: "تنوع المدن",
            value: formatNumber(cities.length),
            state: cities.length >= 3 ? "ok" :
                (cities.length > 0 ? "warn" : "error"),
            hint: cities.length >= 3
                ? "التغطية موزعة على عدة مدن."
                : "التغطية محدودة في عدد قليل من المدن."
        },
        {
            label: "تركّز المدينة الأولى",
            value: formatPercent(topShare),
            state: topShare > 0.75 ? "error" :
                (topShare > 0.5 ? "warn" : "ok"),
            hint: top
                ? "أكبر مدينة: " + top.city +
                    " (" + formatNumber(top.count) + " جهاز)"
                : "لا توجد مدن مسجلة."
        },
        {
            label: "مدن بدون أجهزة",
            value: formatNumber(zeroCities),
            state: zeroCities === 0 ? "ok" : "warn",
            hint: zeroCities === 0
                ? "كل المدن المعروفة تحتوي على أجهزة."
                : "توجد مدن مسجلة بدون أي جهاز."
        },
        {
            label: "سلامة المعرّفات",
            value: missingIds ? formatNumber(missingIds) + " ناقص" : "سليمة",
            state: missingIds ? "warn" : "ok",
            hint: missingIds
                ? "بعض المدن لا تحتوي على معرّف صالح."
                : "جميع معرّفات المدن مكتملة."
        }
    ];

    const okCount = checks.filter(check => check.state === "ok").length;
    const score = Math.round((okCount / checks.length) * 100);

    return { checks, score, total, cities: cities.length, top, topShare };
}

function renderHealthSummary(analysis) {

    const host = document.getElementById("healthSummary");

    if (!host) return;

    const color = analysis.score >= 80
        ? "#16a36a"
        : (analysis.score >= 60 ? "#d98532" : "#c0392b");

    const label = analysis.score >= 80
        ? "بيانات جيدة"
        : (analysis.score >= 60 ? "تحتاج تحسينًا" : "تحتاج مراجعة");

    host.innerHTML = `
        <div class="score-card">
            <div class="score-ring" style="background: conic-gradient(${color} ${analysis.score}%, #edf0f5 0)">
                <span>${analysis.score}٪</span>
            </div>

            <div class="score-info">
                <strong>${label}</strong>
                <p>
                    تم اجتياز ${formatNumber(analysis.checks.filter(check => check.state === "ok").length)}
                    من ${formatNumber(analysis.checks.length)} فحوصات.
                </p>
                <div class="score-meta">
                    <span>${formatNumber(analysis.total)} جهاز</span>
                    <span>${formatNumber(analysis.cities)} مدينة</span>
                </div>
            </div>
        </div>
    `;
}

function renderHealthChecks(checks) {

    const host = document.getElementById("healthChecks");

    if (!host) return;

    const stateLabel = {
        ok: "سليم",
        warn: "تحذير",
        error: "خطأ"
    };

    const badgeClass = {
        ok: "badge-green",
        warn: "badge-orange",
        error: "badge-red"
    };

    host.innerHTML = checks.map(check => `
        <div class="health-card">
            <div class="health-head">
                <strong>${escapeHtml(check.label)}</strong>
                <span class="badge ${badgeClass[check.state] || "badge-muted"}">
                    ${stateLabel[check.state] || "—"}
                </span>
            </div>

            <div class="health-value">${escapeHtml(check.value)}</div>
            <div class="health-hint">${escapeHtml(check.hint)}</div>
        </div>
    `).join("");
}

function renderHealthCities() {

    const host = document.getElementById("healthCities");

    if (!host) return;

    const cities = dataState.cities.slice(0, 12);
    const total = dataState.total;

    if (!cities.length) {

        host.innerHTML = emptyInline(
            "⌖",
            "لا توجد مدن",
            "لم يتم العثور على مدن مسجلة."
        );

        return;
    }

    host.innerHTML = `
        <div class="table-wrap">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>المدينة</th>
                        <th>الأجهزة</th>
                        <th>الحصة</th>
                        <th>الحالة</th>
                    </tr>
                </thead>
                <tbody>
                    ${cities.map(city => {

                        const share = total ? city.count / total : 0;

                        let badge = '<span class="badge badge-green">جيدة</span>';

                        if (!city.count) {
                            badge = '<span class="badge badge-red">بدون أجهزة</span>';
                        } else if (share < 0.02) {
                            badge = '<span class="badge badge-orange">تغطية ضعيفة</span>';
                        }

                        return `
                            <tr>
                                <td>
                                    <div class="cell-title">${escapeHtml(city.city)}</div>
                                </td>
                                <td class="num">${formatNumber(city.count)}</td>
                                <td class="num">${formatPercent(share)}</td>
                                <td>${badge}</td>
                            </tr>
                        `;

                    }).join("")}
                </tbody>
            </table>
        </div>
    `;
}

// ========================================
// صفحة سجل العمليات
// ========================================

function renderAuditPage(container) {

    const filters = [
        { key: "all", label: "الكل" },
        { key: "send", label: "عمليات الإرسال" },
        { key: "refresh", label: "التحديثات" },
        { key: "login", label: "تسجيل الدخول" },
        { key: "settings", label: "الإعدادات" },
        { key: "export", label: "التصدير" }
    ];

    container.innerHTML = `
        <div class="page-toolbar">
            <div>
                <h2>سجل العمليات</h2>
                <p>جميع العمليات المنفذة من هذا المتصفح داخل مركز التحكم.</p>
            </div>

            <div class="toolbar-actions">
                <button class="btn btn-ghost" id="auditExport">تصدير CSV</button>
                <button class="btn btn-danger" id="auditClear">مسح السجل</button>
            </div>
        </div>

        <div class="panel">
            <div class="filter-row">
                ${filters.map(filter => `
                    <button
                        class="filter-chip ${auditFilter === filter.key ? "active" : ""}"
                        data-audit-filter="${filter.key}"
                    >
                        ${escapeHtml(filter.label)}
                    </button>
                `).join("")}
            </div>

            <div id="auditTable"></div>
        </div>
    `;

    const exportButton = document.getElementById("auditExport");
    const clearButton = document.getElementById("auditClear");

    if (exportButton) exportButton.addEventListener("click", exportAuditCsv);
    if (clearButton) clearButton.addEventListener("click", clearAuditLog);

    container.querySelectorAll("[data-audit-filter]").forEach(button => {

        button.addEventListener("click", () => {

            auditFilter = button.getAttribute("data-audit-filter") || "all";

            container.querySelectorAll("[data-audit-filter]").forEach(item => {
                item.classList.toggle(
                    "active",
                    item.getAttribute("data-audit-filter") === auditFilter
                );
            });

            renderAuditTable();
        });
    });

    renderAuditTable();
}

function renderAuditTable() {

    const host = document.getElementById("auditTable");

    if (!host) return;

    const entries = readActivity().filter(entry => {
        if (auditFilter === "all") return true;
        return entry.type === auditFilter;
    });

    if (!entries.length) {

        host.innerHTML = emptyInline(
            "≡",
            "لا توجد عمليات",
            auditFilter === "all"
                ? "ستظهر العمليات هنا بعد استخدام مركز التحكم."
                : "لا توجد عمليات ضمن هذا التصنيف."
        );

        return;
    }

    host.innerHTML = `
        <div class="table-wrap">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>الوقت</th>
                        <th>النوع</th>
                        <th>العملية</th>
                        <th>التفاصيل</th>
                        <th>المنفّذ</th>
                    </tr>
                </thead>
                <tbody>
                    ${entries.map(entry => {

                        const meta = ACTIVITY_TYPES[entry.type] ||
                            ACTIVITY_TYPES.system;

                        return `
                            <tr>
                                <td class="num">${escapeHtml(formatDateTime(entry.at))}</td>
                                <td>
                                    <span class="badge badge-${meta.tone}">
                                        ${escapeHtml(meta.label)}
                                    </span>
                                </td>
                                <td>
                                    <div class="cell-title">${escapeHtml(entry.title)}</div>
                                </td>
                                <td>
                                    <div class="cell-sub">${escapeHtml(entry.details || "—")}</div>
                                </td>
                                <td>
                                    <div class="cell-sub">${escapeHtml(entry.actor || "—")}</div>
                                </td>
                            </tr>
                        `;

                    }).join("")}
                </tbody>
            </table>
        </div>
    `;
}

function exportAuditCsv() {

    const entries = readActivity().filter(entry => {
        if (auditFilter === "all") return true;
        return entry.type === auditFilter;
    });

    if (!entries.length) {

        showToast("لا توجد عمليات لتصديرها.", "warning");
        return;
    }

    const rows = [
        ["الوقت", "النوع", "العملية", "التفاصيل", "المنفّذ"]
    ];

    entries.forEach(entry => {

        const meta = ACTIVITY_TYPES[entry.type] || ACTIVITY_TYPES.system;

        rows.push([
            formatDateTime(entry.at),
            meta.label,
            entry.title,
            entry.details,
            entry.actor
        ]);
    });

    downloadCsv("wafra-audit-" + fileDate() + ".csv", rows);

    logActivity({
        type: "export",
        title: "تصدير سجل العمليات",
        details: formatNumber(entries.length) + " عملية"
    });

    renderAuditTable();
    showToast("تم تصدير سجل العمليات.", "success");
}

function clearAuditLog() {

    const confirmed = confirm(
        "هل تريد مسح سجل العمليات بالكامل؟\n\n" +
        "لا يمكن استرجاع السجل بعد المسح."
    );

    if (!confirmed) return;

    try {
        localStorage.removeItem(STORAGE_KEYS.ACTIVITY);
    } catch (error) {
        // تجاهل
    }

    renderAuditTable();
    showToast("تم مسح سجل العمليات.", "success");
}

// ========================================
// صفحة الإعدادات
// ========================================

function renderSettingsPage(container) {

    const settings = getSettings();

    container.innerHTML = `
        <div class="settings-grid">

            <div class="panel">
                <div class="panel-header">
                    <div>
                        <h3>الحساب</h3>
                        <p>بيانات الجلسة الحالية.</p>
                    </div>
                </div>

                <div class="settings-list" id="accountInfo">
                    <div class="loading-inline">جارٍ تحميل بيانات الحساب...</div>
                </div>

                <button class="btn btn-danger settings-action" id="settingsLogout">
                    تسجيل الخروج
                </button>
            </div>

            <div class="panel">
                <div class="panel-header">
                    <div>
                        <h3>التفضيلات</h3>
                        <p>إعدادات تُحفظ في هذا المتصفح.</p>
                    </div>
                </div>

                <label class="switch-row">
                    <div>
                        <strong>تأكيد قبل الإرسال</strong>
                        <small>إظهار نافذة تأكيد قبل إرسال أي إشعار.</small>
                    </div>
                    <span class="switch">
                        <input type="checkbox" id="settingConfirmSend" ${settings.confirmSend ? "checked" : ""}>
                        <span class="switch-slider"></span>
                    </span>
                </label>

                <label class="switch-row">
                    <div>
                        <strong>تحديث تلقائي عند فتح اللوحة</strong>
                        <small>تحديث البيانات تلقائيًا عند فتح الصفحة الرئيسية.</small>
                    </div>
                    <span class="switch">
                        <input type="checkbox" id="settingAutoRefresh" ${settings.autoRefresh ? "checked" : ""}>
                        <span class="switch-slider"></span>
                    </span>
                </label>

                <div class="form-group settings-field">
                    <label for="settingsDefaultCity">المدينة الافتراضية</label>
                    <select id="settingsDefaultCity">
                        <option value="all">جميع المدن</option>
                    </select>
                    <div class="field-hint">
                        تُحدد تلقائيًا عند فتح صفحة إرسال الإشعارات.
                    </div>
                </div>

                <button class="btn btn-primary settings-action" id="saveSettingsBtn">
                    حفظ التفضيلات
                </button>
            </div>

            <div class="panel">
                <div class="panel-header">
                    <div>
                        <h3>الاتصال</h3>
                        <p>إعدادات الاتصال بالخادم (للقراءة فقط).</p>
                    </div>
                </div>

                <div class="settings-list">
                    <div class="info-row">
                        <span>Supabase</span>
                        <code>${escapeHtml(SUPABASE_CONFIG.URL)}</code>
                    </div>
                    <div class="info-row">
                        <span>دالة العامل</span>
                        <code>${escapeHtml(SUPABASE_CONFIG.WORKER_FUNCTION)}</code>
                    </div>
                    <div class="info-row">
                        <span>دالة التحقق</span>
                        <code>${escapeHtml(SUPABASE_CONFIG.ADMIN_CHECK_FUNCTION)}</code>
                    </div>
                    <div class="info-row">
                        <span>مهلة الإرسال</span>
                        <strong>${formatNumber(SUPABASE_CONFIG.SEND_TIMEOUT_MS)} مللي</strong>
                    </div>
                </div>

                <button class="btn btn-ghost settings-action" id="testConnectionBtn">
                    اختبار الاتصال
                </button>

                <div id="connectionResult"></div>
            </div>

            <div class="panel">
                <div class="panel-header">
                    <div>
                        <h3>البيانات المحلية</h3>
                        <p>إدارة السجل والتفضيلات المحفوظة في المتصفح.</p>
                    </div>
                </div>

                <div class="health-hint" style="margin-bottom:16px">
                    سجل العمليات والتفضيلات محفوظة محليًا في هذا المتصفح فقط،
                    ولا يتم إرسالها إلى الخادم.
                </div>

                <div class="toolbar-actions">
                    <button class="btn btn-ghost" id="clearActivityBtn">
                        مسح سجل العمليات
                    </button>
                    <button class="btn btn-danger" id="resetSettingsBtn">
                        استعادة التفضيلات
                    </button>
                </div>
            </div>

        </div>
    `;

    const logoutButton = document.getElementById("settingsLogout");
    const saveButton = document.getElementById("saveSettingsBtn");
    const testButton = document.getElementById("testConnectionBtn");
    const clearButton = document.getElementById("clearActivityBtn");
    const resetButton = document.getElementById("resetSettingsBtn");

    if (logoutButton) {

        logoutButton.addEventListener("click", () => {

            if (typeof logoutAdmin === "function") {
                logoutAdmin();
            }
        });
    }

    if (saveButton) saveButton.addEventListener("click", persistSettings);
    if (testButton) testButton.addEventListener("click", testConnection);

    if (clearButton) {

        clearButton.addEventListener("click", () => {

            const confirmed = confirm(
                "هل تريد مسح سجل العمليات؟\n\n" +
                "لا يمكن استرجاع السجل بعد المسح."
            );

            if (!confirmed) return;

            try {
                localStorage.removeItem(STORAGE_KEYS.ACTIVITY);
            } catch (error) {
                // تجاهل
            }

            showToast("تم مسح سجل العمليات.", "success");
        });
    }

    if (resetButton) {

        resetButton.addEventListener("click", () => {

            const confirmed = confirm(
                "هل تريد استعادة التفضيلات الافتراضية؟"
            );

            if (!confirmed) return;

            try {
                localStorage.removeItem(STORAGE_KEYS.SETTINGS);
            } catch (error) {
                // تجاهل
            }

            showToast("تمت استعادة التفضيلات الافتراضية.", "success");
            openPage("settings");
        });
    }

    hydrateSettingsPage();
}

async function hydrateSettingsPage() {

    const session = await WafraApi.getSession(false);
    const host = document.getElementById("accountInfo");

    if (host) {

        if (session) {

            const user = session.user || {};
            const expiresAt = session.expires_at
                ? new Date(session.expires_at * 1000)
                : null;

            host.innerHTML = `
                <div class="info-row">
                    <span>البريد الإلكتروني</span>
                    <strong>${escapeHtml(user.email || "—")}</strong>
                </div>
                <div class="info-row">
                    <span>معرّف المستخدم</span>
                    <code>${escapeHtml(user.id || "—")}</code>
                </div>
                <div class="info-row">
                    <span>انتهاء الجلسة</span>
                    <strong>${escapeHtml(expiresAt ? formatDateTime(expiresAt) : "—")}</strong>
                </div>
            `;

        } else {

            host.innerHTML = emptyInline(
                "⚠",
                "لا توجد جلسة",
                "سجّل الدخول من جديد لعرض بيانات الحساب."
            );
        }
    }

    const citySelect = document.getElementById("settingsDefaultCity");

    if (!citySelect) return;

    const result = await fetchCities(false);
    const settings = getSettings();

    if (result.ok && dataState.cities.length) {

        citySelect.innerHTML = '<option value="all">جميع المدن</option>' +
            dataState.cities.map(city => `
                <option value="${escapeHtml(city.city_id)}">
                    ${escapeHtml(city.city)} (${formatNumber(city.count)} جهاز)
                </option>
            `).join("");
    }

    const hasValue = Array.from(citySelect.options).some(
        option => option.value === String(settings.defaultCity)
    );

    citySelect.value = hasValue ? String(settings.defaultCity) : "all";
}

function persistSettings() {

    const confirmInput = document.getElementById("settingConfirmSend");
    const autoInput = document.getElementById("settingAutoRefresh");
    const citySelect = document.getElementById("settingsDefaultCity");

    const settings = {
        confirmSend: confirmInput ? confirmInput.checked : true,
        autoRefresh: autoInput ? autoInput.checked : true,
        defaultCity: citySelect ? citySelect.value : "all"
    };

    if (!saveSettings(settings)) {

        showToast("تعذر حفظ التفضيلات في هذا المتصفح.", "error");
        return;
    }

    let defaultCityName = "جميع المدن";

    if (settings.defaultCity !== "all") {

        const city = (dataState.cities || []).find(
            item => String(item.city_id) === String(settings.defaultCity)
        );

        defaultCityName = city
            ? city.city + " (" + settings.defaultCity + ")"
            : settings.defaultCity;
    }

    logActivity({
        type: "settings",
        title: "تحديث التفضيلات",
        details:
            "تأكيد الإرسال: " + (settings.confirmSend ? "مفعّل" : "معطّل") +
            " • التحديث التلقائي: " + (settings.autoRefresh ? "مفعّل" : "معطّل") +
            " • المدينة الافتراضية: " + defaultCityName
    });

    showToast("تم حفظ التفضيلات.", "success");
}

async function testConnection() {

    const button = document.getElementById("testConnectionBtn");
    const host = document.getElementById("connectionResult");

    if (button) {
        button.disabled = true;
        button.textContent = "جارٍ الاختبار...";
    }

    if (host) {
        host.innerHTML = '<div class="loading-inline">جارٍ اختبار الاتصال...</div>';
    }

    try {

        const adminResult = await WafraApi.adminCheck();
        const citiesResult = await fetchCities(true);

        if (host) {

            host.innerHTML = `
                <div class="info-row">
                    <span>admin-session-check</span>
                    <span class="badge ${adminResult.ok ? "badge-green" : "badge-red"}">
                        ${adminResult.ok ? "يعمل" : "فشل"}
                    </span>
                </div>
                <div class="info-row">
                    <span>bright-worker / get_cities</span>
                    <span class="badge ${citiesResult.ok ? "badge-green" : "badge-red"}">
                        ${citiesResult.ok ? "يعمل" : "فشل"}
                    </span>
                </div>
                <div class="info-row">
                    <span>آخر فحص</span>
                    <strong>${escapeHtml(formatDateTime(new Date()))}</strong>
                </div>
            `;
        }

        if (citiesResult.ok) {
            showToast("الاتصال بالخدمات يعمل بشكل سليم.", "success");
        } else {
            showToast(
                "فشل اختبار الاتصال: " + (citiesResult.message || ""),
                "error"
            );
        }

    } catch (error) {

        if (host) {
            host.innerHTML = errorBanner(
                error.message || "تعذر اختبار الاتصال."
            );
        }

        showToast("تعذر اختبار الاتصال.", "error");

    } finally {

        if (button) {
            button.disabled = false;
            button.textContent = "اختبار الاتصال";
        }
    }
}

// ========================================
// التشخيص
// ========================================

function openDiagnostics() {

    const details = document.getElementById("diagnostics");

    if (details) details.open = true;
}

function getDiagnosticsOutput() {

    const output = document.getElementById("diagnosticsOutput");

    return output ? output.textContent : "";
}

function writeDiagnostics(label, result, requestDescription) {

    notifyState.lastResult = { label, result };

    const lines = [];

    lines.push("آخر طلب: " + label);
    lines.push("الوقت: " + new Date().toISOString());
    lines.push("المشروع: " + SUPABASE_CONFIG.URL);
    lines.push("الدالة: " + SUPABASE_CONFIG.WORKER_FUNCTION);
    lines.push("");

    if (requestDescription) {
        lines.push("— الطلب —");
        lines.push(truncate(requestDescription, 1500));
        lines.push("");
    }

    lines.push("— الاستجابة —");
    lines.push("HTTP: " + result.status);
    lines.push("ok: " + result.ok);

    if (result.code) lines.push("code: " + result.code);
    if (result.message) lines.push("message: " + result.message);

    lines.push("");
    lines.push("body:");
    lines.push(truncate(result.raw || "(فارغ)", 4000));

    const output = document.getElementById("diagnosticsOutput");

    if (output) output.textContent = lines.join("\n");
}

async function runDiagnostics() {

    const output = document.getElementById("diagnosticsOutput");
    const button = document.getElementById("runDiagnostics");

    if (!output) return;

    if (button) button.disabled = true;

    output.textContent = "جارٍ التشخيص...";

    const lines = [];

    try {

        lines.push("=== تشخيص WAFRA CONTROL CENTER ===");
        lines.push("الوقت: " + new Date().toISOString());
        lines.push("رابط المشروع: " + SUPABASE_CONFIG.URL);
        lines.push("دالة العامل: " + SUPABASE_CONFIG.WORKER_FUNCTION);
        lines.push("دالة التحقق: " + SUPABASE_CONFIG.ADMIN_CHECK_FUNCTION);
        lines.push("");

        const session = await WafraApi.getSession(false);

        lines.push("— جلسة الدخول —");

        if (!session) {

            lines.push("لا توجد جلسة صالحة.");
            lines.push("الحل: سجّل الخروج ثم الدخول من جديد.");

        } else {

            lines.push("موجودة ✓");
            lines.push("email: " + ((session.user && session.user.email) || "-"));
            lines.push("expires_at: " + (
                session.expires_at
                    ? new Date(session.expires_at * 1000).toISOString()
                    : "-"
            ));
        }

        lines.push("");
        lines.push("— admin-session-check —");

        const adminResult = await WafraApi.adminCheck();

        lines.push("HTTP: " + adminResult.status + " | ok: " + adminResult.ok);

        if (adminResult.message) {
            lines.push("message: " + adminResult.message);
        }

        lines.push("body: " + truncate(adminResult.raw || "(فارغ)", 1500));

        lines.push("");
        lines.push("— get_cities —");

        const citiesResult = await WafraApi.worker(
            { action: "get_cities" },
            { timeout: 30000 }
        );

        lines.push("HTTP: " + citiesResult.status + " | ok: " + citiesResult.ok);

        if (citiesResult.message) {
            lines.push("message: " + citiesResult.message);
        }

        lines.push("body: " + truncate(citiesResult.raw || "(فارغ)", 4000));

        lines.push("");

        if (citiesResult.ok) {

            const normalized = WafraApi.normalizeCities(citiesResult.data);

            lines.push("— تحليل الرد —");
            lines.push("عدد المدن: " + normalized.cities.length);
            lines.push("إجمالي الأجهزة: " + normalized.total);

            normalized.cities.slice(0, 10).forEach(city => {
                lines.push(
                    "  • " + city.city +
                    " [" + city.city_id + "] = " + city.count
                );
            });
        }

    } catch (error) {

        lines.push("");
        lines.push("خطأ أثناء التشخيص: " +
            ((error && error.message) || error));
    }

    output.textContent = lines.join("\n");

    if (button) button.disabled = false;
}

async function copyDiagnostics() {

    const text = getDiagnosticsOutput();

    if (!text) return;

    try {

        await navigator.clipboard.writeText(text);
        showNotificationMessage("تم نسخ نتيجة التشخيص.", "success");

    } catch (error) {

        // بديل عند عدم توفر الحافظة
        const output = document.getElementById("diagnosticsOutput");

        if (output) {

            const range = document.createRange();
            range.selectNodeContents(output);

            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
        }

        showNotificationMessage(
            "تم تحديد النص. اضغط Ctrl+C لنسخه.",
            "warning"
        );
    }
}
