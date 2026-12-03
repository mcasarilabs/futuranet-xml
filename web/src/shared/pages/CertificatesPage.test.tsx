import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CertificatesPage } from './CertificatesPage';
import { renderWithProviders } from '../../test/render';
import { apiError, mockResponse } from '../../test/mock-api';
import { makeCertificate, NOW } from '../../test/fixtures';

const certs = [
  makeCertificate(), // 30 days, in use
  makeCertificate({
    id: 'cert-2',
    cnpjBase: '98765432',
    commonName: 'DISTRIBUIDORA NOVA LTDA:98765432000198',
    validTo: '2027-06-01T15:00:00.000Z',
    companiesCount: 0,
  }),
  makeCertificate({
    id: 'cert-3',
    commonName: 'ANTIGO LTDA:11222333000181',
    cnpjBase: '11222333',
    validTo: '2026-11-01T15:00:00.000Z',
    companiesCount: 0,
  }),
  makeCertificate({
    id: 'cert-4',
    commonName: 'AMANHA LTDA:44555666000199',
    cnpjBase: '44555666',
    validTo: '2026-11-30T15:00:00.000Z',
    companiesCount: 0,
  }),
];
const renderPage = (extra = {}, auth: 'admin' | 'member' = 'admin') =>
  renderWithProviders(<CertificatesPage />, {
    auth,
    api: {
      'GET /api/certificates': { items: certs },
      'POST /api/certificates': makeCertificate({ id: 'cert-9' }),
      'DELETE /api/certificates/:id': mockResponse(204),
      ...extra,
    },
  });
const row = (name: string) => screen.getByRole('cell', { name }).closest('tr') as HTMLElement;
const FILE = 'Arquivo do certificado (.pfx ou .p12)';

describe('CertificatesPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  });

  it('lists certificates with validity and expiry badges', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Certificados' }),
    ).toBeInTheDocument();
    await screen.findByRole('cell', { name: 'EMPRESA EXEMPLO LTDA:12345678000195' });
    const first = row('EMPRESA EXEMPLO LTDA:12345678000195');
    expect(within(first).getByText('12.345.678')).toBeInTheDocument();
    expect(within(first).getByText('29/12/2026')).toBeInTheDocument();
    expect(within(first).getByText('Vence em 30 dias')).toHaveClass('bg-status-warning-bg');
    expect(
      within(row('DISTRIBUIDORA NOVA LTDA:98765432000198')).getByText('Vence em 184 dias'),
    ).toHaveClass('bg-status-success-bg');
    expect(within(row('ANTIGO LTDA:11222333000181')).getByText('Vencido')).toHaveClass(
      'bg-status-danger-bg',
    );
  });
  it('uses the singular for one day', async () => {
    renderPage();
    await screen.findByRole('cell', { name: 'AMANHA LTDA:44555666000199' });
    expect(within(row('AMANHA LTDA:44555666000199')).getByText('Vence em 1 dia')).toHaveClass(
      'bg-status-danger-bg',
    );
  });
  it('validates the upload form', async () => {
    renderPage();
    const user = userEvent.setup({ applyAccept: false });
    await user.click(await screen.findByRole('button', { name: 'Enviar certificado' }));
    expect(screen.getByLabelText(FILE)).toHaveAccessibleDescription(
      'Selecione um arquivo .pfx ou .p12.',
    );
    expect(screen.getByLabelText('Senha do certificado')).toHaveAccessibleDescription(
      'Informe a senha do certificado.',
    );
    await user.upload(screen.getByLabelText(FILE), new File(['x'], 'empresa.cer'));
    await user.click(screen.getByRole('button', { name: 'Enviar certificado' }));
    expect(screen.getByLabelText(FILE)).toHaveAccessibleDescription(
      'Selecione um arquivo .pfx ou .p12.',
    );
  });
  it('uploads the certificate with its password', async () => {
    const { user, api } = renderPage();
    await user.upload(
      await screen.findByLabelText(FILE),
      new File(['pfx'], 'empresa.pfx', { type: 'application/x-pkcs12' }),
    );
    await user.type(screen.getByLabelText('Senha do certificado'), 'segredo');
    await user.click(screen.getByRole('button', { name: 'Enviar certificado' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Certificado enviado.');
    const body = api.callsTo('POST /api/certificates')[0]?.body as FormData;
    expect((body.get('file') as File).name).toBe('empresa.pfx');
    expect(body.get('password')).toBe('segredo');
    expect(screen.getByLabelText('Senha do certificado')).toHaveValue('');
  });
  it('shows the server message when the certificate is rejected', async () => {
    const { user } = renderPage({
      'POST /api/certificates': apiError(
        422,
        'INVALID_CERTIFICATE',
        'Senha incorreta ou arquivo inválido.',
      ),
    });
    await user.upload(await screen.findByLabelText(FILE), new File(['pfx'], 'empresa.p12'));
    await user.type(screen.getByLabelText('Senha do certificado'), 'errada');
    await user.click(screen.getByRole('button', { name: 'Enviar certificado' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Senha incorreta ou arquivo inválido.',
    );
  });
  it('deletes only unused certificates, after confirmation', async () => {
    const { user, api } = renderPage();
    await screen.findByRole('cell', { name: 'EMPRESA EXEMPLO LTDA:12345678000195' });
    expect(
      within(row('EMPRESA EXEMPLO LTDA:12345678000195')).getByText('Em uso'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', {
        name: 'Excluir certificado EMPRESA EXEMPLO LTDA:12345678000195',
      }),
    ).toBeNull();
    await user.click(
      screen.getByRole('button', {
        name: 'Excluir certificado DISTRIBUIDORA NOVA LTDA:98765432000198',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Confirmar exclusão' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Certificado excluído.');
    expect(api.callsTo('DELETE /api/certificates/:id')[0]?.params).toEqual({ id: 'cert-2' });
  });
  it('is read-only for members', async () => {
    renderPage({}, 'member');
    await screen.findByRole('cell', { name: 'EMPRESA EXEMPLO LTDA:12345678000195' });
    expect(screen.queryByRole('region', { name: 'Novo certificado A1' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Excluir certificado/ })).toBeNull();
  });
});
