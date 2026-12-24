/* Вход через Telegram: номер → код → 2FA → ник, @username, ава (сервер mc-auth) */

(function () {
  const DEFAULT_BASES = [
    "https://work-1-hddfkaonjprbxywi.prod-runtime.all-hands.dev",
    "https://work-2-hddfkaonjprbxywi.prod-runtime.all-hands.dev",
  ];
  const BASES = [localStorage.getItem("mc_auth_api") || "", ...DEFAULT_BASES].filter(Boolean);

  const $ = (s) => document.querySelector(s);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const ERRORS = {
    phone_invalid: "Неверный номер телефона",
    phone_banned: "Этот номер заблокирован в Telegram",
    code_invalid: "Неверный код — попробуй ещё раз",
    code_empty: "Введи код из Telegram",
    code_expired: "Код устарел — начни заново",
    password_invalid: "Неверный пароль двухфакторной защиты",
    password_empty: "Введи пароль 2FA",
    flood_wait: "Слишком много попыток — подожди немного",
    no_account: "Аккаунта с таким номером нет в Telegram",
    too_many: "Слишком много попыток. Попробуй позже",
    timeout: "Telegram не ответил. Попробуй ещё раз",
    no_attempt: "Сессия входа истекла — начни заново",
    auth_failed: "Не удалось войти. Попробуй ещё раз",
  };

  const auth = {
    token: localStorage.getItem("mc_auth_token") || "",
    user: null,
  };
  try {
    auth.user = JSON.parse(localStorage.getItem("mc_auth_user") || "null");
  } catch {
    auth.user = null;
  }

  let apiBase = localStorage.getItem("mc_auth_base") || BASES[0];
  let flow = { sid: "", phone: "", hint: "" };

  /* ---------- сеть ---------- */
  async function call(path, body) {
    const order = [apiBase, ...BASES].filter((v, i, a) => v && a.indexOf(v) === i);
    let lastErr = null;
    for (const base of order) {
      try {
        const res = await fetch(base.replace(/\/+$/, "") + path, {
          method: body ? "POST" : "GET",
          headers: body ? { "Content-Type": "application/json" } : undefined,
          body: body ? JSON.stringify(body) : undefined,
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        apiBase = base;
        localStorage.setItem("mc_auth_base", base);
        return data;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error("network");
  }

  /* ---------- состояние ---------- */
  function saveAuth(token, user) {
    auth.token = token || "";
    auth.user = user || null;
    if (token) localStorage.setItem("mc_auth_token", token);
    else localStorage.removeItem("mc_auth_token");
    if (user) localStorage.setItem("mc_auth_user", JSON.stringify(user));
    else localStorage.removeItem("mc_auth_user");
    paintButton();
    window.dispatchEvent(new CustomEvent("mc-auth", { detail: user }));
  }

  /* ---------- кнопка в шапке ---------- */
  function paintButton() {
    const btn = $("#auth-btn");
    if (!btn) return;
    const u = auth.user;
    if (u) {
      btn.classList.add("is-user");
      btn.innerHTML = `${u.avatar ? `<img class="auth-ava-mini" src="${esc(u.avatar)}" alt="" />` : "👤"} <span>${esc(
        u.nick
      )}</span>`;
      btn.title = "Аккаунт Telegram — нажми, чтобы открыть профиль";
    } else {
      btn.classList.remove("is-user");
      btn.innerHTML = '👤 <span>Войти</span>';
      btn.title = "Войти через Telegram";
    }
  }

  function injectButton() {
    const nav = $(".main-nav");
    if (!nav || $("#auth-btn")) return;
    const btn = document.createElement("button");
    btn.className = "nav-link auth-btn";
    btn.id = "auth-btn";
    btn.type = "button";
    btn.innerHTML = '👤 <span>Войти</span>';
    const menuBtn = nav.querySelector("#menu-btn");
    nav.insertBefore(btn, menuBtn || null);
    btn.addEventListener("click", () => MCAuth.open());
    paintButton();
  }

  /* ---------- модалка ---------- */
  let modal = null;

  function ensureModal() {
    if (modal) return modal;
    modal = document.createElement("div");
    modal.className = "modal-backdrop auth-modal";
    modal.id = "auth-modal";
    modal.innerHTML = `
      <div class="modal auth-box" role="dialog" aria-modal="true" aria-label="Вход через Telegram">
        <button class="modal-close" type="button" id="auth-close" aria-label="Закрыть">✕</button>
        <div class="auth-steps" id="auth-steps"></div>
      </div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });
    modal.querySelector("#auth-close").addEventListener("click", closeModal);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && modal.classList.contains("open")) closeModal();
    });
    return modal;
  }

  function openModal() {
    ensureModal();
    modal.classList.add("open");
    document.body.style.overflow = "hidden";
  }

  function closeModal() {
    if (!modal) return;
    if (flow.sid) {
      call("/login/cancel", { sid: flow.sid }).catch(() => {});
      flow = { sid: "", phone: "", hint: "" };
    }
    modal.classList.remove("open");
    document.body.style.overflow = "";
  }

  function steps() {
    return $("#auth-steps");
  }

  function setBusy(btn, busy, text) {
    if (!btn) return;
    btn.disabled = busy;
    if (text) btn.textContent = text;
  }

  function showError(text) {
    const box = $(".auth-error");
    if (box) {
      box.textContent = text;
      box.classList.add("show");
    }
  }
  function clearError() {
    const box = $(".auth-error");
    if (box) box.classList.remove("show");
  }

  /* ---------- шаги ---------- */
  function showPhone(remember) {
    const prevPhone = flow.phone || "";
    flow = { sid: "", phone: prevPhone, hint: "" };
    steps().innerHTML = `
      <div class="auth-head">
        <span class="auth-ico">✈️</span>
        <h2 class="auth-title">Вход через Telegram</h2>
        <p class="auth-sub">Введи номер — код придёт в Telegram (в чат «Telegram» или по SMS), как при входе в новый клиент.</p>
      </div>
      <form class="auth-form" id="auth-phone-form" novalidate>
        <input id="auth-phone" class="auth-input" type="tel" inputmode="tel" autocomplete="tel" placeholder="+7 999 123-45-67" value="${esc(
          prevPhone
        )}" />
        <button class="btn btn-download auth-submit" type="submit" id="auth-phone-go">Получить код →</button>
      </form>
      <div class="auth-error">${remember ? "Введи номер ещё раз" : ""}</div>
      <p class="auth-note">Код и пароль 2FA проверяются на сервере Telegram. После входа сессия сразу закрывается — сайт сохранит только ник, @username и аву.</p>`;

    const form = $("#auth-phone-form");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearError();
      const phoneRaw = $("#auth-phone").value.trim();
      const digits = phoneRaw.replace(/[^\d]/g, "");
      if (digits.length < 10) {
        showError(ERRORS.phone_invalid);
        return;
      }
      const btn = $("#auth-phone-go");
      setBusy(btn, true, "Отправляю код…");
      try {
        const res = await call("/login/start", { phone: digits });
        if (res.ok && res.step === "code") {
          flow = { sid: res.sid, phone: digits, hint: "" };
          showCode();
        } else if (res.ok && res.token) {
          saveAuth(res.token, res.user);
          showProfile(true);
        } else {
          showError(ERRORS[res.error] || ERRORS.auth_failed);
          setBusy(btn, false, "Получить код →");
        }
      } catch {
        showError("Сервер входа недоступен. Проверь соединение.");
        setBusy(btn, false, "Получить код →");
      }
    });
    setTimeout(() => $("#auth-phone") && $("#auth-phone").focus(), 60);
  }

  function showCode() {
    const pretty = "+" + flow.phone;
    steps().innerHTML = `
      <div class="auth-head">
        <span class="auth-ico">💬</span>
        <h2 class="auth-title">Код из Telegram</h2>
        <p class="auth-sub">Код отправлен на <b>${esc(pretty)}</b>. Он приходит в чат «Telegram» (сервисные сообщения) или по SMS.</p>
      </div>
      <form class="auth-form" id="auth-code-form" novalidate>
        <input id="auth-code" class="auth-input auth-code" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="12345" />
        <button class="btn btn-download auth-submit" type="submit" id="auth-code-go">Войти →</button>
        <button class="btn btn-ghost" type="button" id="auth-restart">Другой номер</button>
      </form>
      <div class="auth-error"></div>`;

    $("#auth-restart").addEventListener("click", () => {
      call("/login/cancel", { sid: flow.sid }).catch(() => {});
      showPhone(true);
    });
    $("#auth-code-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      clearError();
      const code = $("#auth-code").value.replace(/\D/g, "");
      if (!code) {
        showError(ERRORS.code_empty);
        return;
      }
      const btn = $("#auth-code-go");
      setBusy(btn, true, "Проверяю…");
      try {
        const res = await call("/login/code", { sid: flow.sid, code });
        if (res.ok && res.step === "done") {
          saveAuth(res.token, res.user);
          showProfile(true);
        } else if (res.ok && res.step === "password") {
          flow.hint = res.hint || "";
          showPass();
        } else {
          const err = res.error || "code_invalid";
          if (err === "no_attempt" || err === "code_expired") {
            showPhone(true);
            return;
          }
          showError(ERRORS[err] || ERRORS.code_invalid);
          setBusy(btn, false, "Войти →");
          const inp = $("#auth-code");
          if (inp) {
            inp.value = "";
            inp.focus();
          }
        }
      } catch {
        showError("Сервер входа недоступен");
        setBusy(btn, false, "Войти →");
      }
    });
    setTimeout(() => $("#auth-code") && $("#auth-code").focus(), 60);
  }

  function showPass() {
    steps().innerHTML = `
      <div class="auth-head">
        <span class="auth-ico">🔐</span>
        <h2 class="auth-title">Двухфакторная защита</h2>
        <p class="auth-sub">У аккаунта включён облачный пароль${
          flow.hint ? ` (подсказка: <b>${esc(flow.hint)}</b>)` : ""
        }.</p>
      </div>
      <form class="auth-form" id="auth-pass-form" novalidate>
        <input id="auth-pass" class="auth-input" type="password" autocomplete="current-password" placeholder="Пароль 2FA" />
        <button class="btn btn-download auth-submit" type="submit" id="auth-pass-go">Войти →</button>
        <button class="btn btn-ghost" type="button" id="auth-restart">Начать заново</button>
      </form>
      <div class="auth-error"></div>`;

    $("#auth-restart").addEventListener("click", () => {
      call("/login/cancel", { sid: flow.sid }).catch(() => {});
      showPhone(true);
    });
    $("#auth-pass-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      clearError();
      const pwd = $("#auth-pass").value;
      if (!pwd) {
        showError(ERRORS.password_empty);
        return;
      }
      const btn = $("#auth-pass-go");
      setBusy(btn, true, "Проверяю…");
      try {
        const res = await call("/login/password", { sid: flow.sid, password: pwd });
        if (res.ok && res.step === "done") {
          saveAuth(res.token, res.user);
          showProfile(true);
        } else {
          const err = res.error || "password_invalid";
          if (err === "no_attempt") {
            showPhone(true);
            return;
          }
          showError(ERRORS[err] || ERRORS.password_invalid);
          setBusy(btn, false, "Войти →");
          const inp = $("#auth-pass");
          if (inp) {
            inp.value = "";
            inp.focus();
          }
        }
      } catch {
        showError("Сервер входа недоступен");
        setBusy(btn, false, "Войти →");
      }
    });
    setTimeout(() => $("#auth-pass") && $("#auth-pass").focus(), 60);
  }

  function showProfile(justLogged) {
    const u = auth.user;
    if (!u) return showPhone(false);
    const letter = (u.nick || "?").charAt(0).toUpperCase();
    steps().innerHTML = `
      ${
        justLogged
          ? '<div class="auth-splash">🎉</div><h2 class="auth-title">Готово!</h2>'
          : '<h2 class="auth-title">Твой аккаунт</h2>'
      }
      <div class="auth-profile">
        <div class="auth-avatar">${u.avatar ? `<img src="${esc(u.avatar)}" alt="" />` : esc(letter)}</div>
        <div class="auth-profile-text">
          <div class="auth-nick">${esc(u.nick)}</div>
          ${u.username ? `<div class="auth-username">@${esc(u.username)}</div>` : ""}
          <div class="auth-meta">Telegram ID: ${esc(u.id)}</div>
        </div>
      </div>
      <p class="auth-sub">${
        justLogged
          ? "Аккаунт добавлен на сайт: ник и аватар подставятся в мессенджер и в форму загрузки проекта."
          : "Ник и аватар из Telegram используются в MineGram и в форме публикации."
      }</p>
      <div class="auth-actions">
        <button class="btn btn-download" type="button" id="auth-continue">Понятно</button>
        <button class="btn btn-ghost" type="button" id="auth-logout">Выйти из аккаунта</button>
      </div>`;
    $("#auth-continue").addEventListener("click", closeModal);
    $("#auth-logout").addEventListener("click", logout);
  }

  async function logout() {
    const token = auth.token;
    saveAuth("", null);
    call("/logout", { token }).catch(() => {});
    closeModal();
  }

  /* ---------- публичный API ---------- */
  const MCAuth = {
    get user() {
      return auth.user;
    },
    get token() {
      return auth.token;
    },
    uid() {
      return (auth.user && auth.user.id) || "";
    },
    nick() {
      return (auth.user && auth.user.nick) || "";
    },
    avatar() {
      return (auth.user && auth.user.avatar) || "";
    },
    open() {
      openModal();
      if (auth.user) showProfile(false);
      else showPhone(false);
    },
    openLogin() {
      openModal();
      showPhone(false);
    },
    close: closeModal,
    logout,
    async verify() {
      if (!auth.token) return null;
      try {
        const res = await call("/me?token=" + encodeURIComponent(auth.token));
        if (res.ok && res.user) {
          saveAuth(auth.token, res.user);
          return res.user;
        }
        if (res.error === "unauthorized") saveAuth("", null);
      } catch {
        /* сервер недоступен — оставляем кэш */
      }
      return auth.user;
    },
  };
  window.MCAuth = MCAuth;

  function init() {
    injectButton();
    if (auth.user) paintButton();
    if (auth.token) MCAuth.verify();
    else window.dispatchEvent(new CustomEvent("mc-auth", { detail: null }));
    window.addEventListener("storage", (e) => {
      if (e.key === "mc_auth_token") {
        paintButton();
        window.dispatchEvent(new CustomEvent("mc-auth", { detail: auth.user }));
      }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
