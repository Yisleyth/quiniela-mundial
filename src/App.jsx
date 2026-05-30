import { useState, useEffect } from "react";
import { supabase } from "./supabase";

// ─── DATA ────────────────────────────────────────────────────────────────────

const ROOM_CODE = "MUNDIAL26";
const ADMIN_CODE = "ADMIN2026";

const TEAMS = [
  "Argentina","Francia","Brasil","Inglaterra","España","Alemania","Portugal","Países Bajos",
  "Uruguay","Bélgica","Croacia","Italia","México","Estados Unidos","Canadá","Marruecos",
  "Senegal","Japón","Corea del Sur","Australia","Polonia","Suiza","Dinamarca","Serbia",
  "Ecuador","Irán","Ghana","Camerún","Colombia","Chile","Perú","Costa Rica"
];

const PHASES = [
  { id: "groups", label: "Fase de Grupos", points: { winner: 3, exact: 5, draw: 1 } },
  { id: "r16", label: "Octavos de Final", points: { winner: 5, exact: 8 } },
  { id: "qf", label: "Cuartos de Final", points: { winner: 8, exact: 12 } },
  { id: "sf", label: "Semifinales", points: { winner: 10, exact: 15 } },
  { id: "final", label: "Final", points: { winner: 15, exact: 20 } },
];

const INITIAL_MATCHES = {
  groups: [
    { id: "g1", home: "Argentina", away: "México", phase: "groups" },
    { id: "g2", home: "Francia", away: "Australia", phase: "groups" },
    { id: "g3", home: "Brasil", away: "Serbia", phase: "groups" },
    { id: "g4", home: "España", away: "Costa Rica", phase: "groups" },
    { id: "g5", home: "Alemania", away: "Japón", phase: "groups" },
    { id: "g6", home: "Portugal", away: "Ghana", phase: "groups" },
    { id: "g7", home: "Estados Unidos", away: "Gales", phase: "groups" },
    { id: "g8", home: "Marruecos", away: "Croacia", phase: "groups" },
  ],
  r16: [
    { id: "r1", home: "1A", away: "2B", phase: "r16" },
    { id: "r2", home: "1B", away: "2A", phase: "r16" },
    { id: "r3", home: "1C", away: "2D", phase: "r16" },
    { id: "r4", home: "1D", away: "2C", phase: "r16" },
  ],
  qf: [
    { id: "q1", home: "Ganador R1", away: "Ganador R2", phase: "qf" },
    { id: "q2", home: "Ganador R3", away: "Ganador R4", phase: "qf" },
  ],
  sf: [
    { id: "s1", home: "Ganador QF1", away: "Ganador QF2", phase: "sf" },
  ],
  final: [
    { id: "f1", home: "Semifinalista 1", away: "Semifinalista 2", phase: "final" },
  ],
};

const PHASE_ORDER = ["groups", "r16", "qf", "sf", "final"];

// ─── HELPERS ─────────────────────────────────────────────────────────────────

function calcPoints(pred, result, phase) {
  const phaseData = PHASES.find(p => p.id === phase);
  if (!phaseData || !pred || !result) return 0;
  const { winner, exact, draw } = phaseData.points;
  const predHome = parseInt(pred.home);
  const predAway = parseInt(pred.away);
  const realHome = parseInt(result.home);
  const realAway = parseInt(result.away);
  if (isNaN(predHome) || isNaN(predAway) || isNaN(realHome) || isNaN(realAway)) return 0;
  if (predHome === realHome && predAway === realAway) return exact;
  if (phase === "groups" && realHome === realAway && predHome === predAway) return winner + (draw || 0);
  const predWinner = predHome > predAway ? "home" : predHome < predAway ? "away" : "draw";
  const realWinner = realHome > realAway ? "home" : realHome < realAway ? "away" : "draw";
  if (predWinner === realWinner) return winner;
  return 0;
}

// ─── SUPABASE HOOKS ───────────────────────────────────────────────────────────

function useGameState(user) {
  const [predictions, setPredictions] = useState({});
  const [results, setResults] = useState({});
  const [lockedPhases, setLockedPhases] = useState([]);
  const [champion, setChampion] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchAll = async () => {
    const [predsRes, resultsRes, configRes] = await Promise.all([
      supabase.from("predictions").select("*"),
      supabase.from("results").select("*"),
      supabase.from("game_config").select("*"),
    ]);

    // predictions grouped by participant
    const predsMap = {};
    (predsRes.data || []).forEach(row => {
      if (!predsMap[row.participant_name]) predsMap[row.participant_name] = {};
      if (row.match_id === "champion") {
        predsMap[row.participant_name].champion = row.champion;
      } else {
        predsMap[row.participant_name][row.match_id] = { home: row.home_score, away: row.away_score };
      }
    });
    setPredictions(predsMap);

    // results
    const resultsMap = {};
    (resultsRes.data || []).forEach(row => {
      resultsMap[row.match_id] = { home: row.home_score, away: row.away_score };
    });
    setResults(resultsMap);

    // config
    const cfg = {};
    (configRes.data || []).forEach(row => { cfg[row.key] = row.value; });
    setLockedPhases(JSON.parse(cfg.locked_phases || "[]"));
    setChampion(cfg.champion || "");

    setLoading(false);
  };

  useEffect(() => {
    fetchAll();
    const interval = setInterval(fetchAll, 15000);
    return () => clearInterval(interval);
  }, []);

  const savePrediction = async (participantName, matchId, homeScore, awayScore) => {
    await supabase.from("predictions").upsert({
      participant_name: participantName,
      match_id: matchId,
      home_score: homeScore,
      away_score: awayScore,
    }, { onConflict: "participant_name,match_id" });
    fetchAll();
  };

  const saveChampion = async (participantName, team) => {
    await supabase.from("predictions").upsert({
      participant_name: participantName,
      match_id: "champion",
      champion: team,
    }, { onConflict: "participant_name,match_id" });
    fetchAll();
  };

  const saveResult = async (matchId, homeScore, awayScore) => {
    await supabase.from("results").upsert({
      match_id: matchId,
      home_score: homeScore,
      away_score: awayScore,
    }, { onConflict: "match_id" });
    fetchAll();
  };

  const toggleLockPhase = async (phaseId) => {
    const newLocked = lockedPhases.includes(phaseId)
      ? lockedPhases.filter(p => p !== phaseId)
      : [...lockedPhases, phaseId];
    await supabase.from("game_config").upsert({ key: "locked_phases", value: JSON.stringify(newLocked) }, { onConflict: "key" });
    setLockedPhases(newLocked);
  };

  const saveChampionResult = async (team) => {
    await supabase.from("game_config").upsert({ key: "champion", value: team }, { onConflict: "key" });
    setChampion(team);
  };

  return { predictions, results, lockedPhases, champion, loading, savePrediction, saveChampion, saveResult, toggleLockPhase, saveChampionResult, fetchAll };
}

// ─── COMPONENTS ──────────────────────────────────────────────────────────────

const inputStyle = {
  width: 52, textAlign: "center", background: "rgba(255,255,255,0.08)",
  border: "1px solid rgba(255,255,255,0.2)", borderRadius: 8,
  color: "#fff", fontSize: 16, fontWeight: 700, padding: "6px 0",
  outline: "none", fontFamily: "inherit",
};

const fieldStyle = {
  width: "100%", background: "rgba(255,255,255,0.06)",
  border: "1px solid rgba(255,255,255,0.15)", borderRadius: 10,
  color: "#fff", fontSize: 15, padding: "12px 14px",
  outline: "none", fontFamily: "inherit", boxSizing: "border-box",
};

const btnPrimary = {
  background: "linear-gradient(135deg, #c8a96e, #a07840)",
  border: "none", borderRadius: 10, color: "#000",
  fontSize: 13, fontWeight: 900, letterSpacing: 2,
  padding: "14px 0", cursor: "pointer", width: "100%",
  fontFamily: "inherit",
};

function MatchCard({ match, prediction, onPredict, locked, result }) {
  const [home, setHome] = useState(prediction?.home ?? "");
  const [away, setAway] = useState(prediction?.away ?? "");

  useEffect(() => {
    setHome(prediction?.home ?? "");
    setAway(prediction?.away ?? "");
  }, [prediction]);

  const pts = result ? calcPoints(prediction, result, match.phase) : null;

  const handleSave = () => {
    if (home !== "" && away !== "") onPredict(match.id, home, away);
  };

  const getCardStyle = () => {
    if (pts === null) return {};
    if (pts > 0) return { borderColor: "#00e5a0", boxShadow: "0 0 12px #00e5a033" };
    return { borderColor: "#ff4d6d44" };
  };

  return (
    <div style={{
      background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)",
      borderRadius: 16, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 10,
      ...getCardStyle(), transition: "all 0.3s ease",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "space-between" }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: "#c8a96e", letterSpacing: 1 }}>{match.home}</span>
        <span style={{ fontSize: 11, color: "#ffffff55", fontWeight: 600 }}>VS</span>
        <span style={{ fontSize: 13, fontWeight: 700, color: "#c8a96e", letterSpacing: 1 }}>{match.away}</span>
      </div>
      {result && (
        <div style={{ textAlign: "center", fontSize: 18, fontWeight: 900, color: "#fff", letterSpacing: 3 }}>
          {result.home} — {result.away}
          {pts !== null && (
            <span style={{
              marginLeft: 10, fontSize: 12,
              background: pts > 0 ? "#00e5a0" : "#ff4d6d44",
              color: pts > 0 ? "#001a0e" : "#ff4d6d",
              borderRadius: 20, padding: "2px 10px", fontWeight: 700
            }}>
              {pts > 0 ? `+${pts} pts` : "0 pts"}
            </span>
          )}
        </div>
      )}
      {!locked ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <input type="number" min="0" max="20" value={home}
            onChange={e => setHome(e.target.value)} onBlur={handleSave}
            placeholder="0" style={inputStyle} />
          <span style={{ color: "#ffffff55", fontWeight: 700 }}>—</span>
          <input type="number" min="0" max="20" value={away}
            onChange={e => setAway(e.target.value)} onBlur={handleSave}
            placeholder="0" style={inputStyle} />
          {prediction && <span style={{ fontSize: 11, color: "#00e5a0", marginLeft: 4 }}>✓</span>}
        </div>
      ) : (
        <div style={{ textAlign: "center", fontSize: 13, color: prediction ? "#ffffff88" : "#ff6b6b88" }}>
          {prediction ? `Tu pronóstico: ${prediction.home} — ${prediction.away}` : "Sin pronóstico"}
        </div>
      )}
    </div>
  );
}

// ─── VIEWS ───────────────────────────────────────────────────────────────────

function LoginView({ onLogin }) {
  const [roomCode, setRoomCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  const handleLogin = () => {
    if (roomCode.trim().toUpperCase() === ADMIN_CODE) {
      onLogin("Admin", true);
    } else if (roomCode.trim().toUpperCase() === ROOM_CODE && name.trim().length > 1) {
      onLogin(name.trim(), false);
    } else {
      setError("Código de sala incorrecto o nombre muy corto");
    }
  };

  return (
    <div style={{
      minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
      background: "radial-gradient(ellipse at 20% 50%, #0d1f0f 0%, #050d0a 60%, #000 100%)",
      fontFamily: "'Georgia', serif", padding: 20,
    }}>
      <div style={{
        width: "100%", maxWidth: 400, background: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(200,169,110,0.3)", borderRadius: 24, padding: 40,
        boxShadow: "0 40px 80px rgba(0,0,0,0.6)",
      }}>
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div style={{ fontSize: 48, marginBottom: 8 }}>🏆</div>
          <h1 style={{ color: "#c8a96e", fontSize: 26, fontWeight: 900, margin: 0, letterSpacing: 2 }}>QUINIELA</h1>
          <p style={{ color: "#ffffff55", fontSize: 13, margin: "4px 0 0", letterSpacing: 4 }}>MUNDIAL 2026</p>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={{ color: "#ffffff88", fontSize: 11, letterSpacing: 2, display: "block", marginBottom: 6 }}>CÓDIGO DE SALA</label>
            <input value={roomCode} onChange={e => setRoomCode(e.target.value)}
              placeholder="Ej: MUNDIAL26" style={{ ...fieldStyle, textTransform: "uppercase", letterSpacing: 3 }} />
          </div>
          <div>
            <label style={{ color: "#ffffff88", fontSize: 11, letterSpacing: 2, display: "block", marginBottom: 6 }}>TU NOMBRE</label>
            <input value={name} onChange={e => setName(e.target.value)}
              placeholder="¿Cómo te llamas?" style={fieldStyle}
              onKeyDown={e => e.key === "Enter" && handleLogin()} />
          </div>
          {error && <p style={{ color: "#ff6b6b", fontSize: 12, margin: 0, textAlign: "center" }}>{error}</p>}
          <button onClick={handleLogin} style={btnPrimary}>ENTRAR A LA QUINIELA</button>
        </div>
        <p style={{ textAlign: "center", color: "#ffffff33", fontSize: 11, marginTop: 24, marginBottom: 0 }}>
          Pide el código de sala al organizador
        </p>
      </div>
    </div>
  );
}

function PredictionsView({ user, predictions, results, lockedPhases, champion, savePrediction, saveChampion }) {
  const [activePhase, setActivePhase] = useState("groups");
  const [localChampion, setLocalChampion] = useState(champion || "");

  useEffect(() => { setLocalChampion(champion || ""); }, [champion]);

  const phase = PHASES.find(p => p.id === activePhase);
  const matches = INITIAL_MATCHES[activePhase] || [];
  const locked = lockedPhases.includes(activePhase);
  const userPreds = predictions[user] || {};
  const filled = matches.filter(m => userPreds[m.id]).length;

  const handleChampion = (team) => {
    setLocalChampion(team);
    saveChampion(user, team);
  };

  return (
    <div style={{ padding: "0 0 80px" }}>
      <div style={{ display: "flex", gap: 6, overflowX: "auto", padding: "16px 16px 0", scrollbarWidth: "none" }}>
        {PHASE_ORDER.map(pid => {
          const p = PHASES.find(x => x.id === pid);
          const isLocked = lockedPhases.includes(pid);
          return (
            <button key={pid} onClick={() => setActivePhase(pid)} style={{
              background: activePhase === pid ? "rgba(200,169,110,0.2)" : "rgba(255,255,255,0.04)",
              border: `1px solid ${activePhase === pid ? "#c8a96e" : "rgba(255,255,255,0.1)"}`,
              borderRadius: 20, color: activePhase === pid ? "#c8a96e" : "#ffffff66",
              fontSize: 11, fontWeight: 700, padding: "7px 14px",
              cursor: "pointer", whiteSpace: "nowrap", fontFamily: "inherit", letterSpacing: 0.5,
            }}>
              {p?.label} {isLocked ? "🔒" : ""}
            </button>
          );
        })}
      </div>
      <div style={{ padding: "16px 16px 0" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div>
            <h2 style={{ color: "#fff", fontSize: 18, fontWeight: 900, margin: 0 }}>{phase?.label}</h2>
            <p style={{ color: "#ffffff55", fontSize: 12, margin: "2px 0 0" }}>
              {filled}/{matches.length} completados
              {locked && <span style={{ color: "#ff9f43", marginLeft: 8 }}>🔒 Fase cerrada</span>}
            </p>
          </div>
          <div style={{ background: "rgba(200,169,110,0.1)", border: "1px solid #c8a96e44", borderRadius: 10, padding: "6px 12px", textAlign: "center" }}>
            <div style={{ color: "#c8a96e", fontSize: 10, letterSpacing: 1 }}>PUNTOS</div>
            <div style={{ color: "#fff", fontSize: 12, fontWeight: 700 }}>✓{phase?.points.winner} / ★{phase?.points.exact}</div>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {matches.map(m => (
            <MatchCard key={m.id} match={m} prediction={userPreds[m.id]}
              result={results[m.id]} onPredict={(id, h, a) => savePrediction(user, id, h, a)} locked={locked} />
          ))}
        </div>
        {activePhase === "groups" && (
          <div style={{ marginTop: 20, background: "rgba(200,169,110,0.06)", border: "1px solid rgba(200,169,110,0.3)", borderRadius: 16, padding: 16 }}>
            <h3 style={{ color: "#c8a96e", fontSize: 14, fontWeight: 800, margin: "0 0 4px", letterSpacing: 1 }}>🏆 CAMPEÓN DEL MUNDO</h3>
            <p style={{ color: "#ffffff55", fontSize: 11, margin: "0 0 12px" }}>+10 puntos si aciertas · Se bloquea al cerrar grupos</p>
            {!locked ? (
              <select value={localChampion} onChange={e => handleChampion(e.target.value)} style={{ ...fieldStyle, cursor: "pointer" }}>
                <option value="">— Elige tu campeón —</option>
                {TEAMS.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            ) : (
              <div style={{ color: "#fff", fontWeight: 700, fontSize: 15 }}>{localChampion || "Sin selección"}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ScoreboardView({ predictions, results, champion, currentUser }) {
  const users = Object.keys(predictions).filter(u => u !== "Admin");

  const calcTotal = (user) => {
    let total = 0;
    const preds = predictions[user] || {};
    PHASE_ORDER.forEach(phaseId => {
      (INITIAL_MATCHES[phaseId] || []).forEach(m => {
        if (preds[m.id] && results[m.id]) total += calcPoints(preds[m.id], results[m.id], phaseId);
      });
    });
    if (preds.champion && champion && preds.champion === champion) total += 10;
    return total;
  };

  const ranked = users.map(u => ({ name: u, pts: calcTotal(u) })).sort((a, b) => b.pts - a.pts);
  const medals = ["🥇", "🥈", "🥉"];

  return (
    <div style={{ padding: 16 }}>
      <h2 style={{ color: "#fff", fontSize: 20, fontWeight: 900, margin: "0 0 4px" }}>Tabla de Posiciones</h2>
      <p style={{ color: "#ffffff55", fontSize: 12, margin: "0 0 20px" }}>Actualizado cada 15 segundos</p>
      {ranked.length === 0 && <div style={{ textAlign: "center", color: "#ffffff44", padding: 40 }}>Aún no hay participantes</div>}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {ranked.map((u, i) => (
          <div key={u.name} style={{
            background: u.name === currentUser ? "rgba(200,169,110,0.12)" : "rgba(255,255,255,0.04)",
            border: `1px solid ${u.name === currentUser ? "#c8a96e55" : "rgba(255,255,255,0.08)"}`,
            borderRadius: 14, padding: "14px 18px", display: "flex", alignItems: "center", gap: 14,
          }}>
            <span style={{ fontSize: i < 3 ? 22 : 14, width: 28, textAlign: "center", color: "#ffffff44", fontWeight: 700 }}>
              {i < 3 ? medals[i] : `${i + 1}`}
            </span>
            <span style={{ flex: 1, fontSize: 15, fontWeight: 700, color: u.name === currentUser ? "#c8a96e" : "#fff" }}>
              {u.name} {u.name === currentUser ? "(tú)" : ""}
            </span>
            <span style={{ fontSize: 20, fontWeight: 900, color: i === 0 ? "#c8a96e" : "#fff" }}>
              {u.pts}<span style={{ fontSize: 11, color: "#ffffff55", marginLeft: 3 }}>pts</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function AdminView({ predictions, results, lockedPhases, champion, saveResult, toggleLockPhase, saveChampionResult, fetchAll }) {
  const [activePhase, setActivePhase] = useState("groups");
  const [localResults, setLocalResults] = useState({});
  const [localChampion, setLocalChampion] = useState(champion || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => { setLocalResults(results); }, [results]);
  useEffect(() => { setLocalChampion(champion || ""); }, [champion]);

  const matches = INITIAL_MATCHES[activePhase] || [];
  const locked = lockedPhases.includes(activePhase);

  const handleSaveAll = async () => {
    setSaving(true);
    for (const m of matches) {
      const r = localResults[m.id];
      if (r?.home !== undefined && r?.away !== undefined && r.home !== "" && r.away !== "") {
        await saveResult(m.id, r.home, r.away);
      }
    }
    await saveChampionResult(localChampion);
    setSaving(false);
    alert("✅ Resultados guardados");
  };

  return (
    <div style={{ padding: 16 }}>
      <div style={{ background: "rgba(255,100,100,0.08)", border: "1px solid #ff6b6b44", borderRadius: 12, padding: "10px 14px", marginBottom: 16 }}>
        <span style={{ color: "#ff6b6b", fontSize: 12, fontWeight: 700 }}>⚙️ PANEL DE ADMINISTRADOR</span>
      </div>
      <div style={{ display: "flex", gap: 6, overflowX: "auto", marginBottom: 16, scrollbarWidth: "none" }}>
        {PHASE_ORDER.map(pid => {
          const p = PHASES.find(x => x.id === pid);
          return (
            <button key={pid} onClick={() => setActivePhase(pid)} style={{
              background: activePhase === pid ? "rgba(255,100,100,0.2)" : "rgba(255,255,255,0.04)",
              border: `1px solid ${activePhase === pid ? "#ff6b6b" : "rgba(255,255,255,0.1)"}`,
              borderRadius: 20, color: activePhase === pid ? "#ff6b6b" : "#ffffff66",
              fontSize: 11, fontWeight: 700, padding: "7px 14px", cursor: "pointer", whiteSpace: "nowrap", fontFamily: "inherit",
            }}>{p?.label}</button>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <button onClick={() => toggleLockPhase(activePhase)} style={{
          flex: 1, background: locked ? "rgba(0,229,160,0.1)" : "rgba(255,159,67,0.15)",
          border: `1px solid ${locked ? "#00e5a044" : "#ff9f4344"}`,
          borderRadius: 10, color: locked ? "#00e5a0" : "#ff9f43",
          fontSize: 12, fontWeight: 700, padding: "10px 0", cursor: "pointer", fontFamily: "inherit", letterSpacing: 1,
        }}>{locked ? "🔓 DESBLOQUEAR FASE" : "🔒 CERRAR FASE"}</button>
        <button onClick={handleSaveAll} disabled={saving} style={{
          flex: 1, background: "rgba(200,169,110,0.15)", border: "1px solid #c8a96e44",
          borderRadius: 10, color: "#c8a96e", fontSize: 12, fontWeight: 700,
          padding: "10px 0", cursor: "pointer", fontFamily: "inherit", letterSpacing: 1,
        }}>{saving ? "Guardando..." : "💾 GUARDAR"}</button>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {matches.map(m => (
          <div key={m.id} style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 14, padding: "14px 16px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <span style={{ color: "#c8a96e", fontSize: 13, fontWeight: 700 }}>{m.home}</span>
              <span style={{ color: "#ffffff44", fontSize: 11 }}>vs</span>
              <span style={{ color: "#c8a96e", fontSize: 13, fontWeight: 700 }}>{m.away}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <input type="number" min="0" value={localResults[m.id]?.home ?? ""}
                onChange={e => setLocalResults(prev => ({ ...prev, [m.id]: { ...prev[m.id], home: e.target.value } }))}
                style={{ ...inputStyle, background: "rgba(255,255,255,0.1)" }} />
              <span style={{ color: "#ffffff55" }}>—</span>
              <input type="number" min="0" value={localResults[m.id]?.away ?? ""}
                onChange={e => setLocalResults(prev => ({ ...prev, [m.id]: { ...prev[m.id], away: e.target.value } }))}
                style={{ ...inputStyle, background: "rgba(255,255,255,0.1)" }} />
              {localResults[m.id]?.home !== undefined && localResults[m.id]?.away !== undefined &&
               localResults[m.id]?.home !== "" && localResults[m.id]?.away !== "" && (
                <span style={{ color: "#00e5a0", fontSize: 11, marginLeft: 4 }}>✓</span>
              )}
            </div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 16, background: "rgba(200,169,110,0.06)", border: "1px solid rgba(200,169,110,0.3)", borderRadius: 14, padding: 16 }}>
        <h3 style={{ color: "#c8a96e", fontSize: 13, fontWeight: 800, margin: "0 0 10px" }}>🏆 Campeón Real del Mundo</h3>
        <select value={localChampion} onChange={e => setLocalChampion(e.target.value)} style={fieldStyle}>
          <option value="">— Sin definir —</option>
          {TEAMS.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div style={{ marginTop: 16 }}>
        <h3 style={{ color: "#ffffff88", fontSize: 13, fontWeight: 700, margin: "0 0 10px" }}>PARTICIPANTES</h3>
        {Object.keys(predictions).filter(u => u !== "Admin").map(u => (
          <div key={u} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.06)", color: "#fff", fontSize: 13 }}>
            <span>{u}</span>
            <span style={{ color: "#ffffff55", fontSize: 11 }}>{Object.keys(predictions[u]).filter(k => k !== "champion").length} pronósticos</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function RulesView() {
  const sections = [
    { icon: "⚽", title: "Cómo jugar", content: [
      "Cada participante pronostica el resultado exacto (goles) de cada partido antes del cierre de fase.",
      "Los pronósticos se bloquean antes del primer partido de cada fase. Nadie puede editar después.",
      "Al inicio eliges tu campeón del mundo. Vale puntos especiales si aciertas.",
    ]},
    { icon: "🔒", title: "Cierre de fases", content: [
      "El administrador fija una hora límite antes del primer partido de cada fase.",
      "Una vez cerrada la fase, los pronósticos quedan bloqueados permanentemente.",
      "La siguiente fase se habilita cuando se conocen los equipos clasificados.",
    ]},
    { icon: "📋", title: "Rondas eliminatorias", content: [
      "En octavos, cuartos, semis y final solo pronosticas quién avanza.",
      "No importa si el partido se define en tiempo regular o penales.",
      "Solo se cuentan los goles a 90 minutos para el resultado exacto.",
    ]},
  ];

  const pointsTable = [
    { fase: "Fase de Grupos", ganador: 3, exacto: 5, extra: "+1 si aciertas empate" },
    { fase: "Octavos de Final", ganador: 5, exacto: 8, extra: "" },
    { fase: "Cuartos de Final", ganador: 8, exacto: 12, extra: "" },
    { fase: "Semifinales", ganador: 10, exacto: 15, extra: "" },
    { fase: "Final", ganador: 15, exacto: 20, extra: "" },
  ];

  return (
    <div style={{ padding: "0 16px 80px" }}>
      <h2 style={{ color: "#fff", fontSize: 20, fontWeight: 900, margin: "0 0 4px" }}>Reglas del Juego</h2>
      <p style={{ color: "#ffffff55", fontSize: 12, margin: "0 0 24px" }}>Quiniela familiar · Mundial 2026</p>
      <div style={{ background: "rgba(200,169,110,0.06)", border: "1px solid rgba(200,169,110,0.25)", borderRadius: 16, padding: 16, marginBottom: 20 }}>
        <h3 style={{ color: "#c8a96e", fontSize: 13, fontWeight: 800, margin: "0 0 14px", letterSpacing: 1 }}>🏅 TABLA DE PUNTOS</h3>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto auto", gap: "6px 12px", alignItems: "center" }}>
          <span style={{ color: "#ffffff55", fontSize: 10, fontWeight: 700, letterSpacing: 1 }}>FASE</span>
          <span style={{ color: "#ffffff55", fontSize: 10, fontWeight: 700, letterSpacing: 1, textAlign: "center" }}>GANADOR</span>
          <span style={{ color: "#ffffff55", fontSize: 10, fontWeight: 700, letterSpacing: 1, textAlign: "center" }}>EXACTO</span>
          {pointsTable.map((row, i) => (
            <><div key={`f${i}`} style={{ borderTop: "1px solid rgba(255,255,255,0.06)", paddingTop: 8 }}>
              <div style={{ color: "#fff", fontSize: 12, fontWeight: 600 }}>{row.fase}</div>
              {row.extra && <div style={{ color: "#00e5a0", fontSize: 10, marginTop: 2 }}>{row.extra}</div>}
            </div>
            <div key={`g${i}`} style={{ borderTop: "1px solid rgba(255,255,255,0.06)", paddingTop: 8, textAlign: "center" }}>
              <span style={{ background: "rgba(255,255,255,0.08)", borderRadius: 8, padding: "3px 10px", color: "#fff", fontSize: 13, fontWeight: 800 }}>{row.ganador}</span>
            </div>
            <div key={`e${i}`} style={{ borderTop: "1px solid rgba(255,255,255,0.06)", paddingTop: 8, textAlign: "center" }}>
              <span style={{ background: "rgba(200,169,110,0.2)", borderRadius: 8, padding: "3px 10px", color: "#c8a96e", fontSize: 13, fontWeight: 800 }}>{row.exacto}</span>
            </div></>
          ))}
        </div>
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid rgba(200,169,110,0.2)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ color: "#c8a96e", fontSize: 12, fontWeight: 700 }}>🏆 Campeón del Mundo</div>
            <div style={{ color: "#ffffff55", fontSize: 11, marginTop: 2 }}>Se elige al inicio · Se bloquea con grupos</div>
          </div>
          <span style={{ background: "rgba(200,169,110,0.3)", borderRadius: 8, padding: "4px 14px", color: "#c8a96e", fontSize: 15, fontWeight: 900 }}>10</span>
        </div>
      </div>
      {sections.map((s, i) => (
        <div key={i} style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 16, padding: 16, marginBottom: 12 }}>
          <h3 style={{ color: "#fff", fontSize: 14, fontWeight: 800, margin: "0 0 12px" }}>{s.icon} {s.title}</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {s.content.map((line, j) => (
              <div key={j} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <span style={{ color: "#c8a96e", fontSize: 14, marginTop: 1, flexShrink: 0 }}>·</span>
                <span style={{ color: "#ffffffaa", fontSize: 13, lineHeight: 1.5 }}>{line}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
      <div style={{ background: "rgba(0,229,160,0.06)", border: "1px solid rgba(0,229,160,0.2)", borderRadius: 14, padding: 14, textAlign: "center" }}>
        <div style={{ color: "#00e5a0", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Código de sala</div>
        <div style={{ color: "#fff", fontSize: 22, fontWeight: 900, letterSpacing: 4 }}>MUNDIAL26</div>
        <div style={{ color: "#ffffff44", fontSize: 11, marginTop: 4 }}>Comparte este código con tu familia</div>
      </div>
    </div>
  );
}

// ─── APP SHELL ────────────────────────────────────────────────────────────────

export default function App() {
  const [user, setUser] = useState(() => localStorage.getItem("quinielaUser") || null);
  const [isAdmin, setIsAdmin] = useState(() => localStorage.getItem("quinielaAdmin") === "true");
  const [activeTab, setActiveTab] = useState("predict");

  const { predictions, results, lockedPhases, champion, loading,
    savePrediction, saveChampion, saveResult, toggleLockPhase, saveChampionResult } = useGameState(user);

  const handleLogin = (name, admin) => {
    setUser(name);
    setIsAdmin(admin);
    localStorage.setItem("quinielaUser", name);
    localStorage.setItem("quinielaAdmin", admin);
    setActiveTab(admin ? "admin" : "predict");
  };

  const handleLogout = () => {
    setUser(null);
    setIsAdmin(false);
    localStorage.removeItem("quinielaUser");
    localStorage.removeItem("quinielaAdmin");
  };

  if (!user) return <LoginView onLogin={handleLogin} />;

  if (loading) return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#050d0a", color: "#c8a96e", fontFamily: "Georgia", fontSize: 16 }}>
      Cargando quiniela... 🏆
    </div>
  );

  const tabs = isAdmin
    ? [{ id: "admin", label: "⚙️ Admin" }, { id: "scores", label: "🏅 Tabla" }, { id: "rules", label: "📋 Reglas" }]
    : [{ id: "predict", label: "⚽ Pronósticos" }, { id: "scores", label: "🏅 Tabla" }, { id: "rules", label: "📋 Reglas" }];

  return (
    <div style={{ minHeight: "100vh", maxWidth: 480, margin: "0 auto", background: "radial-gradient(ellipse at 20% 0%, #0d1f0f 0%, #050d0a 50%, #000 100%)", fontFamily: "'Georgia', serif", color: "#fff", paddingBottom: 80 }}>
      <div style={{ padding: "16px 16px 12px", borderBottom: "1px solid rgba(255,255,255,0.07)", position: "sticky", top: 0, zIndex: 10, background: "rgba(5,13,10,0.95)", backdropFilter: "blur(10px)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <span style={{ color: "#c8a96e", fontWeight: 900, fontSize: 15, letterSpacing: 1 }}>🏆 MUNDIAL 2026</span>
            <span style={{ color: "#ffffff44", fontSize: 12, marginLeft: 8 }}>{isAdmin ? "Admin" : user}</span>
          </div>
          <button onClick={handleLogout} style={{ background: "none", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 8, color: "#ffffff55", fontSize: 11, padding: "5px 10px", cursor: "pointer", fontFamily: "inherit" }}>Salir</button>
        </div>
      </div>
      <div style={{ paddingTop: 16 }}>
        {activeTab === "predict" && !isAdmin && <PredictionsView user={user} predictions={predictions} results={results} lockedPhases={lockedPhases} champion={predictions[user]?.champion || ""} savePrediction={savePrediction} saveChampion={saveChampion} />}
        {activeTab === "scores" && <ScoreboardView predictions={predictions} results={results} champion={champion} currentUser={user} />}
        {activeTab === "admin" && isAdmin && <AdminView predictions={predictions} results={results} lockedPhases={lockedPhases} champion={champion} saveResult={saveResult} toggleLockPhase={toggleLockPhase} saveChampionResult={saveChampionResult} />}
        {activeTab === "rules" && <RulesView />}
      </div>
      <div style={{ position: "fixed", bottom: 0, left: "50%", transform: "translateX(-50%)", width: "100%", maxWidth: 480, background: "rgba(5,13,10,0.97)", backdropFilter: "blur(10px)", borderTop: "1px solid rgba(255,255,255,0.08)", display: "flex" }}>
        {tabs.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{ flex: 1, background: "none", border: "none", color: activeTab === tab.id ? "#c8a96e" : "#ffffff44", fontSize: 13, fontWeight: activeTab === tab.id ? 800 : 500, padding: "14px 0", cursor: "pointer", fontFamily: "inherit", borderTop: activeTab === tab.id ? "2px solid #c8a96e" : "2px solid transparent", transition: "all 0.2s" }}>
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
}