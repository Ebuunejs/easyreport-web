import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Invoices, { filterInvoices } from './Invoices';
import api from '../api/axios';

jest.mock('../api/axios', () => ({ get: jest.fn(), post: jest.fn(), delete: jest.fn() }));

const row = { id: 1, number: 'RE-00001', customer_name: 'Muster AG', customer_id: 4,
  status: 'draft', issued_on: '2025-01-01', due_on: '2025-01-31', items: [],
  net_cents: 10000, gross_cents: 10810 };

test('combines search terms and excludes drafts and paid invoices from overdue', () => {
  const open = { ...row, status: 'open' };
  const rows = [row, open, { ...row, status: 'paid' }];
  expect(filterInvoices(rows, 'draft', 'muster RE-00001')).toEqual([row]);
  expect(filterInvoices(rows, 'late', '')).toEqual([open]);
  expect(filterInvoices(rows, 'all', 'other')).toEqual([]);
});

test('keeps invoices visible when the issuer endpoint returns 404 and retries it separately', async () => {
  api.get.mockResolvedValueOnce({ data: [row] }).mockResolvedValueOnce({ data: [] })
    .mockRejectedValueOnce({ response: { status: 404 } }).mockResolvedValueOnce({ data: [{ id: 1, name: 'Firma' }] });
  render(<Invoices />);
  await screen.findByText('RE-00001');
  expect(screen.getByText('Neue Rechnung').disabled).toBe(true);
  fireEvent.click(await screen.findByText('Erneut laden'));
  await waitFor(() => expect(screen.getByText('Neue Rechnung').disabled).toBe(false));
  expect(api.get).toHaveBeenLastCalledWith('/invoice-issuers');
});

test('adds a percentage discount and conditional early payment terms', async () => {
  api.get.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: [{ id: 1, name: 'Firma' }] });
  render(<Invoices />);
  await screen.findByText(/Noch keine/);
  fireEvent.click(screen.getByText('Neue Rechnung'));
  fireEvent.change(screen.getByLabelText(/Einzelpreis/), { target: { value: '100' } });
  const add = async name => {
    fireEvent.click(screen.getByText('Position hinzufügen'));
    fireEvent.click(await screen.findByRole('menuitem', { name }));
  };
  await add('Rabatt');
  fireEvent.change(screen.getByLabelText(/Rabatt \(%\)/), { target: { value: '10' } });
  expect(screen.getByText('97.30')).toBeTruthy();
  await add('Skonto');
  expect(screen.getByText('CHF 95.35')).toBeTruthy();
  fireEvent.change(screen.getByLabelText(/Frist in Tagen/), { target: { value: '31' } });
  expect(screen.getByText(/Skontofrist/)).toBeTruthy();
  fireEvent.click(screen.getByLabelText('Skonto entfernen'));
  fireEvent.click(screen.getByLabelText('Rabatt entfernen'));
  expect(screen.getByText('108.10')).toBeTruthy();
});

test('creates a draft from a customer and a line item', async () => {
  api.get.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [{ id: 4, company_name: 'Muster AG' }] })
    .mockResolvedValueOnce({ data: [{ id: 1, name: 'Firma' }, { id: 2, name: 'Montage', subcontractor: 1 }] });
  api.post.mockResolvedValue({ data: row });
  render(<Invoices />);
  await screen.findByText(/Noch keine/);
  fireEvent.click(screen.getByText('Neue Rechnung'));
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /Absenderfirma/ }));
  fireEvent.click(await screen.findByText(/Montage · Subunternehmen/));
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /Kunde/ }));
  fireEvent.click(await screen.findByRole('option'));
  fireEvent.change(screen.getByLabelText(/Beschreibung/), { target: { value: 'Montage' } });
  fireEvent.change(screen.getByLabelText(/Einzelpreis/), { target: { value: '100' } });
  expect(screen.getByText('108.10')).toBeTruthy();
  fireEvent.click(screen.getByText('Entwurf speichern'));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/invoices', expect.objectContaining({
    company_id: 2, customer_id: 4, vat_basis_points: 810, items: [{ description: 'Montage', price_cents: 10000, quantity: 1 }]
  })));
  await screen.findByText('RE-00001');
});

test('previews an invoice and removes the draft only after confirmation', async () => {
  api.get.mockResolvedValueOnce({ data: [{ ...row, vat_basis_points: 810,
    items: [{ description: 'Montage', quantity: 1, price_cents: 10000 }] }] })
    .mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: new Blob(['%PDF']) });
  URL.createObjectURL = jest.fn(() => 'blob:test');
  URL.revokeObjectURL = jest.fn();
  api.delete.mockResolvedValue({});
  render(<Invoices />);
  const actions = () => screen.findByRole('button', { name: 'Aktionen für RE-00001' });
  fireEvent.click(await actions());
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Vorschau' }));
  await screen.findByTitle('Rechnung als PDF');
  expect(api.get).toHaveBeenCalledWith('/invoices/1/pdf', { responseType: 'blob' });
  fireEvent.click(screen.getByText('Schliessen'));
  fireEvent.click(await actions());
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Löschen' }));
  expect(api.delete).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('button', { name: 'Löschen' }));
  await screen.findByText(/Noch keine/);
  expect(api.delete).toHaveBeenCalledWith('/invoices/1');
});
