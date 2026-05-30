import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Clock, MapPin, Camera, CalendarDays, CheckCircle2, XCircle, LogIn, LogOut,
  User, FileText, Home, History, RefreshCw, ShieldCheck, Mail, Lock,
  Plane, Stethoscope, Briefcase, Hourglass, AlertTriangle, X, Image as ImageIcon
} from "lucide-react";
import { supabase, configured } from "./supabaseClient";

/* ============================================================
   HADIR·  — Absensi Perusahaan (Supabase: multi-user + RLS)
   Login per karyawan, data tersimpan di database Supabase.
   ============================================================ */

const JAM_MASUK = "08:00";

const LEAVE_TYPES = [
  { id: "cuti", label: "Cuti Tahunan", icon: Plane },
  { id: "izin", label: "Izin", icon: FileText },
  { id: "sakit", label: "Sakit", icon: Stethoscope },
  { id: "dinas", label: "Dinas Luar", icon: Briefcase },
];

/* ---------- util ---------- */
const pad = (n) => String(n).padStart(2, "0");
const todayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtJam = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const fmtTanggal = (iso) =>
  new Date(iso).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const fmtTanggalPendek = (iso) =>
  new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
const isTerlambat = (d) => fmtJam(d) > JAM_MASUK;
const initials = (nama) => (nama || "?").split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();

/* ---------- map baris DB -> bentuk yang dipakai komponen ---------- */
const mapAtt = (r) => ({
  id: r.id, userId: r.user_id, nama: r.nama, nip: r.nip, divisi: r.divisi, tanggal: r.tanggal,
  masuk: r.masuk_jam ? { jam: r.masuk_jam, lat: r.masuk_lat, lng: r.masuk_lng } : null,
  pulang: r.pulang_jam ? { jam: r.pulang_jam, lat: r.pulang_lat, lng: r.pulang_lng } : null,
  terlambat: r.terlambat, foto: r.foto,
});
const mapLeave = (r) => ({
  id: r.id, userId: r.user_id, nama: r.nama, tipe: r.tipe, mulai: r.mulai, selesai: r.selesai,
  alasan: r.alasan, status: r.status, dibuat: r.created_at,
});

/* ---------- lokasi ---------- */
function getLokasi() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve({ ok: false });
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ ok: true, lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
      () => resolve({ ok: false }),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
  });
}

/* ---------- gambar -> dataURL kecil ---------- */
function frameToDataUrl(source, isVideo) {
  const SZ = 220;
  const canvas = document.createElement("canvas");
  canvas.width = SZ; canvas.height = SZ;
  const ctx = canvas.getContext("2d");
  const sw = isVideo ? source.videoWidth : source.naturalWidth;
  const sh = isVideo ? source.videoHeight : source.naturalHeight;
  if (!sw || !sh) return null;
  const side = Math.min(sw, sh);
  const sx = (sw - side) / 2, sy = (sh - side) / 2;
  if (isVideo) { ctx.translate(SZ, 0); ctx.scale(-1, 1); }
  ctx.drawImage(source, sx, sy, side, side, 0, 0, SZ, SZ);
  return canvas.toDataURL("image/jpeg", 0.6);
}

/* ============================================================
   ROOT: kelola sesi & profil
   ============================================================ */
export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!configured) { setReady(true); return; }
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      if (!data.session) setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      if (!s) { setProfile(null); setReady(true); }
    });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!session) return;
    let active = true;
    (async () => {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", session.user.id).single();
      if (!active) return;
      if (error || !data) {
        setProfile({ id: session.user.id, nama: "Karyawan", nip: "", divisi: "", role: "karyawan" });
      } else {
        setProfile(data);
      }
      setReady(true);
    })();
    return () => { active = false; };
  }, [session]);

  const logout = async () => { await supabase.auth.signOut(); };

  if (!configured) return <Frame><ConfigWarning /><Styles /></Frame>;
  if (!ready) return <Frame><Loader /><Styles /></Frame>;
  if (!session) return <Frame><AuthScreen /><Styles /></Frame>;
  if (!profile) return <Frame><Loader /><Styles /></Frame>;
  return <Frame><Dashboard profile={profile} onLogout={logout} /><Styles /></Frame>;
}

/* ---------------- LAYAR LOGIN / DAFTAR ---------------- */
function AuthScreen() {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [nama, setNama] = useState("");
  const [nip, setNip] = useState("");
  const [divisi, setDivisi] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const submit = async () => {
    setBusy(true); setMsg("");
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password: pass });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signUp({
          email, password: pass, options: { data: { nama, nip, divisi } },
        });
        if (error) throw error;
        setMsg("Akun dibuat. Jika diminta verifikasi email, cek inbox dulu, lalu login.");
        setMode("login");
      }
    } catch (e) { setMsg(e.message || "Terjadi kesalahan."); }
    finally { setBusy(false); }
  };

  const valid = email.includes("@") && pass.length >= 6 && (mode === "login" || nama.trim().length >= 2);

  return (
    <div className="auth-wrap">
      <div className="auth-brand">Hadir<span className="dot">·</span></div>
      <div className="auth-sub">Absensi Perusahaan</div>
      <div className="auth-card">
        <div className="auth-tabs">
          <button className={mode === "login" ? "on" : ""} onClick={() => { setMode("login"); setMsg(""); }}>Masuk</button>
          <button className={mode === "daftar" ? "on" : ""} onClick={() => { setMode("daftar"); setMsg(""); }}>Daftar</button>
        </div>

        {mode === "daftar" && (
          <>
            <label className="fld-lbl">Nama lengkap</label>
            <input className="inp" value={nama} onChange={(e) => setNama(e.target.value)} placeholder="cth. Andi Pratama" />
            <div className="fld-row">
              <div><label className="fld-lbl">NIP</label><input className="inp" value={nip} onChange={(e) => setNip(e.target.value)} placeholder="EMP-1024" /></div>
              <div><label className="fld-lbl">Divisi</label><input className="inp" value={divisi} onChange={(e) => setDivisi(e.target.value)} placeholder="Teknologi" /></div>
            </div>
          </>
        )}

        <label className="fld-lbl">Email</label>
        <div className="inp-ic"><Mail size={15} /><input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@email.com" type="email" /></div>
        <label className="fld-lbl">Kata sandi</label>
        <div className="inp-ic"><Lock size={15} /><input value={pass} onChange={(e) => setPass(e.target.value)} placeholder="min. 6 karakter" type="password" /></div>

        {msg && <div className="auth-msg">{msg}</div>}

        <button className={`big-btn masuk ${!valid || busy ? "off" : ""}`} disabled={!valid || busy} onClick={submit}>
          {busy ? <RefreshCw size={18} className="spin" /> : (mode === "login" ? <LogIn size={18} /> : <User size={18} />)}
          {mode === "login" ? "Masuk" : "Buat Akun"}
        </button>
      </div>
      <div className="auth-foot">Karyawan baru? Pilih “Daftar”. Peran admin diatur oleh pengelola.</div>
    </div>
  );
}

/* ---------------- DASHBOARD (setelah login) ---------------- */
function Dashboard({ profile, onLogout }) {
  const [tab, setTab] = useState("beranda");
  const [now, setNow] = useState(new Date());
  const [attendance, setAttendance] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [capture, setCapture] = useState(null);
  const [showCuti, setShowCuti] = useState(false);

  const role = profile.role === "admin" ? "admin" : "karyawan";

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);

  const refresh = useCallback(async () => {
    try {
      setErr("");
      const [a, l] = await Promise.all([
        supabase.from("attendance").select("*").order("created_at", { ascending: false }),
        supabase.from("leaves").select("*").order("created_at", { ascending: false }),
      ]);
      if (a.error) throw a.error;
      if (l.error) throw l.error;
      setAttendance((a.data || []).map(mapAtt));
      setLeaves((l.data || []).map(mapLeave));
    } catch (e) { setErr(e.message || "Gagal memuat data."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const absenHariIni = attendance.find((a) => a.userId === profile.id && a.tanggal === todayKey());

  const submitCapture = async ({ mode, lokasi, foto }) => {
    const d = new Date();
    setCapture(null);
    try {
      if (mode === "masuk") {
        const { error } = await supabase.from("attendance").insert({
          user_id: profile.id, nama: profile.nama, nip: profile.nip, divisi: profile.divisi,
          tanggal: todayKey(d), masuk_jam: fmtJam(d), masuk_lat: lokasi.lat, masuk_lng: lokasi.lng,
          terlambat: isTerlambat(d), foto,
        });
        if (error) throw error;
      } else if (absenHariIni) {
        const { error } = await supabase.from("attendance").update({
          pulang_jam: fmtJam(d), pulang_lat: lokasi.lat, pulang_lng: lokasi.lng,
        }).eq("id", absenHariIni.id);
        if (error) throw error;
      }
      await refresh();
    } catch (e) { setErr(e.message); }
  };

  const ajukanCuti = async (form) => {
    setShowCuti(false);
    try {
      const { error } = await supabase.from("leaves").insert({
        user_id: profile.id, nama: profile.nama, ...form, status: "menunggu",
      });
      if (error) throw error;
      await refresh();
    } catch (e) { setErr(e.message); }
  };

  const putusanCuti = async (id, status) => {
    try {
      const { error } = await supabase.from("leaves").update({ status }).eq("id", id);
      if (error) throw error;
      await refresh();
    } catch (e) { setErr(e.message); }
  };

  const navItems = role === "karyawan"
    ? [{ id: "beranda", label: "Absen", icon: Home }, { id: "riwayat", label: "Riwayat", icon: History }, { id: "cuti", label: "Cuti", icon: CalendarDays }]
    : [{ id: "beranda", label: "Kehadiran", icon: ShieldCheck }, { id: "cuti", label: "Pengajuan", icon: CalendarDays }];

  return (
    <>
      <header className="hdr">
        <div className="hdr-row">
          <div className="brand">Hadir<span className="dot">·</span></div>
          <div className="hdr-right">
            <span className="role-badge">{role === "admin" ? <><ShieldCheck size={12} /> Admin</> : <><User size={12} /> Karyawan</>}</span>
            <button className="logout-btn" onClick={onLogout} title="Keluar"><LogOut size={16} /></button>
          </div>
        </div>
        <div className="hdr-id">
          <div className="ava">{initials(profile.nama)}</div>
          <div>
            <div className="hdr-nama">{profile.nama}</div>
            <div className="hdr-sub">{[profile.nip, profile.divisi].filter(Boolean).join(" · ") || "—"}</div>
          </div>
        </div>
      </header>

      {err && <div className="err-banner"><AlertTriangle size={14} /> {err} <button onClick={() => setErr("")}><X size={13} /></button></div>}

      <main className="scroll">
        {loading ? <Loader inline /> : (
          <>
            {role === "karyawan" && tab === "beranda" && (
              <Beranda now={now} absen={absenHariIni} onAbsen={(mode) => setCapture({ mode })} />
            )}
            {role === "karyawan" && tab === "riwayat" && (
              <Riwayat list={attendance.filter((a) => a.userId === profile.id)} />
            )}
            {role === "karyawan" && tab === "cuti" && (
              <CutiKaryawan list={leaves.filter((l) => l.userId === profile.id)} onAjukan={() => setShowCuti(true)} />
            )}
            {role === "admin" && tab === "beranda" && <AdminKehadiran list={attendance} />}
            {role === "admin" && tab === "cuti" && <AdminCuti list={leaves} onPutusan={putusanCuti} />}
          </>
        )}
      </main>

      <nav className="nav">
        {navItems.map((it) => {
          const Ic = it.icon, aktif = tab === it.id;
          return (
            <button key={it.id} className={`nav-btn ${aktif ? "on" : ""}`} onClick={() => setTab(it.id)}>
              <Ic size={20} strokeWidth={aktif ? 2.4 : 1.8} /><span>{it.label}</span>
            </button>
          );
        })}
      </nav>

      {capture && <CaptureModal mode={capture.mode} onClose={() => setCapture(null)} onSubmit={submitCapture} />}
      {showCuti && <CutiForm onClose={() => setShowCuti(false)} onSubmit={ajukanCuti} />}
    </>
  );
}

/* ---------------- BERANDA KARYAWAN ---------------- */
function Beranda({ now, absen, onAbsen }) {
  const sudahMasuk = !!absen;
  const sudahPulang = !!(absen && absen.pulang);
  return (
    <div className="page">
      <div className="clock-card">
        <div className="clock-time">{pad(now.getHours())}:{pad(now.getMinutes())}<span className="sec">:{pad(now.getSeconds())}</span></div>
        <div className="clock-date">{fmtTanggal(now.toISOString())}</div>
      </div>

      <div className="status-card">
        <div className="status-head"><Clock size={15} /> Status Hari Ini</div>
        <div className="status-grid">
          <div className="st-cell">
            <div className="st-lbl">Masuk</div>
            <div className={`st-val ${sudahMasuk ? "" : "kosong"}`}>{sudahMasuk ? absen.masuk.jam : "--:--"}</div>
            {sudahMasuk && absen.terlambat && <span className="badge late"><AlertTriangle size={11} /> Terlambat</span>}
            {sudahMasuk && !absen.terlambat && <span className="badge ok"><CheckCircle2 size={11} /> Tepat waktu</span>}
          </div>
          <div className="st-div" />
          <div className="st-cell">
            <div className="st-lbl">Pulang</div>
            <div className={`st-val ${sudahPulang ? "" : "kosong"}`}>{sudahPulang ? absen.pulang.jam : "--:--"}</div>
          </div>
        </div>
      </div>

      {!sudahMasuk && (
        <button className="big-btn masuk" onClick={() => onAbsen("masuk")}><LogIn size={22} /> Absen Masuk</button>
      )}
      {sudahMasuk && !sudahPulang && (
        <button className="big-btn pulang" onClick={() => onAbsen("pulang")}><LogOut size={22} /> Absen Pulang</button>
      )}
      {sudahPulang && (
        <div className="done-card"><CheckCircle2 size={20} /> Absensi hari ini selesai. Sampai jumpa besok!</div>
      )}

      <div className="hint"><MapPin size={12} /> Lokasi & foto akan diverifikasi saat absen.</div>
    </div>
  );
}

/* ---------------- CAPTURE MODAL ---------------- */
function CaptureModal({ mode, onClose, onSubmit }) {
  const [lokasi, setLokasi] = useState(null);
  const [foto, setFoto] = useState(null);
  const [camErr, setCamErr] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => { getLokasi().then(setLokasi); }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
        if (!mounted) { s.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = s;
        if (videoRef.current) { videoRef.current.srcObject = s; await videoRef.current.play().catch(() => {}); }
      } catch (e) { setCamErr(true); }
    })();
    return () => { mounted = false; if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop()); };
  }, []);

  const ambilFoto = () => {
    const url = frameToDataUrl(videoRef.current, true);
    if (url) { setFoto(url); if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop()); }
  };

  const onFile = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const img = new Image();
    img.onload = () => setFoto(frameToDataUrl(img, false));
    img.src = URL.createObjectURL(f);
  };

  const lokasiSiap = lokasi !== null;

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal cap" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <h3>{mode === "masuk" ? "Absen Masuk" : "Absen Pulang"}</h3>
          <button className="x" onClick={onClose}><X size={18} /></button>
        </div>

        <div className="cam-wrap">
          {foto ? <img src={foto} alt="selfie" className="cam-shot" />
            : camErr ? (
              <div className="cam-fallback">
                <ImageIcon size={30} />
                <p>Kamera tidak tersedia / izin ditolak.</p>
                <button className="mini-btn" onClick={() => fileRef.current?.click()}>Pilih / Ambil Foto</button>
                <input ref={fileRef} type="file" accept="image/*" capture="user" hidden onChange={onFile} />
              </div>
            ) : <video ref={videoRef} className="cam-video" playsInline muted />}
        </div>
        {!foto && !camErr && <button className="mini-btn shoot" onClick={ambilFoto}><Camera size={15} /> Ambil Selfie</button>}
        {foto && <button className="mini-btn ghost" onClick={() => { setFoto(null); setCamErr(true); }}>Ulangi foto</button>}

        <div className={`loc-box ${lokasiSiap ? (lokasi.ok ? "ok" : "warn") : ""}`}>
          <MapPin size={16} />
          {!lokasiSiap && <span>Mengambil lokasi…</span>}
          {lokasiSiap && lokasi.ok && <span>{lokasi.lat.toFixed(5)}, {lokasi.lng.toFixed(5)} · ±{Math.round(lokasi.acc)}m</span>}
          {lokasiSiap && !lokasi.ok && <span>Lokasi tidak tersedia</span>}
        </div>

        <button
          className={`big-btn ${mode === "masuk" ? "masuk" : "pulang"} ${!lokasiSiap ? "off" : ""}`}
          disabled={!lokasiSiap}
          onClick={() => onSubmit({ mode, lokasi: lokasi.ok ? lokasi : { lat: null, lng: null }, foto })}
        >
          {mode === "masuk" ? <LogIn size={20} /> : <LogOut size={20} />} Konfirmasi
        </button>
      </div>
    </div>
  );
}

/* ---------------- RIWAYAT ---------------- */
function Riwayat({ list }) {
  if (!list.length) return <Empty icon={History} teks="Belum ada riwayat absensi." />;
  return (
    <div className="page">
      <h2 className="page-title">Riwayat Absensi</h2>
      {list.map((a) => (
        <div key={a.id} className="rw-card">
          <div className="rw-date"><CalendarDays size={14} /> {fmtTanggalPendek(a.tanggal)}</div>
          <div className="rw-body">
            {a.foto && <img src={a.foto} alt="" className="rw-foto" />}
            <div className="rw-times">
              <div><span className="rw-lbl">Masuk</span><b>{a.masuk?.jam || "--:--"}</b></div>
              <div><span className="rw-lbl">Pulang</span><b>{a.pulang?.jam || "--:--"}</b></div>
            </div>
            {a.terlambat
              ? <span className="badge late"><AlertTriangle size={11} /> Terlambat</span>
              : <span className="badge ok"><CheckCircle2 size={11} /> Tepat waktu</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------------- CUTI (KARYAWAN) ---------------- */
function CutiKaryawan({ list, onAjukan }) {
  return (
    <div className="page">
      <div className="page-head">
        <h2 className="page-title">Pengajuan Cuti / Izin</h2>
        <button className="add-btn" onClick={onAjukan}>+ Ajukan</button>
      </div>
      {!list.length ? <Empty icon={CalendarDays} teks="Belum ada pengajuan." /> : list.map((l) => <CutiCard key={l.id} l={l} />)}
    </div>
  );
}

function CutiCard({ l, admin, onPutusan }) {
  const tipe = LEAVE_TYPES.find((t) => t.id === l.tipe) || LEAVE_TYPES[1];
  const Ic = tipe.icon;
  return (
    <div className="ct-card">
      <div className="ct-top">
        <div className="ct-tipe"><span className="ct-ic"><Ic size={15} /></span>{tipe.label}</div>
        <StatusPill status={l.status} />
      </div>
      {admin && <div className="ct-nama"><User size={12} /> {l.nama}</div>}
      <div className="ct-tgl"><CalendarDays size={13} /> {fmtTanggalPendek(l.mulai)}{l.selesai !== l.mulai ? ` – ${fmtTanggalPendek(l.selesai)}` : ""}</div>
      <div className="ct-alasan">{l.alasan}</div>
      {admin && l.status === "menunggu" && (
        <div className="ct-actions">
          <button className="act tolak" onClick={() => onPutusan(l.id, "ditolak")}><XCircle size={15} /> Tolak</button>
          <button className="act setuju" onClick={() => onPutusan(l.id, "disetujui")}><CheckCircle2 size={15} /> Setujui</button>
        </div>
      )}
    </div>
  );
}

function StatusPill({ status }) {
  const map = {
    menunggu: { t: "Menunggu", c: "wait", I: Hourglass },
    disetujui: { t: "Disetujui", c: "ok", I: CheckCircle2 },
    ditolak: { t: "Ditolak", c: "no", I: XCircle },
  };
  const s = map[status] || map.menunggu; const I = s.I;
  return <span className={`pill ${s.c}`}><I size={11} /> {s.t}</span>;
}

/* ---------------- FORM CUTI ---------------- */
function CutiForm({ onClose, onSubmit }) {
  const [tipe, setTipe] = useState("cuti");
  const [mulai, setMulai] = useState(todayKey());
  const [selesai, setSelesai] = useState(todayKey());
  const [alasan, setAlasan] = useState("");
  const valid = alasan.trim().length >= 5 && mulai && selesai && selesai >= mulai;

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top"><h3>Ajukan Cuti / Izin</h3><button className="x" onClick={onClose}><X size={18} /></button></div>

        <label className="fld-lbl">Jenis</label>
        <div className="tipe-grid">
          {LEAVE_TYPES.map((t) => {
            const Ic = t.icon;
            return (
              <button key={t.id} className={`tipe-opt ${tipe === t.id ? "on" : ""}`} onClick={() => setTipe(t.id)}>
                <Ic size={16} /> {t.label}
              </button>
            );
          })}
        </div>

        <div className="fld-row">
          <div><label className="fld-lbl">Mulai</label><input type="date" value={mulai} onChange={(e) => setMulai(e.target.value)} className="inp" /></div>
          <div><label className="fld-lbl">Selesai</label><input type="date" value={selesai} min={mulai} onChange={(e) => setSelesai(e.target.value)} className="inp" /></div>
        </div>

        <label className="fld-lbl">Alasan</label>
        <textarea className="inp ta" rows={3} value={alasan} placeholder="Tuliskan alasan…" onChange={(e) => setAlasan(e.target.value)} />

        <button className={`big-btn masuk ${!valid ? "off" : ""}`} disabled={!valid} onClick={() => onSubmit({ tipe, mulai, selesai, alasan: alasan.trim() })}>
          Kirim Pengajuan
        </button>
      </div>
    </div>
  );
}

/* ---------------- ADMIN: KEHADIRAN ---------------- */
function AdminKehadiran({ list }) {
  const hari = list.filter((a) => a.tanggal === todayKey());
  return (
    <div className="page">
      <h2 className="page-title">Kehadiran Hari Ini</h2>
      <div className="stat-row">
        <Stat n={hari.length} l="Hadir" c="primary" />
        <Stat n={hari.filter((a) => a.terlambat).length} l="Terlambat" c="amber" />
        <Stat n={hari.filter((a) => a.pulang).length} l="Pulang" c="ink" />
      </div>
      {!hari.length ? <Empty icon={ShieldCheck} teks="Belum ada yang absen hari ini." /> : hari.map((a) => (
        <div key={a.id} className="adm-row">
          <div className="adm-ava">{initials(a.nama)}</div>
          <div className="adm-info">
            <div className="adm-nama">{a.nama}</div>
            <div className="adm-sub">{a.divisi || "—"} · masuk {a.masuk?.jam || "--:--"}{a.pulang ? ` · pulang ${a.pulang.jam}` : ""}</div>
          </div>
          {a.terlambat ? <span className="badge late">Telat</span> : <span className="badge ok">Tepat</span>}
        </div>
      ))}
    </div>
  );
}
function Stat({ n, l, c }) { return <div className={`stat ${c}`}><div className="stat-n">{n}</div><div className="stat-l">{l}</div></div>; }

/* ---------------- ADMIN: CUTI ---------------- */
function AdminCuti({ list, onPutusan }) {
  const menunggu = list.filter((l) => l.status === "menunggu");
  const lain = list.filter((l) => l.status !== "menunggu");
  return (
    <div className="page">
      <h2 className="page-title">Pengajuan Cuti / Izin</h2>
      {menunggu.length > 0 && <div className="sec-lbl"><Hourglass size={13} /> Menunggu persetujuan ({menunggu.length})</div>}
      {menunggu.map((l) => <CutiCard key={l.id} l={l} admin onPutusan={onPutusan} />)}
      {lain.length > 0 && <div className="sec-lbl">Riwayat</div>}
      {lain.map((l) => <CutiCard key={l.id} l={l} admin onPutusan={onPutusan} />)}
      {!list.length && <Empty icon={CalendarDays} teks="Belum ada pengajuan." />}
    </div>
  );
}

/* ---------------- shared ---------------- */
function Empty({ icon: Ic, teks }) { return <div className="empty"><Ic size={30} /><p>{teks}</p></div>; }
function Loader({ inline }) {
  return <div className={`center-load ${inline ? "inline" : ""}`}><RefreshCw className="spin" size={26} /><span>Memuat…</span></div>;
}
function ConfigWarning() {
  return (
    <div className="cfg">
      <AlertTriangle size={34} />
      <h3>Supabase belum dikonfigurasi</h3>
      <p>Isi <code>VITE_SUPABASE_URL</code> dan <code>VITE_SUPABASE_ANON_KEY</code> di file <code>.env</code> (lokal) atau di Environment Variables Vercel, lalu jalankan ulang / redeploy.</p>
    </div>
  );
}
function Frame({ children }) {
  return <div className="stage"><div className="device"><div className="screen">{children}</div></div></div>;
}

/* ============================================================ STYLES ============================================================ */
function Styles() {
  return (
    <style>{`
    * { box-sizing: border-box; margin: 0; padding: 0; }
    :root{
      --bg:#ECE9E1; --card:#FFFFFF; --ink:#172019; --muted:#6B776F; --line:#E6E2D7;
      --green:#1F6F54; --green-d:#16503D; --green-l:#E7F1ED;
      --amber:#C98A2B; --amber-l:#FBF1DF; --red:#BD473B; --red-l:#FBEAE7;
    }
    .stage{ font-family:'Plus Jakarta Sans',system-ui,sans-serif; color:var(--ink); min-height:100dvh; display:flex; }
    .device{ width:100%; min-height:100dvh; background:var(--bg); }
    .screen{ width:100%; min-height:100dvh; background:var(--bg); display:flex; flex-direction:column; position:relative; overflow:hidden; }
    @media (min-width:600px){
      .stage{ justify-content:center; align-items:flex-start; padding:18px 10px 40px;
        background:radial-gradient(circle at 20% 0%, #DDE6E0 0, transparent 45%),
          radial-gradient(circle at 90% 100%, #E8E0D0 0, transparent 40%), var(--bg); }
      .device{ width:418px; min-height:auto; height:812px; background:#0c130f; border-radius:46px; padding:11px;
        box-shadow:0 32px 60px -20px rgba(20,40,30,.45), inset 0 0 0 2px #28332c; }
      .screen{ min-height:auto; height:100%; border-radius:36px; }
    }

    .hdr{ background:linear-gradient(160deg,var(--green) 0%, var(--green-d) 100%); color:#fff;
      padding:max(20px,env(safe-area-inset-top)) 20px 18px; border-radius:0 0 26px 26px; }
    @media (min-width:600px){ .hdr{ padding:20px 20px 18px; } }
    .hdr-row{ display:flex; justify-content:space-between; align-items:center; }
    .brand{ font-family:'Bricolage Grotesque',sans-serif; font-weight:800; font-size:24px; letter-spacing:-.5px; }
    .brand .dot{ color:#9BE7C4; }
    .hdr-right{ display:flex; align-items:center; gap:8px; }
    .role-badge{ display:flex; align-items:center; gap:5px; background:rgba(255,255,255,.16); padding:6px 11px; border-radius:30px; font-size:12px; font-weight:600; }
    .logout-btn{ background:rgba(255,255,255,.16); border:none; color:#fff; width:32px; height:32px; border-radius:30px; display:grid; place-items:center; cursor:pointer; }
    .logout-btn:hover{ background:rgba(255,255,255,.28); }
    .hdr-id{ display:flex; align-items:center; gap:12px; margin-top:16px; }
    .ava{ width:42px; height:42px; border-radius:14px; background:rgba(255,255,255,.2); display:grid; place-items:center; font-weight:700; font-size:15px; }
    .hdr-nama{ font-weight:700; font-size:15.5px; } .hdr-sub{ font-size:12px; opacity:.8; }

    .err-banner{ display:flex; align-items:center; gap:8px; background:var(--red-l); color:var(--red);
      padding:10px 16px; font-size:12.5px; font-weight:600; }
    .err-banner button{ margin-left:auto; background:none; border:none; color:var(--red); cursor:pointer; display:grid; place-items:center; }

    .scroll{ flex:1; overflow-y:auto; -webkit-overflow-scrolling:touch; }
    .scroll::-webkit-scrollbar{ width:0; }
    .page{ padding:18px 18px 22px; display:flex; flex-direction:column; gap:14px; }
    .page-title{ font-family:'Bricolage Grotesque',sans-serif; font-size:19px; font-weight:700; }
    .page-head{ display:flex; justify-content:space-between; align-items:center; }
    .add-btn{ background:var(--green); color:#fff; border:none; padding:8px 14px; border-radius:20px; font-weight:600; font-size:13px; cursor:pointer; font-family:inherit; }

    .clock-card{ text-align:center; padding:14px 0 4px; }
    .clock-time{ font-family:'Bricolage Grotesque',sans-serif; font-size:58px; font-weight:800; letter-spacing:-2px; line-height:1; }
    .clock-time .sec{ font-size:26px; color:var(--muted); font-weight:600; }
    .clock-date{ color:var(--muted); font-size:13.5px; margin-top:8px; font-weight:500; }

    .status-card{ background:var(--card); border:1px solid var(--line); border-radius:20px; padding:16px; }
    .status-head{ display:flex; align-items:center; gap:7px; font-size:13px; font-weight:600; color:var(--muted); margin-bottom:12px; }
    .status-grid{ display:flex; align-items:center; }
    .st-cell{ flex:1; text-align:center; display:flex; flex-direction:column; align-items:center; gap:6px; }
    .st-lbl{ font-size:12px; color:var(--muted); }
    .st-val{ font-family:'Bricolage Grotesque',sans-serif; font-size:28px; font-weight:700; }
    .st-val.kosong{ color:#C7CEC8; }
    .st-div{ width:1px; align-self:stretch; background:var(--line); margin:0 6px; }

    .badge{ display:inline-flex; align-items:center; gap:4px; font-size:11px; font-weight:600; padding:3px 9px; border-radius:20px; }
    .badge.ok{ background:var(--green-l); color:var(--green-d); }
    .badge.late{ background:var(--amber-l); color:var(--amber); }

    .big-btn{ display:flex; align-items:center; justify-content:center; gap:10px; width:100%; border:none;
      padding:17px; border-radius:18px; font-size:16.5px; font-weight:700; cursor:pointer; color:#fff;
      font-family:'Bricolage Grotesque',sans-serif; transition:transform .12s, box-shadow .2s; margin-top:4px; }
    .big-btn:active{ transform:scale(.98); }
    .big-btn.masuk{ background:linear-gradient(135deg,var(--green),var(--green-d)); box-shadow:0 12px 24px -10px rgba(31,111,84,.7); }
    .big-btn.pulang{ background:linear-gradient(135deg,#C98A2B,#A66E1C); box-shadow:0 12px 24px -10px rgba(201,138,43,.6); }
    .big-btn.off{ opacity:.45; cursor:not-allowed; box-shadow:none; }
    .done-card{ display:flex; align-items:center; gap:10px; background:var(--green-l); color:var(--green-d); padding:16px; border-radius:18px; font-weight:600; font-size:14px; }
    .hint{ display:flex; align-items:center; justify-content:center; gap:6px; color:var(--muted); font-size:11.5px; margin-top:2px; }

    .rw-card{ background:var(--card); border:1px solid var(--line); border-radius:18px; padding:14px; }
    .rw-date{ display:flex; align-items:center; gap:6px; font-size:12.5px; color:var(--muted); font-weight:600; margin-bottom:10px; }
    .rw-body{ display:flex; align-items:center; gap:12px; }
    .rw-foto{ width:48px; height:48px; border-radius:12px; object-fit:cover; }
    .rw-times{ display:flex; gap:20px; flex:1; }
    .rw-times b{ font-family:'Bricolage Grotesque',sans-serif; font-size:18px; display:block; }
    .rw-lbl{ font-size:11px; color:var(--muted); display:block; }

    .ct-card{ background:var(--card); border:1px solid var(--line); border-radius:18px; padding:15px; display:flex; flex-direction:column; gap:9px; }
    .ct-top{ display:flex; justify-content:space-between; align-items:center; }
    .ct-tipe{ display:flex; align-items:center; gap:9px; font-weight:700; font-size:14.5px; }
    .ct-ic{ width:30px; height:30px; border-radius:10px; background:var(--green-l); color:var(--green-d); display:grid; place-items:center; }
    .ct-nama{ display:flex; align-items:center; gap:5px; font-size:12.5px; color:var(--muted); font-weight:600; }
    .ct-tgl{ display:flex; align-items:center; gap:6px; font-size:12.5px; color:var(--muted); }
    .ct-alasan{ font-size:13.5px; line-height:1.5; color:#39433c; }
    .ct-actions{ display:flex; gap:9px; margin-top:3px; }
    .act{ flex:1; display:flex; align-items:center; justify-content:center; gap:6px; padding:10px; border-radius:12px; font-weight:600; font-size:13.5px; cursor:pointer; border:1px solid var(--line); font-family:inherit; }
    .act.setuju{ background:var(--green); color:#fff; border-color:var(--green); }
    .act.tolak{ background:var(--red-l); color:var(--red); border-color:transparent; }

    .pill{ display:inline-flex; align-items:center; gap:4px; font-size:11px; font-weight:700; padding:4px 10px; border-radius:20px; }
    .pill.wait{ background:var(--amber-l); color:var(--amber); }
    .pill.ok{ background:var(--green-l); color:var(--green-d); }
    .pill.no{ background:var(--red-l); color:var(--red); }

    .stat-row{ display:flex; gap:10px; }
    .stat{ flex:1; background:var(--card); border:1px solid var(--line); border-radius:16px; padding:13px; text-align:center; }
    .stat-n{ font-family:'Bricolage Grotesque',sans-serif; font-size:26px; font-weight:800; }
    .stat-l{ font-size:11.5px; color:var(--muted); font-weight:500; margin-top:2px; }
    .stat.primary .stat-n{ color:var(--green); } .stat.amber .stat-n{ color:var(--amber); }
    .adm-row{ display:flex; align-items:center; gap:12px; background:var(--card); border:1px solid var(--line); border-radius:16px; padding:12px 14px; }
    .adm-ava{ width:40px; height:40px; border-radius:12px; background:var(--green-l); color:var(--green-d); display:grid; place-items:center; font-weight:700; font-size:14px; }
    .adm-info{ flex:1; } .adm-nama{ font-weight:700; font-size:14px; } .adm-sub{ font-size:11.5px; color:var(--muted); }
    .sec-lbl{ display:flex; align-items:center; gap:6px; font-size:12.5px; font-weight:700; color:var(--muted); margin-top:4px; }

    .nav{ display:flex; background:var(--card); border-top:1px solid var(--line); padding:9px 8px max(14px,env(safe-area-inset-bottom)); }
    @media (min-width:600px){ .nav{ padding:9px 8px 14px; } }
    .nav-btn{ flex:1; display:flex; flex-direction:column; align-items:center; gap:4px; background:none; border:none; color:var(--muted); font-size:11px; font-weight:600; cursor:pointer; font-family:inherit; transition:color .2s; padding:4px; }
    .nav-btn.on{ color:var(--green); }

    .modal-bg{ position:absolute; inset:0; background:rgba(15,25,20,.5); backdrop-filter:blur(3px); display:flex; align-items:flex-end; z-index:50; animation:fade .2s; }
    .modal{ background:var(--bg); width:100%; border-radius:28px 28px 0 0; padding:20px 18px max(24px,env(safe-area-inset-bottom)); display:flex; flex-direction:column; gap:12px; max-height:92%; overflow-y:auto; animation:up .26s cubic-bezier(.2,.8,.2,1); }
    .modal.cap{ gap:10px; }
    .modal-top{ display:flex; justify-content:space-between; align-items:center; }
    .modal-top h3{ font-family:'Bricolage Grotesque',sans-serif; font-size:18px; font-weight:700; }
    .x{ background:rgba(0,0,0,.06); border:none; border-radius:10px; padding:6px; cursor:pointer; color:var(--ink); display:grid; place-items:center; }

    .cam-wrap{ width:160px; height:160px; border-radius:24px; overflow:hidden; align-self:center; background:#0c130f; display:grid; place-items:center; }
    .cam-video{ width:100%; height:100%; object-fit:cover; transform:scaleX(-1); }
    .cam-shot{ width:100%; height:100%; object-fit:cover; }
    .cam-fallback{ color:#cfd6d0; text-align:center; padding:14px; display:flex; flex-direction:column; align-items:center; gap:8px; font-size:11.5px; }
    .mini-btn{ display:inline-flex; align-items:center; gap:6px; align-self:center; background:var(--green); color:#fff; border:none; padding:9px 16px; border-radius:22px; font-weight:600; font-size:13px; cursor:pointer; font-family:inherit; }
    .mini-btn.ghost{ background:rgba(0,0,0,.06); color:var(--ink); }
    .mini-btn.shoot{ margin-top:2px; }

    .loc-box{ display:flex; align-items:center; gap:8px; background:var(--card); border:1px solid var(--line); border-radius:14px; padding:12px 14px; font-size:12.5px; font-weight:500; color:var(--muted); }
    .loc-box.ok{ background:var(--green-l); border-color:transparent; color:var(--green-d); }
    .loc-box.warn{ background:var(--amber-l); border-color:transparent; color:var(--amber); }

    .fld-lbl{ font-size:12.5px; font-weight:600; color:var(--muted); }
    .tipe-grid{ display:grid; grid-template-columns:1fr 1fr; gap:8px; }
    .tipe-opt{ display:flex; align-items:center; gap:8px; padding:11px 12px; border-radius:13px; cursor:pointer; border:1.5px solid var(--line); background:var(--card); font-size:12.5px; font-weight:600; color:var(--ink); font-family:inherit; }
    .tipe-opt.on{ border-color:var(--green); background:var(--green-l); color:var(--green-d); }
    .fld-row{ display:flex; gap:10px; } .fld-row > div{ flex:1; display:flex; flex-direction:column; gap:5px; }
    .inp{ width:100%; border:1.5px solid var(--line); border-radius:12px; padding:11px 12px; font-size:13.5px; font-family:inherit; background:var(--card); color:var(--ink); }
    .inp:focus{ outline:none; border-color:var(--green); }
    .ta{ resize:none; }
    .inp-ic{ display:flex; align-items:center; gap:8px; border:1.5px solid var(--line); border-radius:12px; padding:0 12px; background:var(--card); color:var(--muted); }
    .inp-ic:focus-within{ border-color:var(--green); }
    .inp-ic input{ flex:1; border:none; outline:none; padding:11px 0; font-size:13.5px; font-family:inherit; background:transparent; color:var(--ink); }

    .empty{ text-align:center; color:#A9B2AC; padding:50px 20px; display:flex; flex-direction:column; align-items:center; gap:12px; }
    .empty p{ font-size:13.5px; }
    .center-load{ flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; color:var(--muted); min-height:100dvh; }
    .center-load.inline{ min-height:240px; }
    .spin{ animation:spin 1s linear infinite; }

    /* auth */
    .auth-wrap{ flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:28px 22px; gap:4px; min-height:100dvh; }
    .auth-brand{ font-family:'Bricolage Grotesque',sans-serif; font-weight:800; font-size:38px; color:var(--green-d); letter-spacing:-1px; }
    .auth-brand .dot{ color:var(--green); }
    .auth-sub{ color:var(--muted); font-size:13.5px; margin-bottom:18px; }
    .auth-card{ width:100%; max-width:360px; background:var(--card); border:1px solid var(--line); border-radius:22px; padding:20px; display:flex; flex-direction:column; gap:10px; box-shadow:0 18px 40px -24px rgba(20,40,30,.35); }
    .auth-tabs{ display:flex; background:var(--bg); border-radius:13px; padding:4px; margin-bottom:4px; }
    .auth-tabs button{ flex:1; border:none; background:none; padding:9px; border-radius:10px; font-weight:600; font-size:13.5px; color:var(--muted); cursor:pointer; font-family:inherit; transition:all .2s; }
    .auth-tabs button.on{ background:var(--card); color:var(--green-d); box-shadow:0 2px 6px -2px rgba(0,0,0,.12); }
    .auth-msg{ background:var(--amber-l); color:var(--amber); border-radius:10px; padding:9px 12px; font-size:12px; font-weight:500; }
    .auth-foot{ color:var(--muted); font-size:11.5px; text-align:center; margin-top:14px; max-width:320px; }

    .cfg{ flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; text-align:center; padding:30px; color:var(--muted); min-height:100dvh; }
    .cfg h3{ font-family:'Bricolage Grotesque',sans-serif; color:var(--ink); }
    .cfg p{ font-size:13px; line-height:1.6; max-width:320px; }
    .cfg code{ background:var(--green-l); color:var(--green-d); padding:1px 5px; border-radius:5px; font-size:11.5px; }

    @keyframes spin{ to{ transform:rotate(360deg); } }
    @keyframes fade{ from{ opacity:0; } }
    @keyframes up{ from{ transform:translateY(40px); opacity:.5; } }
    `}</style>
  );
}
