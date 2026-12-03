import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router';
import { ApiError } from '../api/client';
import { PRODUCT_NAME } from '../brand';
import { t } from '../messages';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { useAuth } from './AuthProvider';

export function LoginPage() {
  const auth = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (auth.status === 'authenticated') return <Navigate to={from} replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next = {
      email: email.trim() ? undefined : t('login.error.email'),
      password: password.trim() ? undefined : t('login.error.password'),
    };
    setErrors(next);
    setServerError(null);
    if (next.email || next.password) return;
    setSubmitting(true);
    try {
      await auth.login(email.trim(), password);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : t('errors.unexpected'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-page px-4">
      <div className="w-full max-w-sm">
        <Card>
          <div className="mb-5 text-center">
            <h1 className="text-2xl font-semibold text-slate-900">{PRODUCT_NAME}</h1>
            <p className="mt-1 text-sm text-slate-500">{t('login.subtitle')}</p>
          </div>
          <form noValidate onSubmit={(e) => void onSubmit(e)} className="space-y-4">
            <Input
              label={t('login.email')}
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors.email}
            />
            <Input
              label={t('login.password')}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={errors.password}
            />
            {serverError ? (
              <p role="alert" className="text-sm text-status-danger-fg">
                {serverError}
              </p>
            ) : null}
            <Button type="submit" loading={submitting} className="w-full justify-center">
              {submitting ? t('login.submitting') : t('login.submit')}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
