import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, Check, Clock3, CreditCard, ExternalLink, ShieldCheck } from 'lucide-react'
import { api, getErrorMessage } from './api'

type Plan = {
  code: string
  name: string
  priceMonthly: number
  priceYearly: number
  limits: {
    projects: number
    tasksPerProject: number
  }
}

type AccountPlan = Pick<Plan, 'code' | 'name' | 'limits'>

type PaymentRequest = {
  id: number
  reference: string
  amount: number
  billingCycle: 'monthly' | 'yearly'
  status: string
  utr: string | null
  expiresAt: string
  createdAt: string
  planName: string
}

type OpenPaymentRequest = Omit<PaymentRequest, 'planName' | 'utr'>

type BillingSummaryData = {
  status: 'trialing' | 'active' | 'free'
  plan: AccountPlan
  trialStartedAt: string
  trialEndsAt: string
  trialDaysRemaining: number
  subscription: {
    id: number
    billingCycle: 'monthly' | 'yearly'
    currentPeriodStart: string
    currentPeriodEnd: string
    cancelAtPeriodEnd: boolean
  } | null
  usage: {
    projects: number
    tasks: number
    projectsById: Array<{ id: number; name: string; tasks: number }>
  }
  paymentEnabled: boolean
  isAdmin: boolean
  openPaymentRequest: OpenPaymentRequest | null
}

type Checkout = {
  requestId: number
  reference: string
  amount: number
  currency: string
  expiresAt: string
  upiLink: string
  qr: string
}

type AdminPayment = PaymentRequest & {
  email: string
  planCode: string
}

type BillingData = {
  billing: BillingSummaryData
  plans: Plan[]
  requests: PaymentRequest[]
  checkout: Checkout | null
  adminPayments: AdminPayment[]
}

function formatPrice(amountPaise: number) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amountPaise / 100)
}

function formatBillingDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}

function formatPlanLimit(limit: number, noun: string) {
  return limit === -1 ? `Unlimited ${noun}` : `${limit} ${noun}`
}

export function BillingBanner() {
  const [billing, setBilling] = useState<BillingSummaryData | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api.get<{ billing: BillingSummaryData }>('/billing/summary')
      .then(({ data }) => {
        if (active) setBilling(data.billing)
      })
      .catch((requestError: unknown) => {
        if (active) setError(getErrorMessage(requestError, 'Billing details are unavailable.'))
      })
    return () => { active = false }
  }, [])

  if (error) {
    return (
      <aside className="billing-banner billing-banner-warning" role="status">
        <AlertCircle size={18} />
        <span>Billing setup is incomplete. Apply the billing migration, then reload this page.</span>
        <Link to="/billing">Billing details</Link>
      </aside>
    )
  }
  if (!billing) return null

  const message = billing.status === 'trialing'
    ? `Your six-month ${billing.plan.name} trial has ${billing.trialDaysRemaining} ${billing.trialDaysRemaining === 1 ? 'day' : 'days'} left.`
    : billing.status === 'active'
      ? `${billing.plan.name} is active until ${formatBillingDate(billing.subscription?.currentPeriodEnd || '')}.`
      : `You’re on the Free plan: ${billing.plan.limits.projects} projects and ${billing.plan.limits.tasksPerProject} tasks per project.`

  return (
    <aside className={`billing-banner billing-banner-${billing.status}`}>
      {billing.status === 'active' ? <Check size={18} /> : <Clock3 size={18} />}
      <span>{message}</span>
      <Link to="/billing">{billing.status === 'trialing' ? 'View plans' : 'Manage billing'}</Link>
    </aside>
  )
}

export function BillingPage() {
  const [data, setData] = useState<BillingData | null>(null)
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>('monthly')
  const [checkout, setCheckout] = useState<Checkout | null>(null)
  const [utr, setUtr] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    const load = async () => {
      setError('')
      try {
        const [summaryResponse, plansResponse, requestsResponse] = await Promise.all([
          api.get<{ billing: BillingSummaryData }>('/billing/summary'),
          api.get<{ plans: Plan[] }>('/billing/plans'),
          api.get<{ requests: PaymentRequest[]; checkout: Checkout | null }>('/billing/upi/mine'),
        ])
        const billing = summaryResponse.data.billing
        let adminPayments: AdminPayment[] = []
        if (billing.isAdmin) {
          const adminResponse = await api.get<{ payments: AdminPayment[] }>('/billing/admin/payments')
          adminPayments = adminResponse.data.payments
        }
        if (active) {
          setData({
            billing,
            plans: plansResponse.data.plans,
            requests: requestsResponse.data.requests,
            checkout: requestsResponse.data.checkout,
            adminPayments,
          })
          setCheckout(requestsResponse.data.checkout)
        }
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError, 'Could not load billing details.'))
      }
    }
    void load()
    return () => { active = false }
  }, [refreshKey])

  const refresh = () => setRefreshKey((key) => key + 1)

  const createPayment = async (planCode: string) => {
    setError('')
    setMessage('')
    setBusy(true)
    try {
      const { data: response } = await api.post<{ payment: Checkout }>('/billing/upi/create', {
        planCode,
        cycle,
      })
      setCheckout(response.payment)
      setUtr('')
      refresh()
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not prepare UPI checkout.'))
    } finally {
      setBusy(false)
    }
  }

  const submitUtr = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!checkout) return
    setError('')
    setMessage('')
    setBusy(true)
    try {
      const { data: response } = await api.post<{ message: string }>('/billing/upi/submit', {
        requestId: checkout.requestId,
        utr,
      })
      setMessage(response.message)
      setCheckout(null)
      setUtr('')
      refresh()
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not submit the UTR.'))
    } finally {
      setBusy(false)
    }
  }

  const reviewPayment = async (paymentId: number, action: 'approve' | 'reject') => {
    const confirmation = action === 'approve'
      ? 'Confirm you have verified the amount and UTR in your bank or UPI app before approving.'
      : 'Reject this payment request?'
    if (!window.confirm(confirmation)) return
    setError('')
    setMessage('')
    setBusy(true)
    try {
      const { data: response } = await api.post<{ message: string }>(
        `/billing/admin/payments/${paymentId}/${action}`,
        {},
      )
      setMessage(response.message)
      refresh()
    } catch (requestError) {
      setError(getErrorMessage(requestError, `Could not ${action} this payment.`))
    } finally {
      setBusy(false)
    }
  }

  if (error && !data) {
    return (
      <div className="billing-page">
        <div className="billing-page-heading">
          <p className="eyebrow">YOUR ACCOUNT</p>
          <h1>Billing and plans</h1>
        </div>
        <div className="billing-message billing-message-error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
          <button className="button button-secondary" type="button" onClick={refresh}>Try again</button>
        </div>
      </div>
    )
  }
  if (!data) {
    return <div className="loading-state compact" role="status"><span className="spinner" />Loading billing details…</div>
  }

  const { billing } = data
  const openRequest = billing.openPaymentRequest
  const canPurchase = billing.paymentEnabled && billing.status !== 'active' && !openRequest
  const projectLimit = billing.plan.limits.projects
  const projectPercent = projectLimit === -1
    ? 0
    : Math.min(100, Math.round((billing.usage.projects / Math.max(1, projectLimit)) * 100))

  return (
    <div className="billing-page">
      <div className="billing-page-heading">
        <div>
          <p className="eyebrow">YOUR ACCOUNT</p>
          <h1>Billing and plans</h1>
          <p>Manage your trial, review usage, and see available plan options.</p>
        </div>
        <span className={`billing-state-pill billing-state-${billing.status}`}>
          {billing.status === 'trialing' ? 'Free trial' : billing.status === 'active' ? 'Active plan' : 'Free plan'}
        </span>
      </div>

      {error && <div className="billing-message billing-message-error" role="alert"><AlertCircle size={18} />{error}</div>}
      {message && <div className="billing-message billing-message-success" role="status"><Check size={18} />{message}</div>}

      <section className="billing-overview panel">
        <div className="billing-overview-copy">
          <p className="billing-label">CURRENT PLAN</p>
          <h2>{billing.plan.name}</h2>
          {billing.status === 'trialing' ? (
            <p>Your Momentum trial ends {formatBillingDate(billing.trialEndsAt)} ({billing.trialDaysRemaining} days remaining).</p>
          ) : billing.status === 'active' && billing.subscription ? (
            <p>
              {billing.subscription.billingCycle} billing · access through {formatBillingDate(billing.subscription.currentPeriodEnd)}.
              {' '}Manual UPI plans do not auto-renew.
            </p>
          ) : (
            <p>Your trial has ended. Your existing work remains available under the Free plan limits.</p>
          )}
        </div>
        <ShieldCheck className="billing-overview-icon" size={28} />
      </section>

      <section className="billing-usage">
        <div className="billing-section-heading">
          <div>
            <p className="eyebrow">WORKSPACE USAGE</p>
            <h2>What you’re using</h2>
          </div>
          <p>{billing.usage.tasks} total tasks</p>
        </div>
        <div className="billing-usage-card panel">
          <div className="billing-usage-line">
            <span>Projects</span>
            <strong>{billing.usage.projects} / {projectLimit === -1 ? 'Unlimited' : projectLimit}</strong>
          </div>
          <div className="billing-meter"><span style={{ width: `${projectPercent}%` }} /></div>
          {billing.usage.projectsById.map((project) => {
            const taskLimit = billing.plan.limits.tasksPerProject
            const taskPercent = taskLimit === -1
              ? 0
              : Math.min(100, Math.round((project.tasks / Math.max(1, taskLimit)) * 100))
            return (
              <div className="billing-project-usage" key={project.id}>
                <div className="billing-usage-line">
                  <span>{project.name}</span>
                  <strong>{project.tasks} / {taskLimit === -1 ? 'Unlimited' : taskLimit} tasks</strong>
                </div>
                <div className="billing-meter"><span style={{ width: `${taskPercent}%` }} /></div>
              </div>
            )
          })}
        </div>
      </section>

      <section className="billing-plans-section">
        <div className="billing-section-heading billing-plans-heading">
          <div>
            <p className="eyebrow">CHOOSE A PLAN</p>
            <h2>Plans for your next chapter</h2>
            <p>Prices are proposed amounts; review the plan prices before enabling live checkout.</p>
          </div>
          <div className="billing-cycle-toggle" role="group" aria-label="Billing period">
            <button type="button" className={cycle === 'monthly' ? 'active' : ''} onClick={() => setCycle('monthly')}>Monthly</button>
            <button type="button" className={cycle === 'yearly' ? 'active' : ''} onClick={() => setCycle('yearly')}>Yearly</button>
          </div>
        </div>
        {!billing.paymentEnabled && (
          <div className="billing-disabled-note" role="status">
            <AlertCircle size={18} />
            <span>UPI checkout is disabled until the merchant and admin settings are configured on the backend.</span>
          </div>
        )}
        {billing.status === 'active' && (
          <div className="billing-disabled-note" role="status">
            <Clock3 size={18} />
            <span>Your current paid period is active. You can choose another plan after it expires; manual plans do not auto-renew.</span>
          </div>
        )}
        {openRequest && (
          <div className="billing-disabled-note" role="status">
            <Clock3 size={18} />
            <span>
              Payment {openRequest.reference} is {openRequest.status}. Finish that request or wait for it to expire before starting another.
            </span>
          </div>
        )}
        <div className="billing-plans-grid">
          {data.plans.map((plan) => {
            const amount = cycle === 'monthly' ? plan.priceMonthly : plan.priceYearly
            return (
              <article className={`billing-plan-card${plan.code === 'momentum' ? ' billing-plan-featured' : ''}`} key={plan.code}>
                {plan.code === 'momentum' && <span className="billing-plan-tag">POPULAR</span>}
                <h3>{plan.name}</h3>
                <p className="billing-plan-price">{formatPrice(amount)}<span> / {cycle === 'monthly' ? 'month' : 'year'}</span></p>
                <p className="billing-plan-term">
                  {cycle === 'yearly' ? 'Suggested annual price (about two months free)' : 'Suggested monthly price'}
                </p>
                <ul>
                  <li><Check size={16} />{formatPlanLimit(plan.limits.projects, 'projects')}</li>
                  <li><Check size={16} />{formatPlanLimit(plan.limits.tasksPerProject, 'tasks per project')}</li>
                  <li><Check size={16} />Core project and task features</li>
                </ul>
                <button
                  className={plan.code === 'momentum' ? 'button button-primary' : 'button button-secondary'}
                  type="button"
                  disabled={!canPurchase || busy}
                  onClick={() => void createPayment(plan.code)}
                >
                  {busy ? 'Preparing…' : billing.paymentEnabled ? 'Choose with UPI' : 'Checkout unavailable'}
                </button>
              </article>
            )
          })}
        </div>
      </section>

      {checkout && openRequest?.status === 'pending' && (
        <section className="billing-checkout panel" aria-labelledby="billing-checkout-title">
          <div className="billing-checkout-heading">
            <div>
              <p className="eyebrow">MANUAL UPI CHECKOUT</p>
              <h2 id="billing-checkout-title">Complete your payment</h2>
              <p>Scan the QR code or open your UPI app. Then submit the 12-digit UTR for manual verification.</p>
            </div>
            <span className="billing-state-pill billing-state-pending">Pending payment</span>
          </div>
          <div className="billing-checkout-grid">
            <img className="billing-qr" src={checkout.qr} alt="UPI payment QR code" />
            <div className="billing-checkout-details">
              <p><span>Amount</span><strong>{formatPrice(checkout.amount)}</strong></p>
              <p><span>Reference</span><strong>{checkout.reference}</strong></p>
              <p><span>Expires</span><strong>{formatBillingDate(checkout.expiresAt)}</strong></p>
              <a className="button button-secondary" href={checkout.upiLink}>
                <ExternalLink size={16} /> Pay with a UPI app
              </a>
              <form className="billing-utr-form" onSubmit={(event) => void submitUtr(event)}>
                <label htmlFor="upi-utr">12-digit UTR / transaction reference</label>
                <input
                  id="upi-utr"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  pattern="[0-9]{12}"
                  maxLength={12}
                  value={utr}
                  onChange={(event) => setUtr(event.target.value.replace(/\D/g, '').slice(0, 12))}
                  placeholder="Enter UTR after payment"
                  required
                />
                <button className="button button-primary" type="submit" disabled={busy || utr.length !== 12}>
                  {busy ? 'Submitting…' : 'I’ve paid'}
                </button>
              </form>
              <p className="billing-manual-note">Payment is not automatic. An admin must verify the credit and UTR before activating the plan.</p>
            </div>
          </div>
        </section>
      )}

      {openRequest?.status === 'submitted' && (
        <div className="billing-disabled-note" role="status">
          <Clock3 size={18} />
          <span>UTR {openRequest.reference} is awaiting manual verification. Do not pay again for this request.</span>
        </div>
      )}

      <section className="billing-history panel">
        <div className="billing-section-heading">
          <div>
            <p className="eyebrow">PAYMENT HISTORY</p>
            <h2>Your payment requests</h2>
          </div>
          <CreditCard size={22} />
        </div>
        {data.requests.length === 0 ? (
          <p className="billing-empty">No payment requests yet.</p>
        ) : (
          <div className="billing-table-wrap">
            <table className="billing-table">
              <thead><tr><th>Plan</th><th>Amount</th><th>Reference</th><th>Status</th><th>Date</th></tr></thead>
              <tbody>
                {data.requests.map((request) => (
                  <tr key={request.id}>
                    <td>{request.planName} · {request.billingCycle}</td>
                    <td>{formatPrice(request.amount)}</td>
                    <td>{request.reference}</td>
                    <td><span className={`billing-request-status billing-request-${request.status}`}>{request.status}</span></td>
                    <td>{formatBillingDate(request.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="billing-manual-note">Manual UPI payments do not provide automated renewals, refunds, or invoices.</p>
      </section>

      {billing.isAdmin && (
        <section className="billing-admin panel">
          <div className="billing-section-heading">
            <div>
              <p className="eyebrow">ADMIN REVIEW</p>
              <h2>Submitted payments</h2>
            </div>
            <ShieldCheck size={22} />
          </div>
          <p className="billing-manual-note">Verify the amount and UTR in your own bank or UPI account before approving. A user-entered UTR alone is not proof of payment.</p>
          {data.adminPayments.length === 0 ? (
            <p className="billing-empty">No payments are waiting for review.</p>
          ) : (
            <div className="billing-table-wrap">
              <table className="billing-table">
                <thead><tr><th>User</th><th>Plan</th><th>Amount</th><th>UTR</th><th>Action</th></tr></thead>
                <tbody>
                  {data.adminPayments.map((payment) => (
                    <tr key={payment.id}>
                      <td>{payment.email}</td>
                      <td>{payment.planName} · {payment.billingCycle}</td>
                      <td>{formatPrice(payment.amount)}</td>
                      <td>{payment.utr}</td>
                      <td className="billing-review-actions">
                        <button className="button button-primary" type="button" disabled={busy} onClick={() => void reviewPayment(payment.id, 'approve')}>Approve</button>
                        <button className="button button-secondary" type="button" disabled={busy} onClick={() => void reviewPayment(payment.id, 'reject')}>Reject</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <p className="billing-footer-note">
        This demo uses manual UPI verification only. <Link to="/dashboard">Return to your workspace</Link>.
      </p>
    </div>
  )
}
