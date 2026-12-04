"use strict";
/* 今天摸了吗 · 网页版前端
   计算逻辑来自 engine.js（与桌面 core.py 同源）；个人数据只写入 localStorage，
   本文件不调用任何网络接口，也不加载外部字体或统计脚本。 */
(function () {
  const $ = id => document.getElementById(id);
  const PAGE_TITLES = {today:"今天摸了吗", settings:"设置", about:"关于"};
  const CFG_KEY = "moyu_webapp_cfg";
  const STATE_KEY = "moyu_webapp_state";
  let confirmAction = null;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => (
      {"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]));
  }
  function num(id, fallback, lo, hi) {
    const el = $(id);
    const v = el ? Number(el.value) : NaN;
    return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
  }
  function val(id, fallback) { const el = $(id); return el ? el.value : fallback; }
  function hhmm(value, fallback) { return /^\d{2}:\d{2}$/.test(value || "") ? value : fallback; }
  function parseDates(text) {
    return [...new Set(String(text || "").split(/[\r\n,，;；]+/).map(s => s.trim())
      .filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s)))].sort();
  }
  function clock(seconds) {
    const s = Math.max(0, Math.round(seconds)) % 86400;
    return String(Math.floor(s / 3600)).padStart(2, "0") + ":" +
           String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  }
  function toast(text) {
    const el = $("toast");
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), 2200);
  }

  // ---------------- 主题：中性骨架不变，只换一个强调色 ----------------
  function applyTheme() {
    document.body.dataset.theme = cfg.theme;
    const hue = Number(cfg.accent_hue);
    if (hue >= 0 && hue <= 359) {
      document.body.style.setProperty("--accent", `hsl(${hue} 100% 45%)`);
      document.body.style.setProperty("--accent2", `hsl(${hue} 100% 38%)`);
      document.body.style.setProperty("--accent-soft", `hsl(${hue} 80% 94%)`);
    } else {
      ["--accent", "--accent2", "--accent-soft"].forEach(k => document.body.style.removeProperty(k));
    }
  }

  // ---------------- 今日页 ----------------
  function render() {
    const t = new Date();
    const snap = compute(cfg, state, t);
    $("dateLine").textContent = snap.date_text + "　·　" + dayKindLabel(snap.day_kind);
    $("status").textContent = snap.status_text;
    $("countdown").textContent = snap.countdown_text;
    $("money").textContent = formatMoney(snap.earned_today, cfg.decimals);
    $("duration").textContent = formatHMS(snap.fished_seconds);
    $("progress").style.width = Math.round(snap.progress * 100) + "%";
    $("progress").parentElement.setAttribute("aria-valuenow", String(Math.round(snap.progress * 100)));
    $("hours").textContent = `已摸 ${(snap.fished_seconds / 3600).toFixed(2)} / ${(snap.full_seconds / 3600).toFixed(2)} 小时 · 工时进度 ${(snap.progress * 100).toFixed(1)}%`;
    $("fun").textContent = snap.fun_text;
    $("pauseBtn").textContent = state.paused ? "继续摸鱼" : "暂停摸鱼";
    $("month").textContent = "¥" + formatMoney(snap.month_total, cfg.decimals);
    $("rate").textContent = `¥${snap.rate.toFixed(2)} / ¥${cfg.daily_salary.toFixed(2)}`;
    $("fullPay").textContent = "¥" + snap.full_pay.toFixed(2);
    $("dayKind").textContent = dayKindLabel(snap.day_kind);
    const segs = workSegments(cfg);
    $("schedule").textContent = segs.map(([a, b]) => `${clock(a)} – ${clock(b)}`).join("　·　");
    $("calendarNote").textContent = (cfg.calendar_holidays || []).length || (cfg.calendar_makeup_workdays || []).length
      ? "已使用手动填写的法定节假日 / 调休上班日。"
      : "可在设置中填写额外休息日与调休上班日（纯本地保存）。";
    const live = document.querySelector(".live");
    live.classList.toggle("paused", snap.status === "paused");
    live.classList.toggle("lunch", snap.status === "lunch");
  }

  let timer = null;
  function restartTimer() {
    if (timer) clearInterval(timer);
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

  function openDialog(title, body, onConfirm) {
    $("dialogTitle").textContent = title;
    $("dialogBody").textContent = body;
    confirmAction = onConfirm;
    $("scrim").classList.add("open");
    $("dialog").classList.add("open");
    $("dialogConfirm").focus();
  }
  function closeDialog() {
    $("scrim").classList.remove("open");
    $("dialog").classList.remove("open");
    confirmAction = null;
  }
  function resetToday() {
    const t = new Date();
    state.day = dateKey(t);
    state.paused = false;
    state.pause_start = null;
    state.pause_spans = [];
    saveAll();
    render();
    toast("今日数据已重置");
  }

  // ---------------- 设置页 ----------------
  let currentMode = cfg.salary_mode;
  function buildSettings() {
    currentMode = cfg.salary_mode;
    const themes = [["aurora", "极光蓝"], ["peach", "暖阳橙"], ["mint", "薄荷绿"]];
    $("settingsForm").innerHTML = `
      <div class="panel form-panel">
        <div class="group-title">薪资</div>
        <div class="form-row"><label>计薪方式</label><div class="segmented" id="segMode">
          <button type="button" data-v="daily">日薪</button>
          <button type="button" data-v="monthly">月薪</button>
          <button type="button" data-v="hourly">时薪</button>
        </div></div>
        <div class="form-row" id="rowDaily"><label>每日底薪（元）</label><input id="setDaily" type="number" min="0" step="0.01" value="${esc(cfg.daily_salary)}"></div>
        <div class="form-row" id="rowMonthly"><label>月薪（元）</label><input id="setMonthly" type="number" min="0" step="100" value="${esc(cfg.monthly_salary)}"></div>
        <div class="form-row"><label>月计薪天数</label><input id="setPayDays" type="number" min="1" max="31" step="0.25" value="${esc(cfg.pay_days_per_month)}"></div>
        <div class="form-row" id="rowHourly"><label>时薪（元）</label><input id="setHourly" type="number" min="0" step="0.01" value="${esc(cfg.hourly_rate)}"></div>
        <div class="form-row"><label>金额小数位</label><input id="setDecimals" type="number" min="0" max="8" step="1" value="${esc(cfg.decimals)}"></div>
      </div>

      <div class="panel form-panel">
        <div class="group-title">工作时间</div>
        <div class="form-row"><label>上班时间</label><input id="setStart" type="time" value="${esc(cfg.work_start)}"></div>
        <div class="form-row"><label>下班时间</label><input id="setEnd" type="time" value="${esc(cfg.work_end)}"></div>
        <div class="form-row"><label>扣除午休</label><input id="setLunch" type="checkbox" ${cfg.lunch_enabled ? "checked" : ""}></div>
        <div class="form-row"><label>午休开始</label><input id="setLunchStart" type="time" value="${esc(cfg.lunch_start)}"></div>
        <div class="form-row"><label>午休结束</label><input id="setLunchEnd" type="time" value="${esc(cfg.lunch_end)}"></div>
        <div class="form-row"><label>工作日</label><div class="chips" id="workdayChips"></div></div>
        <div class="form-block"><label for="setHolidays">额外休息日（每行 YYYY-MM-DD）</label><textarea id="setHolidays" spellcheck="false">${esc((cfg.holidays || []).join("\n"))}</textarea></div>
        <div class="form-block"><label for="setMakeup">调休上班日（每行 YYYY-MM-DD）</label><textarea id="setMakeup" spellcheck="false">${esc((cfg.makeup_workdays || []).join("\n"))}</textarea></div>
      </div>

      <div class="panel form-panel">
        <div class="group-title">外观与刷新</div>
        <div class="form-row"><label>主题</label><select id="setTheme">
          ${themes.map(([k, n]) => `<option value="${k}" ${cfg.theme === k ? "selected" : ""}>${n}</option>`).join("")}
        </select></div>
        <div class="form-row"><label>强调色相（-1 跟随）</label><input id="setHue" type="range" min="-1" max="359" step="1" value="${esc(cfg.accent_hue)}"><span class="hint" id="hueVal">${cfg.accent_hue >= 0 ? esc(cfg.accent_hue) + "°" : "跟随"}</span></div>
        <div class="form-row"><label>刷新数值</label><input id="setRefresh" type="number" min="0.01" step="1" value="${esc(cfg.refresh_value)}"></div>
        <div class="form-row"><label>刷新单位</label><select id="setRefreshUnit">
          <option value="ms">毫秒</option><option value="s">秒</option>
          <option value="min">分钟</option><option value="h">小时</option>
        </select></div>
        <div class="form-row"><label>趣味文案</label><input id="setFun" type="checkbox" ${cfg.fun_enabled ? "checked" : ""}></div>
        <div class="form-row"><label>目标名称</label><input id="setTargetName" type="text" maxlength="24" value="${esc(cfg.fun_target_name)}"></div>
        <div class="form-row"><label>目标金额（元）</label><input id="setTargetAmount" type="number" min="0.01" step="1" value="${esc(cfg.fun_target_amount)}"></div>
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
    $("setHue").addEventListener("input", e => {
      $("hueVal").textContent = Number(e.target.value) < 0 ? "跟随" : e.target.value + "°";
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
      hourly_rate: num("setHourly", cfg.hourly_rate, 0, 1e6),
      pay_days_per_month: num("setPayDays", cfg.pay_days_per_month, 1, 31),
      hourly_divisor_hours: cfg.hourly_divisor_hours,
      decimals: Math.round(num("setDecimals", cfg.decimals, 0, 8)),
      work_start: hhmm(val("setStart", cfg.work_start), cfg.work_start),
      work_end: hhmm(val("setEnd", cfg.work_end), cfg.work_end),
      lunch_enabled: $("setLunch").checked,
      lunch_start: hhmm(val("setLunchStart", cfg.lunch_start), cfg.lunch_start),
      lunch_end: hhmm(val("setLunchEnd", cfg.lunch_end), cfg.lunch_end),
      workdays: workdays.length ? workdays : [0, 1, 2, 3, 4],
      holidays: parseDates(val("setHolidays", "")),
      makeup_workdays: parseDates(val("setMakeup", "")),
      theme: ["aurora", "peach", "mint"].includes(val("setTheme", cfg.theme)) ? val("setTheme", cfg.theme) : "aurora",
      accent_hue: Math.round(num("setHue", -1, -1, 359)),
      refresh_value: refreshValue, refresh_unit: refreshUnit, refresh_ms: check.ms,
      fun_enabled: $("setFun").checked,
      fun_target_name: (val("setTargetName", cfg.fun_target_name) || "一件 T 恤").trim().slice(0, 24),
      fun_target_amount: num("setTargetAmount", cfg.fun_target_amount, 0.01, 1e7),
    };
    Object.assign(cfg, draft);
    syncSalary(cfg);
    saveAll();
    applyTheme();
    restartTimer();
    render();
    toast("设置已保存到本机浏览器");
  }

  // ---------------- 本地备份（下载 / 读取都在用户设备上完成） ----------------
  function exportBackup() {
    const payload = {
      app: "今天摸了吗", version: "1.7.0", exported_at: new Date().toISOString(),
      config: cfg, state: state,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type: "application/json"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "今天摸了吗-本地备份-" + dateKey(new Date()) + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("备份已下载到本机");
  }

  function sanitizeConfig(raw) {
    const out = defaultCfg();
    if (!raw || typeof raw !== "object") return out;
    for (const key of Object.keys(out)) {
      if (!(key in raw)) continue;
      const v = raw[key];
      if (Array.isArray(out[key])) {
        if (Array.isArray(v)) out[key] = v.slice(0, 400);
      } else if (typeof out[key] === "number") {
        if (isFinite(Number(v))) out[key] = Number(v);
      } else if (typeof out[key] === "boolean") {
        if (typeof v === "boolean") out[key] = v;
      } else if (typeof out[key] === "string") {
        if (typeof v === "string") out[key] = v.slice(0, 200);
      }
    }
    if (!["daily", "monthly", "hourly"].includes(out.salary_mode)) out.salary_mode = "daily";
    if (!["aurora", "peach", "mint"].includes(out.theme)) out.theme = "aurora";
    if (!REFRESH_UNITS[out.refresh_unit]) out.refresh_unit = "ms";
    out.decimals = Math.min(8, Math.max(0, Math.round(out.decimals)));
    out.accent_hue = Math.min(359, Math.max(-1, Math.round(out.accent_hue)));
    out.workdays = [...new Set(out.workdays.filter(x => Number.isInteger(x) && x >= 0 && x <= 6))];
    if (!out.workdays.length) out.workdays = [0, 1, 2, 3, 4];
    out.holidays = out.holidays.filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x));
    out.makeup_workdays = out.makeup_workdays.filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x));
    out.work_start = hhmm(out.work_start, "09:00");
    out.work_end = hhmm(out.work_end, "18:00");
    out.lunch_start = hhmm(out.lunch_start, "12:00");
    out.lunch_end = hhmm(out.lunch_end, "13:30");
    out.refresh_value = Math.min(1e9, Math.max(0.000001, Number(out.refresh_value) || 100));
    const check = validateRefresh(out.refresh_value, out.refresh_unit);
    out.refresh_ms = check.ok ? check.ms : 100;
    return syncSalary(out);
  }

  function sanitizeState(raw) {
    const out = emptyState();
    if (!raw || typeof raw !== "object") return out;
    if (typeof raw.day === "string") out.day = raw.day.slice(0, 10);
    out.paused = raw.paused === true;
    if (typeof raw.pause_start === "string") out.pause_start = raw.pause_start.slice(0, 40);
    if (Array.isArray(raw.pause_spans)) {
      out.pause_spans = raw.pause_spans.filter(p =>
        Array.isArray(p) && p.length === 2 && typeof p[0] === "string" && typeof p[1] === "string"
      ).slice(0, 1000).map(p => [p[0].slice(0, 40), p[1].slice(0, 40)]);
    }
    return out;
  }

  function importBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (!data || typeof data !== "object") throw new Error("文件格式不正确");
        cfg = sanitizeConfig(data.config || data.cfg);
        state = sanitizeState(data.state);
        saveAll();
        buildSettings();
        applyTheme();
        restartTimer();
        render();
        toast("备份已导入本机浏览器");
      } catch (e) {
        toast("导入失败：不是有效的本地备份文件");
      }
    };
    reader.onerror = () => toast("读取文件失败");
    reader.readAsText(file);
  }

  // ---------------- 导航 ----------------
  function switchPage(name, updateHash = true) {
    if (!PAGE_TITLES[name]) name = "today";
    Object.keys(PAGE_TITLES).forEach(p => $("page-" + p).classList.toggle("hidden", p !== name));
    document.querySelectorAll(".nav-item").forEach(b => {
      const on = b.dataset.page === name;
      b.classList.toggle("on", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    document.title = PAGE_TITLES[name] + " · 今天摸了吗";
    if (updateHash) {
      try { history.replaceState(null, "", "#" + name); } catch (e) { location.hash = name; }
    }
    window.scrollTo({top: 0, behavior: "auto"});
  }

  // ---------------- 启动 ----------------
  function init() {
    document.querySelectorAll(".nav-item").forEach(b =>
      b.addEventListener("click", () => switchPage(b.dataset.page)));
    window.addEventListener("hashchange", () => switchPage(location.hash.slice(1), false));
    window.addEventListener("scroll", () =>
      document.querySelector(".topbar").classList.toggle("scrolled", window.scrollY > 8),
      {passive: true});

    $("pauseBtn").addEventListener("click", togglePause);
    $("refreshBtn").addEventListener("click", () => { render(); toast("已刷新"); });
    $("resetBtn").addEventListener("click", () => openDialog(
      "重置今日？", "将清空今天的暂停记录，从上班时间重新累计。此操作不可撤销。", resetToday));
    $("saveBtn").addEventListener("click", saveSettings);
    $("exportBtn").addEventListener("click", exportBackup);
    $("importBtn").addEventListener("click", () => $("importFile").click());
    $("importFile").addEventListener("change", e => { importBackup(e.target.files[0]); e.target.value = ""; });
    $("clearBtn").addEventListener("click", () => openDialog("清除本地数据？",
      "将删除此浏览器中保存的工资、工时与暂停记录，并恢复默认设置。建议先导出备份。", () => {
        localStorage.removeItem(CFG_KEY);
        localStorage.removeItem(STATE_KEY);
        cfg = defaultCfg();
        state = emptyState();
        buildSettings();
        applyTheme();
        restartTimer();
        render();
        toast("本机数据已清除");
      }));
    $("dialogConfirm").addEventListener("click", () => {
      const fn = confirmAction;
      closeDialog();
      if (fn) fn();
    });
    $("dialogCancel").addEventListener("click", closeDialog);
    $("scrim").addEventListener("click", closeDialog);
    document.addEventListener("keydown", e => { if (e.key === "Escape") closeDialog(); });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) { render(); restartTimer(); }
    });

    applyTheme();
    buildSettings();
    switchPage(location.hash.slice(1) || "today", false);
    restartTimer();
    render();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
