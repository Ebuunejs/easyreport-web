import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, Paper, Skeleton, Stack, Tab, Tabs } from '@mui/material';
import PeopleOutline from '@mui/icons-material/PeopleOutline';
import Schedule from '@mui/icons-material/Schedule';
import EventBusyOutlined from '@mui/icons-material/EventBusyOutlined';
import TrendingUp from '@mui/icons-material/TrendingUp';
import BeachAccessOutlined from '@mui/icons-material/BeachAccessOutlined';
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Tooltip } from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { loadDashboard, dateText } from './dashboardData';
import './Dashboard.css';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip);

const number = value => value == null ? '–' : Number(value).toLocaleString('de-CH', { maximumFractionDigits: 2 });
const money = value => value == null ? '–' : Number(value).toLocaleString('de-CH', { style: 'currency', currency: 'CHF' });
const months = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

function Metric({ title, value, children, icon, color }) {
  return <Paper component="section" className="dash-metric" elevation={0}>
    <div className="dash-label">
      <span style={{ color, background: color + '10' }}>{icon}</span>{title}
    </div>
    <strong style={{ '--digits': Math.max(6, String(value).length) }}>{value}</strong>
    <div className="dash-muted">{children}</div>
  </Paper>;
}

function Panel({ title, aside, children }) {
  return <Paper component="section" elevation={0} className="dash-panel">
    <div className="dash-panel-head"><h2>{title}</h2>{aside != null && <span>{aside}</span>}</div>
    {children}
  </Paper>;
}

function Entries({ rows, empty }) {
  if (!rows?.length) return <div className="dash-empty">{rows ? empty : 'Daten nicht verfügbar'}</div>;
  return <ul className="dash-entries">
    {rows.map(({ title, detail, day, tag }, index) => <li key={index}>
      {day && <time dateTime={day}>{day.slice(8)}. {months[Number(day.slice(5, 7)) - 1]}</time>}
      <div><b>{title}</b><div className="dash-muted">{detail}</div></div>
      {tag && <span>{tag}</span>}
    </li>)}
  </ul>;
}

function Worklist({ data }) {
  const [tab, select] = useState(0);
  const approvals = data.approvals?.map(a => ({
    title: a.employee_name || 'Mitarbeiter', detail: [dateText(a.date), a.project_name].filter(Boolean).join(' · '),
    tag: number(a.total_hours) + ' h'
  }));
  const groups = [
    ['Freigaben', approvals, 'Keine offenen Freigaben'],
    ['Hinweise', data.warnings, 'Keine Auffälligkeiten in den letzten 7 Tagen'],
    ['Termine', data.events, 'Keine Termine in den nächsten 30 Tagen']
  ];
  const [, rows, empty] = groups[tab];
  return <Panel title="Aufgaben & Termine" aside={['Zeiterfassung', 'Letzte 7 Tage', 'Nächste 30 Tage'][tab]}>
    <Tabs value={tab} onChange={(_, value) => select(value)} variant="scrollable" scrollButtons="auto"
      aria-label="Aufgaben und Termine" sx={{ minHeight: 38, borderBottom: '1px solid #e7edf2',
        '& .MuiTab-root': { minWidth: 0, minHeight: 38, p: 1, fontSize: 13, fontWeight: 600, textTransform: 'none' },
        '& .Mui-selected': { color: '#057787 !important' }, '& .MuiTabs-indicator': { bgcolor: '#07899b' } }}>
      {groups.map(([label, list]) => <Tab key={label} label={label + ' (' + (list?.length ?? '–') + ')'} />)}
    </Tabs>
    <Box role="tabpanel" aria-label={groups[tab][0]} key={tab}><Entries rows={rows} empty={empty} /></Box>
  </Panel>;
}

function HoursChart({ data }) {
  const values = Array(12).fill(0);
  data.hours?.monthly_hours_data?.forEach(m => { values[m.month - 1] = Number(m.hours); });
  const current = Number(data.day.slice(5, 7)) - 1;
  const year = data.day.slice(0, 4);
  return <Panel title="Arbeitsstunden" aside={year}>
    <div className="dash-year"><strong>{data.hours ? number(values.reduce((a, b) => a + b, 0)) : '–'} h</strong> seit Jahresbeginn</div>
    <div className="dash-chart">
      {data.hours ? <Bar aria-label={'Arbeitsstunden pro Monat ' + year} data={{
        labels: months,
        datasets: [{ label: 'Stunden', data: values, borderRadius: 5, maxBarThickness: 32,
          backgroundColor: values.map((_, i) => i === current ? '#087d91' : '#9cd9df'), hoverBackgroundColor: '#19547a' }]
      }} options={{ responsive: true, maintainAspectRatio: false, animation: false,
        plugins: { legend: { display: false }, tooltip: { displayColors: false } },
        scales: {
          x: { grid: { display: false }, border: { display: false }, ticks: { maxRotation: 0, color: '#546d80', font: { size: 11 } } },
          y: { beginAtZero: true, border: { display: false }, grid: { color: '#e7eef2' }, ticks: { maxTicksLimit: 5, color: '#546d80', font: { size: 11 } } }
        } }} /> : <div className="dash-empty">Stundendaten nicht verfügbar</div>}
    </div>
  </Panel>;
}

function Ranking({ data, finance }) {
  const rows = finance ? (data.ranking?.data || []).map(p => [p.name, Number(p.profit)])
    : (data.hours?.department_hours || []).map(d => [
      data.departments?.find(dep => dep.id === d.department_id)?.name || 'Abteilung ' + d.department_id, Number(d.total_hours ?? d.hours ?? 0)
    ]);
  rows.sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map(([, value]) => Math.abs(value)));
  return <Panel title={finance ? 'Gewinn nach Baustelle' : 'Stunden nach Abteilung'} aside={finance ? 'Top 10 · CHF' : 'Laufender Monat'}>
    {rows.length ? <ol className="dash-ranked">{rows.slice(0, 10).map(([name, value], index) =>
      <li key={index}>
        <div><span>{name}</span><b>{number(value)}{finance ? '' : ' h'}</b></div>
        <div className="dash-track"><div style={{ width: Math.abs(value) / max * 100 + '%', background: value < 0 ? '#bd4a46' : '#168e97' }} /></div>
      </li>)}</ol> : <div className="dash-empty">Noch keine Einträge für diesen Monat</div>}
  </Panel>;
}

function Breakdown({ data, finance }) {
  const { projects, vacation, profit, costs } = data;
  const rows = finance ? [
    ['Umsatz', money(profit?.total_revenue)], ['Kosten', money(profit?.total_costs)],
    ['Gewinn', money(profit?.total_profit)], ['Ausstehende Projektkosten', money(costs?.reduce((sum, c) => sum + Number(c.amount || 0), 0))]
  ] : [
    ['Aktive Baustellen', projects?.filter(p => p.status === 'active').length],
    ['Abgeschlossen', projects?.filter(p => p.status === 'completed').length],
    ['Pausiert', projects?.filter(p => p.status === 'on_hold').length],
    ['Ferientage geplant', vacation?.planned], ['Ferienanträge genehmigt', vacation?.approved], ['Ferienanträge offen', vacation?.pending]
  ];
  return <Panel title={finance ? 'Finanzen' : 'Baustellen & Ferien'} aside={finance ? 'Laufender Monat' : (projects?.length ?? '–') + ' Baustellen'}>
    <dl className="dash-stats">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? '–'}</dd></div>)}</dl>
  </Panel>;
}

function absences(rows) {
  return rows?.map(row => ({
    title: row.employee_name || 'Mitarbeiter', detail: dateText(row.start_date) + ' – ' + dateText(row.end_date)
  }));
}

export default function Dashboard({ manager = false, finance = false }) {
  const [data, setData] = useState(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setData(null);
    loadDashboard(manager, finance).then(result => {
      if (active) setData(result);
    }).catch(() => { if (active) setData({ failed: true }); });
    return () => { active = false; };
  }, [manager, finance, retry]);

  if (!data) return <Stack spacing={2} aria-label="Dashboard wird geladen">
    {[145, 325, 260].map(height => <Skeleton key={height} variant="rounded" height={height} sx={{ borderRadius: '14px' }} />)}
  </Stack>;
  const { employees, hours, vacation, sick, profit } = data;
  return <div className="dash-view">
    {data.failed && <Alert severity="warning" action={<Button color="inherit" onClick={() => setRetry(n => n + 1)}>Erneut laden</Button>}>
      Einige Daten konnten nicht geladen werden.
    </Alert>}
    {data.day && <>
      <div className="dash-metrics">
        <Metric title="Mitarbeiter" value={number(employees?.total_employees)} color="#345fb2" icon={<PeopleOutline />}>
          {number(employees?.active_employees)} aktiv · {number(employees?.inactive_employees)} inaktiv
        </Metric>
        <Metric title="Monatsstunden" value={number(hours?.monthly_hours)} color="#087f90" icon={<Schedule />}>
          Vormonat {number(hours?.lastMonth)} h · Ø {number(hours?.average)} h pro Person
        </Metric>
        {finance ? <Metric title="Monatsgewinn" value={money(profit?.total_profit)} color={profit?.total_profit < 0 ? '#b14036' : '#167453'} icon={<TrendingUp />}>
          Umsatz {money(profit?.total_revenue)}
        </Metric> : <Metric title="Ferienanträge" value={number(vacation?.pending)} color="#7251ad" icon={<BeachAccessOutlined />}>
          Offen · {number(vacation?.approved)} genehmigt
        </Metric>}
        <Metric title="Krankheitstage" value={number(sick?.thisMonth)} color="#a35223" icon={<EventBusyOutlined />}>
          Diesen Monat · Vormonat {number(sick?.lastMonth)}
        </Metric>
      </div>
      <div className="dash-main"><HoursChart data={data} /><Worklist data={data} /></div>
      <div className="dash-pair"><Ranking data={data} finance={finance} /><Breakdown data={data} finance={finance} /></div>
      <div className="dash-pair">
        <Panel title="Bevorstehende Ferien" aside={vacation?.upcoming?.length ?? '–'}>
          <Entries rows={absences(vacation?.upcoming)} empty="Keine bevorstehenden Ferien" />
        </Panel>
        <Panel title="Aktuelle Krankmeldungen" aside={sick?.employees?.length ?? '–'}>
          <Entries rows={absences(sick?.employees)} empty="Keine aktuellen Krankmeldungen" />
        </Panel>
      </div>
    </>}
  </div>;
}
