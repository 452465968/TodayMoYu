"use strict";
/* 今天摸了吗 · Android WebView 前端
   直接复用 engine.js（从 web/preview.html 抽取、与 core.py 对齐的同一套算法）。
   功能逻辑保持不变，仅重做遵循 Apple 设计原则的移动端界面。 */
(function () {
  const $$ = id => document.getElementById(id);
  const PAGE_TITLES = {today:"今天摸了吗", settings:"设置", about:"关于"};

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => (
      {"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]));
  }
  function num(id, fallback, lo, hi) {
    const v = Number($$(id) && $$(id).value);
    return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
  }
  function val(id, fallback) {
    const el = $$(id);
    return el ? el.value : fallback;
  }
  function hhmm(value, fallback) {
    return /^\d{2}:\d{2}$/.test(value || "") ? value : fallback;
  }
  function toast(text) {
    const el = $("toast");
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), 2000);
  }
  function $(id) { return document.getElementById(id); }

  // ---------------- 主题（只换一个强调色，中性色不动） ----------------
  function applyTheme() {
    document.body.dataset.theme = cfg.theme;
    if (cfg.accent_hue >= 0) {
      document.body.style.setProperty("--accent", `hsl(${cfg.accent_hue} 100% 45%)`);
      document.body.style.setProperty("--accent2", `hsl(${cfg.accent_hue} 100% 38%)`);
      document.body.style.setProperty("--accent-soft", `hsl(${cfg.accent_hue} 80% 94%)`);
    } else {
      ["--accent", "--accent2", "--accent-soft"].forEach(k => document.body.style.removeProperty(k));
    }
  }

  // ---------------- 今日页 ----------------
  function render() {
    // 移动端用真实系统时钟（engine.js 的模拟时钟仅供网页调试用）
    const t = new Date();
    const snap = compute(cfg, state, t);
    $("dateLine").textContent = snap.date_text + "　·　" + dayKindLabel(snap.day_kind);
    $("status").textContent = snap.status_text;
    $("countdown").textContent = snap.countdown_text;
    $("money").textContent = formatMoney(snap.earned_today, cfg.decimals);
    $("duration").textContent = formatHMS(snap.fished_seconds);
    $("progress").style.width = Math.round(snap.progress * 100) + "%";
    $("hours").textContent = `已摸 ${(snap.fished_seconds / 3600).toFixed(2)} / ${(snap.full_seconds / 3600).toFixed(2)} 小时 · 工时进度 ${(snap.progress * 100).toFixed(1)}%`;
    $("fun").textContent = snap.fun_text;
    $("pauseBtn").textContent = state.paused ? "继续摸鱼" : "暂停摸鱼";
    $("month").textContent = "¥" + formatMoney(snap.month_total, cfg.decimals);
    $("rate").textContent = `¥${snap.rate.toFixed(2)} / ¥${cfg.daily_salary.toFixed(2)}`;
    $("fullPay").textContent = "¥" + snap.full_pay.toFixed(2);
    const live = document.querySelector(".live");
    live.classList.toggle("paused", snap.status === "paused");
    live.classList.toggle("lunch", snap.status === "lunch");
  }

  let timer = null;
  function restartTimer() {
    if (timer) clearInterval(timer);
    // 配置允许到 10ms；定时器下限 16ms 与屏幕刷新对齐，避免无意义耗电
    timer = setInterval(render, Math.max(16, Math.min(3600000, cfg.refresh_ms || 100)));
  }

  function togglePause() {
    const t = new Date();
    if (state.paused) {
      if (state.pause_start) state.pause_spans.push([state.pause_start, isoLocal(t)]);
      state.paused = false;
      state.pause_start = null;
    } else {
      state.day = dateKey(t);
      state.paused = true;
      state.pause_start = isoLocal(t);
    }
    saveAll();
    render();
    toast(state.paused ? "已暂停，暂停时段不计薪" : "继续摸鱼");
  }

  // ---------------- 设置页 ----------------
  let currentMode = cfg.salary_mode;
  function buildSettings() {
    $("settingsForm").innerHTML = `
      <div class="form-panel">
        <div class="group-title">薪资</div>
        <div class="form-row"><label>计薪方式</label><div class="segmented" id="segMode">
          <button type="button" data-v="daily">日薪</button>
          <button type="button" data-v="monthly">月薪</button>
          <button type="button" data-v="hourly">时薪</button>
        </div></div>
        <div class="form-row" id="rowDaily"><label>每日底薪</label><input id="setDaily" type="number" min="0" step="0.01" value="${esc(cfg.daily_salary)}"></div>
        <div class="form-row" id="rowMonthly"><label>月薪</label><input id="setMonthly" type="number" min="0" step="100" value="${esc(cfg.monthly_salary)}"></div>
        <div class="form-row"><label>月计薪天数</label><input id="setPayDays" type="number" min="1" max="31" step="0.25" value="${esc(cfg.pay_days_per_month)}"></div>
        <div class="form-row"><label>折算工时</label><input id="setDivisor" type="number" min="0.5" max="24" step="0.5" value="${esc(cfg.hourly_divisor_hours)}"></div>
        <div class="form-row" id="rowHourly"><label>时薪</label><input id="setHourly" type="number" min="0" step="0.01" value="${esc(cfg.hourly_rate)}"></div>
        <div class="form-row"><label>金额小数位</label><input id="setDecimals" type="number" min="0" max="8" step="1" value="${esc(cfg.decimals)}"></div>
      </div>
      <div class="form-panel">
        <div class="group-title">工时</div>
        <div class="form-row"><label>上班</label><input id="setStart" type="time" value="${esc(cfg.work_start)}"></div>
        <div class="form-row"><label>下班</label><input id="setEnd" type="time" value="${esc(cfg.work_end)}"></div>
        <div class="form-row"><label>扣除午休</label><input id="setLunch" type="checkbox" ${cfg.lunch_enabled ? "checked" : ""}></div>
        <div class="form-row"><label>午休开始</label><input id="setLunchStart" type="time" value="${esc(cfg.lunch_start)}"></div>
        <div class="form-row"><label>午休结束</label><input id="setLunchEnd" type="time" value="${esc(cfg.lunch_end)}"></div>
        <div class="form-row"><label>工作日</label><div class="chips" id="workdayChips"></div></div>
      </div>
      <div class="form-panel">
        <div class="group-title">外观与刷新</div>
        <div class="form-row"><label>刷新数值</label><input id="setRefresh" type="number" min="0.01" step="1" value="${esc(cfg.refresh_value)}"></div>
        <div class="form-row"><label>刷新单位</label><select id="setRefreshUnit">
          <option value="ms">毫秒</option><option value="s">秒</option>
          <option value="min">分钟</option><option value="h">小时</option>
        </select></div>
        <div class="form-row"><label>显示趣味文案</label><input id="setFun" type="checkbox" ${cfg.fun_enabled ? "checked" : ""}></div>
        <div class="form-row"><label>目标名称</label><input id="setTargetName" type="text" maxlength="24" value="${esc(cfg.fun_target_name)}"></div>
        <div class="form-row"><label>目标金额</label><input id="setTargetAmount" type="number" min="0.01" step="1" value="${esc(cfg.fun_target_amount)}"></div>
      </div>`;

    $("workdayChips").innerHTML = DAY_NAMES.map((name, i) =>
      `<button type="button" class="chip ${cfg.workdays.includes(i) ? "on" : ""}" data-day="${i}" aria-label="${name}">${name.slice(1)}</button>`).join("");
    $("workdayChips").addEventListener("click", e => {
      const chip = e.target.closest(".chip");
      if (chip) chip.classList.toggle("on");
    });
    $("segMode").addEventListener("click", e => {
      const b = e.target.closest("button[data-v]");
      if (b) { currentMode = b.dataset.v; updateMode(); }
    });
    $("setRefreshUnit").value = cfg.refresh_unit;
    updateMode();
  }

  function updateMode() {
    $("segMode").querySelectorAll("button").forEach(b =>
      b.classList.toggle("on", b.dataset.v === currentMode));
    $("rowDaily").style.display = currentMode === "daily" ? "flex" : "none";
    $("rowMonthly").style.display = currentMode === "monthly" ? "flex" : "none";
    $("rowHourly").style.display = currentMode === "hourly" ? "flex" : "none";
  }

  function saveSettings() {
    const refreshValue = num("setRefresh", cfg.refresh_value, 0.000001, 1e9);
    const refreshUnit = val("setRefreshUnit", cfg.refresh_unit);
    const check = validateRefresh(refreshValue, refreshUnit);
    if (!check.ok) { toast(check.msg); return; }
    const workdays = [...$("workdayChips").querySelectorAll(".chip.on")].map(c => Number(c.dataset.day));
    const draft = {
      salary_mode: currentMode,
      daily_salary: num("setDaily", cfg.daily_salary, 0, 1e7),
      monthly_salary: num("setMonthly", cfg.monthly_salary, 0, 1e9),
      pay_days_per_month: num("setPayDays", cfg.pay_days_per_month, 1, 31),
      hourly_divisor_hours: num("setDivisor", cfg.hourly_divisor_hours, 0.5, 24),
      hourly_rate: num("setHourly", cfg.hourly_rate, 0, 1e6),
      decimals: Math.round(num("setDecimals", cfg.decimals, 0, 8)),
      work_start: hhmm(val("setStart", cfg.work_start), cfg.work_start),
      work_end: hhmm(val("setEnd", cfg.work_end), cfg.work_end),
      lunch_enabled: $("setLunch").checked,
      lunch_start: hhmm(val("setLunchStart", cfg.lunch_start), cfg.lunch_start),
      lunch_end: hhmm(val("setLunchEnd", cfg.lunch_end), cfg.lunch_end),
      workdays: workdays.length ? workdays : [0, 1, 2, 3, 4],
      refresh_value: refreshValue, refresh_unit: refreshUnit, refresh_ms: check.ms,
      fun_enabled: $("setFun").checked,
      fun_target_name: (val("setTargetName", cfg.fun_target_name) || "一件 T 恤").trim().slice(0, 24),
      fun_target_amount: num("setTargetAmount", cfg.fun_target_amount, 0.01, 1e7),
    };
    Object.assign(cfg, draft);
    syncSalary(cfg);
    saveAll();
    restartTimer();
    render();
    toast("设置已保存");
  }

  // ---------------- 导航与弹层 ----------------
  function switchPage(name) {
    Object.keys(PAGE_TITLES).forEach(p =>
      $("page-" + p).classList.toggle("hidden", p !== name));
    document.querySelectorAll(".tab").forEach(t =>
      t.classList.toggle("on", t.dataset.page === name));
    $("navTitle").textContent = PAGE_TITLES[name];
    $("scroll").scrollTop = 0;
    $("navCompact").classList.remove("show");
  }

  function openSheet() { $("scrim").classList.add("open"); $("sheet").classList.add("open"); }
  function closeSheet() { $("scrim").classList.remove("open"); $("sheet").classList.remove("open"); }

  function resetToday() {
    const t = new Date();
    state.day = dateKey(t);
    state.paused = false;
    state.pause_start = null;
    state.pause_spans = [];
    saveAll();
    closeSheet();
    render();
    toast("今日数据已重置");
  }

  // ---------------- 启动 ----------------
  function init() {
    // 先接线再首帧渲染：任何一次渲染异常都不应让按钮失去响应
    $("pauseBtn").addEventListener("click", togglePause);
    $("refreshBtn").addEventListener("click", () => { render(); toast("已刷新"); });
    $("saveBtn").addEventListener("click", saveSettings);
    $("resetBtn").addEventListener("click", openSheet);
    $("confirmReset").addEventListener("click", resetToday);
    $("cancelReset").addEventListener("click", closeSheet);
    $("scrim").addEventListener("click", closeSheet);
    document.querySelectorAll(".tab").forEach(t =>
      t.addEventListener("click", () => switchPage(t.dataset.page)));
    $("scroll").addEventListener("scroll", e =>
      $("navCompact").classList.toggle("show", e.target.scrollTop > 44), {passive:true});
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) { render(); restartTimer(); }
    });
    applyTheme();
    buildSettings();
    restartTimer();
    render();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
