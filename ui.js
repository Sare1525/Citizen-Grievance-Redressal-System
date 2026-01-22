// --- Config ---
const API = "http://127.0.0.1:4000";
let token = "";
let role = "";
let lang = localStorage.getItem("lang") || "en";
let theme = localStorage.getItem("theme") || "dark";

// --- i18n dictionary ---
const t = {
  en: { login: "Login", signup: "Sign up", emailOrUser: "Email or Username", password: "Password", submitComplaint: "Submit complaint", trackComplaint: "Track complaint", updateStatus: "Update status", analytics: "Analytics", exportCSV: "Export CSV", logout: "Logout", type: "Type", description: "Description", anonymous: "Submit anonymously", submit: "Submit", back: "Back", complaintId: "Complaint ID", status: "Status", note: "Note", update: "Update", created: "Created", history: "History", healthOk: "All systems operational", healthFail: "Service issue detected", theme: "Theme" },
  es: { login: "Iniciar sesión", signup: "Registrarse", emailOrUser: "Correo o usuario", password: "Contraseña", submitComplaint: "Presentar queja", trackComplaint: "Rastrear queja", updateStatus: "Actualizar estado", analytics: "Analítica", exportCSV: "Exportar CSV", logout: "Cerrar sesión", type: "Tipo", description: "Descripción", anonymous: "Enviar anónimamente", submit: "Enviar", back: "Atrás", complaintId: "ID de queja", status: "Estado", note: "Nota", update: "Actualizar", created: "Creado", history: "Historial", healthOk: "Todos los sistemas operativos", healthFail: "Problema de servicio detectado", theme: "Tema" },
  fr: { login: "Connexion", signup: "S'inscrire", emailOrUser: "Email ou nom d'utilisateur", password: "Mot de passe", submitComplaint: "Soumettre une plainte", trackComplaint: "Suivre une plainte", updateStatus: "Mettre à jour le statut", analytics: "Analytique", exportCSV: "Exporter CSV", logout: "Se déconnecter", type: "Type", description: "Description", anonymous: "Soumettre anonymement", submit: "Soumettre", back: "Retour", complaintId: "ID de plainte", status: "Statut", note: "Note", update: "Mettre à jour", created: "Créé", history: "Historique", healthOk: "Tous les systèmes opérationnels", healthFail: "Problème de service détecté", theme: "Thème" },
  ta: { login: "உள்நுழை", signup: "பதிவு செய்", emailOrUser: "மின்னஞ்சல் அல்லது பயனர் பெயர்", password: "கடவுச்சொல்", submitComplaint: "புகார் சமர்ப்பிக்கவும்", trackComplaint: "புகாரை பின்தொடரவும்", updateStatus: "நிலையைப் புதுப்பிக்கவும்", analytics: "பகுப்பாய்வு", exportCSV: "CSV ஏற்றுமதி", logout: "வெளியேறு", type: "வகை", description: "விளக்கம்", anonymous: "அடையாளம் தெரியாமல் சமர்ப்பிக்கவும்", submit: "சமர்ப்பிக்கவும்", back: "பின் செல்ல", complaintId: "புகார் ஐடி", status: "நிலை", note: "குறிப்பு", update: "புதுப்பிக்கவும்", created: "உருவாக்கப்பட்டது", history: "வரலாறு", healthOk: "அனைத்து அமைப்புகளும் இயங்குகின்றன", healthFail: "சேவை சிக்கல் கண்டறியப்பட்டது", theme: "தீம்" }
};

// --- i18n apply ---
function i18n() {
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const key = el.getAttribute("data-i18n");
    el.textContent = (t[lang] && t[lang][key]) || el.textContent;
  });
  const select = document.getElementById("lang-select");
  if (select) select.value = lang;
}

// --- Theme ---
function applyTheme() {
  document.documentElement.setAttribute("data-theme", theme);
  const sel = document.getElementById("theme-select");
  if (sel) sel.value = theme;
}
function changeTheme(value) {
  theme = value;
  localStorage.setItem("theme", theme);
  applyTheme();
}

// --- API helper ---
async function api(path, options = {}) {
  const headers = options.headers || {};
  if (token) headers["Authorization"] = "Bearer " + token;
  if (options.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  const res = await fetch(API + path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// --- Session ---
function restoreSession() {
  token = localStorage.getItem("jwt") || "";
  role = localStorage.getItem("role") || "";
  lang = localStorage.getItem("lang") || "en";
  theme = localStorage.getItem("theme") || "dark";
  i18n(); applyTheme();
  const badge = document.getElementById("dash-token");
  if (badge) badge.textContent = token ? `Authenticated as ${role}` : "Not authenticated";
  if (!token && window.location.pathname.includes("dashboard")) window.location.href = "login.html";
  applyRoleVisibility();
  showHealth();
}

// --- Role-based visibility ---
function applyRoleVisibility() {
  const citizenOnly = document.querySelectorAll(".citizen-only");
  const staffOnly = document.querySelectorAll(".staff-only");
  citizenOnly.forEach(el => el.style.display = (role === "citizen") ? "block" : "none");
  staffOnly.forEach(el => el.style.display = (role === "official" || role === "admin") ? "block" : "none");
}

// --- Language change ---
function changeLang(value) {
  lang = value;
  localStorage.setItem("lang", lang);
  i18n();
}

// --- Health banner ---
async function showHealth() {
  const el = document.getElementById("health");
  if (!el) return;
  try {
    await api("/health");
    el.textContent = t[lang].healthOk;
    el.className = "health ok";
  } catch {
    el.textContent = t[lang].healthFail;
    el.className = "health fail";
  }
}

// --- Auth ---
async function signup() {
  const username = document.getElementById("su-user")?.value.trim();
  const password = document.getElementById("su-pass")?.value.trim();
  const roleSel = document.getElementById("su-role")?.value || "citizen";
  const out = document.getElementById("su-msg");
  if (!username || !password) { out.textContent = "Enter username and password."; return; }
  try {
    const data = await api("/auth/signup", { method: "POST", body: JSON.stringify({ username, password, role: roleSel }) });
    out.textContent = `Account created. Auto email: ${data.email}`;
    setTimeout(() => window.location.href = "login.html", 600);
  } catch (err) {
    out.textContent = err.message;
  }
}

async function login() {
  const idf = document.getElementById("li-user")?.value.trim();
  const password = document.getElementById("li-pass")?.value.trim();
  const out = document.getElementById("li-msg");
  if (!idf || !password) { out.textContent = "Enter credentials."; return; }
  try {
    const data = await api("/auth/login", { method: "POST", body: JSON.stringify({ username: idf, email: idf, password }) });
    token = data.token; role = data.role;
    localStorage.setItem("jwt", token);
    localStorage.setItem("role", role);
    window.location.href = "dashboard.html";
  } catch (err) {
    out.textContent = err.message;
  }
}

function logout() {
  localStorage.removeItem("jwt");
  localStorage.removeItem("role");
  token = ""; role = "";
  window.location.href = "login.html";
}

// --- Submit complaint + attachments ---
async function submitComplaint() {
  const type = document.getElementById("co-type")?.value;
  const description = document.getElementById("co-desc")?.value;
  const anonymous = document.getElementById("co-anon")?.checked;
  const out = document.getElementById("co-msg");
  const files = document.getElementById("co-files")?.files || [];
  if (!description || description.length < 10) { out.textContent = "Description must be at least 10 characters."; return; }
  try {
    const data = await api("/api/complaints", { method: "POST", body: JSON.stringify({ type, description, anonymous }) });
    out.textContent = `Created: ${data.id}`;
    for (const f of files) {
      const fd = new FormData();
      fd.append("file", f);
      const res = await fetch(API + `/api/complaints/${data.id}/attachments`, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token },
        body: fd
      });
      if (!res.ok) throw new Error("Attachment upload failed");
    }
  } catch (err) {
    out.textContent = err.message;
  }
}

// --- Track complaint ---
async function trackComplaint() {
  const id = document.getElementById("tr-id")?.value.trim();
  const out = document.getElementById("tr-result");
  if (!id) { out.textContent = "Enter a complaint ID."; return; }
  try {
    const data = await api("/api/complaints/" + id);
    renderComplaint(data, out);
  } catch (err) {
    out.textContent = err.message;
  }
}

function renderComplaint(c, container) {
  const badge = s => `<span class="badge ${s}">${s}</span>`;
  const atts = (c.attachments || []).map((a, i) => {
    const isImg = /\.(png|jpg|jpeg|gif)$/i.test(a.original);
    return isImg
      ? `<div class="att" style="--i:${i+1}"><img src="${API}${a.url}" alt="${a.original}"><small>${a.original}</small></div>`
      : `<div class="att" style="--i:${i+1}"><a href="${API}${a.url}" target="_blank">${a.original}</a></div>`;
  }).join("");
  const hist = (c.history || []).map((h, i) => `
    <div class="timeline-item" style="--i:${i+1}">
      ${badge(h.status)} <small>${h.updated}</small>
      <div class="note">${h.note || ""}</div>
      <div class="by">by ${h.by}</div>
    </div>
  `).join("");

  container.innerHTML = `
    <div class="comp">
      <div><b>ID:</b> ${c.id}</div>
      <div><b>Type:</b> ${c.type}</div>
      <div><b>Status:</b> ${badge(c.status)}</div>
      <div><b>Created:</b> ${c.created}</div>
      <div><b>Description:</b> ${c.description}</div>
      <h4>${t[lang].history}</h4>
      <div class="timeline">${hist}</div>
      <h4>Attachments</h4>
      <div class="atts">${atts || "<small>No attachments</small>"}</div>
    </div>
  `;
}

// --- Update status (localized email via lang) ---
async function updateStatus() {
  const id = document.getElementById("ad-id")?.value.trim();
  const status = document.getElementById("ad-status")?.value;
  const note = document.getElementById("ad-note")?.value;
  const out = document.getElementById("ad-msg");
  if (!id) { out.textContent = "Enter complaint ID."; return; }
  try {
    await api(`/api/complaints/${id}/status?lang=${lang}`, { method: "PATCH", body: JSON.stringify({ status, note, lang }) });
    out.textContent = "Updated.";
  } catch (err) {
    out.textContent = err.message;
  }
}

// --- Analytics charts (type + status) ---
async function loadCharts() {
  const typeCanvas = document.getElementById("chart-type")?.getContext("2d");
  const statusCanvas = document.getElementById("chart-status")?.getContext("2d");
  if (!typeCanvas && !statusCanvas) return;

  try {
    const typeCounts = await api("/api/analytics");
    const statusCounts = await api("/api/analytics/status");

    if (typeCanvas) {
      new Chart(typeCanvas, {
        type: "bar",
        data: {
          labels: Object.keys(typeCounts),
          datasets: [{
            label: "Complaints by type",
            data: Object.values(typeCounts),
            backgroundColor: ["#60a5fa","#34d399","#fbbf24","#a78bfa","#f87171"]
          }]
        },
        options: {
          animation: { duration: 1200, easing: "easeOutQuart" },
          plugins: { legend: { display: false } },
          scales: { y: { beginAtZero: True, ticks: { precision: 0 } } }
        }
      });
    }

    if (statusCanvas) {
      new Chart(statusCanvas, {
        type: "doughnut",
        data: {
          labels: Object.keys(statusCounts),
          datasets: [{
            label: "Status distribution",
            data: Object.values(statusCounts),
            backgroundColor: ["#60a5fa","#fbbf24","#a78bfa","#34d399","#f87171"]
          }]
        },
        options: {
          animation: { duration: 1200, easing: "easeOutQuart" },
          plugins: { legend: { position: "bottom" } }
        }
      });
    }
  } catch (err) {
    console.error("Analytics error:", err);
    alert("Analytics failed: " + err.message);
  }
}

// --- Export CSV/JSON ---
async function exportComplaints(fmt = "csv") {
  try {
    const res = await fetch(API + `/api/export?format=${fmt}`, { headers: { "Authorization": "Bearer " + token } });
    if (!res.ok) throw new Error("Export failed");
    if (fmt === "json") {
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      downloadBlob(blob, "complaints.json");
    } else {
      const blob = await res.blob();
      downloadBlob(blob, "complaints.csv");
    }
  } catch (err) {
    alert(err.message);
  }
}
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

// Expose for inline handlers
window.changeLang = changeLang;
window.changeTheme = changeTheme;
window.signup = signup;
window.login = login;
window.logout = logout;
window.submitComplaint = submitComplaint;
window.trackComplaint = trackComplaint;
window.updateStatus = updateStatus;
window.loadCharts = loadCharts;
window.exportComplaints = exportComplaints;
window.restoreSession = restoreSession;