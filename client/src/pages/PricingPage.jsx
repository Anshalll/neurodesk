import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, CircleHelp, Coins, Gift, MessageSquareText, Sparkles, WandSparkles } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import MarketingLayout from '../components/MarketingLayout';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../utils/api';

const planDetails = {
  questions_1000: { detail: 'A helpful top-up for your next study session', icon: Sparkles },
  questions_2000: { detail: 'More room to explore a topic deeply', icon: WandSparkles, featured: true },
  questions_5000: { detail: 'A generous balance for ongoing learning', icon: Coins },
};

let razorpayScriptPromise;

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        razorpayScriptPromise = null;
        reject(new Error('Could not load Razorpay checkout. Please try again.'));
      };
      document.body.appendChild(script);
    });
  }
  return razorpayScriptPromise;
}

function formatPrice(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

async function readJsonResponse(response, fallbackMessage) {
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(fallbackMessage);
  }
  if (!response.ok) {
    throw new Error(data.error || fallbackMessage);
  }
  return data;
}

const faqs = [
  ['What counts as an AI question?', 'Each successful AI response counts once, including note assistance, quiz generation, and learning roadmaps. Failed AI requests do not use a question.'],
  ['Do I need questions to write notes?', 'No. Your notes and skill spaces remain yours to use. Questions are only used by AI-powered features.'],
  ['Do purchased questions expire?', 'No. Purchased questions stay in your account until you use them.'],
  ['Can I buy more than one plan?', 'Yes. Every verified purchase adds its questions to your remaining balance.'],
];

function PricingPage() {
  const reduceMotion = useReducedMotion();
  const navigate = useNavigate();
  const { user, initialChecking } = useAuth();
  const [plans, setPlans] = useState([]);
  const [usage, setUsage] = useState(null);
  const [payments, setPayments] = useState([]);
  const [activePlan, setActivePlan] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refreshAccount = useCallback(async () => {
    if (!user) return;
    const [usageResponse, paymentsResponse] = await Promise.all([
      apiFetch('/api/payments/usage'),
      apiFetch('/api/payments/history'),
    ]);
    const [usageData, paymentsData] = await Promise.all([
      readJsonResponse(usageResponse, 'Could not load your AI question balance.'),
      readJsonResponse(paymentsResponse, 'Could not load your payment history.'),
    ]);
    setUsage(usageData.usage);
    setPayments(paymentsData.payments);
  }, [user]);

  useEffect(() => {
    let active = true;
    apiFetch('/api/payments/plans')
      .then((response) => readJsonResponse(response, 'Could not load question plans.'))
      .then((data) => {
        if (active) setPlans(data.plans);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => refreshAccount())
      .catch((loadError) => {
        if (active) setError(loadError.message);
      });
    return () => {
      active = false;
    };
  }, [refreshAccount]);

  const startPurchase = async (plan) => {
    if (!user) {
      navigate('/login');
      return;
    }

    setActivePlan(plan.id);
    setError('');
    setNotice('');
    try {
      const orderResponse = await apiFetch('/api/payments/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan_id: plan.id }),
      });
      const order = await readJsonResponse(orderResponse, 'Could not start checkout.');
      await loadRazorpay();
      const checkout = new window.Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'Nurodesk',
        description: `${plan.questions.toLocaleString()} AI questions`,
        order_id: order.order_id,
        prefill: { name: user.name, email: user.email },
        handler: async (checkoutResponse) => {
          try {
            const verifyResponse = await apiFetch('/api/payments/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(checkoutResponse),
            });
            const result = await readJsonResponse(
              verifyResponse,
              'Payment verification failed. Contact support before paying again.',
            );
            setUsage(result.usage);
            setNotice('Payment verified. Your AI questions are ready to use.');
            await refreshAccount();
          } catch (verificationError) {
            setError(verificationError.message);
          } finally {
            setActivePlan(null);
          }
        },
        modal: {
          ondismiss: () => setActivePlan(null),
        },
      });
      checkout.on('payment.failed', (event) => {
        setError(event.error?.description || 'Payment failed. Please try again.');
        setActivePlan(null);
      });
      checkout.open();
    } catch (purchaseError) {
      setError(purchaseError.message);
      setActivePlan(null);
    }
  };

  return (
    <MarketingLayout>
      <main>
        <section className="relative overflow-hidden px-5 pb-12 pt-20 sm:px-8 sm:pb-16 sm:pt-28">
          <div className="pointer-events-none absolute left-1/2 top-0 h-96 w-[720px] -translate-x-1/2 rounded-full bg-indigo-600/[0.12] blur-[120px]" />
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55 }}
            className="relative mx-auto max-w-3xl text-center"
          >
            <span className="mx-auto mb-5 flex h-11 w-11 items-center justify-center rounded-2xl border border-indigo-300/20 bg-indigo-300/10 text-indigo-200"><Coins size={19} /></span>
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-indigo-300">Simple, flexible AI credits</p>
            <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-[-0.05em] text-white sm:text-6xl">More room to wonder.</h1>
            <p className="mx-auto mt-5 max-w-xl text-sm leading-6 text-zinc-400 sm:text-base sm:leading-7">
              Start with 30 free AI questions, then top up whenever you need more. Purchased questions add to your balance and never expire.
            </p>
            <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.025] px-3 py-1.5 text-[10px] text-zinc-400"><Gift size={12} className="text-emerald-300" /> Every account starts with 30 AI questions</p>
          </motion.div>
        </section>

        <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8 sm:pb-24">
          {user && (
            <div className="mx-auto mb-7 max-w-3xl rounded-xl border border-indigo-300/15 bg-indigo-300/[0.06] px-5 py-4 text-center">
              <p className="text-xs font-semibold text-indigo-100">
                {usage
                  ? `${usage.remaining_questions.toLocaleString()} AI questions remaining`
                  : 'Loading your AI question balance…'}
              </p>
              {usage && (
                <p className="mt-1 text-[10px] text-zinc-400">
                  {usage.free_questions_remaining} free · {usage.paid_questions_remaining} purchased · {usage.total_questions_used} used
                </p>
              )}
            </div>
          )}
          {initialChecking && !user && (
            <p className="mb-5 text-center text-xs text-zinc-500">Checking your account…</p>
          )}
          {error && <p role="alert" className="mx-auto mb-5 max-w-3xl text-center text-xs text-rose-300">{error}</p>}
          {notice && <p role="status" className="mx-auto mb-5 max-w-3xl text-center text-xs text-emerald-300">{notice}</p>}
          <div className="grid items-stretch gap-4 lg:grid-cols-3">
            {plans.map((plan, index) => {
              const details = planDetails[plan.id] || planDetails.questions_1000;
              const Icon = details.icon;
              return (
              <motion.article
                key={plan.id}
                initial={reduceMotion ? false : { opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: index * 0.09 }}
                className={`relative flex flex-col rounded-2xl border p-6 sm:p-7 ${details.featured ? 'border-indigo-300/35 bg-[#171823] shadow-[0_22px_80px_-50px_rgba(99,102,241,0.7)]' : 'border-white/[0.08] bg-[#12131a]'}`}
              >
                {details.featured && <span className="absolute right-5 top-5 rounded-full bg-indigo-400/15 px-2.5 py-1 text-[9px] font-bold text-indigo-200">POPULAR</span>}
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${details.featured ? 'bg-indigo-400/15 text-indigo-200' : 'bg-white/[0.06] text-zinc-300'}`}><Icon size={18} /></div>
                <h2 className="mt-6 text-sm font-bold text-white">{plan.name}</h2>
                <p className="mt-1 text-xs text-zinc-500">{details.detail}</p>
                <div className="mt-6 flex items-baseline gap-2">
                  <span className="text-4xl font-semibold tracking-[-0.05em] text-white">{formatPrice(plan.amount)}</span>
                  <span className="text-xs text-zinc-500">one-time</span>
                </div>
                <div className="mt-5 rounded-xl border border-white/[0.07] bg-black/15 px-4 py-3.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">AI questions</p>
                  <p className="mt-1 text-xl font-bold text-white">{plan.questions.toLocaleString()}</p>
                </div>
                <ul className="mt-5 flex-1 space-y-3">
                  {[
                    `${plan.questions.toLocaleString()} AI questions`,
                    'Use across AI study features',
                    'Questions never expire',
                  ].map((feature) => (
                    <li key={feature} className="flex items-center gap-2.5 text-xs text-zinc-400"><Check size={14} className="shrink-0 text-emerald-300" />{feature}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  disabled={Boolean(activePlan)}
                  onClick={() => startPurchase(plan)}
                  className={`mt-7 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition disabled:cursor-wait disabled:opacity-60 ${details.featured ? 'bg-indigo-500 text-white hover:bg-indigo-400' : 'border border-white/10 text-zinc-200 hover:border-white/20 hover:bg-white/[0.04]'}`}
                >
                  {activePlan === plan.id ? 'Opening checkout…' : `Buy ${plan.questions.toLocaleString()} questions`}
                  <ArrowRight size={14} />
                </button>
              </motion.article>
              );
            })}
          </div>
          {!plans.length && !error && <p className="mt-5 text-center text-xs text-zinc-500">Loading plans…</p>}
          <p className="mt-5 text-center text-[10px] text-zinc-600">Question packs are one-time purchases in INR. No subscription required.</p>
          {user && payments.length > 0 && (
            <div className="mx-auto mt-12 max-w-3xl">
              <h2 className="mb-3 text-sm font-semibold text-white">Recent payments</h2>
              <div className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-[#12131a] px-4">
                {payments.map((payment) => (
                  <div key={payment.id} className="flex items-center justify-between gap-4 py-3 text-xs">
                    <div>
                      <p className="font-medium text-zinc-200">{payment.questions.toLocaleString()} questions</p>
                      <p className="mt-1 text-[10px] text-zinc-500">{payment.created_at ? new Date(payment.created_at).toLocaleDateString() : 'Date unavailable'}</p>
                    </div>
                    <span className={payment.status === 'paid' ? 'text-emerald-300' : 'text-amber-300'}>
                      {payment.status === 'paid' ? 'Paid' : 'Pending'} · {formatPrice(payment.amount_paise / 100)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="border-y border-white/[0.06] bg-[#101117]">
          <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 sm:py-20 md:grid-cols-3">
            {[
              [MessageSquareText, 'Ask anything', 'Explore an idea with your AI study buddy, right inside the skill you are learning.'],
              [WandSparkles, 'Save the good bits', 'Bring a clear explanation back into your own notes to keep and revisit.'],
              [Sparkles, 'See it another way', 'Use AI-powered visual exploration to find a fresh perspective on a topic.'],
            ].map(([Icon, title, copy]) => (
              <div key={title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-300/15 bg-indigo-300/[0.08] text-indigo-200"><Icon size={17} /></span>
                <div><h3 className="text-sm font-bold text-white">{title}</h3><p className="mt-2 text-xs leading-5 text-zinc-500">{copy}</p></div>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-5 py-20 sm:px-8 sm:py-24">
          <div className="mb-9 text-center">
            <span className="mx-auto mb-4 flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.05] text-zinc-300"><CircleHelp size={17} /></span>
            <h2 className="text-3xl font-semibold tracking-[-0.04em] text-white">A few things to know</h2>
            <p className="mt-3 text-sm text-zinc-500">The details, without the fine-print energy.</p>
          </div>
          <div className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
            {faqs.map(([question, answer]) => (
              <details key={question} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-zinc-200 marker:hidden">
                  {question}<span className="text-lg font-normal text-zinc-600 transition group-open:rotate-45">+</span>
                </summary>
                <p className="max-w-2xl pt-3 text-xs leading-6 text-zinc-500">{answer}</p>
              </details>
            ))}
          </div>
          <p className="mt-7 text-center text-xs text-zinc-500">Want to know more? <Link to="/about" className="font-semibold text-indigo-300 hover:text-indigo-200">Meet Nurodesk <ArrowRight className="inline" size={12} /></Link></p>
        </section>
      </main>
    </MarketingLayout>
  );
}

export default PricingPage;
