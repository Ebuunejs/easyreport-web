import { addDays, format, parseISO, subDays } from 'date-fns';
import api from '../api/axios';
import service from '../services/DashboardService';
import { today } from '../invoiceDates';

const iso = date => format(date, 'yyyy-MM-dd');
export const dateText = date => date ? date.slice(0, 10).split('-').reverse().join('.') : 'Offen';

export function upcomingEvents(projects, contracts, start) {
  const end = iso(addDays(parseISO(start), 30));
  const events = [];
  function add(date, title, detail) {
    const day = date?.slice(0, 10);
    if (day && day >= start && day <= end) events.push({ day, title, detail });
  }
  projects.forEach(p => {
    if (p.status === 'active') add(p.end_date, p.name, 'Projektende');
    if (p.status !== 'completed') add(p.start_date, p.name, 'Projektstart');
  });
  contracts.forEach(c => add(c.valid_until, c.documentType?.name || c.document_type?.name || 'Vertrag', 'Vertragsende'));
  return events.sort((a, b) => a.day.localeCompare(b.day));
}

function warnings(logs, manager) {
  const items = [];
  for (const log of logs) {
    const add = title => items.push({ title, detail: (log.employee_name || 'Mitarbeiter') + ' · ' + dateText(log.date) });
    if (!log.end_time) add('Arbeitstag nicht abgeschlossen');
    if (Number(log.total_hours) > 12) add('Mehr als 12 Stunden erfasst');
    if (!manager && log.start_latitude == null && log.end_latitude == null) add('GPS-Daten fehlen');
  }
  return items;
}

export async function loadDashboard(manager, finance) {
  const day = today();
  const requests = {
    employees: service.getEmployeeData(),
    hours: service.getHoursData(),
    vacation: service.getVacationData(),
    sick: service.getSickLeaveData(),
    projects: service.getProjects(),
    approvals: service.getPendingApprovals(),
    contracts: service.getContracts({ status: 'active' }),
    logs: service.getTimeLogsForDateRange({ start_date: iso(subDays(parseISO(day), 6)), end_date: day })
  };
  if (!finance) requests.departments = api.get('/departments').then(res => res.data);
  if (finance) {
    requests.profit = service.getProfitTotals({ period: 'current' });
    requests.ranking = service.getRegieProfits({ period: 'current' });
    requests.costs = service.getProjectCosts({ status: 'pending' });
  }
  const results = await Promise.allSettled(Object.values(requests));
  const data = { day, failed: results.some(result => result.status === 'rejected') };
  Object.keys(requests).forEach((key, index) => { data[key] = results[index].value; });
  data.events = upcomingEvents(data.projects || [], data.contracts || [], day);
  data.warnings = warnings(data.logs || [], manager);
  return data;
}
