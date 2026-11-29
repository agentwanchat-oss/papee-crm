/* Papee Sales CRM — app.js (vanilla JS, ไม่ต้อง build) */
const API = (window.PAPEE_API_URL || '').trim();
const IDC = { shops: 'shop_id', visits: 'visit_id', orders: 'order_id', appts: 'appt_id' };
const PREFIX = { shops: 'shp', visits: 'vis', orders: 'ord', appts: 'apt' };

const S = {
  pin: null, user: null, screen: 'dash', weekOff: 0,
  data: { shops: [], visits: [], orders: [], appts: [], settings: {} },
  filter: { q: '', zone: '', status: '' },
  pending: [], sync: 'idle'
};

/* ---------------- utils ---------------- */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
const money = (n) => Number(n || 0).toLocaleString('th-TH');
const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_D = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
function thDate(s) {
  if (!s) return '-';
  const d = new Date(String(s).slice(0, 10) + 'T00:00:00');
  if (isNaN(d)) return String(s);
  return `${d.getDate()} ${TH_M[d.getMonth()]} ${String(d.getFullYear() + 543).slice(2)}`;
}
function daysBetween(a, b) {
  const d1 = new Date(String(a).slice(0, 10) + 'T00:00:00');
  const d2 = new Date(String(b).slice(0, 10) + 'T00:00:00');
  return Math.round((d2 - d1) / 86400000);
}
function toast(msg, ms) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), ms || 2200);
}
function setSync(state) {
  S.sync = state;
  const e = $('#sync'); if (!e) return;
  e.className = 'sync' + (state === 'err' ? ' err' : '');
  e.textContent = state === 'busy' ? 'กำลังซิงก์…' : state === 'err' ? 'ยังไม่ซิงก์' : 'ซิงก์แล้ว';
}

/* ---------------- api ---------------- */
function qs(o) {
  return Object.keys(o).filter((k) => o[k] !== undefined && o[k] !== null)
    .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(o[k])).join('&');
}
function jsonp(params) {
  return new Promise((resolve, reject) => {
    const cb = 'cb_' + Math.random().toString(36).slice(2);
    let sc = null;
    const timer = setTimeout(() => { done(); reject(new Error('หมดเวลาเชื่อมต่อ')); }, 30000);
    function done() { clearTimeout(timer); delete window[cb]; if (sc) sc.remove(); }
    window[cb] = (d) => { done(); resolve(d); };
    sc = document.createElement('script');
    sc.src = API + '?' + qs(Object.assign({}, params, { callback: cb }));
    sc.onerror = () => { done(); reject(new Error('เชื่อมต่อไม่ได้')); };
    document.head.appendChild(sc);
  });
}
async function post(payload) {
  const r = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function api(payload) {
  if (!API || API.indexOf('http') !== 0) throw new Error('ยังไม่ได้ใส่ API URL ใน config.js');
  const body = Object.assign({}, payload, { pin: S.pin });
  if (body.ops && typeof body.ops !== 'string') body.ops = JSON.stringify(body.ops);
  try { return await post(body); }
  catch (e) { return await jsonp(body); }
}

/* ---------------- local store ---------------- */
function saveLocal() {
  try {
    localStorage.setItem('papee_v1', JSON.stringify({
      pin: S.pin, user: S.user, data: S.data, pending: S.pending
    }));
  } catch (e) {}
}
function loadLocal() {
  try {
    const raw = localStorage.getItem('papee_v1'); if (!raw) return false;
    const o = JSON.parse(raw);
    S.pin = o.pin; S.user = o.user; S.data = o.data || S.data; S.pending = o.pending || [];
    return !!(S.pin && S.user);
  } catch (e) { return false; }
}

/* ---------------- data helpers ---------------- */
const shopById = (id) => S.data.shops.find((s) => s.shop_id === id);
const ordersOf = (id) => S.data.orders.filter((o) => o.shop_id === id)
  .sort((a, b) => String(a.order_date).localeCompare(String(b.order_date)));
const apptsOf = (id) => S.data.appts.filter((a) => a.shop_id === id && a.status !== 'cancelled')
  .sort((a, b) => String(a.appt_date).localeCompare(String(b.appt_date)));
const liveAppts = () => S.data.appts.filter((a) => a.status !== 'cancelled');

function mondayOf(off) {
  const d = new Date();
  const wd = (d.getDay() + 6) % 7;          // จันทร์ = 0
  d.setDate(d.getDate() - wd + (off || 0) * 7);
  d.setHours(0, 0, 0, 0);
  return d;
}

function metrics() {
  const since = iso(new Date(Date.now() - 30 * 864e5));
  const orders30 = S.data.orders.filter((o) => String(o.order_date) >= since);
  const activeIds = {};
  orders30.forEach((o) => { activeIds[o.shop_id] = true; });
  const active = Object.keys(activeIds).length;
  const ever2 = S.data.shops.filter((s) => ordersOf(s.shop_id).length >= 2).length;
  const ever5 = S.data.shops.filter((s) => ordersOf(s.shop_id).length >= 5).length;
  const revenue30 = orders30.reduce((a, o) => a + Number(o.amount || 0), 0);
  const green = S.data.shops.filter((s) => String(s.brand_group || '').indexOf('ไม่มี') === 0).length;
  const total = S.data.shops.length;
  const late = liveAppts().filter((a) => String(a.appt_date) < today() && a.status === 'planned').length;
  const todayAppts = liveAppts().filter((a) => String(a.appt_date) === today());
  return {
    total, active, ever2, ever5, revenue30, late, todayAppts,
    avg: active ? Math.round(revenue30 / active) : 0,
    greenPct: total ? Math.round((green / total) * 100) : 0,
    reached2Pct: total ? Math.round((ever2 / total) * 100) : 0
  };
}

/* ---------------- write path ---------------- */
function applyLocal(op) {
  const key = op.table, arr = S.data[key], field = IDC[key];
  if (!arr) return;
  if (op.action === 'delete') {
    const i = arr.findIndex((r) => r[field] === op.id);
    if (i >= 0) arr.splice(i, 1);
    return;
  }
  const row = Object.assign({}, op.row);
  const i = arr.findIndex((r) => r[field] === row[field]);
  if (i >= 0) arr[i] = Object.assign({}, arr[i], row); else arr.push(row);
}

async function commit(ops) {
  ops.forEach(applyLocal);
  S.pending = S.pending.concat(ops);
  saveLocal(); render();
  await flush();
}

async function flush() {
  if (!S.pending.length) return;
  setSync('busy');
  const batch = S.pending.slice();
  try {
    const r = await api({ action: 'push', ops: batch });
    if (!r.ok) throw new Error(r.error || 'บันทึกไม่สำเร็จ');
    S.pending = S.pending.filter((o) => batch.indexOf(o) < 0);
    saveLocal(); setSync('ok'); render();
  } catch (e) {
    setSync('err');
    toast('ยังไม่ซิงก์: ' + e.message + ' (จะลองใหม่)', 3200);
  }
}

async function pull(silent) {
  if (!S.pin) return;
  setSync('busy');
  try {
    const r = await api({ action: 'pull' });
    if (!r.ok) throw new Error(r.error || 'โหลดไม่สำเร็จ');
    S.user = r.user; S.data = r.data;
    if (S.pending.length) S.pending.forEach(applyLocal);   // งานที่ยังไม่ซิงก์ต้องไม่หาย
    saveLocal(); setSync('ok');
    if (!silent) render();
    if (S.pending.length) flush();
  } catch (e) { setSync('err'); if (!silent) toast('โหลดข้อมูลไม่สำเร็จ: ' + e.message, 3200); }
}

/* ---------------- views ---------------- */
function shell(inner) {
  const m = metrics();
  return `
  <div class="top">
    <div>
      <h1>Papee CRM</h1>
      <div class="who">${esc(S.user || '')}</div>
    </div>
    <div class="row">
      <span class="sync" id="sync">${S.sync === 'err' ? 'ยังไม่ซิงก์' : 'ซิงก์แล้ว'}</span>
      <button class="btn mini ghost" style="background:transparent;color:#fff;border-color:rgba(255,255,255,.5)" data-act="refresh">↻</button>
    </div>
  </div>
  <div class="wrap">${inner}</div>
  <div class="nav">
    ${navBtn('dash', '📊', 'ภาพรวม')}
    ${navBtn('shops', '🏪', 'ร้านค้า')}
    ${navBtn('appts', '🗓', 'นัดหมาย')}
    ${navBtn('visit', '✍️', 'เยี่ยม')}
    ${navBtn('orders', '🧾', 'ออเดอร์')}
  </div>`;
}
function navBtn(k, ic, label) {
  return `<button class="${S.screen === k ? 'on' : ''}" data-act="nav" data-k="${k}">
    <span class="ic">${ic}</span>${label}</button>`;
}

function viewDash() {
  const m = metrics();
  const lateList = liveAppts().filter((a) => String(a.appt_date) < today() && a.status === 'planned')
    .sort((a, b) => String(a.appt_date).localeCompare(String(b.appt_date))).slice(0, 5);
  const todayList = m.todayAppts;
  return `
  <div class="kpi">
    <div class="b"><b>${m.active}</b><span>ร้าน active (30 วัน)</span></div>
    <div class="b"><b>${m.ever2}</b><span>ถึงออเดอร์ที่ 2</span></div>
    <div class="b"><b>${m.ever5}</b><span>ถึงออเดอร์ที่ 5</span></div>
    <div class="b"><b>${money(m.revenue30)}</b><span>ยอด 30 วัน (บาท)</span></div>
    <div class="b"><b>${m.avg ? money(m.avg) : '—'}</b><span>เฉลี่ย/ร้าน/เดือน</span></div>
    <div class="b"><b>${m.greenPct}%</b><span>ร้านที่ยังไม่มีป้าปี๋</span></div>
  </div>

  <div class="card" style="margin-top:12px">
    <h3>นัดวันนี้ (${todayList.length})</h3>
    ${todayList.length ? todayList.map((a) => apptLine(a, true)).join('') : '<div class="empty">ไม่มีนัดวันนี้</div>'}
  </div>

  <div class="card">
    <h3 style="color:var(--red)">เลยกำหนด (${m.late})</h3>
    ${lateList.length ? lateList.map((a) => apptLine(a)).join('') : '<div class="empty">ไม่มีนัดที่เลยกำหนด</div>'}
  </div>

  <div class="card">
    <h3>ทางลัด</h3>
    <div class="grid2">
      <button class="btn ghost" data-act="addShop">+ เพิ่มร้านใหม่</button>
      <button class="btn ghost" data-act="addAppt">+ นัดเข้าร้าน</button>
    </div>
  </div>`;
}

function apptLine(a, showShop) {
  const s = shopById(a.shop_id) || {};
  const late = String(a.appt_date) < today() && a.status === 'planned';
  return `<div class="item" data-act="editAppt" data-id="${a.appt_id}">
    <div>
      <div class="t">${esc(s.name || '(ไม่พบร้าน)')}</div>
      <div class="s">${thDate(a.appt_date)} · ${esc(a.slot || '')} ${a.purpose ? '· ' + esc(a.purpose) : ''}</div>
    </div>
    <span class="tag ${late ? 'late' : ''}">${late ? 'เลยกำหนด' : String(a.appt_date) === today() ? 'วันนี้' : 'นัดไว้'}</span>
  </div>`;
}

function viewShops() {
  const f = S.filter;
  let list = S.data.shops.slice();
  if (f.q) {
    const q = f.q.toLowerCase();
    list = list.filter((s) => [s.name, s.market, s.phone, s.zone, s.supplier].join(' ').toLowerCase().indexOf(q) >= 0);
  }
  if (f.zone) list = list.filter((s) => s.zone === f.zone);
  if (f.status) list = list.filter((s) => (s.status || 'N') === f.status);
  list.sort((a, b) => String(a.status || 'N').localeCompare(String(b.status || 'N')) || String(a.name).localeCompare(String(b.name)));
  const zones = S.data.settings.zones || [];

  return `
  <input placeholder="ค้นหา ชื่อร้าน / ตลาด / เบอร์ / ผู้ส่ง" value="${esc(f.q)}" data-act="search">
  <div class="row" style="margin:10px 0">
    <select data-act="fzone"><option value="">ทุกโซน</option>
      ${zones.map((z) => `<option ${f.zone === z ? 'selected' : ''}>${esc(z)}</option>`).join('')}
    </select>
    <select data-act="fstat"><option value="">ทุกสถานะ</option>
      ${['A', 'P', 'X', 'N'].map((k) => `<option ${f.status === k ? 'selected' : ''}>${k}</option>`).join('')}
    </select>
    <button class="btn mini" data-act="addShop">+ ร้าน</button>
  </div>
  <div class="list">
    ${list.length ? list.map((s) => shopItem(s)).join('') : '<div class="empty">ยังไม่มีร้าน — เริ่มเพิ่มร้านแรก</div>'}
  </div>
  <div class="hint">ทั้งหมด ${S.data.shops.length} ร้าน · แสดง ${list.length}</div>`;
}

function shopItem(s) {
  const orders = ordersOf(s.shop_id);
  const last = orders.length ? orders[orders.length - 1] : null;
  const st = s.status || 'N';
  return `<div class="item">
    <div style="flex:1" data-act="editShop" data-id="${s.shop_id}">
      <div class="t">${esc(s.name)}</div>
      <div class="s">${esc(s.market || '')}${s.zone ? ' · ' + esc(s.zone) : ''} · <span class="mono">${orders.length}</span> ออเดอร์
        ${last ? ' · ล่าสุด ' + thDate(last.order_date) : ' · ยังไม่เคยสั่ง'}</div>
    </div>
    <span class="tag ${st}">${st}</span>
  </div>`;
}

function viewAppts() {
  const mon = mondayOf(S.weekOff);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(mon); d.setDate(mon.getDate() + i);
    days.push(d);
  }
  const list = liveAppts();
  return `
  <div class="row" style="justify-content:space-between;margin-bottom:10px">
    <button class="btn mini ghost" data-act="week" data-d="-1">‹ ก่อนหน้า</button>
    <b>${thDate(iso(days[0]))} – ${thDate(iso(days[6]))}</b>
    <button class="btn mini ghost" data-act="week" data-d="1">ถัดไป ›</button>
  </div>
  <div class="week">
    ${days.map((d) => {
      const k = iso(d);
      const items = list.filter((a) => String(a.appt_date) === k);
      return `<div class="day ${k === today() ? 'today' : ''}">
        <div class="d">${TH_D[d.getDay()]}</div><div class="n">${d.getDate()}</div>
        ${items.map((a) => {
          const s = shopById(a.shop_id) || {};
          return `<div class="a" data-act="editAppt" data-id="${a.appt_id}"><b>${esc((s.name || '?').slice(0, 14))}</b>${esc(a.slot || '')}</div>`;
        }).join('')}
      </div>`;
    }).join('')}
  </div>
  <button class="btn" style="margin:12px 0" data-act="addAppt">+ นัดเข้าร้าน</button>
  <div class="card">
    <h3>นัดทั้งหมดที่ยังไม่ปิด (${list.filter((a) => a.status === 'planned').length})</h3>
    ${list.filter((a) => a.status === 'planned')
      .sort((a, b) => String(a.appt_date).localeCompare(String(b.appt_date)))
      .map((a) => apptLine(a)).join('') || '<div class="empty">ยังไม่มีนัด</div>'}
  </div>`;
}

function viewVisit() {
  const recent = S.data.visits.slice().sort((a, b) => String(b.visit_date).localeCompare(String(a.visit_date))).slice(0, 8);
  return `
  <div class="card">
    <h3>บันทึกการเยี่ยม</h3>
    <label>เลือกร้าน (พิมพ์ค้นหา)</label>
    <input id="vshop" placeholder="ชื่อร้าน…" data-act="vsearch">
    <div id="vlist" class="list" style="margin-top:8px"></div>
  </div>
  <div class="card">
    <h3>เยี่ยมล่าสุด</h3>
    ${recent.length ? recent.map((v) => {
      const s = shopById(v.shop_id) || {};
      return `<div class="item"><div><div class="t">${esc(s.name || '?')}</div>
        <div class="s">${thDate(v.visit_date)} · ${esc(resultLabel(v.result))} ${v.note ? '· ' + esc(v.note) : ''}</div></div></div>`;
    }).join('') : '<div class="empty">ยังไม่มีการเยี่ยม</div>'}
  </div>`;
}
function resultLabel(r) {
  return ({ order: 'สั่งของ', no_order: 'ยังไม่สั่ง', closed: 'ปิด/ไม่เอา' })[r] || r || '-';
}

function viewOrders() {
  const list = S.data.orders.slice().sort((a, b) => String(b.order_date).localeCompare(String(a.order_date))).slice(0, 40);
  return `
  <button class="btn" style="margin-bottom:12px" data-act="addOrder">+ บันทึกออเดอร์</button>
  <div class="list">
    ${list.length ? list.map((o) => {
      const s = shopById(o.shop_id) || {};
      return `<div class="item">
        <div style="flex:1" data-act="editOrder" data-id="${o.order_id}">
          <div class="t">${esc(s.name || '?')} <span class="tag">ครั้งที่ ${esc(o.seq || '?')}</span></div>
          <div class="s">${thDate(o.order_date)} · ${money(o.qty)} ก้อน · <b>${money(o.amount)} ฿</b></div>
        </div>
        <button class="btn mini ghost" data-act="editOrder" data-id="${o.order_id}">แก้</button>
      </div>`;
    }).join('') : '<div class="empty">ยังไม่มีออเดอร์</div>'}
  </div>`;
}

/* ---------------- modal ---------------- */
function openSheet(html) {
  let w = $('#sheetwrap');
  if (!w) {
    w = document.createElement('div');
    w.id = 'sheetwrap'; w.className = 'sheet';
    w.innerHTML = '<div class="p" id="sheetp"></div>';
    document.body.appendChild(w);
    w.addEventListener('click', (e) => { if (e.target === w) closeSheet(); });
  }
  $('#sheetp').innerHTML = html;
  w.classList.add('on');
}
function closeSheet() {
  const w = $('#sheetwrap'); if (w) w.classList.remove('on');
}

function shopForm(s) {
  s = s || {};
  const opt = (arr, v) => arr.map((x) => `<option ${String(v) === x ? 'selected' : ''}>${x}</option>`).join('');
  const zones = S.data.settings.zones || [];
  return `
  <div class="h"><b>${s.shop_id ? 'แก้ไขร้าน' : 'เพิ่มร้านใหม่'}</b><button class="x" data-act="close">✕</button></div>
  <label>ชื่อร้าน *</label><input id="f_name" value="${esc(s.name || '')}">
  <div class="grid2">
    <div><label>ตลาด/พื้นที่</label><input id="f_market" value="${esc(s.market || '')}"></div>
    <div><label>โซน</label><select id="f_zone">${opt([''].concat(zones), s.zone)}</select></div>
  </div>
  <div class="grid2">
    <div><label>เบอร์โทร</label><input id="f_phone" inputmode="tel" value="${esc(s.phone || '')}"></div>
    <div><label>เวลาที่เข้าได้</label><input id="f_best" value="${esc(s.best_time || '')}"></div>
  </div>
  <div class="grid2">
    <div><label>ประเภทร้าน</label><select id="f_type">${opt(['', 'ของชำ', 'ของฝาก', 'ร้านอาหาร', 'ตลาดสด', 'แผงลอย', 'อื่นๆ'], s.type)}</select></div>
    <div><label>ลูกค้าส่วนใหญ่</label><select id="f_cust">${opt(['', 'แม่บ้านในชุมชน', 'คนทำงาน', 'นักท่องเที่ยว', 'ร้านอาหาร/แผงลอย', 'คละกัน', 'อื่นๆ'], s.customer_type)}</select></div>
  </div>
  <label>ขายแบรนด์อะไรบ้าง</label><input id="f_brands" value="${esc(s.brands || '')}">
  <div class="grid2">
    <div><label>สถานะสรุป</label><select id="f_brandgrp">${opt(['', 'ไม่มีป้าปี๋', 'ป้าปี๋-เรา', 'ป้าปี๋-โรงนอก', 'ป้าปี๋-ทั้งสอง'], s.brand_group)}</select></div>
    <div><label>สถานะร้าน</label><select id="f_status">${opt(['N', 'A', 'P', 'X'], s.status || 'N')}</select></div>
  </div>
  <div class="grid2">
    <div><label>ซื้อจากใคร</label><input id="f_supplier" value="${esc(s.supplier || '')}"></div>
    <div><label>ส่ง/สัปดาห์</label><input id="f_freq" inputmode="numeric" value="${esc(s.supplier_freq || '')}"></div>
  </div>
  <div class="grid2">
    <div><label>ราคาที่ซื้อ (บาท)</label><input id="f_buy" inputmode="decimal" value="${esc(s.buy_price || '')}"></div>
    <div><label>น้ำหนัก/หน่วย (ก.)</label><input id="f_weight" inputmode="numeric" value="${esc(s.weight_g || '')}"></div>
  </div>
  <div class="grid2">
    <div><label>ขายออก (บาท)</label><input id="f_sell" inputmode="decimal" value="${esc(s.sell_price || '')}"></div>
    <div><label>ขายได้/สัปดาห์</label><input id="f_vel" inputmode="numeric" value="${esc(s.velocity_wk || '')}"></div>
  </div>
  <label>สินค้าป้าปี๋ที่มี</label><input id="f_prod" value="${esc(s.products_pj || '')}">
  <label>ปัญหา/ข้อสังเกต</label><textarea id="f_note">${esc(s.note || '')}</textarea>
  <div class="f">
    ${s.shop_id ? '<button class="btn danger" data-act="delShop" data-id="' + s.shop_id + '">ลบร้าน</button>' : ''}
    <button class="btn" data-act="saveShop" data-id="${s.shop_id || ''}">บันทึก</button>
  </div>`;
}

function apptForm(a, presetShop) {
  a = a || {};
  const shops = S.data.shops.slice().sort((x, y) => String(x.name).localeCompare(String(y.name)));
  return `
  <div class="h"><b>${a.appt_id ? 'แก้ไขนัด' : 'นัดเข้าร้าน'}</b><button class="x" data-act="close">✕</button></div>
  <label>ร้าน *</label>
  <select id="a_shop">${shops.map((s) => `<option value="${s.shop_id}" ${(a.shop_id || presetShop) === s.shop_id ? 'selected' : ''}>${esc(s.name)}${s.market ? ' — ' + esc(s.market) : ''}</option>`).join('')}</select>
  <div class="grid2">
    <div><label>วันที่ *</label><input id="a_date" type="date" value="${esc(a.appt_date || today())}"></div>
    <div><label>ช่วงเวลา</label><select id="a_slot">${['เช้า', 'กลางวัน', 'บ่าย', 'เย็น'].map((x) => `<option ${a.slot === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
  </div>
  <label>วัตถุประสงค์</label>
  <select id="a_purpose">${['ติดตาม', 'ส่งของ', 'เก็บเงิน', 'นำเสนอ', 'ดูแลหลังการขาย', 'อื่นๆ'].map((x) => `<option ${a.purpose === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
  <label>หมายเหตุ</label><textarea id="a_note">${esc(a.note || '')}</textarea>
  <div class="f">
    ${a.appt_id ? '<button class="btn danger" data-act="delAppt" data-id="' + a.appt_id + '">ลบนัด</button>' : ''}
    ${a.appt_id ? '<button class="btn ghost" data-act="doneAppt" data-id="' + a.appt_id + '">ทำแล้ว</button>' : ''}
    <button class="btn" data-act="saveAppt" data-id="${a.appt_id || ''}">บันทึก</button>
  </div>`;
}

function orderForm(o, presetShop) {
  o = o || {};
  const shops = S.data.shops.slice().sort((x, y) => String(x.name).localeCompare(String(y.name)));
  return `
  <div class="h"><b>${o.order_id ? 'แก้ไขออเดอร์' : 'บันทึกออเดอร์'}</b><button class="x" data-act="close">✕</button></div>
  <label>ร้าน *</label>
  <select id="o_shop">${shops.map((s) => `<option value="${s.shop_id}" ${(o.shop_id || presetShop) === s.shop_id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
  <div class="grid2">
    <div><label>วันที่</label><input id="o_date" type="date" value="${esc(o.order_date || today())}"></div>
    <div><label>จำนวน (ก้อน)</label><input id="o_qty" inputmode="numeric" value="${esc(o.qty || '')}"></div>
  </div>
  <label>ยอดเงิน (บาท)</label><input id="o_amount" inputmode="decimal" value="${esc(o.amount || '')}">
  <label>หมายเหตุ</label><input id="o_note" value="${esc(o.note || '')}">
  <div class="f">
    ${o.order_id ? '<button class="btn danger" data-act="delOrder" data-id="' + o.order_id + '">ลบ</button>' : ''}
    <button class="btn" data-act="saveOrder" data-id="${o.order_id || ''}">บันทึก</button>
  </div>`;
}

function visitForm(shopId) {
  const s = shopById(shopId);
  return `
  <div class="h"><b>เยี่ยม: ${esc(s ? s.name : '')}</b><button class="x" data-act="close">✕</button></div>
  <div class="grid2">
    <div><label>วันที่</label><input id="v_date" type="date" value="${today()}"></div>
    <div><label>ผลการเยี่ยม</label><select id="v_result">
      <option value="order">สั่งของ</option><option value="no_order">ยังไม่สั่ง</option><option value="closed">ปิด/ไม่เอา</option>
    </select></div>
  </div>
  <label>บันทึก</label><textarea id="v_note" placeholder="ปัญหาที่เจอ / สิ่งที่ตกลง"></textarea>
  <label>นัดครั้งถัดไป (ถ้ามี)</label><input id="v_next" type="date">
  <div class="f"><button class="btn" data-act="saveVisit" data-id="${shopId}">บันทึกการเยี่ยม</button></div>`;
}

/* ---------------- actions ---------------- */
function findShop(id) { return S.data.shops.find((s) => s.shop_id === id); }

const ACT = {
  nav: (el) => { S.screen = el.dataset.k; closeSheet(); render(); window.scrollTo(0, 0); },
  refresh: async () => { await pull(); toast('อัปเดตแล้ว'); },
  close: () => closeSheet(),

  addShop: () => openSheet(shopForm(null)),
  editShop: (el) => openSheet(shopForm(findShop(el.dataset.id))),
  saveShop: async (el) => {
    const g = (id) => ($('#' + id) ? $('#' + id).value.trim() : '');
    const name = g('f_name');
    if (!name) return toast('ต้องใส่ชื่อร้าน');
    const existing = el.dataset.id ? findShop(el.dataset.id) : null;
    const row = Object.assign({}, existing || {}, {
      shop_id: el.dataset.id || '',
      name, market: g('f_market'), zone: g('f_zone'), phone: g('f_phone'), best_time: g('f_best'),
      type: g('f_type'), customer_type: g('f_cust'), brands: g('f_brands'),
      supplier: g('f_supplier'), supplier_freq: g('f_freq'),
      buy_price: g('f_buy'), weight_g: g('f_weight'), sell_price: g('f_sell'), velocity_wk: g('f_vel'),
      products_pj: g('f_prod'), brand_group: g('f_brandgrp'), status: g('f_status'), note: g('f_note')
    });
    if (!row.shop_id) row.shop_id = PREFIX.shops + '_' + Date.now().toString(36);
    closeSheet();
    await commit([{ table: 'shops', action: 'upsert', row }]);
    toast('บันทึกร้านแล้ว');
  },
  delShop: async (el) => {
    if (!confirm('ลบร้านนี้? (ออเดอร์/นัดที่เกี่ยวข้องจะยังอยู่)')) return;
    closeSheet();
    await commit([{ table: 'shops', action: 'delete', id: el.dataset.id }]);
    toast('ลบแล้ว');
  },

  addAppt: () => openSheet(apptForm(null, null)),
  editAppt: (el) => openSheet(apptForm(S.data.appts.find((a) => a.appt_id === el.dataset.id))),
  saveAppt: async (el) => {
    const g = (id) => ($('#' + id) ? $('#' + id).value : '');
    if (!g('a_shop')) return toast('ยังไม่มีร้านให้เลือก');
    const row = {
      appt_id: el.dataset.id || '',
      shop_id: g('a_shop'), appt_date: g('a_date'), slot: g('a_slot'),
      purpose: g('a_purpose'), status: 'planned', note: g('a_note').trim(), by: S.user
    };
    if (!row.appt_id) row.appt_id = PREFIX.appts + '_' + Date.now().toString(36);
    closeSheet();
    await commit([{ table: 'appts', action: 'upsert', row }]);
    toast('บันทึกนัดแล้ว');
  },
  doneAppt: async (el) => {
    const a = S.data.appts.find((x) => x.appt_id === el.dataset.id);
    if (!a) return;
    closeSheet();
    await commit([{ table: 'appts', action: 'upsert', row: Object.assign({}, a, { status: 'done' }) }]);
    toast('ปิดนัดแล้ว');
  },
  delAppt: async (el) => {
    if (!confirm('ลบนัดนี้?')) return;
    closeSheet();
    await commit([{ table: 'appts', action: 'delete', id: el.dataset.id }]);
  },
  week: (el) => { S.weekOff += Number(el.dataset.d); render(); },

  addOrder: () => openSheet(orderForm(null, null)),
  editOrder: (el) => openSheet(orderForm(S.data.orders.find((o) => o.order_id === el.dataset.id))),
  saveOrder: async (el) => {
    const g = (id) => ($('#' + id) ? $('#' + id).value : '');
    const shopId = g('o_shop'); if (!shopId) return toast('ยังไม่มีร้านให้เลือก');
    const existing = el.dataset.id ? S.data.orders.find((o) => o.order_id === el.dataset.id) : null;
    const seq = existing ? existing.seq : (ordersOf(shopId).length + 1);
    const row = {
      order_id: el.dataset.id || '',
      shop_id: shopId, order_date: g('o_date'), seq,
      qty: Number(g('o_qty') || 0), amount: Number(g('o_amount') || 0),
      note: g('o_note').trim(), by: S.user
    };
    if (!row.order_id) row.order_id = PREFIX.orders + '_' + Date.now().toString(36);
    closeSheet();
    await commit([{ table: 'orders', action: 'upsert', row }]);
    toast('บันทึกออเดอร์ครั้งที่ ' + seq);
  },
  delOrder: async (el) => {
    if (!confirm('ลบออเดอร์นี้?')) return;
    closeSheet();
    await commit([{ table: 'orders', action: 'delete', id: el.dataset.id }]);
  },

  saveVisit: async (el) => {
    const g = (id) => ($('#' + id) ? $('#' + id).value : '');
    const shopId = el.dataset.id;
    const ops = [{
      table: 'visits', action: 'upsert',
      row: {
        visit_id: PREFIX.visits + '_' + Date.now().toString(36),
        shop_id: shopId, visit_date: g('v_date'), result: g('v_result'),
        note: g('v_note').trim(), next_visit_date: g('v_next') || '', by: S.user
      }
    }];
    if (g('v_next')) {
      ops.push({
        table: 'appts', action: 'upsert',
        row: {
          appt_id: PREFIX.appts + '_' + (Date.now() + 1).toString(36),
          shop_id: shopId, appt_date: g('v_next'), slot: 'เช้า', purpose: 'ติดตาม',
          status: 'planned', note: 'นัดจากการเยี่ยม', by: S.user
        }
      });
    }
    const res = g('v_result');
    if (res === 'order') {
      const sum = prompt('ยอดออเดอร์ครั้งนี้ (บาท) — เว้นว่างถ้ายังไม่รู้', '');
      ops.push({
        table: 'orders', action: 'upsert',
        row: {
          order_id: PREFIX.orders + '_' + (Date.now() + 2).toString(36),
          shop_id: shopId, order_date: g('v_date'), seq: ordersOf(shopId).length + 1,
          qty: 0, amount: Number(sum || 0), note: 'จากบันทึกการเยี่ยม', by: S.user
        }
      });
    }
    closeSheet();
    await commit(ops);
    toast('บันทึกการเยี่ยมแล้ว');
    S.screen = 'dash'; render();
  }
};

/* ---------------- events ---------------- */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = ACT[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  fn(el, e);
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (!el.dataset) return;
  if (el.dataset.act === 'search') { S.filter.q = el.value; render();
    const again = $('input[data-act="search"]'); if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); } }
  if (el.dataset.act === 'vsearch') {
    const q = el.value.trim().toLowerCase();
    const box = $('#vlist'); if (!box) return;
    const hits = S.data.shops.filter((s) => [s.name, s.market, s.phone].join(' ').toLowerCase().indexOf(q) >= 0).slice(0, 8);
    box.innerHTML = hits.map((s) => `<div class="item" data-act="pickShop" data-id="${s.shop_id}">
      <div><div class="t">${esc(s.name)}</div><div class="s">${esc(s.market || '')} ${s.phone ? '· ' + esc(s.phone) : ''}</div></div></div>`).join('')
      || '<div class="empty">ไม่พบร้าน</div>';
  }
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.act === 'fzone') { S.filter.zone = el.value; render(); }
  if (el.dataset.act === 'fstat') { S.filter.status = el.value; render(); }
  if (el.dataset.act === 'pickShop') { openSheet(visitForm(el.value)); }
});

ACT.pickShop = (el) => openSheet(visitForm(el.dataset.id));

/* ---------------- router ---------------- */
function render() {
  const app = $('#app');
  if (!S.pin || !S.user) { app.innerHTML = loginView(); return; }
  const m = metrics();
  let inner = '';
  if (S.screen === 'dash') inner = viewDash();
  else if (S.screen === 'shops') inner = viewShops();
  else if (S.screen === 'appts') inner = viewAppts();
  else if (S.screen === 'visit') inner = viewVisit();
  else if (S.screen === 'orders') inner = viewOrders();
  app.innerHTML = shell(inner);
}

function loginView() {
  return `<div class="login">
    <div class="logo">ป้าปี๋</div>
    <div class="hint">Papee Sales CRM — ใส่ PIN เพื่อเข้าใช้งาน</div>
    <input id="pin" class="pin" inputmode="numeric" maxlength="6" placeholder="••••">
    <button class="btn" style="margin-top:14px" data-act="login">เข้าใช้งาน</button>
    <div class="hint">PIN ตั้งค่าได้ในแท็บ settings ของ Google Sheet<br>(แถว user1_pin / user2_pin)</div>
  </div>`;
}
ACT.login = async () => {
  const pin = ($('#pin') || {}).value;
  if (!pin) return toast('ใส่ PIN ก่อน');
  S.pin = String(pin).trim();
  setSync('busy');
  try {
    const r = await api({ action: 'pull' });
    if (!r.ok) throw new Error(r.error || 'PIN ไม่ถูกต้อง');
    S.user = r.user; S.data = r.data; S.screen = 'dash'; saveLocal(); setSync('ok'); render();
    toast('ยินดีต้อนรับ ' + S.user);
  } catch (e) {
    S.pin = null; setSync('err'); toast('เข้าไม่ได้: ' + e.message, 3000);
  }
};

/* ---------------- boot ---------------- */
(async function boot() {
  if (loadLocal()) { render(); pull(true); }
  else render();
  setInterval(() => { if (S.pin && S.pending.length) flush(); }, 20000);
  window.addEventListener('online', () => { if (S.pin) pull(true); });
  if ('serviceWorker' in navigator) { /* PWA ภายหลัง */ }
})();
