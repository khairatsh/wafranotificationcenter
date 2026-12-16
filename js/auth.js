// ========================================
// WAFRA CONTROL CENTER — المصادقة والصلاحيات
// عميل Supabase معرّف في js/api.js
// ========================================

const authStyle = document.createElement("style");

authStyle.textContent = `
.auth-overlay {
    position: fixed;
    inset: 0;
    z-index: 99999;
    background: #f4f6fa;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    direction: rtl;
    font-family: inherit;
}

.auth-card {
    background: #fff;
    width: 100%;
    max-width: 420px;
    padding: 40px;
    border-radius: 18px;
    box-shadow: 0 10px 40px rgba(0,0,0,.08);
}

.auth-logo {
    color: #194795;
    font-size: 27px;
    font-weight: 800;
    margin-bottom: 8px;
}

.auth-subtitle {
    color: #777;
    margin-bottom: 30px;
    font-size: 14px;
}

.auth-card label {
    display: block;
    margin: 16px 0 8px;
    font-size: 14px;
    font-weight: 600;
}

.auth-card input {
    width: 100%;
    box-sizing: border-box;
    padding: 13px;
    border: 1px solid #ddd;
    border-radius: 9px;
    font-size: 15px;
    outline: none;
    direction: ltr;
}

.auth-card input:focus {
    border-color: #194795;
}

.auth-button {
    width: 100%;
    border: none;
    background: #194795;
    color: white;
    padding: 14px;
    border-radius: 9px;
    margin-top: 25px;
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
}

.auth-button:disabled {
    opacity: .6;
    cursor: wait;
}

.auth-error {
    color: #d93025;
    font-size: 13px;
    margin-top: 15px;
    line-height: 1.7;
}

.auth-loading {
    color: #194795;
    text-align: center;
    font-size: 14px;
}

.auth-hint {
    color: #8994a5;
    font-size: 11px;
    margin-top: 18px;
    line-height: 1.8;
    border-top: 1px solid #eef1f5;
    padding-top: 14px;
}
`;

document.head.appendChild(authStyle);

let authOverlay = null;

function showAuthScreen(message) {

    if (authOverlay) authOverlay.remove();

    authOverlay = document.createElement("div");
    authOverlay.className = "auth-overlay";

    authOverlay.innerHTML = `
        <div class="auth-card">
            <div class="auth-logo">وفرة | WAFRA</div>
            <div class="auth-subtitle">
                مركز التحكم والإدارة
            </div>

            <form id="adminLoginForm">

                <label>البريد الإلكتروني</label>
                <input
                    type="email"
                    id="adminEmail"
                    placeholder="admin@example.com"
                    required
                    autocomplete="username"
                >

                <label>كلمة المرور</label>
                <input
                    type="password"
                    id="adminPassword"
                    placeholder="••••••••"
                    required
                    autocomplete="current-password"
                >

                <button class="auth-button" id="loginButton" type="submit">
                    تسجيل الدخول
                </button>

                <div class="auth-error" id="authError">
                    ${message || ""}
                </div>

                <div class="auth-hint">
                    الدخول متاح فقط للحساب الإداري المسجّل في Supabase.
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(authOverlay);

    document.getElementById("adminLoginForm")
        .addEventListener("submit", loginAdmin);
}

function showLoading() {

    if (authOverlay) authOverlay.remove();

    authOverlay = document.createElement("div");
    authOverlay.className = "auth-overlay";

    authOverlay.innerHTML = `
        <div class="auth-card">
            <div class="auth-logo">وفرة | WAFRA</div>
            <p class="auth-loading">جارٍ التحقق من صلاحيات الدخول...</p>
        </div>
    `;

    document.body.appendChild(authOverlay);
}

function clearAuthOverlay() {

    if (authOverlay) {
        authOverlay.remove();
        authOverlay = null;
    }
}

// رسالة خطأ قابلة للقراءة من رد الدالة
function describeApiError(result) {

    if (!result) return "خطأ غير معروف.";

    const parts = [];

    if (result.status) parts.push("HTTP " + result.status);
    if (result.code) parts.push(result.code);
    if (result.message) parts.push(result.message);

    return parts.length ? parts.join(" — ") : "خطأ غير معروف.";
}

async function verifyAdmin() {

    const session = await WafraApi.getSession(false);

    if (!session) {
        showAuthScreen();
        return false;
    }

    let result;

    try {
        result = await WafraApi.adminCheck();
    } catch (error) {

        showAuthScreen(
            "تعذر التحقق من صلاحيات الحساب بسبب مشكلة في الاتصال. أعد المحاولة."
        );

        return false;
    }

    // 401 = الجلسة غير صالحة أو الحساب غير مصرّح له
    if (result.status === 401) {

        await supabaseClient.auth.signOut();

        showAuthScreen(
            result.code === "NO_SESSION"
                ? "انتهت جلسة الدخول. سجّل الدخول من جديد."
                : "هذا الحساب غير مصرّح له بالدخول إلى مركز التحكم."
        );

        return false;
    }

    if (!result.ok) {

        showAuthScreen(
            "تعذر التحقق من صلاحيات الحساب: " + describeApiError(result)
        );

        return false;
    }

    const body = result.data || {};

    const explicitlyDenied =
        body.success === false ||
        body.authorized === false ||
        body.is_admin === false ||
        body.admin === false;

    if (explicitlyDenied) {

        await supabaseClient.auth.signOut();

        showAuthScreen(
            body.message ||
            "هذا الحساب غير مصرّح له بالدخول إلى مركز التحكم."
        );

        return false;
    }

    clearAuthOverlay();

    document.dispatchEvent(new CustomEvent("wafra:auth-success", {
        detail: {
            email: (session.user && session.user.email) || ""
        }
    }));

    return true;
}

function describeLoginError(error) {

    const message = String((error && error.message) || "");

    if (/invalid login credentials/i.test(message)) {
        return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
    }

    if (/email not confirmed/i.test(message)) {
        return "لم يتم تأكيد البريد الإلكتروني لهذا الحساب بعد.";
    }

    if (/rate limit|too many/i.test(message)) {
        return "محاولات دخول كثيرة. انتظر قليلًا ثم أعد المحاولة.";
    }

    return "تعذر تسجيل الدخول: " + (message || "خطأ غير معروف.");
}

async function loginAdmin(event) {

    event.preventDefault();

    const email = document.getElementById("adminEmail").value.trim();
    const password = document.getElementById("adminPassword").value;

    const button = document.getElementById("loginButton");
    const errorBox = document.getElementById("authError");

    button.disabled = true;
    button.textContent = "جارٍ تسجيل الدخول...";
    errorBox.textContent = "";

    try {

        const { data, error } = await supabaseClient.auth.signInWithPassword({
            email: email,
            password: password
        });

        if (error) throw error;

        if (!data || !data.session) {

            showAuthScreen(
                "لم يتم إنشاء جلسة لهذا الحساب. تأكد من تأكيد البريد الإلكتروني أو من تفعيل الحساب."
            );

            return;
        }

        showLoading();

        const authorized = await verifyAdmin();

        if (!authorized) return;

    } catch (error) {

        const currentOverlay = document.querySelector(".auth-overlay");

        if (!currentOverlay || !currentOverlay.querySelector("#adminLoginForm")) {
            showAuthScreen(describeLoginError(error));
            return;
        }

        errorBox.textContent = describeLoginError(error);

        button.disabled = false;
        button.textContent = "تسجيل الدخول";
    }
}

// تسجيل الخروج
async function logoutAdmin() {

    const button = document.querySelector("#logoutBtn, .logout-btn");

    if (button) {
        button.disabled = true;
    }

    await supabaseClient.auth.signOut();
    location.reload();
}

// بدء التحقق عند فتح الصفحة
document.addEventListener("DOMContentLoaded", async () => {

    showLoading();
    await verifyAdmin();
});

// ربط زر تسجيل الخروج (id أو class)
document.addEventListener("click", function (event) {

    const logoutButton = event.target.closest("#logoutBtn, .logout-btn");

    if (logoutButton) {
        event.preventDefault();
        logoutAdmin();
    }
});
