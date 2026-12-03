import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { apiGet, apiSend, type ApiError } from '../api/client';
import type { CreateUserRequest, ListResponse, UserRole, UserView } from '../api/types';
import { useAuth } from '../auth/AuthProvider';
import { PRODUCT_NAME } from '../brand';
import { Header } from '../layout/Header';
import { t } from '../messages';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { Input, Select } from '../ui/Input';
import { Table, type TableColumn } from '../ui/Table';
import { useToast } from '../ui/Toast';

const USERS_KEY = ['users'] as const;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function InviteForm() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('member');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);

  const create = useMutation<UserView, ApiError, CreateUserRequest>({
    mutationFn: (body) => apiSend<UserView>('POST', '/users', body),
    onSuccess: async () => {
      toast.show(t('users.invited'));
      setName('');
      setEmail('');
      setRole('member');
      await queryClient.invalidateQueries({ queryKey: USERS_KEY });
    },
    onError: (err) => setFailure(err.message),
    // The initial password must not stay in memory after the request.
    onSettled: () => setPassword(''),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFailure(null);
    const next = {
      name: name.trim() ? undefined : t('users.error.name'),
      email: EMAIL.test(email.trim()) ? undefined : t('users.error.email'),
      password: password.length >= 10 ? undefined : t('users.error.password'),
    };
    setErrors(next);
    if (next.name || next.email || next.password) return;
    create.mutate({ name: name.trim(), email: email.trim(), role, password });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-3 md:grid-cols-2">
      <Input
        label={t('users.invite.name')}
        value={name}
        error={errors.name}
        onChange={(e) => setName(e.target.value)}
      />
      <Input
        label={t('users.invite.email')}
        type="email"
        value={email}
        error={errors.email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Select
        label={t('users.invite.role')}
        value={role}
        onChange={(e) => setRole(e.target.value === 'admin' ? 'admin' : 'member')}
        options={[
          { value: 'member', label: t('users.role.member') },
          { value: 'admin', label: t('users.role.admin') },
        ]}
      />
      <Input
        label={t('users.invite.password')}
        type="password"
        autoComplete="new-password"
        value={password}
        error={errors.password}
        hint={t('users.invite.help')}
        onChange={(e) => setPassword(e.target.value)}
      />
      <div className="md:col-span-2">
        <Button type="submit" loading={create.isPending}>
          {t('users.invite.submit')}
        </Button>
      </div>
      {failure ? (
        <p role="alert" className="text-sm text-status-danger-fg md:col-span-2">
          {failure}
        </p>
      ) : null}
    </form>
  );
}

export function UsersPage() {
  const { isAdmin, user: me } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data, error } = useQuery({
    queryKey: USERS_KEY,
    queryFn: () => apiGet<ListResponse<UserView>>('/users'),
    enabled: isAdmin,
  });
  const toggle = useMutation<UserView, ApiError, { id: string; disabled: boolean }>({
    mutationFn: ({ id, disabled }) => apiSend<UserView>('PATCH', `/users/${id}`, { disabled }),
    onSuccess: async () => {
      toast.show(t('users.updated'));
      await queryClient.invalidateQueries({ queryKey: USERS_KEY });
    },
    onError: (err) => toast.show(err.message, 'error'),
  });

  const header = (
    <Header title={t('users.title')} subtitle={t('users.subtitle', { product: PRODUCT_NAME })} />
  );
  if (!isAdmin) {
    return (
      <>
        {header}
        <div className="mt-6">
          <EmptyState title={t('users.adminOnly')} />
        </div>
      </>
    );
  }

  const columns: TableColumn<UserView>[] = [
    { key: 'name', header: t('users.col.name'), render: (u) => u.name },
    { key: 'email', header: t('users.col.email'), render: (u) => u.email },
    {
      key: 'role',
      header: t('users.col.role'),
      render: (u) => (u.role === 'admin' ? t('users.role.admin') : t('users.role.member')),
    },
    {
      key: 'status',
      header: t('users.col.status'),
      render: (u) => (
        <Badge variant={u.disabledAt ? 'neutral' : 'success'} dot>
          {u.disabledAt ? t('users.status.disabled') : t('users.status.active')}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: t('users.col.actions'),
      align: 'right',
      render: (u) =>
        u.id === me?.id ? null : (
          <Button
            size="sm"
            variant="ghost"
            aria-label={
              u.disabledAt
                ? t('users.enableOf', { name: u.name })
                : t('users.disableOf', { name: u.name })
            }
            onClick={() => toggle.mutate({ id: u.id, disabled: !u.disabledAt })}
          >
            {u.disabledAt ? t('users.enable') : t('users.disable')}
          </Button>
        ),
    },
  ];

  return (
    <>
      {header}
      <div className="mt-6 space-y-6">
        <Card title={t('users.invite.title')}>
          <InviteForm />
        </Card>
        {error ? (
          <p role="alert" className="text-status-danger-fg">
            {error.message}
          </p>
        ) : null}
        <Card>
          <Table
            caption={t('users.table')}
            columns={columns}
            rows={data?.items ?? []}
            rowKey={(u) => u.id}
          />
        </Card>
      </div>
    </>
  );
}
