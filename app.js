// ─── Helpers ──────────────────────────────────────────────────────────────────

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function fmtTime(isoStr) {
  if (!isoStr) return "—";
  return new Date(isoStr).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function fmtMins(mins) {
  if (!mins && mins !== 0) return "—";
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return h > 0 ? `${h}h ${m.toString().padStart(2, "0")}min` : `${m}min`;
}

function minutesSince(isoStr) {
  if (!isoStr) return Infinity;
  return (Date.now() - new Date(isoStr).getTime()) / 60000;
}

// ─── Status logic ─────────────────────────────────────────────────────────────
// active  : last_seen < 8 min ago
// idle    : 8–30 min
// offline : > 30 min

function getStatus(rec) {
  const mins = minutesSince(rec.last_seen);
  if (mins < 8)  return { label: "Online",       cls: "status-online"  };
  if (mins < 30) return { label: "Ocioso",        cls: "status-idle"    };
  return           { label: "Desconectado",        cls: "status-offline" };
}

// ─── Fetch from Firebase ──────────────────────────────────────────────────────

async function fetchEmployees(dateISO) {
  const auth = FIREBASE_SECRET ? `?auth=${FIREBASE_SECRET}` : "";
  const url  = `${FIREBASE_URL}/employees.json${auth}`;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Firebase ${resp.status}`);
  const all = await resp.json();
  if (!all) return [];

  return Object.entries(all)
    .map(([id, days]) => {
      const rec = days?.[dateISO];
      return rec ? { id, ...rec } : null;
    })
    .filter(Boolean);
}

// ─── Render ───────────────────────────────────────────────────────────────────

function renderApps(apps) {
  if (!apps || Object.keys(apps).length === 0) return '<span class="no-data">—</span>';
  return Object.entries(apps)
    .slice(0, 5)
    .map(([app, mins]) =>
      `<span class="app-chip">${app} <b>${Math.round(mins)}m</b></span>`
    )
    .join(" ");
}

function renderBar(activeMins) {
  const workdayMins = WORKDAY_HOURS * 60;
  const pct = Math.min(100, Math.round((activeMins / workdayMins) * 100));
  const color = pct >= 70 ? "#22c55e" : pct >= 40 ? "#f59e0b" : "#ef4444";
  return `
    <div class="bar-wrap" title="${pct}% do expediente">
      <div class="bar-fill" style="width:${pct}%;background:${color}"></div>
      <span class="bar-label">${pct}%</span>
    </div>`;
}

function renderTable(records) {
  const tbody = document.getElementById("table-body");
  if (records.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="empty">Nenhum dado para esta data.</td></tr>';
    return;
  }

  // Sort: online first, then idle, then offline — then by name
  const order = { "status-online": 0, "status-idle": 1, "status-offline": 2 };
  records.sort((a, b) => {
    const sa = order[getStatus(a).cls];
    const sb = order[getStatus(b).cls];
    return sa !== sb ? sa - sb : a.name.localeCompare(b.name);
  });

  tbody.innerHTML = records.map(rec => {
    const st = getStatus(rec);
    return `
      <tr>
        <td class="col-name">${rec.name || rec.id}</td>
        <td><span class="status-badge ${st.cls}">${st.label}</span></td>
        <td>${fmtTime(rec.session_start)}</td>
        <td>${fmtTime(rec.last_seen)}</td>
        <td>${fmtMins(rec.active_minutes)}</td>
        <td>${fmtMins(rec.idle_minutes)}</td>
        <td>${renderBar(rec.active_minutes || 0)}</td>
        <td>${renderApps(rec.apps)}</td>
      </tr>`;
  }).join("");
}

function renderSummary(records) {
  let online = 0, idle = 0, offline = 0;
  records.forEach(r => {
    const s = getStatus(r).cls;
    if (s === "status-online")  online++;
    else if (s === "status-idle")   idle++;
    else                             offline++;
  });
  document.getElementById("total-count").textContent   = records.length;
  document.getElementById("online-count").textContent  = online;
  document.getElementById("idle-count").textContent    = idle;
  document.getElementById("offline-count").textContent = offline;
}

// ─── Main load ────────────────────────────────────────────────────────────────

async function loadData() {
  const picker  = document.getElementById("date-picker");
  const dateISO = picker.value || todayISO();
  picker.value  = dateISO;

  document.getElementById("table-body").innerHTML =
    '<tr><td colspan="8" class="empty">Carregando...</td></tr>';

  try {
    const records = await fetchEmployees(dateISO);
    renderTable(records);
    renderSummary(records);
    document.getElementById("last-refresh").textContent =
      "Última atualização: " + new Date().toLocaleTimeString("pt-BR");
  } catch (e) {
    document.getElementById("table-body").innerHTML =
      `<tr><td colspan="8" class="empty error">Erro ao carregar dados: ${e.message}</td></tr>`;
    console.error(e);
  }
}

// ─── Init ─────────────────────────────────────────────────────────────────────

document.addEventListener("DOMContentLoaded", () => {
  const picker = document.getElementById("date-picker");
  picker.value = todayISO();
  picker.max   = todayISO();
  picker.addEventListener("change", loadData);

  loadData();
  setInterval(loadData, 60_000);  // auto-refresh every 60s
});
