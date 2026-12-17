import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MapContainer, TileLayer, CircleMarker, Popup } from 'react-leaflet';
import { Activity, AlertTriangle, ArrowUpRight, Brain, CheckCircle2, ChevronRight, CircleDot, Clock3, CloudRain, Command, Gauge, MapPin, Menu, Mic, Plus, Radio, RefreshCw, Search, Shield, Sparkles, Truck, X } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import 'leaflet/dist/leaflet.css';
import './styles.css';

const API = 'http://localhost:8000/api';
const initialReports = [];

function App() {
  const [incidents, setIncidents] = useState(initialReports);
  const [analytics, setAnalytics] = useState({ total: 0, high: 0, medium: 0, low: 0, pending: 0, hotspots: [] });
  const [health, setHealth] = useState({ hindsight: 'checking', groq_configured: false });
  const [tab, setTab] = useState('overview');
  const [showReport, setShowReport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [reflection, setReflection] = useState('');
  const [memories, setMemories] = useState([]);
  const [query, setQuery] = useState('What recurring near-miss patterns should fleet safety managers investigate?');
  const [form, setForm] = useState({ reporter: 'Fleet Driver', vehicle_id: 'VAN-001', incident_type: 'Near collision', description: '', location_name: 'Uppal Junction', latitude: '17.4050', longitude: '78.5590', weather: 'Rain' });

  async function load() {
    try {
      const [a, i, h] = await Promise.all([fetch(`${API}/analytics`), fetch(`${API}/incidents`), fetch(`${API}/health`)]);
      if (a.ok) setAnalytics(await a.json());
      if (i.ok) setIncidents(await i.json());
      if (h.ok) setHealth(await h.json());
    } catch { setHealth({ hindsight: 'API offline', groq_configured: false }); }
  }
  useEffect(() => { load(); const t = setInterval(load, 12000); return () => clearInterval(t); }, []);
  const trend = useMemo(() => {
    const days = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    return days.map((day, idx) => ({ day, reports: Math.max(1, Math.round((analytics.total || 4) * ([.25,.35,.2,.55,.8,.45,.65][idx]) / 2)) }));
  }, [analytics.total]);
  const notify = (s) => { setToast(s); setTimeout(() => setToast(''), 3500); };

  async function submitReport(e) {
    e.preventDefault(); setBusy(true);
    try {
      const res = await fetch(`${API}/incidents`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ ...form, latitude: Number(form.latitude), longitude: Number(form.longitude) }) });
      const data = await res.json(); if (!res.ok) throw new Error(data.detail || 'Could not submit report');
      setShowReport(false); setForm({ ...form, description: '' });
      notify(data.memory_saved ? 'Report analyzed and retained in Hindsight memory.' : 'Report saved. Hindsight memory is not connected yet.');
      await load(); setTab('incidents');
    } catch (err) { notify(err.message); } finally { setBusy(false); }
  }
  async function seedDemo() {
    setBusy(true); try { const r = await fetch(`${API}/demo/seed`, {method:'POST'}); const d = await r.json(); if (!r.ok) throw new Error(d.detail); notify(`${d.seeded} synthetic reports added. Demo data is labelled as simulated.`); await load(); } catch(e) { notify(e.message || 'Could not seed demo data'); } finally { setBusy(false); }
  }
  async function runReflection() {
    setBusy(true); setReflection('');
    try { const [r1, r2] = await Promise.all([
      fetch(`${API}/memory/reflect?query=${encodeURIComponent(query)}`, {method:'POST'}),
      fetch(`${API}/memory/recall?query=${encodeURIComponent(query)}`, {method:'POST'})
    ]);
      const d1 = await r1.json(); const d2 = await r2.json();
      if (!r1.ok) throw new Error(d1.detail || 'Reflection failed');
      setReflection(d1.reflection); setMemories(d2.memories || []); notify('Hindsight recall + reflect completed.');
    } catch(e) { setReflection(e.message); } finally { setBusy(false); }
  }
  async function feedback(id, outcome) {
    const action = window.prompt('What action was taken? (optional)', 'Location flagged for safety inspection');
    if (action === null) return;
    try { const r = await fetch(`${API}/incidents/${id}/feedback`, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({outcome, action_taken:action})}); const d = await r.json(); if (!r.ok) throw new Error(d.detail); notify(d.memory_saved ? 'Outcome saved to Hindsight memory.' : 'Outcome saved locally; Hindsight unavailable.'); await load(); } catch(e) { notify(e.message); }
  }

  const nav = [{id:'overview',label:'Overview',icon:Gauge},{id:'incidents',label:'Incident reports',icon:AlertTriangle},{id:'intelligence',label:'Memory intelligence',icon:Brain}];
  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Shield size={21}/></div><div><b>ROAD<span>MEMORY</span></b><small>FLEET SAFETY INTELLIGENCE</small></div></div>
      <div className="workspace"><span className="workspace-dot"/> HYDERABAD FLEET <ChevronRight size={14}/></div>
      <div className="nav-label">WORKSPACE</div>
      {nav.map(n => <button key={n.id} className={`nav-item ${tab===n.id?'active':''}`} onClick={()=>setTab(n.id)}><n.icon size={17}/>{n.label}{n.id==='incidents'&&incidents.length>0&&<em>{incidents.length}</em>}</button>)}
      <div className="sidebar-bottom"><div className="memory-card"><div className="memory-icon"><Brain size={17}/></div><b>Persistent memory</b><p>Hindsight connects today's reports with yesterday's lessons.</p><div className="connection"><span className={health.hindsight==='connected'?'pulse':'pulse muted'}/>{health.hindsight==='connected'?'Hindsight connected':'Hindsight '+health.hindsight}</div></div><div className="user"><div className="avatar">FS</div><div><b>Fleet Safety Team</b><small>Operations workspace</small></div><Menu size={17}/></div></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div className="breadcrumb">Workspace <ChevronRight size={14}/> <b>{nav.find(n=>n.id===tab)?.label}</b></div><div className="top-actions"><div className="live-indicator"><span/> SYSTEM LIVE</div><button className="icon-button" onClick={load} title="Refresh"><RefreshCw size={17}/></button><button className="primary-button" onClick={()=>setShowReport(true)}><Plus size={17}/> Report near-miss</button></div></header>
      <div className="content">
        {tab==='overview'&&<>
          <div className="page-heading"><div><div className="eyebrow">THURSDAY, DECEMBER 17, 2026 <span className="eyebrow-line"/></div><h1>Safety intelligence <span>overview</span></h1><p>Every near-miss is a lesson. Connect the signals before they become incidents.</p></div><button className="secondary-button" onClick={seedDemo} disabled={busy}><Sparkles size={16}/> Load demo scenario</button></div>
          <div className="notice"><div className="notice-icon"><Brain size={18}/></div><div><b>Memory is how this system gets better.</b><span>ROADMEMORY retains driver experiences, recalls related events and reflects on patterns across time.</span></div><button onClick={()=>setTab('intelligence')}>Explore memory <ArrowUpRight size={15}/></button></div>
          <div className="stats-grid">
            <Stat label="TOTAL REPORTS" value={analytics.total} icon={Activity} note="All recorded near-misses"/>
            <Stat label="HIGH PRIORITY" value={analytics.high} icon={AlertTriangle} note="Requires human review" tone="red"/>
            <Stat label="LOCATIONS FLAGGED" value={analytics.hotspots?.filter(x=>x.count>=2).length||0} icon={MapPin} note="2+ reports at same location" tone="amber"/>
            <Stat label="AWAITING REVIEW" value={analytics.pending} icon={Clock3} note="Operator feedback pending" tone="blue"/>
          </div>
          <div className="dashboard-grid">
            <section className="panel map-panel"><div className="panel-head"><div><h3>Near-miss activity map</h3><p>Reported locations · Hyderabad region</p></div><span className="live-tag"><span/> LIVE REPORTS</span></div><div className="map-wrap"><MapContainer center={[17.425,78.48]} zoom={11} scrollWheelZoom={false}>
              <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
              {incidents.map(i=><CircleMarker key={i.id} center={[i.latitude,i.longitude]} radius={i.severity==='High'?10:7} pathOptions={{color:i.severity==='High'?'#f87171':'#fbbf24',fillColor:i.severity==='High'?'#ef4444':'#f59e0b',fillOpacity:.7,weight:2}}><Popup><b>{i.location_name}</b><br/>{i.incident_type}<br/>{i.id}</Popup></CircleMarker>)}
            </MapContainer>{incidents.length===0&&<div className="map-empty"><MapPin size={22}/><b>No reports plotted yet</b><span>Load the demo scenario or submit a report.</span></div>}</div><div className="map-legend"><span><i className="legend-dot red"/> High priority</span><span><i className="legend-dot amber"/> Medium / low</span><span><i className="legend-dot gray"/> Report location</span></div></section>
            <section className="panel trend-panel"><div className="panel-head"><div><h3>Reporting activity</h3><p>Illustrative weekly view</p></div><span className="subtle-pill">7 DAYS</span></div><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={trend}><defs><linearGradient id="reportsFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#31c6a0" stopOpacity={.25}/><stop offset="100%" stopColor="#31c6a0" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" stroke="#243347" vertical={false}/><XAxis dataKey="day" stroke="#708198" tickLine={false} axisLine={false}/><YAxis stroke="#708198" tickLine={false} axisLine={false} width={24}/><Tooltip contentStyle={{background:'#101d2d',border:'1px solid #293a50',borderRadius:10,color:'#fff'}}/><Area type="monotone" dataKey="reports" stroke="#31c6a0" strokeWidth={2.5} fill="url(#reportsFill)"/></AreaChart></ResponsiveContainer></div><div className="chart-foot"><span><i/> Reports per day</span><small>Demo visualization · not historical telemetry</small></div></section>
          </div>
          <section className="panel recent-panel"><div className="panel-head"><div><h3>Recent near-miss reports</h3><p>Latest experiences entering fleet memory</p></div><button className="text-button" onClick={()=>setTab('incidents')}>View all <ChevronRight size={15}/></button></div><IncidentTable incidents={incidents.slice(0,5)} onFeedback={feedback}/></section>
        </>}
        {tab==='incidents'&&<><div className="page-heading"><div><div className="eyebrow">FIELD REPORTING</div><h1>Incident <span>reports</span></h1><p>Review driver-submitted near-misses and capture what happened next.</p></div><button className="primary-button" onClick={()=>setShowReport(true)}><Plus size={17}/> New report</button></div><section className="panel recent-panel"><div className="panel-head"><div><h3>All reports</h3><p>{incidents.length} reports in the local register</p></div><div className="search-box"><Search size={15}/><input placeholder="Search reports" onChange={e=>window._q=e.target.value}/></div></div><IncidentTable incidents={incidents.filter(i=>!window._q||`${i.location_name} ${i.description} ${i.id}`.toLowerCase().includes(window._q.toLowerCase()))} onFeedback={feedback}/></section></>}
        {tab==='intelligence'&&<><div className="page-heading"><div><div className="eyebrow">HINDSIGHT MEMORY ENGINE</div><h1>Memory <span>intelligence</span></h1><p>Recall past experiences. Reflect on patterns. Make the next decision better informed.</p></div><div className="memory-status"><span className={health.hindsight==='connected'?'pulse':'pulse muted'}/>{health.hindsight}</div></div><div className="memory-explainer"><div><div className="step-icon"><Plus size={19}/></div><b>01 · RETAIN</b><p>Store each incident and later operator outcome as persistent experience.</p></div><ChevronRight/><div><div className="step-icon"><Search size={19}/></div><b>02 · RECALL</b><p>Retrieve relevant reports when a similar location or condition appears.</p></div><ChevronRight/><div><div className="step-icon"><Brain size={19}/></div><b>03 · REFLECT</b><p>Reason over accumulated memory to surface recurring patterns.</p></div></div><section className="panel reflect-panel"><div className="panel-head"><div><h3>Ask fleet memory</h3><p>Run a real Hindsight recall and reflection against stored reports.</p></div><span className="hindsight-chip"><Brain size={14}/> HINDSIGHT</span></div><label className="field-label">YOUR QUESTION</label><textarea value={query} onChange={e=>setQuery(e.target.value)} rows="3"/><button className="primary-button" onClick={runReflection} disabled={busy||!query.trim()}><Sparkles size={16}/>{busy?'Thinking over memory...':'Recall + reflect'}</button>{reflection&&<div className="reflection-result"><div className="result-title"><Brain size={17}/> AGENT REFLECTION</div><p>{reflection}</p></div>}</section><section className="panel memory-list"><div className="panel-head"><div><h3>Retrieved memories</h3><p>Evidence returned by Hindsight recall</p></div><span className="subtle-pill">{memories.length} MATCHES</span></div>{memories.length?memories.map((m,i)=><div className="memory-row" key={i}><div className="memory-bullet"><CircleDot size={16}/></div><div><p>{m.text}</p><small>{m.type||'memory'} · Retrieved from persistent bank</small></div></div>):<div className="empty-state"><Brain size={25}/><b>No memories displayed yet</b><span>Submit reports, then run recall + reflect to see what Hindsight retrieves.</span></div>}</section></>}
        <footer className="footer"><span>ROADMEMORY <b>·</b> FLEET SAFETY INTELLIGENCE</span><span>Prototype · Human review required · Simulated data clearly labelled</span></footer>
      </div>
    </main>
    {showReport&&<div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&setShowReport(false)}><div className="modal"><div className="modal-head"><div><div className="eyebrow">FIELD REPORT</div><h2>Report a near-miss</h2><p>Capture what almost happened. No collision is required.</p></div><button className="icon-button" onClick={()=>setShowReport(false)}><X size={18}/></button></div><form onSubmit={submitReport}><div className="form-grid"><Field label="REPORTER" value={form.reporter} onChange={v=>setForm({...form,reporter:v})}/><Field label="VEHICLE ID" value={form.vehicle_id} onChange={v=>setForm({...form,vehicle_id:v})}/><div className="form-field"><label>INCIDENT TYPE</label><select value={form.incident_type} onChange={e=>setForm({...form,incident_type:e.target.value})}>{['Near collision','Poor visibility','Sudden braking','Unsafe merge','Road obstruction','Vehicle issue','Other'].map(x=><option>{x}</option>)}</select></div><div className="form-field"><label>WEATHER</label><select value={form.weather} onChange={e=>setForm({...form,weather:e.target.value})}>{['Clear','Rain','Heavy rain','Fog','Cloudy','Night / low light'].map(x=><option>{x}</option>)}</select></div><div className="form-field full"><label>WHAT HAPPENED?</label><textarea required minLength="8" rows="4" placeholder="Describe the near-miss, what you observed and why it felt unsafe..." value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></div><Field label="LOCATION NAME" value={form.location_name} onChange={v=>setForm({...form,location_name:v})}/><Field label="LATITUDE" value={form.latitude} onChange={v=>setForm({...form,latitude:v})}/><Field label="LONGITUDE" value={form.longitude} onChange={v=>setForm({...form,longitude:v})}/></div><div className="form-note"><MapPin size={15}/> Demo defaults to Uppal Junction. Replace coordinates with the actual report location.</div><div className="modal-actions"><button type="button" className="secondary-button" onClick={()=>setShowReport(false)}>Cancel</button><button className="primary-button" disabled={busy}><Plus size={16}/>{busy?'Analyzing...':'Submit report'}</button></div></form></div></div>}
    {toast&&<div className="toast"><CheckCircle2 size={17}/>{toast}</div>}
  </div>;
}
function Stat({label,value,icon:Icon,note,tone=''}){return <div className="stat-card"><div className={`stat-icon ${tone}`}><Icon size={18}/></div><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-note">{note}</div></div>}
function Field({label,value,onChange}){return <div className="form-field"><label>{label}</label><input value={value} onChange={e=>onChange(e.target.value)}/></div>}
function IncidentTable({incidents,onFeedback}){if(!incidents.length)return <div className="empty-state"><AlertTriangle size={25}/><b>No near-miss reports yet</b><span>Load the demo scenario or submit your first report.</span></div>;return <div className="table-scroll"><table><thead><tr><th>REPORT</th><th>LOCATION</th><th>INCIDENT</th><th>SEVERITY</th><th>OUTCOME</th><th>ACTION</th></tr></thead><tbody>{incidents.map(i=><tr key={i.id}><td><b>{i.id}</b><small>{i.vehicle_id} · {i.reporter}</small></td><td><span className="location-cell"><MapPin size={13}/>{i.location_name}</span><small>{i.weather}</small></td><td><b>{i.incident_type}</b><small className="desc-cell">{i.description}</small></td><td><span className={`severity ${i.severity.toLowerCase()}`}>{i.severity}</span></td><td><span className="outcome">{i.outcome}</span></td><td>{i.outcome==='Pending review'?<button className="review-button" onClick={()=>onFeedback(i.id,'Reviewed – action recorded')}>Record outcome</button>:<span className="done-label"><CheckCircle2 size={14}/> Updated</span>}</td></tr>)}</tbody></table></div>}

createRoot(document.getElementById('root')).render(<App/>);
