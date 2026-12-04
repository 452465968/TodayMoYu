"use strict";
/* =========================================================================
   1. 配置与状态（字段名严格对齐桌面版 core.py 的 Settings / AppState）
   ========================================================================= */
const APP_NAME = "今天摸了吗";
const DAY_NAMES = ["周一","周二","周三","周四","周五","周六","周日"];

function defaultCfg(){
  return {
    salary_mode:"daily", daily_salary:129.30, monthly_salary:3000.0,
    pay_days_per_month:21.75, hourly_divisor_hours:8.0, hourly_rate:17.24,
    work_start:"09:00", work_end:"18:00", lunch_enabled:true,
    lunch_start:"12:00", lunch_end:"13:30",
    workdays:[0,1,2,3,4], holidays:[], makeup_workdays:[], makeup_pairs:[],
    decimals:4, theme:"aurora", accent_hue:-1, accent2_hue:-1, bg_hue:-1,
    fun_enabled:true, fun_rotate:false,
    fun_target_name:"一件 T 恤", fun_target_amount:50.0,
    refresh_ms:100, refresh_value:100.0, refresh_unit:"ms",
    calendar_auto_sync:true, calendar_holidays:[], calendar_makeup_workdays:[],
    auto_check_update:true, last_update_check:"", skipped_version:"",
    calendar_updated_at:"", calendar_source:"", calendar_years:[],
    always_on_top:false, minimize_to_tray:true, auto_start:false,
    widget_visible:true, widget_dock_desktop:false, widget_opacity:0.94,
    widget_scale:1.0, widget_follow_main:true, widget_auto_wallpaper:false,
    widget_accent_hue:-1, widget_accent2_hue:-1, widget_bg_hue:-1,
    widget_pos:null, main_pos:null, main_size:null
  };
}

/* 与 core.py 的「数值 + 单位」范围校验一致 */
const REFRESH_UNITS = {
  ms:  {label:"毫秒", factor:1,       lo:10,    hi:3600000, step:10},
  s:   {label:"秒",   factor:1000,    lo:0.01,  hi:3600,    step:0.1},
  min: {label:"分钟", factor:60000,   lo:0.001, hi:60,      step:0.1},
  h:   {label:"小时", factor:3600000, lo:0.001, hi:1,       step:0.01}
};
const REFRESH_MIN_MS = 10, REFRESH_MAX_MS = 3600000;
function validateRefresh(value, unit){
  const u = REFRESH_UNITS[unit];
  if (!u) return {ok:false, msg:"时间单位无效", ms:100};
  const v = Number(value);
  if (!isFinite(v) || v <= 0) return {ok:false, msg:"刷新数值必须大于 0", ms:100};
  const clampMs = x => Math.min(REFRESH_MAX_MS, Math.max(REFRESH_MIN_MS, Math.round(x * u.factor)));
  if (v < u.lo || v > u.hi)
    return {ok:false, msg:`${u.label}范围 ${u.lo} ~ ${u.hi}`, ms:clampMs(Math.min(u.hi, Math.max(u.lo, v)))};
  return {ok:true, msg:"", ms:clampMs(v)};
}
function calendarSyncMs(ms){
  return Math.max(15*60*1000, Math.min(24*60*60*1000, Math.max(1, Number(ms)||100) * 600));
}
const DAY_KIND_LABELS = {
  work:"工作日", weekend:"休息日（周末）", holiday:"法定节假日 / 放假休息日",
  makeup_work:"调休上班日", makeup_rest:"调休休息日（手动配对）"
};
const dayKindLabel = k => DAY_KIND_LABELS[k] || "工作日";
function emptyState(){ return {day:"", paused:false, pause_start:null, pause_spans:[]}; }

let cfg = loadJSON("moyu_preview_cfg", defaultCfg());
let state = loadJSON("moyu_preview_state", emptyState());
function loadJSON(key, fallback){
  try { const v = JSON.parse(localStorage.getItem(key)); return v && typeof v === "object" ? Object.assign(fallback, v) : fallback; }
  catch(e){ return fallback; }
}
function saveAll(){
  try {
    localStorage.setItem("moyu_preview_cfg", JSON.stringify(cfg));
    localStorage.setItem("moyu_preview_state", JSON.stringify(state));
  } catch(e){ /* 隐私模式下忽略 */ }
}

/* =========================================================================
   2. 核心算法（逐函数对齐 core.py，纯标准 JS，无依赖）
   ========================================================================= */
const pad2 = n => String(n).padStart(2,"0");
const HMS = s => { const [h,m] = s.split(":").map(Number); return h*3600 + m*60; };
const DAY_ORIGIN = d => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0,0,0,0);
const dateKey = d => `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`;
const isoLocal = d => `${dateKey(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
const parseLocal = s => { const d = new Date(s); return isNaN(d.getTime()) ? null : d; };
const weekday = d => (d.getDay() + 6) % 7;   // JS 周日=0 → Python 周一=0
const overlap = (a0,a1,b0,b1) => Math.max(0, Math.min(a1,b1) - Math.max(a0,b0));

function workSegments(c){
  let s = HMS(c.work_start), e = HMS(c.work_end);
  if (e <= s) e += 86400;
  let cuts = [];
  if (c.lunch_enabled){
    let ls = HMS(c.lunch_start), le = HMS(c.lunch_end);
    if (ls < s) ls += 86400;
    if (le <= ls) le += 86400;
    if (le < ls) le += 86400;
    cuts.push([ls,le]);
  }
  let segs = [[s,e]];
  for (const [c0,c1] of cuts){
    const next = [];
    for (const [a,b] of segs){
      const x0 = Math.max(a,c0), x1 = Math.min(b,c1);
      if (x1 > x0){ if (x0 > a) next.push([a,x0]); if (x1 < b) next.push([x1,b]); }
      else next.push([a,b]);
    }
    segs = next;
  }
  return segs.filter(([a,b]) => b > a);
}
const fullWorkSeconds = c => workSegments(c).reduce((t,[a,b]) => t + b-a, 0);

// 与 core.Settings.sync_salary() 完全一致：日薪永远是「时薪 × 每日有效工时」的派生值
function syncSalary(c){
  const fullH = fullWorkSeconds(c)/3600;
  if (fullH <= 0) return c;
  const denom = c.pay_days_per_month * c.hourly_divisor_hours;
  if (denom <= 0) return c;
  let rate;
  if (c.salary_mode === "monthly") rate = Math.max(0, c.monthly_salary/denom);
  else if (c.salary_mode === "daily") rate = Math.max(0, c.daily_salary/fullH);
  else rate = Math.max(0, c.hourly_rate);
  c.hourly_rate = +rate.toFixed(6);
  c.daily_salary = +(rate*fullH).toFixed(4);
  return c;
}
function pairMaps(c){
  const rests = new Set(), works = new Set();
  for (const p of (c.makeup_pairs || [])){
    if (Array.isArray(p) && p.length === 2){ rests.add(p[0]); works.add(p[1]); }
  }
  return {rests, works};
}
function autoCalendar(c){
  return {
    rests: new Set(c.calendar_holidays || []),
    works: new Set(c.calendar_makeup_workdays || [])
  };
}
function dayKind(c, d){
  const k = dateKey(d), {rests, works} = pairMaps(c), auto = autoCalendar(c);
  if (c.makeup_workdays.includes(k) || works.has(k)) return "makeup_work";
  if (rests.has(k)) return "makeup_rest";
  if (c.holidays.includes(k)) return "holiday";
  if (auto.works.has(k)) return "makeup_work";
  if (auto.rests.has(k)) return "holiday";
  return c.workdays.includes(weekday(d)) ? "work" : "weekend";
}
function isWorkday(c, d){
  const k = dateKey(d), {rests, works} = pairMaps(c), auto = autoCalendar(c);
  if (c.makeup_workdays.includes(k) || works.has(k)) return true;
  if (c.holidays.includes(k) || rests.has(k)) return false;
  if (auto.works.has(k)) return true;
  if (auto.rests.has(k)) return false;
  return c.workdays.includes(weekday(d));
}
function effectiveDay(c, now){
  const d = DAY_ORIGIN(now), segs = workSegments(c);
  if (segs.length && segs[segs.length-1][1] > 86400){
    const t = (now - d)/1000, crossEnd = segs[segs.length-1][1] - 86400;
    if (t < crossEnd && t < segs[0][0]) return new Date(d.getTime() - 86400000);
  }
  return d;
}
function workedSeconds(c, now, d){
  const t = (now - DAY_ORIGIN(d))/1000;
  return workSegments(c).reduce((sum,[a,b]) => sum + overlap(a,b,-1e12,t), 0);
}
function remainingSeconds(c, now, d){
  const t = (now - DAY_ORIGIN(d))/1000;
  return workSegments(c).reduce((sum,[a,b]) => sum + overlap(a,b,t,1e12), 0);
}
function hourlyRate(c){
  if (c.salary_mode === "hourly") return Math.max(0,c.hourly_rate);
  if (c.salary_mode === "daily"){
    const h = fullWorkSeconds(c)/3600;
    return h > 0 ? Math.max(0,c.daily_salary/h) : 0;
  }
  const den = c.pay_days_per_month * c.hourly_divisor_hours;
  return den > 0 ? Math.max(0,c.monthly_salary/den) : 0;
}
function pausedSeconds(c, st, now, d){
  const spans = st.pause_spans.map(p => {
    const a = parseLocal(p[0]), b = parseLocal(p[1]);
    return (a && b && b > a) ? [a,b] : null;
  }).filter(Boolean);
  if (st.paused && st.pause_start){
    const a = parseLocal(st.pause_start);
    if (a && now > a) spans.push([a, now]);
  }
  const origin = DAY_ORIGIN(d).getTime(), segs = workSegments(c);
  let total = 0;
  for (const [a,b] of spans){
    const x0 = (a.getTime()-origin)/1000, x1 = (b.getTime()-origin)/1000;
    for (const [s0,s1] of segs) total += overlap(s0,s1,x0,x1);
  }
  return Math.min(total, workedSeconds(c,now,d));
}

function formatMoney(v, dec){
  return v.toLocaleString("en-US",{minimumFractionDigits:dec, maximumFractionDigits:dec});
}
function formatHMS(sec){
  let s = Math.max(0, Math.floor(sec + 0.5));
  const h = Math.floor(s/3600); s %= 3600;
  const m = Math.floor(s/60); s %= 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}
function formatCN(sec){
  let s = Math.max(0, Math.floor(sec + 0.5));
  const h = Math.floor(s/3600); s %= 3600;
  const m = Math.floor(s/60); s %= 60;
  if (h) return `${h}小时${m}分${s}秒`;
  if (m) return `${m}分${s}秒`;
  return `${s}秒`;
}
function funText(c, rate, remain, status){
  if (!c.fun_enabled) return "摸鱼不误砍柴工，稳住，我们能赢。";
  if (rate <= 0) return "先把薪资设好，快乐才有价格。";
  const need = c.fun_target_amount / (rate/3600);
  const h = Math.floor(need/3600), m = Math.floor((need%3600)/60);
  const dur = h ? `${h} 小时 ${m} 分` : `${m} 分`;
  if (status === "rest") return `今天不用上班，${c.fun_target_name}算白送的。`;
  if (status === "off") return `今天摸完啦，${c.fun_target_name}已经到账。`;
  if (need > remain + 1) return `今天剩下的时间摸不回${c.fun_target_name}了，明天接着摸。`;
  return `再过 ${dur}，${c.fun_target_name}就摸回来了。`;
}

function compute(c, rawState, now){
  const d = effectiveDay(c, now);
  // 与 core.py 一致：跨天时只读隔离，绝不把昨天的暂停算进今天
  const st = (rawState.day && rawState.day !== dateKey(d)) ? emptyState() : rawState;
  const rate = hourlyRate(c), perSecond = rate/3600;
  const fullSecs = fullWorkSeconds(c), fullPay = fullSecs/3600*rate;
  const wd = isWorkday(c, d);
  const raw = wd ? workedSeconds(c,now,d) : 0;
  const paused = pausedSeconds(c,st,now,d);
  const fished = Math.max(0, raw - paused);
  const earned = fullPay > 0 ? Math.max(0, Math.min(fullPay, fished/3600*rate)) : 0;
  const remain = wd ? remainingSeconds(c,now,d) : 0;
  const progress = fullSecs > 0 ? Math.min(1, fished/fullSecs) : 0;

  const first = new Date(d.getFullYear(), d.getMonth(), 1, 0,0,0,0);
  const priorDays = Math.max(0, Math.round((DAY_ORIGIN(d) - first)/86400000));
  let priorWorkdays = 0, priorMakeupRest = 0;
  for (let i=0;i<priorDays;i++){
    const x = new Date(first.getTime() + i*86400000);
    if (isWorkday(c, x)) priorWorkdays++;
    else if (dayKind(c, x) === "makeup_rest") priorMakeupRest++;
  }
  const kind = dayKind(c, d);
  const todayPaidRest = (!wd && kind === "makeup_rest") ? 1 : 0;
  const paidDays = priorWorkdays + priorMakeupRest + todayPaidRest;
  const monthTotal = paidDays*fullPay + (wd ? earned : 0);
  const monthFished = priorWorkdays*fullSecs + fished;

  const segs = workSegments(c), t = (now - DAY_ORIGIN(d))/1000;
  const endAbs = segs[segs.length-1][1], wallRemain = Math.max(0, endAbs - t);
  const inLunchGap = segs.some((seg,i) => i < segs.length-1 && seg[1] <= t && t < segs[i+1][0]);
  let status, statusText, countdown;
  if (!wd){
    status="rest";
    statusText = kind==="makeup_rest" ? "调休休息中" : kind==="holiday" ? "节假日休息" : "今天不摸鱼";
    countdown = kind==="makeup_rest" ? "调休休息 · 带薪按满勤补算" : "休息日 · 快乐不打烊";
  }
  else if (t < segs[0][0]){ status="before"; statusText="还没上班"; countdown=`距离上班还有 ${formatCN(segs[0][0]-t)}`; }
  else if (t >= endAbs){ status="off"; statusText="今天摸完啦"; countdown="已下班 · 快乐是自己的"; }
  else if (st.paused){ status="paused"; statusText="暂停摸鱼中"; countdown=`距离下班还有 ${formatCN(wallRemain)}`; }
  else if (inLunchGap){ status="lunch"; statusText="午休躺平中"; countdown=`午休中 · 距离下班还有 ${formatCN(wallRemain)}`; }
  else { status="working"; statusText = kind==="makeup_work" ? "调休补班中" : "摸鱼中"; countdown=`距离下班还有 ${formatCN(wallRemain)}`; }

  return {
    now, day:d, status, status_text:statusText, countdown_text:countdown,
    earned_today:earned, fished_seconds:fished, worked_seconds:raw, paused_seconds:paused,
    remain_seconds:remain, wall_remain_seconds:wallRemain, progress,
    full_seconds:fullSecs, full_pay:fullPay, rate, per_second:perSecond,
    month_total:monthTotal, month_fished_seconds:monthFished, is_workday:wd,
    day_kind:kind,
    date_text:`${dateKey(now)} ${DAY_NAMES[weekday(now)]} ${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`,
    fun_text:funText(c, rate, remain, status),
    segments:segs
  };
}

/* =========================================================================
   3. 模拟时钟
   ========================================================================= */
let mode = "sim";                       // sim | real
let simNow = new Date(2026,10,2,15,5,36);
let playing = true, speed = 1, lastReal = Date.now();
function now(){
  return mode === "real" ? new Date() : new Date(simNow.getTime());
}
function advance(){
  const r = Date.now(), dt = r - lastReal;
  lastReal = r;
  if (playing && mode === "sim") simNow = new Date(simNow.getTime() + dt*speed);
}

/* =========================================================================
   4. 渲染
   ========================================================================= */
