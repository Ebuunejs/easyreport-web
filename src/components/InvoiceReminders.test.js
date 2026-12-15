import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import InvoiceReminders from './InvoiceReminders';
import api from '../api/axios';
import { invoiceChanged, needsReminder, today } from '../invoiceDates';

jest.mock('../api/axios', () => ({ __esModule: true, default: { get: jest.fn() }, getTenantSlug: () => 'test' }));
jest.mock('react-router-dom', () => {
  const React = require('react');
  return { Link: React.forwardRef(({ to, ...props }, ref) => <a ref={ref} href={to} {...props} />) };
}, { virtual: true });

const row = { id: 3, number: 'RE-00003', status: 'open', customer_name: 'Test AG', due_on: '2026-12-15' };

afterEach(() => {
  jest.useRealTimers();
  localStorage.clear();
});

test('reminders respect custom dates, partial payments and the payment deadline', () => {
  expect(needsReminder(row, '2026-12-15')).toBe(false);
  expect(needsReminder(row, '2026-12-16')).toBe(true);
  const partial = { ...row, status: 'partial', reminder_on: '2026-12-20' };
  expect(needsReminder(partial, '2026-12-19')).toBe(false);
  expect(needsReminder(partial, '2026-12-20')).toBe(true);
  expect(needsReminder({ ...row, status: 'paid' }, '2026-12-20')).toBe(false);
  expect(needsReminder({ ...row, status: 'draft' }, '2026-12-20')).toBe(false);
});

test('dashboard updates at Zurich midnight and clears the alert after payment', async () => {
  jest.useFakeTimers('modern');
  jest.setSystemTime(new Date('2026-12-15T22:59:30Z'));
  expect(today()).toBe('2026-12-15');
  api.get.mockResolvedValue({ data: [row] });
  render(<InvoiceReminders userId={7} dashboard />);
  await screen.findByText('1');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('link', { name: /Offene Rechnungen/ }).getAttribute('href')).toBe('/invoices?filter=outstanding');
  await act(async () => { jest.advanceTimersByTime(60000); });
  expect(screen.getByText('Eine Mahnung ist fällig')).toBeTruthy();
  expect(screen.getByText('Mahnungen prüfen').getAttribute('href')).toBe('/invoices?filter=reminders');
  api.get.mockResolvedValue({ data: [] });
  await act(async () => { window.dispatchEvent(new Event(invoiceChanged)); });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getAllByText('0')).toHaveLength(2);
});

test('dismissal lasts for the day and a new reminder is still shown', async () => {
  api.get.mockResolvedValue({ data: [{ ...row, due_on: '2020-01-01' }] });
  render(<InvoiceReminders userId={9} dashboard={false} />);
  fireEvent.click(await screen.findByLabelText('Für heute ausblenden'));
  expect(screen.queryByRole('alert')).toBeNull();
  await act(async () => { window.dispatchEvent(new Event(invoiceChanged)); });
  expect(screen.queryByRole('alert')).toBeNull();
  api.get.mockResolvedValue({ data: [{ ...row, id: 4, due_on: '2020-01-01' }] });
  await act(async () => { window.dispatchEvent(new Event(invoiceChanged)); });
  expect(screen.getByRole('alert')).toBeTruthy();
});
