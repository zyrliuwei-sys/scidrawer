import { useMemo, useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import { toast } from 'sonner';

import { signIn } from '@/core/auth/client';
import { Link } from '@/core/i18n/navigation';
import { apiPost } from '@/lib/api-client';
import { m } from '@/paraglide/messages.js';
import { localizeHref } from '@/paraglide/runtime.js';
import {
  persistGuestAutoGeneration,
  persistGuestPrompt,
} from '@/hooks/use-image-generation';
import { usePublicConfig } from '@/hooks/use-public-config';
import {
  PaymentProviderModal,
  type PaymentProvider,
} from '@/components/payment-provider-modal';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

const PAYMENT_PROVIDERS: PaymentProvider[] = [
  'stripe',
  'creem',
  'paypal',
  'alipay',
  'wechat',
];

/**
 * The sign-in prompt, paywall and payment-provider picker shown when a guest
 * or an out-of-credits user tries to generate. Shared by /generate and the
 * homepage generator so both gate generation identically.
 */
export function GenerationGateDialogs({
  signInOpen,
  onSignInOpenChange,
  paymentOpen,
  onPaymentOpenChange,
  prompt,
  authReturnPath,
  checkoutRedirect,
  onBeforeAuth,
  onCheckoutStarted,
}: {
  signInOpen: boolean;
  onSignInOpenChange: (open: boolean) => void;
  paymentOpen: boolean;
  onPaymentOpenChange: (open: boolean) => void;
  /** Current draft; saved before leaving for sign-in or checkout. */
  prompt: string;
  /** Locale-free path to return to after sign-in; generation then resumes. */
  authReturnPath: string;
  /** Locale-free path the hosted checkout returns to. */
  checkoutRedirect: string;
  /** Runs right before leaving for sign-in or sign-up (save extra draft state). */
  onBeforeAuth?: () => boolean | void;
  onCheckoutStarted?: () => void;
}) {
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [paymentProviderOpen, setPaymentProviderOpen] = useState(false);
  const [isStartingCheckout, setIsStartingCheckout] = useState(false);
  const [loadingPaymentProvider, setLoadingPaymentProvider] =
    useState<PaymentProvider | null>(null);

  const publicConfigQuery = usePublicConfig();
  const publicConfigs = publicConfigQuery.data ?? {};
  const emailEnabled = publicConfigQuery.data?.email_auth_enabled !== 'false';
  const googleEnabled = publicConfigQuery.data?.google_auth_enabled === 'true';
  const enabledPaymentProviders = useMemo(
    () =>
      PAYMENT_PROVIDERS.filter(
        (provider) => publicConfigs[`${provider}_enabled`] === 'true'
      ),
    [publicConfigs]
  );
  const defaultPaymentProvider =
    (publicConfigs.default_payment_provider as PaymentProvider | undefined) ||
    enabledPaymentProviders[0] ||
    'stripe';

  const keepDraftForAutoGeneration = () => {
    if (onBeforeAuth?.() === false) throw new Error(m['fig.blocked']());
    persistGuestPrompt(prompt);
    persistGuestAutoGeneration();
  };

  const handleEmailSignIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoginError('');

    if (!loginEmail.trim() || !loginPassword) {
      setLoginError(m['common.sign.credentials_required']());
      return;
    }

    setIsSigningIn(true);
    try {
      const result: any = await signIn.email({
        email: loginEmail.trim(),
        password: loginPassword,
      });
      if (result.error) {
        setLoginError(
          result.error.message || m['common.sign.sign_in_failed']()
        );
        return;
      }

      keepDraftForAutoGeneration();
      // Reload with the new session cookie before returning to the generator.
      window.location.assign(localizeHref(authReturnPath));
    } catch (error) {
      setLoginError(
        error instanceof Error
          ? error.message
          : m['common.sign.sign_in_failed']()
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoginError('');
    setIsSigningIn(true);
    try {
      keepDraftForAutoGeneration();
      const result: any = await signIn.social({
        provider: 'google',
        callbackURL: localizeHref(authReturnPath),
      });
      if (result?.error) {
        setLoginError(
          result.error.message || m['common.sign.sign_in_failed']()
        );
        setIsSigningIn(false);
      }
    } catch (error) {
      setLoginError(
        error instanceof Error
          ? error.message
          : m['common.sign.sign_in_failed']()
      );
      setIsSigningIn(false);
    }
  };

  const startCheckout = async (provider: PaymentProvider) => {
    setIsStartingCheckout(true);
    setLoadingPaymentProvider(provider);
    try {
      // Restore the draft after the hosted checkout returns. The next
      // generation stays a deliberate user action after credits arrive.
      persistGuestPrompt(prompt);
      const checkout = await apiPost<{ checkout_url?: string }>(
        '/api/payment/checkout',
        {
          product_id: 'starter_monthly',
          product_name: 'Starter',
          plan_name: 'Starter',
          price: 900,
          currency: 'usd',
          type: 'subscription',
          description: 'Starter',
          plan: { name: 'Starter', interval: 'month', intervalCount: 1 },
          credits: 612,
          payment_provider: provider,
          redirect: checkoutRedirect,
        }
      );
      if (!checkout.checkout_url) throw new Error('Checkout failed');
      onCheckoutStarted?.();
      window.location.assign(checkout.checkout_url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Checkout failed');
      setLoadingPaymentProvider(null);
    } finally {
      setIsStartingCheckout(false);
    }
  };

  const continueToPayment = () => {
    const chooseProvider =
      publicConfigs.select_payment_enabled === 'true' &&
      enabledPaymentProviders.length > 1;
    if (chooseProvider) {
      onPaymentOpenChange(false);
      setPaymentProviderOpen(true);
      return;
    }
    void startCheckout(defaultPaymentProvider);
  };

  return (
    <>
      <Dialog
        open={signInOpen}
        onOpenChange={(open) => {
          onSignInOpenChange(open);
          if (!open) setLoginError('');
        }}
      >
        <DialogContent
          className="gap-5 p-6 sm:max-w-[25rem]"
          overlayClassName="bg-white"
        >
          <div className="space-y-1.5 pr-8 text-center">
            <DialogTitle className="text-xl font-semibold tracking-tight text-slate-900">
              {m['generator.auth_prompt.title']()}
            </DialogTitle>
            <DialogDescription className="text-sm text-slate-500">
              {m['generator.auth_prompt.description']()}
            </DialogDescription>
          </div>

          <form className="space-y-4" onSubmit={handleEmailSignIn}>
            {loginError && (
              <p
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                role="alert"
              >
                {loginError}
              </p>
            )}

            {googleEnabled && (
              <>
                <Button
                  className="h-11 w-full text-base"
                  disabled={isSigningIn}
                  onClick={handleGoogleSignIn}
                  type="button"
                  variant="outline"
                >
                  <svg
                    aria-hidden="true"
                    className="size-5"
                    viewBox="0 0 24 24"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z"
                      fill="currentColor"
                    />
                  </svg>
                  {m['common.sign.google_sign_in']()}
                </Button>
                {emailEnabled && (
                  <div className="flex items-center gap-3 text-xs text-slate-400">
                    <span className="h-px flex-1 bg-slate-200" />
                    <span>{m['common.sign.or']()}</span>
                    <span className="h-px flex-1 bg-slate-200" />
                  </div>
                )}
              </>
            )}

            {emailEnabled && (
              <>
                <label className="block space-y-1.5 text-sm font-medium text-slate-800">
                  <span>{m['common.sign.email_title']()}</span>
                  <Input
                    autoComplete="email"
                    className="h-11 bg-white px-3"
                    onChange={(event) => setLoginEmail(event.target.value)}
                    placeholder={m['common.sign.email_placeholder']()}
                    required
                    type="email"
                    value={loginEmail}
                  />
                </label>
                <label className="block space-y-1.5 text-sm font-medium text-slate-800">
                  <span>{m['common.sign.password_title']()}</span>
                  <Input
                    autoComplete="current-password"
                    className="h-11 bg-white px-3"
                    onChange={(event) => setLoginPassword(event.target.value)}
                    placeholder={m['common.sign.password_placeholder']()}
                    required
                    type="password"
                    value={loginPassword}
                  />
                </label>
                <Button
                  className="h-11 w-full text-base"
                  disabled={isSigningIn}
                  type="submit"
                >
                  {isSigningIn ? '...' : m['common.sign.sign_in_title']()}
                </Button>
              </>
            )}

            <p className="pt-1 text-center text-sm text-slate-500">
              {m['common.sign.no_account']()}{' '}
              <Link
                className="font-medium text-slate-900 underline underline-offset-4"
                href={`/sign-up?callbackUrl=${encodeURIComponent(authReturnPath)}`}
                onClick={(event) => {
                  try {
                    keepDraftForAutoGeneration();
                  } catch {
                    event.preventDefault();
                    setLoginError(m['fig.blocked']());
                  }
                }}
              >
                {m['common.sign.sign_up_title']()}
              </Link>
            </p>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={paymentOpen}
        onOpenChange={(open) => {
          onPaymentOpenChange(open);
          if (!open) setLoadingPaymentProvider(null);
        }}
      >
        <DialogContent
          className="gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-2xl"
          overlayClassName="bg-white"
        >
          <DialogHeader className="sr-only">
            <DialogTitle>{m['generator.paywall.title']()}</DialogTitle>
            <DialogDescription>
              {m['generator.paywall.description']()}
            </DialogDescription>
          </DialogHeader>

          <div className="grid divide-y p-6 sm:p-8 md:grid-cols-2 md:divide-x md:divide-y-0">
            {/* Left — the offer: badge, plan name, price, purchase CTA */}
            <div className="pb-8 text-center md:pr-8 md:pb-0">
              <span className="text-muted-foreground mx-auto flex h-6 w-fit items-center px-3 py-1 text-xs font-medium">
                {m['generator.paywall.title']()}
              </span>
              <h3 className="mt-4 text-2xl font-semibold">
                {m['generator.paywall.plan_name']()}
              </h3>
              <p className="text-muted-foreground mt-2 text-lg">
                {m['generator.paywall.description']()}
              </p>
              <span className="mt-10 mb-6 inline-block text-5xl font-bold sm:text-6xl">
                <span className="align-top text-3xl sm:text-4xl">$</span>9
                <span className="text-muted-foreground ml-1 align-baseline text-lg font-medium sm:text-xl">
                  /mo
                </span>
              </span>

              <div className="flex justify-center">
                <Button
                  size="lg"
                  type="button"
                  disabled={isStartingCheckout}
                  onClick={continueToPayment}
                >
                  {isStartingCheckout
                    ? m['common.pricing.processing']()
                    : m['generator.paywall.purchase']()}
                </Button>
              </div>
            </div>

            {/* Right — what the credits unlock */}
            <div className="pt-8 md:pt-0 md:pl-8">
              <ul role="list" className="space-y-4">
                {[
                  m['landing.pricing.f_612_credits'](),
                  m['landing.pricing.f_credit_rate'](),
                  m['landing.pricing.f_library'](),
                  m['landing.pricing.f_bilingual'](),
                ].map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <Check className="size-3 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <p className="text-muted-foreground mt-6 text-sm">
                {m['landing.pricing.starter_desc']()}
              </p>
              <Link
                href="/pricing"
                onClick={() => onPaymentOpenChange(false)}
                className="text-muted-foreground hover:text-foreground mt-6 inline-block text-sm underline underline-offset-4 transition-colors"
              >
                {m['generator.paywall.view_plans']()}
              </Link>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <PaymentProviderModal
        open={paymentProviderOpen}
        onOpenChange={(open) => {
          setPaymentProviderOpen(open);
          if (!open) setLoadingPaymentProvider(null);
        }}
        providers={
          enabledPaymentProviders.length
            ? enabledPaymentProviders
            : [defaultPaymentProvider]
        }
        loadingProvider={loadingPaymentProvider}
        onSelect={(provider) => void startCheckout(provider)}
        planName={m['generator.paywall.starter_title']()}
        price="$9"
      />
    </>
  );
}
