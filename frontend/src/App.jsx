import React, { useState, useEffect, useRef } from "react";

// Web Audio API Synthesizer for high-tech alerts
const playBeep = (type) => {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    
    osc.connect(gain);
    gain.connect(ctx.destination);
    
    if (type === "success") {
      // High-yield success tone
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, ctx.currentTime); // A5
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.3);
    } else if (type === "inject") {
      // Laser scan sound
      osc.type = "triangle";
      osc.frequency.setValueAtTime(600, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1200, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.15);
    } else if (type === "clear") {
      // Double drop tone
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(400, ctx.currentTime);
      osc.frequency.setValueAtTime(300, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.25);
    }
  } catch (e) {
    console.warn("Audio Context not allowed or supported yet.", e);
  }
};

export default function App() {
  const [history, setHistory] = useState([]);
  const [stats, setStats] = useState({
    total_count: 0,
    total_weight: 0,
    total_carbon_credits: 0,
    bin_breakdown: {
      BIN_A: { count: 0, weight: 0.0 },
      BIN_B: { count: 0, weight: 0.0 },
      BIN_C: { count: 0, weight: 0.0 }
    }
  });
  
  const [backendStatus, setBackendStatus] = useState("checking");
  const [isManifestOpen, setIsManifestOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  
  // Conveyor Simulator State
  const [simClass, setSimClass] = useState("cell phone");
  const [simWeight, setSimWeight] = useState(250);
  const [isSimulating, setIsSimulating] = useState(false);
  
  // Track previous items to detect new scans
  const prevHistoryLengthRef = useRef(0);
  
  const API_BASE = "http://localhost:8000";

  // Fetch backend data
  const fetchData = async (silent = false) => {
    try {
      const historyRes = await fetch(`${API_BASE}/history`);
      if (!historyRes.ok) throw new Error("History fetch error");
      const historyData = await historyRes.json();
      
      const statsRes = await fetch(`${API_BASE}/stats`);
      if (!statsRes.ok) throw new Error("Stats fetch error");
      const statsData = await statsRes.json();
      
      setHistory(historyData);
      setStats(statsData);
      setBackendStatus("active");
      
      // Play audio cue if a new item is detected
      if (!silent && historyData.length > prevHistoryLengthRef.current) {
        if (prevHistoryLengthRef.current > 0 && soundEnabled) {
          playBeep("success");
        }
        prevHistoryLengthRef.current = historyData.length;
      }
    } catch (err) {
      console.error(err);
      setBackendStatus("offline");
    }
  };

  // Poll server
  useEffect(() => {
    fetchData(true); // first silent load
    const interval = setInterval(() => {
      fetchData(false);
    }, 1500);
    return () => clearInterval(interval);
  }, [soundEnabled]);

  // Inject Simulated Object
  const handleSimulateScan = async (e) => {
    e.preventDefault();
    setIsSimulating(true);
    if (soundEnabled) playBeep("inject");
    
    try {
      const res = await fetch(`${API_BASE}/evaluate_board`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          object_class: simClass,
          weight: Number(simWeight)
        })
      });
      
      if (res.ok) {
        await fetchData(true); // force load updates silently
        // Add random variation to weight slider for next simulation
        setSimWeight(Math.floor(Math.random() * 850) + 120);
      }
    } catch (err) {
      alert("Failed to reach FastAPI Backend. Make sure it is running on port 8000!");
    } finally {
      setIsSimulating(false);
    }
  };

  // Clear Ledger History
  const handleClearHistory = async () => {
    if (!window.confirm("Are you sure you want to wipe the SQLite ledger history?")) return;
    try {
      const res = await fetch(`${API_BASE}/history`, { method: "DELETE" });
      if (res.ok) {
        if (soundEnabled) playBeep("clear");
        prevHistoryLengthRef.current = 0;
        fetchData(true);
      }
    } catch (err) {
      alert("Error clearing history.");
    }
  };

  // Calculated materials for EPR Manifest based on actual scanned items
  const calculateMaterials = () => {
    let gold = 0;
    let silver = 0;
    let copper = 0;
    let plastic = 0;
    
    history.forEach(item => {
      const w = item.weight;
      if (item.bin === "BIN_A") {
        gold += w * 0.0025; // 2.5mg per gram
        silver += w * 0.012; // 12mg per gram
        copper += w * 0.15;  // 15% copper
        plastic += w * 0.05; // 5% plastic casing
      } else if (item.bin === "BIN_B") {
        gold += w * 0.0004;
        silver += w * 0.003;
        copper += w * 0.28;  // High copper density in boards
        plastic += w * 0.40;
      } else {
        gold += w * 0.00002;
        silver += w * 0.0001;
        copper += w * 0.04;
        plastic += w * 0.85; // Mostly plastic casings
      }
    });

    return {
      gold: gold.toFixed(3),
      silver: silver.toFixed(2),
      copper: (copper / 1000).toFixed(3), // convert to kg
      plastic: (plastic / 1000).toFixed(3) // convert to kg
    };
  };

  const materials = calculateMaterials();
  const totalWeightKg = (stats.total_weight / 1000).toFixed(3);
  
  // Custom mock QR code generator (renders clean structural SVG elements)
  const renderMockQRCode = () => {
    return (
      <svg width="180" height="180" viewBox="0 0 100 100" style={{ background: '#fff', padding: '10px', borderRadius: '12px' }}>
        {/* Anchor Squares */}
        <rect x="0" y="0" width="20" height="20" fill="#000" />
        <rect x="2" y="2" width="16" height="16" fill="#fff" />
        <rect x="5" y="5" width="10" height="10" fill="#000" />

        <rect x="80" y="0" width="20" height="20" fill="#000" />
        <rect x="82" y="2" width="16" height="16" fill="#fff" />
        <rect x="85" y="5" width="10" height="10" fill="#000" />

        <rect x="0" y="80" width="20" height="20" fill="#000" />
        <rect x="2" y="82" width="16" height="16" fill="#fff" />
        <rect x="5" y="85" width="10" height="10" fill="#000" />

        {/* Small Alignment Squares */}
        <rect x="70" y="70" width="8" height="8" fill="#000" />
        <rect x="72" y="72" width="4" height="4" fill="#fff" />

        {/* Dynamic Matrix Dots (Mock Data representation) */}
        <rect x="30" y="5" width="6" height="6" fill="#000" />
        <rect x="42" y="8" width="8" height="4" fill="#000" />
        <rect x="58" y="2" width="4" height="12" fill="#000" />
        
        <rect x="30" y="25" width="10" height="4" fill="#000" />
        <rect x="45" y="22" width="6" height="8" fill="#000" />
        <rect x="60" y="30" width="12" height="4" fill="#000" />
        <rect x="80" y="28" width="8" height="8" fill="#000" />

        <rect x="10" y="35" width="4" height="14" fill="#000" />
        <rect x="20" y="45" width="12" height="6" fill="#000" />
        <rect x="38" y="40" width="8" height="8" fill="#000" />
        <rect x="55" y="48" width="14" height="6" fill="#000" />
        <rect x="78" y="42" width="6" height="10" fill="#000" />

        <rect x="5" y="60" width="12" height="8" fill="#000" />
        <rect x="25" y="62" width="8" height="4" fill="#000" />
        <rect x="40" y="58" width="6" height="12" fill="#000" />
        <rect x="52" y="68" width="10" height="4" fill="#000" />
        <rect x="85" y="60" width="10" height="6" fill="#000" />

        <rect x="30" y="80" width="8" height="12" fill="#000" />
        <rect x="45" y="85" width="16" height="4" fill="#000" />
        <rect x="48" y="78" width="6" height="4" fill="#000" />
        <rect x="62" y="82" width="4" height="14" fill="#000" />

        {/* Tiny Golden Project Core Overlay */}
        <rect x="44" y="44" width="12" height="12" fill="#f59e0b" rx="2" />
        <circle cx="50" cy="50" r="3" fill="#000" />
      </svg>
    );
  };

  return (
    <div style={{ padding: "30px 20px", maxWidth: "1280px", margin: "0 auto" }}>
      
      {/* HEADER SECTION */}
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "30px" }} className="glass-panel">
        <div style={{ padding: "20px 25px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span style={{ fontSize: "1.8rem", fontWeight: "800", background: "linear-gradient(90deg, #f59e0b, #fbbf24)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", fontFamily: "var(--font-display)" }}>
              PROJECT AURUM
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", background: "rgba(255,255,255,0.03)", padding: "4px 10px", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.05)" }}>
              <span className={`pulse-indicator ${backendStatus === "active" ? (history.length > 0 && history[0].bin === "BIN_A" ? "sorting" : "") : "offline"}`} />
              <span style={{ fontSize: "0.75rem", fontWeight: "600", textTransform: "uppercase", color: backendStatus === "active" ? "var(--emerald)" : "var(--crimson)", letterSpacing: "0.5px" }}>
                {backendStatus === "active" ? "System Active" : "Valuation Engine Offline"}
              </span>
            </div>
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", marginTop: "4px" }}>
            AI-Driven Precious Metal Valuation & Conveyor Sorting Ledger
          </p>
        </div>
        
        {/* System Settings Buttons */}
        <div style={{ padding: "0 25px", display: "flex", gap: "12px" }}>
          <button 
            className="btn-secondary" 
            onClick={() => setSoundEnabled(!soundEnabled)} 
            title="Toggle Notification Sounds"
            style={{ padding: "8px 12px" }}
          >
            {soundEnabled ? (
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M15.536 8.464a5 5 0 010 7.072M18.364 5.636a9 9 0 010 12.728M12 18.75V5.25L7.75 9H4.5v6h3.25L12 18.75z"/></svg>
            ) : (
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M17.25 9.75L19.5 12m0 0l2.25 2.25M19.5 12l2.25-2.25M19.5 12l-2.25 2.25m-10.5-6H4.5v6h3.25L12 18.75V5.25L7.75 9z"/></svg>
            )}
            Sound: {soundEnabled ? "ON" : "OFF"}
          </button>
          
          <button className="btn-secondary" onClick={() => fetchData(true)} style={{ padding: "8px 12px" }}>
            <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"/></svg>
            Sync
          </button>
        </div>
      </header>

      {/* METRIC CARDS GRID */}
      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "20px", marginBottom: "30px" }}>
        
        {/* TOTAL THROUGHPUT */}
        <div className="glass-panel" style={{ padding: "20px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
            <span style={{ fontSize: "0.85rem", textTransform: "uppercase", color: "var(--text-secondary)", fontWeight: "600", letterSpacing: "0.5px" }}>Total Throughput</span>
            <div style={{ color: "var(--gold)", background: "rgba(245, 158, 11, 0.1)", borderRadius: "8px", padding: "6px" }}>
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M3 7.5L7.5 3m0 0L12 7.5M7.5 3v13.5m13.5 0L16.5 21m0 0L12 16.5m4.5 4.5V7.5"/></svg>
            </div>
          </div>
          <div>
            <div style={{ fontSize: "2rem", fontWeight: "800", fontFamily: "var(--font-display)" }}>
              {stats.total_count} <span style={{ fontSize: "1rem", color: "var(--text-secondary)", fontWeight: "500" }}>Units</span>
            </div>
            <div style={{ fontSize: "1.1rem", color: "var(--gold)", fontWeight: "600", marginTop: "2px" }}>
              {totalWeightKg} <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>kg processed</span>
            </div>
          </div>
        </div>

        {/* CARBON CREDIT OFFSET */}
        <div className="glass-panel" style={{ padding: "20px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
            <span style={{ fontSize: "0.85rem", textTransform: "uppercase", color: "var(--text-secondary)", fontWeight: "600", letterSpacing: "0.5px" }}>Carbon Offset Credits</span>
            <div style={{ color: "var(--emerald)", background: "rgba(16, 185, 129, 0.1)", borderRadius: "8px", padding: "6px" }}>
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M12 3v18m9-9H3m12-4.5a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
            </div>
          </div>
          <div>
            <div style={{ fontSize: "2rem", fontWeight: "800", fontFamily: "var(--font-display)", color: "var(--emerald)" }}>
              {stats.total_carbon_credits.toFixed(4)}
            </div>
            <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "2px" }}>
              Estimated tons CO2e saved
            </div>
          </div>
        </div>

        {/* PRECIOUS METALS ESTIMATION */}
        <div className="glass-panel" style={{ padding: "20px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
            <span style={{ fontSize: "0.85rem", textTransform: "uppercase", color: "var(--text-secondary)", fontWeight: "600", letterSpacing: "0.5px" }}>Precious Metals Extracted</span>
            <div style={{ color: "var(--gold)", background: "rgba(245, 158, 11, 0.1)", borderRadius: "8px", padding: "6px" }}>
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25"/></svg>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", fontSize: "0.85rem" }}>
            <div>
              <div style={{ color: "var(--text-secondary)" }}>Gold (Au)</div>
              <div style={{ fontWeight: "700", color: "#fbbf24", fontSize: "1.05rem" }}>{materials.gold} g</div>
            </div>
            <div>
              <div style={{ color: "var(--text-secondary)" }}>Silver (Ag)</div>
              <div style={{ fontWeight: "700", color: "#e5e7eb", fontSize: "1.05rem" }}>{materials.silver} g</div>
            </div>
            <div>
              <div style={{ color: "var(--text-secondary)" }}>Copper (Cu)</div>
              <div style={{ fontWeight: "700", color: "#f97316", fontSize: "1.05rem" }}>{materials.copper} kg</div>
            </div>
            <div>
              <div style={{ color: "var(--text-secondary)" }}>Plastics</div>
              <div style={{ fontWeight: "700", color: "#38bdf8", fontSize: "1.05rem" }}>{materials.plastic} kg</div>
            </div>
          </div>
        </div>

        {/* VALUATION BREAKDOWN */}
        <div className="glass-panel" style={{ padding: "20px" }}>
          <span style={{ fontSize: "0.85rem", textTransform: "uppercase", color: "var(--text-secondary)", fontWeight: "600", letterSpacing: "0.5px", display: "block", marginBottom: "12px" }}>Bin Distributions</span>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            
            {/* Bin A */}
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", marginBottom: "2px" }}>
                <span>Bin A (Hydrometallurgy)</span>
                <span style={{ color: "var(--emerald)", fontWeight: "600" }}>{stats.bin_breakdown.BIN_A.count} items ({(stats.bin_breakdown.BIN_A.weight/1000).toFixed(2)}kg)</span>
              </div>
              <div style={{ height: "4px", background: "rgba(255,255,255,0.05)", borderRadius: "2px", overflow: "hidden" }}>
                <div style={{ height: "100%", background: "var(--emerald)", width: `${stats.total_count ? (stats.bin_breakdown.BIN_A.count / stats.total_count) * 100 : 0}%` }} />
              </div>
            </div>
            
            {/* Bin B */}
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", marginBottom: "2px" }}>
                <span>Bin B (Smelting)</span>
                <span style={{ color: "var(--gold)", fontWeight: "600" }}>{stats.bin_breakdown.BIN_B.count} items ({(stats.bin_breakdown.BIN_B.weight/1000).toFixed(2)}kg)</span>
              </div>
              <div style={{ height: "4px", background: "rgba(255,255,255,0.05)", borderRadius: "2px", overflow: "hidden" }}>
                <div style={{ height: "100%", background: "var(--gold)", width: `${stats.total_count ? (stats.bin_breakdown.BIN_B.count / stats.total_count) * 100 : 0}%` }} />
              </div>
            </div>

            {/* Bin C */}
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", marginBottom: "2px" }}>
                <span>Bin C (Shredding)</span>
                <span style={{ color: "var(--blue)", fontWeight: "600" }}>{stats.bin_breakdown.BIN_C.count} items ({(stats.bin_breakdown.BIN_C.weight/1000).toFixed(2)}kg)</span>
              </div>
              <div style={{ height: "4px", background: "rgba(255,255,255,0.05)", borderRadius: "2px", overflow: "hidden" }}>
                <div style={{ height: "100%", background: "var(--blue)", width: `${stats.total_count ? (stats.bin_breakdown.BIN_C.count / stats.total_count) * 100 : 0}%` }} />
              </div>
            </div>

          </div>
        </div>

      </section>

      {/* MIDDLE ROW: SIMULATION PANEL & CONVEYOR TRACK */}
      <section style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: "20px", marginBottom: "30px" }}>
        
        {/* HARWARE SIMULATOR INPUT FORM */}
        <div className="glass-panel" style={{ padding: "20px" }}>
          <h3 style={{ fontSize: "1.1rem", marginBottom: "15px", display: "flex", alignItems: "center", gap: "8px", borderBottom: "1px solid rgba(255,255,255,0.05)", paddingBottom: "10px", color: "var(--gold)" }}>
            <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z"/></svg>
            Conveyor Injector Simulator
          </h3>
          
          <form onSubmit={handleSimulateScan} style={{ display: "flex", flexDirection: "column", gap: "15px" }}>
            <div>
              <label style={{ fontSize: "0.8rem", color: "var(--text-secondary)", display: "block", marginBottom: "6px" }}>Select Board Category</label>
              <select 
                value={simClass}
                onChange={(e) => setSimClass(e.target.value)}
                style={{ width: "100%", padding: "10px", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: "8px", color: "var(--text-primary)", outline: "none" }}
              >
                <option value="cell phone" style={{background: '#111827'}}>Cell Phone (RAM, High Yield)</option>
                <option value="laptop" style={{background: '#111827'}}>Laptop Motherboard (High Yield)</option>
                <option value="keyboard" style={{background: '#111827'}}>Keyboard Circuitry (Medium Yield)</option>
                <option value="tv" style={{background: '#111827'}}>CRT/TV Control Board (Medium Yield)</option>
                <option value="remote" style={{background: '#111827'}}>Remote Control board (Medium Yield)</option>
                <option value="mouse" style={{background: '#111827'}}>Plastic Computer Mouse (Low Yield)</option>
                <option value="plastic cup" style={{background: '#111827'}}>General Polycarbonate Scraps (Low Yield)</option>
              </select>
            </div>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", color: "var(--text-secondary)", marginBottom: "6px" }}>
                <span>Simulated Handshake Weight</span>
                <span style={{ color: "var(--gold)", fontWeight: "700" }}>{simWeight} g</span>
              </div>
              <input 
                type="range" 
                min="40" 
                max="1500" 
                value={simWeight}
                onChange={(e) => setSimWeight(e.target.value)}
              />
            </div>

            <button 
              type="submit" 
              className="btn-aurum" 
              disabled={isSimulating || backendStatus !== "active"}
              style={{ width: "100%", justifyContent: "center" }}
            >
              {isSimulating ? "Processing Handshake..." : "Inject Simulated Item"}
            </button>
          </form>
        </div>

        {/* CONVEYOR TRACK VISUALIZER */}
        <div className="glass-panel" style={{ padding: "20px", display: "flex", flexDirection: "column", justifyContent: "space-between", position: "relative", overflow: "hidden" }}>
          
          <div>
            <h3 style={{ fontSize: "1.1rem", display: "flex", alignItems: "center", gap: "8px", borderBottom: "1px solid rgba(255,255,255,0.05)", paddingBottom: "10px" }}>
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
              Conveyor Line Active Scan Feedback
            </h3>
          </div>

          {/* Conveyor Belt Display */}
          <div style={{ margin: "20px 0", background: "rgba(0,0,0,0.3)", borderRadius: "12px", border: "1px dashed rgba(255,255,255,0.1)", padding: "20px", height: "130px", display: "flex", alignItems: "center", position: "relative" }}>
            
            {/* Belt Dots Background */}
            <div style={{ position: "absolute", left: 0, right: 0, height: "4px", background: "rgba(255,255,255,0.05)", borderTop: "2px dotted rgba(245,158,11,0.2)", top: "50%", transform: "translateY(-50%)", width: "100%", overflow: "hidden" }} />
            
            {/* Conveyor Items List */}
            <div style={{ display: "flex", gap: "25px", width: "100%", zIndex: 1, overflowX: "auto", padding: "10px 0" }}>
              {history.slice(0, 4).reverse().map((item, idx) => {
                let badgeClass = "badge-c";
                let dest = "BIN C (Shred)";
                if (item.bin === "BIN_A") {
                  badgeClass = "badge-a";
                  dest = "BIN A (Hydro)";
                } else if (item.bin === "BIN_B") {
                  badgeClass = "badge-b";
                  dest = "BIN B (Smelt)";
                }
                
                return (
                  <div 
                    key={item.id}
                    className="glass-panel"
                    style={{ 
                      flex: "0 0 160px",
                      padding: "10px 14px",
                      background: "rgba(17, 24, 39, 0.95)",
                      borderLeft: `4px solid ${item.bin === "BIN_A" ? "var(--emerald)" : item.bin === "BIN_B" ? "var(--gold)" : "var(--blue)"}`,
                      animation: idx === 3 ? "float 2s infinite ease-in-out" : "none"
                    }}
                  >
                    <div style={{ fontSize: "0.8rem", fontWeight: "700", textTransform: "capitalize", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.object_class}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", margin: "4px 0" }}>
                      Weight: {item.weight}g
                    </div>
                    <span className={`badge ${badgeClass}`} style={{ fontSize: "0.65rem", padding: "2px 6px" }}>
                      {dest}
                    </span>
                  </div>
                );
              })}

              {history.length === 0 && (
                <div style={{ color: "var(--text-muted)", fontSize: "0.9rem", textAlign: "center", width: "100%", padding: "10px" }}>
                  Waiting for webcam object scan or simulated injector payload...
                </div>
              )}
            </div>

            {/* Target Bin Graphic Indicators */}
            <div style={{ position: "absolute", right: "20px", display: "flex", gap: "10px", top: "50%", transform: "translateY(-50%)", pointerEvents: "none", zIndex: 2 }}>
              <div style={{ background: "rgba(16, 185, 129, 0.1)", border: "1px solid var(--emerald)", borderRadius: "4px", padding: "4px 8px", fontSize: "0.65rem", color: "var(--emerald)", fontWeight: "800" }}>A</div>
              <div style={{ background: "rgba(245, 158, 11, 0.1)", border: "1px solid var(--gold)", borderRadius: "4px", padding: "4px 8px", fontSize: "0.65rem", color: "var(--gold)", fontWeight: "800" }}>B</div>
              <div style={{ background: "rgba(59, 130, 246, 0.1)", border: "1px solid var(--blue)", borderRadius: "4px", padding: "4px 8px", fontSize: "0.65rem", color: "var(--blue)", fontWeight: "800" }}>C</div>
            </div>

          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
              Latest classification events appear first (left side of conveyor).
            </span>
            <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", display: "flex", alignItems: "center", gap: "4px" }}>
              <span className="pulse-indicator" style={{ width: "6px", height: "6px" }} />
              Live polling active
            </span>
          </div>

        </div>

      </section>

      {/* LOWER SECTION: LEDGER TABLE & COMPLIANCE ACTION */}
      <section style={{ display: "grid", gridTemplateColumns: "2.2fr 1fr", gap: "20px", alignItems: "start" }}>
        
        {/* SQLite LEDGER LIST */}
        <div className="glass-panel" style={{ padding: "20px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "15px", borderBottom: "1px solid rgba(255,255,255,0.05)", paddingBottom: "10px" }}>
            <h3 style={{ fontSize: "1.1rem" }}>
              System Ledger Logs (SQLite DB)
            </h3>
            <button className="btn-secondary" onClick={handleClearHistory} style={{ padding: "6px 12px", fontSize: "0.8rem", color: "var(--crimson)", borderColor: "rgba(239, 68, 68, 0.2)" }}>
              Clear Logs
            </button>
          </div>

          <div style={{ maxHeight: "350px", overflowY: "auto" }}>
            {history.length > 0 ? (
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Class</th>
                    <th>Weight</th>
                    <th>PMDI Index</th>
                    <th>Carbon Offset</th>
                    <th>Destination</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((item) => {
                    let badgeClass = "badge-c";
                    let destName = "BIN_C: Shredder";
                    if (item.bin === "BIN_A") {
                      badgeClass = "badge-a";
                      destName = "BIN_A: Hydromet";
                    } else if (item.bin === "BIN_B") {
                      badgeClass = "badge-b";
                      destName = "BIN_B: Smelter";
                    }
                    
                    const timeStr = new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
                    
                    return (
                      <tr key={item.id}>
                        <td style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>{timeStr}</td>
                        <td style={{ fontWeight: "600", textTransform: "capitalize" }}>{item.object_class}</td>
                        <td style={{ fontFamily: "monospace" }}>{item.weight} g</td>
                        <td style={{ color: "var(--gold)", fontWeight: "600" }}>{item.pmdi_value.toFixed(2)}</td>
                        <td style={{ color: "var(--emerald)", fontWeight: "600" }}>+{item.carbon_credit.toFixed(4)}</td>
                        <td>
                          <span className={`badge ${badgeClass}`}>
                            {destName}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div style={{ textAlign: "center", padding: "40px", color: "var(--text-muted)" }}>
                <svg width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24" style={{ marginBottom: "10px", opacity: 0.5 }}><path d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z"/></svg>
                <p>No logged sorting transactions found.</p>
                <p style={{ fontSize: "0.8rem", marginTop: "4px" }}>Start the webcam script or use the injector to feed items.</p>
              </div>
            )}
          </div>
        </div>

        {/* REGULATORY COMPLIANCE ACTION BLOCK */}
        <div className="glass-panel" style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "15px" }}>
          <h3 style={{ fontSize: "1.1rem", borderBottom: "1px solid rgba(255,255,255,0.05)", paddingBottom: "10px" }}>
            EPR Audit Reporting
          </h3>
          
          <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", lineHeight: "1.4" }}>
            Generate the official **Extended Producer Responsibility (EPR)** compliance audit ledger data. This generates environmental offsets, validates legal compliance, and records credit payloads.
          </p>

          <div style={{ background: "rgba(255, 255, 255, 0.02)", border: "1px solid rgba(255, 255, 255, 0.05)", borderRadius: "10px", padding: "15px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", fontSize: "0.85rem" }}>
              <span style={{ color: "var(--text-secondary)" }}>Total Weight:</span>
              <span style={{ fontWeight: "700" }}>{totalWeightKg} kg</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px", fontSize: "0.85rem" }}>
              <span style={{ color: "var(--text-secondary)" }}>Total Credits:</span>
              <span style={{ color: "var(--emerald)", fontWeight: "700" }}>{stats.total_carbon_credits.toFixed(4)} CO2e</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem" }}>
              <span style={{ color: "var(--text-secondary)" }}>Audit Status:</span>
              <span style={{ color: history.length > 0 ? "var(--gold)" : "var(--text-muted)", fontWeight: "700" }}>
                {history.length > 0 ? "PENDING SIGNATURE" : "EMPTY LEDGER"}
              </span>
            </div>
          </div>

          <button 
            className="btn-aurum" 
            onClick={() => {
              if (history.length === 0) {
                alert("Please scan or inject some e-waste items first before generating a compliance certificate!");
                return;
              }
              setIsManifestOpen(true);
            }}
            style={{ width: "100%", justifyContent: "center" }}
            disabled={history.length === 0}
          >
            <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
            Generate EPR Manifest
          </button>
        </div>

      </section>

      {/* COMPLIANCE CERTIFICATE MODAL */}
      {isManifestOpen && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(5, 8, 16, 0.85)", backdropFilter: "blur(8px)", display: "flex", justifyContent: "center", alignItems: "center", zIndex: 1000, padding: "20px" }}>
          
          <div className="glass-panel" style={{ width: "100%", maxWidth: "580px", background: "var(--bg-secondary)", border: "1px solid var(--gold)", boxShadow: "0 0 50px rgba(245, 158, 11, 0.15)", overflow: "hidden", position: "relative" }}>
            
            {/* Modal Certificate Frame Details */}
            <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: "6px", background: "linear-gradient(90deg, var(--gold), #fbbf24, var(--emerald))" }} />
            
            <div style={{ padding: "30px" }}>
              
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", marginBottom: "20px" }}>
                <div>
                  <h2 style={{ fontSize: "1.4rem", color: "var(--gold)", fontWeight: "800", textTransform: "uppercase" }}>EPR Certificate of Compliance</h2>
                  <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>CONVEYOR BATCH SORTATION MANIFEST</p>
                </div>
                <button 
                  onClick={() => setIsManifestOpen(false)}
                  style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer", fontSize: "1.5rem" }}
                  title="Close Modal"
                >
                  &times;
                </button>
              </div>

              {/* Manifest Body Content */}
              <div style={{ display: "flex", flexDirection: "column", gap: "15px", padding: "18px", background: "rgba(0,0,0,0.25)", border: "1px solid rgba(255,255,255,0.03)", borderRadius: "10px", fontSize: "0.85rem", lineHeight: "1.5", marginBottom: "20px" }}>
                
                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid rgba(255,255,255,0.05)", paddingBottom: "8px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Audit Registry ID:</span>
                  <span style={{ fontFamily: "monospace", fontWeight: "700" }}>AURUM-EPR-{Math.floor(100000 + Math.random() * 900000)}-2026</span>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid rgba(255,255,255,0.05)", paddingBottom: "8px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Timestamp:</span>
                  <span>{new Date().toLocaleString()}</span>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid rgba(255,255,255,0.05)", paddingBottom: "8px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Total Items Sorted:</span>
                  <span style={{ fontWeight: "700" }}>{stats.total_count} electronic units</span>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid rgba(255,255,255,0.05)", paddingBottom: "8px" }}>
                  <span style={{ color: "var(--text-secondary)" }}>Net Weight Diverted:</span>
                  <span style={{ fontWeight: "700" }}>{totalWeightKg} kg ({(stats.total_weight * 0.00220462).toFixed(2)} lbs)</span>
                </div>

                <div>
                  <div style={{ color: "var(--text-secondary)", marginBottom: "6px" }}>Material Recovery Yield Estimates:</div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 15px", background: "rgba(255,255,255,0.02)", padding: "10px", borderRadius: "8px" }}>
                    <div>• Gold (Au): <strong style={{ color: "var(--gold)" }}>{materials.gold} g</strong></div>
                    <div>• Silver (Ag): <strong style={{ color: "#e5e7eb" }}>{materials.silver} g</strong></div>
                    <div>• Copper (Cu): <strong style={{ color: "#f97316" }}>{materials.copper} kg</strong></div>
                    <div>• Plastic Polymers: <strong style={{ color: "#38bdf8" }}>{materials.plastic} kg</strong></div>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", paddingTop: "5px" }}>
                  <span style={{ color: "var(--emerald)", fontWeight: "600" }}>Validated Carbon Offsets:</span>
                  <strong style={{ color: "var(--emerald)", fontSize: "1rem" }}>{stats.total_carbon_credits.toFixed(4)} CO2e Credits</strong>
                </div>

              </div>

              {/* QR and Manifest Block */}
              <div style={{ display: "flex", gap: "25px", alignItems: "center", justifyContent: "space-between" }}>
                <div>
                  <h4 style={{ color: "var(--gold)", fontWeight: "700", marginBottom: "6px" }}>Corporate Registry Payload</h4>
                  <p style={{ color: "var(--text-secondary)", fontSize: "0.75rem", lineHeight: "1.4" }}>
                    Scan QR code with a ledger terminal to instantly ledger environmental credits on the carbon chain network. Authorized signature generated by Project Aurum Core API.
                  </p>
                </div>
                {renderMockQRCode()}
              </div>

              {/* Action Buttons */}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px", marginTop: "25px" }}>
                <button className="btn-secondary" onClick={() => setIsManifestOpen(false)}>
                  Close
                </button>
                <button className="btn-aurum" onClick={() => {
                  window.print();
                }}>
                  Print Manifest
                </button>
              </div>

            </div>

          </div>

        </div>
      )}

    </div>
  );
}
