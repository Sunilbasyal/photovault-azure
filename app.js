// ===============================
// PhotoVault - Photo Only (IDB)
// ===============================

const LS_USERS = "pv_users";
const LS_SESSION = "pv_session";

/* ---------- Helpers ---------- */

function uuid(){
  return crypto.randomUUID();
}

function load(key, fallback){
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function save(key, val){
  localStorage.setItem(key, JSON.stringify(val));
}

function escapeHtml(s){
  return String(s ?? "").replace(/[&<>"']/g, m => ({
    "&":"&amp;",
    "<":"&lt;",
    ">":"&gt;",
    '"':"&quot;",
    "'":"&#039;"
  }[m]));
}

function parseTags(s){
  return String(s||"")
    .split(",")
    .map(x=>x.trim())
    .filter(Boolean)
    .slice(0, 12);
}

function formatBytes(bytes){
  if(!Number.isFinite(bytes)) return "";
  const kb = bytes / 1024;
  if(kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb/1024).toFixed(2)} MB`;
}

/* ---------- Session ---------- */

function getSession(){ return load(LS_SESSION, null); }
function setSession(s){ save(LS_SESSION, s); }
function clearSession(){ localStorage.removeItem(LS_SESSION); }

function requireAuth(){
  const s = getSession();
  if(!s) window.location.href = "login.html";
  return s;
}

/* ---------- Seed ---------- */

function seed(){
  const users = load(LS_USERS, []);
  if(users.length === 0){
    users.push({
      id: "u_demo",
      name: "Demo User",
      email: "demo@site.com",
      password: "demo123"
    });
    save(LS_USERS, users);
  }
}

/* ---------- Navigation ---------- */

function setActiveNav(){
  const page = location.pathname.split("/").pop() || "index.html";
  document.querySelectorAll(".nav a.link").forEach(a=>{
    const href = a.getAttribute("href") || "";
    a.classList.toggle("active", href === page);
  });
}

function renderNav(){
  const nav = document.getElementById("navUser");
  if(!nav) return;

  setActiveNav();

  const s = getSession();

  // hide Upload/Profile if not logged in
  const uploadLink = document.querySelector('a.link[href="upload.html"]');
  const profileLink = document.querySelector('a.link[href="profile.html"]');

  if(uploadLink) uploadLink.style.display = s ? "inline-block" : "none";
  if(profileLink) profileLink.style.display = s ? "inline-block" : "none";

  if(s){
    nav.innerHTML = `
      <span class="muted">Hi, <b>${escapeHtml(s.name)}</b></span>
      <button class="btn danger" id="logoutBtn">Logout</button>
    `;
    document.getElementById("logoutBtn").onclick = () => {
      clearSession();
      location.href = "login.html";
    };
  } else {
    nav.innerHTML = `
      <a class="btn" href="login.html">Login</a>
      <a class="btn primary" href="register.html">Register</a>
    `;
  }
}

/* ---------- Photo Storage (IndexedDB) ---------- */

async function listPhotos(){
  const photos = await idbGetAll();
  return photos.sort((a,b)=>(b.createdAt||"").localeCompare(a.createdAt||""));
}

async function getPhoto(id){
  return await idbGet(id);
}

async function upsertPhoto(photo){
  return await idbPut(photo);
}

async function deletePhoto(id){
  return await idbDelete(id);
}

/* ---------- File Helper ---------- */

function fileToDataUrl(file){
  return new Promise((resolve,reject)=>{
    const r = new FileReader();
    r.onload = ()=>resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

/* =====================================
   ========== PAGE CONTROLLERS =========
   ===================================== */

/* ---------- Home / Gallery ---------- */

async function pageIndex(){
  seed();
  renderNav();

  const grid = document.getElementById("grid");
  const goUpload = document.getElementById("goUpload");
  const goUpload2 = document.getElementById("goUpload2");
  const searchEl = document.getElementById("search");

  const go = ()=>{
    if(!getSession()) return location.href="login.html";
    location.href="upload.html";
  };

  goUpload?.addEventListener("click", go);
  goUpload2?.addEventListener("click", go);

  const photos = await listPhotos();

  function render(list){
    grid.innerHTML = list.map(p=>`
      <a class="photo-tile" href="detail.html?id=${encodeURIComponent(p.id)}">
        <img src="${p.dataUrl}" alt="${escapeHtml(p.title)}">
        <div class="photo-overlay">
          <div class="photo-title">${escapeHtml(p.title)}</div>
        </div>
      </a>
    `).join("") || `<div class="notice">No photos yet</div>`;
  }

  render(photos);

  searchEl?.addEventListener("input", ()=>{
    const q = searchEl.value.trim().toLowerCase();
    if(!q) return render(photos);

    const filtered = photos.filter(p=>{
      const t = (p.title||"").toLowerCase();
      const tags = (p.tags||[]).join(" ").toLowerCase();
      return t.includes(q) || tags.includes(q);
    });

    render(filtered);
  });
}

/* ---------- Upload ---------- */

function pageUpload(){
  seed();
  renderNav();
  const s = requireAuth();

  const form = document.getElementById("uploadForm");
  const fileEl = document.getElementById("file");
  const preview = document.getElementById("previewImg");

  const drop = document.getElementById("drop");
  const dropEmpty = document.getElementById("dropEmpty");
  const dropPreview = document.getElementById("dropPreview");

  const fileInfo = document.getElementById("fileInfo");
  const removeBtn = document.getElementById("removeBtn");
  const uploadBtn = document.getElementById("uploadBtn");
  const msg = document.getElementById("msg");

  let currentFile = null;

  function setFile(file){
    currentFile = file || null;

    if(!currentFile){
      preview.removeAttribute("src");
      dropEmpty.style.display = "";
      dropPreview.style.display = "none";
      fileInfo.textContent = "No photo selected";
      removeBtn.disabled = true;
      uploadBtn.disabled = true;
      return;
    }

    if(!currentFile.type.startsWith("image/")){
      alert("Only images allowed");
      currentFile = null;
      if(fileEl) fileEl.value = "";
      return setFile(null);
    }

    preview.src = URL.createObjectURL(currentFile);
    dropEmpty.style.display = "none";
    dropPreview.style.display = "";
    fileInfo.textContent = `${currentFile.name} • ${formatBytes(currentFile.size)}`;
    removeBtn.disabled = false;
    uploadBtn.disabled = false;
  }

  drop?.addEventListener("click", ()=> fileEl?.click());

  fileEl?.addEventListener("change", ()=>{
    const file = fileEl.files?.[0];
    if(file) setFile(file);
  });

  // drag & drop
  ["dragenter","dragover"].forEach(ev=>{
    drop?.addEventListener(ev, e=>{
      e.preventDefault();
      drop.classList.add("drag");
    });
  });
  ["dragleave","drop"].forEach(ev=>{
    drop?.addEventListener(ev, e=>{
      e.preventDefault();
      drop.classList.remove("drag");
    });
  });
  drop?.addEventListener("drop", e=>{
    const file = e.dataTransfer?.files?.[0];
    if(file) setFile(file);
  });

  removeBtn?.addEventListener("click", ()=>{
    if(fileEl) fileEl.value = "";
    setFile(null);
  });

  form?.addEventListener("submit", async e=>{
    e.preventDefault();
    msg.textContent = "";

    const title = document.getElementById("title").value.trim();
    const desc = document.getElementById("description").value.trim();
    const tags = parseTags(document.getElementById("tags").value);

    if(!currentFile) return alert("Choose a photo");
    if(!title) return alert("Enter title");

    const dataUrl = await fileToDataUrl(currentFile);

    const photo = {
      id: uuid(),
      userId: s.userId,
      title,
      description: desc,
      tags,
      fileName: currentFile.name,
      createdAt: new Date().toISOString(),
      dataUrl
    };

    await upsertPhoto(photo);
    location.href = "index.html";
  });

  setFile(null);
}

/* ---------- Detail ---------- */

async function pageDetail(){
  seed();
  renderNav();

  const id = new URLSearchParams(location.search).get("id");
  const wrap = document.getElementById("wrap");
  const photo = await getPhoto(id);

  if(!photo){
    wrap.innerHTML = `<div class="notice">Photo not found</div>`;
    return;
  }

  const s = getSession();
  const canDelete = s && s.userId === photo.userId;

  wrap.innerHTML = `
    <div class="panel">
      <div class="row" style="justify-content:space-between; align-items:flex-end">
        <div>
          <h2 style="margin:0 0 6px">${escapeHtml(photo.title)}</h2>
          <div class="muted">${escapeHtml(photo.fileName || "")}</div>
        </div>
        <a class="btn" href="index.html">Back</a>
      </div>

      <div class="preview">
        <img src="${photo.dataUrl}" alt="${escapeHtml(photo.title)}">
      </div>

      ${photo.description ? `<p class="muted" style="line-height:1.6; margin:14px 0 0">${escapeHtml(photo.description)}</p>` : ""}

      ${(photo.tags && photo.tags.length) ? `
        <div class="tags">
          ${photo.tags.map(t=>`<span class="tag">${escapeHtml(t)}</span>`).join("")}
        </div>
      ` : ""}

      <div class="row" style="margin-top:14px">
        ${canDelete ? `<button class="btn danger" id="delBtn">Delete</button>` : `<div class="muted">Login as owner to delete.</div>`}
      </div>
    </div>
  `;

  if(canDelete){
    document.getElementById("delBtn").onclick = async ()=>{
      if(!confirm("Delete this photo?")) return;
      await deletePhoto(photo.id);
      location.href="index.html";
    };
  }
}

/* ---------- Profile ---------- */

async function pageProfile(){
  seed();
  renderNav();
  const s = requireAuth();

  const wrap = document.getElementById("profileWrap");
  const all = await listPhotos();
  const mine = all.filter(p=>p.userId === s.userId);

  wrap.innerHTML = `
    <div class="panel">
      <div class="row" style="justify-content:space-between; align-items:flex-end">
        <div>
          <h2 style="margin:0 0 6px">My Photos</h2>
          <div class="muted">Uploaded by ${escapeHtml(s.name)}</div>
        </div>
        <a class="btn primary" href="upload.html">Upload</a>
      </div>

      <div class="photo-grid" style="margin-top:16px">
        ${
          mine.map(p=>`
            <a class="photo-tile" href="detail.html?id=${encodeURIComponent(p.id)}">
              <img src="${p.dataUrl}" alt="${escapeHtml(p.title)}">
              <div class="photo-overlay">
                <div class="photo-title">${escapeHtml(p.title)}</div>
              </div>
            </a>
          `).join("") || `<div class="notice">No photos yet</div>`
        }
      </div>
    </div>
  `;
}

/* ---------- Login ---------- */

function pageLogin(){
  seed();
  renderNav();

  const form = document.getElementById("loginForm");
  const msg = document.getElementById("msg");

  form?.addEventListener("submit", e=>{
    e.preventDefault();

    const email = document.getElementById("email").value.trim();
    const pass = document.getElementById("password").value;

    const users = load(LS_USERS, []);
    const u = users.find(x=>x.email===email && x.password===pass);

    if(!u){
      msg.textContent = "Invalid login";
      return;
    }

    setSession({userId:u.id, name:u.name});
    location.href="index.html";
  });

  document.getElementById("demoBtn")?.addEventListener("click", ()=>{
    setSession({userId:"u_demo", name:"Demo User"});
    location.href="index.html";
  });
}

/* ---------- Register ---------- */

function pageRegister(){
  seed();
  renderNav();

  const form = document.getElementById("regForm");
  const msg = document.getElementById("msg");

  form?.addEventListener("submit", e=>{
    e.preventDefault();

    const name = document.getElementById("name").value.trim();
    const email = document.getElementById("email").value.trim();
    const pass = document.getElementById("password").value;

    if(pass.length < 6){
      msg.textContent = "Password must be at least 6 characters";
      return;
    }

    const users = load(LS_USERS, []);
    if(users.some(u=>u.email===email)){
      msg.textContent = "Email already exists";
      return;
    }

    const u = {id:uuid(), name, email, password:pass};
    users.push(u);
    save(LS_USERS, users);

    setSession({userId:u.id, name:u.name});
    location.href="index.html";
  });
}

/* ---------- Router ---------- */

(async function boot(){
  const page = location.pathname.split("/").pop() || "index.html";

  try{
    if(page==="index.html") await pageIndex();
    else if(page==="upload.html") pageUpload();
    else if(page==="detail.html") await pageDetail();
    else if(page==="profile.html") await pageProfile();
    else if(page==="login.html") pageLogin();
    else if(page==="register.html") pageRegister();
    else {
      // info.html or anything else just needs nav
      seed();
      renderNav();
    }
  } catch(err){
    console.error(err);
    alert("App error — open DevTools Console (F12) to see details.");
  }
})();