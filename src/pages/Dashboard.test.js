import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Dashboard from './Dashboard';
import { upcomingEvents } from './dashboardData';
import service from '../services/DashboardService';

jest.mock('../api/axios', () => ({ get: async () => ({ data: [{ id: 1, name: 'Montage' }] }) }));
jest.mock('react-chartjs-2', () => ({ Bar: () => null }));
jest.mock('../services/DashboardService', () => ({
  getEmployeeData: jest.fn(),
  getHoursData: async () => ({ department_hours: [{ department_id: 1, total_hours: 54 }] }),
  getVacationData: async () => ({ upcoming: [] }),
  getSickLeaveData: async () => ({ thisMonth: 3, employees: [] }),
  getProjects: async () => [],
  getPendingApprovals: async () => [{ employee_name: 'Anna', total_hours: 6 }],
  getContracts: async () => [],
  getTimeLogsForDateRange: async () => [],
  getProfitTotals: jest.fn(),
  getRegieProfits: async () => ({ data: [{ name: 'Baustelle West', profit: 1200 }] }),
  getProjectCosts: async () => []
}));

beforeEach(() => {
  service.getEmployeeData.mockResolvedValue({ total_employees: 12 });
  service.getProfitTotals.mockResolvedValue({ total_profit: 1200 });
});

test('sorts upcoming dates including today and excluding past dates', () => {
  const projects = [{ name: 'Projekt', status: 'active', start_date: '2026-03-01', end_date: '2026-04-01' }];
  const events = upcomingEvents(projects, [{ valid_until: '2026-03-02' }, { valid_until: '2026-02-28' }], '2026-03-01');
  expect(events.map(e => e.day)).toEqual(['2026-03-01', '2026-03-02']);
});

test('manager sees hours and can switch from approvals to upcoming events', async () => {
  render(<Dashboard manager />);
  await screen.findByText('Anna');
  expect(screen.getByText('54 h')).toBeTruthy();
  expect(screen.getByText('Montage')).toBeTruthy();
  expect(service.getProfitTotals).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('tab', { name: /Termine/ }));
  expect(screen.getByText(/Keine Termine/)).toBeTruthy();
});

test('remaining cards are usable if the employee endpoint fails', async () => {
  service.getEmployeeData.mockRejectedValueOnce(new Error());
  render(<Dashboard finance />);
  await screen.findByText('Baustelle West');
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(screen.getByText('Monatsgewinn')).toBeTruthy();
  fireEvent.click(screen.getByText('Erneut laden'));
  await screen.findByText('12');
  expect(screen.queryByRole('alert')).toBeNull();
});
