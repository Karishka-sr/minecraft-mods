/* Рекламные слоты. Провайдер и коды задаются в ads.json.
   Поддерживаются: Google AdSense, Яндекс РСЯ (RTB), произвольный HTML/iframe (Adsterra, A-ADS и др.). */

(function () {
  let cfgPromise = null;
  let adsenseLoaded = false;
  let yandexLoaded = false;

  function loadConfig() {
    if (!cfgPromise) {
      cfgPromise = fetch("./ads.json", { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => null);
    }
    return cfgPromise;
  }

  function loadScriptOnce(src, onload) {
    const existing = document.querySelector('script[data-ads-src="' + src + '"]');
    if (existing) {
      if (onload) onload();
      return;
    }
    const s = document.createElement("script");
    s.async = true;
    s.src = src;
    s.dataset.adsSrc = src;
    s.crossOrigin = "anonymous";
    if (onload) s.onload = onload;
    document.head.appendChild(s);
  }

  function ensureAdsense(client) {
    if (adsenseLoaded) return;
    adsenseLoaded = true;
    loadScriptOnce(
      "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(client)
    );
  }

  function ensureYandex(src) {
    if (yandexLoaded) return;
    yandexLoaded = true;
    loadScriptOnce(src || "https://yandex.ru/ads/system/context.js");
  }

  function labelOf(slot) {
    return slot;
  }

  function fillSlot(el, cfg) {
    if (el.dataset.adFilled) return;
    const slotName = el.dataset.slot;
    const slot = (cfg.slots && cfg.slots[slotName]) || {};
    const provider = cfg.provider || "none";
    let filled = false;

    if (provider === "adsense" && cfg.adsenseClient && slot.adsenseSlot) {
      ensureAdsense(cfg.adsenseClient);
      el.innerHTML =
        '<ins class="adsbygoogle" style="display:block;width:100%;min-height:90px"' +
        ' data-ad-client="' + esc(cfg.adsenseClient) + '"' +
        ' data-ad-slot="' + esc(slot.adsenseSlot) + '"' +
        ' data-ad-format="auto" data-full-width-responsive="true"></ins>';
      filled = true;
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } else if (provider === "yandex" && slot.yandexBlockId) {
      ensureYandex(cfg.yandexScript);
      const uid = "yandex_rtb_" + slotName + "_" + Math.random().toString(36).slice(2, 8);
      el.innerHTML = '<div id="' + uid + '" style="min-height:90px"></div>';
      filled = true;
      loadYandexRender(uid, slot.yandexBlockId);
    } else if (provider === "custom" && slot.customHtml) {
      el.innerHTML = slot.customHtml;
      filled = true;
    }

    if (filled) {
      el.dataset.adFilled = "1";
      el.classList.add("ad-filled");
    }
  }

  function loadYandexRender(renderTo, blockId) {
    const cb = () => {
      try {
        window.yaContextCb = window.yaContextCb || [];
        window.yaContextCb.push(() => {
          if (window.Ya && window.Ya.Context && window.Ya.Context.AdvManager) {
            window.Ya.Context.AdvManager.render({ renderTo, blockId, async: true });
          }
        });
      } catch (e) {
        console.error("Yandex ad error", e);
      }
    };
    if (window.Ya && window.Ya.Context) cb();
    else setTimeout(cb, 600);
  }

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  async function fill(root) {
    const cfg = await loadConfig();
    if (!cfg || !cfg.enabled) return;
    const scope = root || document;
    scope.querySelectorAll("[data-slot]").forEach((el) => fillSlot(el, cfg));
  }

  window.MCAds = { fill };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => fill(document));
  } else {
    fill(document);
  }
})();