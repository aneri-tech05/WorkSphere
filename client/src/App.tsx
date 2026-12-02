import {
  createContext,
  useContext,
  useEffect,
  useState,
} from 'react'
import type { FormEvent, ReactNode } from 'react'
import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom'
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleDot,
  Clock3,
  FolderKanban,
  ListFilter,
  LogOut,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { BillingBanner, BillingPage } from './Billing'
import {
  api,
  getErrorMessage,
  SESSION_EXPIRED_EVENT,
  TOKEN_KEY,
} from './api'
import './AppStyles.css'

type User = {
  id: number
  name: string
  email: string
}

type Project = {
  id: number
  name: string
  description: string | null
  created_at: string
  task_count?: number | string
}

type TaskStatus = 'pending' | 'in_progress' | 'completed'
type TaskPriority = 'low' | 'medium' | 'high'

type Task = {
  id: number
  project_id: number
  title: string
  description: string | null
  status: TaskStatus
  priority: TaskPriority
  due_date: string | null
  created_at: string
  project_name?: string
}

type DashboardData = {
  summary: {
    totalProjects: number
    totalTasks: number
    completedTasks: number
    pendingTasks: number
    overdueTasks: number
  }
  recentProjects: Project[]
  recentTasks: Task[]
}

type AuthContextValue = {
  user: User | null
  loading: boolean
  startupError: string
  login: (email: string, password: string) => Promise<void>
  register: (name: string, email: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)
const CURRENT_YEAR = new Date().getFullYear()

function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used inside the authentication provider')
  }
  return context
}

function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem(TOKEN_KEY)))
  const [startupError, setStartupError] = useState('')

  useEffect(() => {
    let active = true
    const token = localStorage.getItem(TOKEN_KEY)

    if (token) {
      api
        .get<{ user: User }>('/auth/me')
        .then(({ data }) => {
          if (active) setUser(data.user)
        })
        .catch((requestError: unknown) => {
          if (!active) return
          setUser(null)
          setStartupError(getErrorMessage(requestError, 'Could not restore your session.'))
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    }

    const expireSession = () => setUser(null)
    window.addEventListener(SESSION_EXPIRED_EVENT, expireSession)

    return () => {
      active = false
      window.removeEventListener(SESSION_EXPIRED_EVENT, expireSession)
    }
  }, [])

  const saveSession = (token: string, currentUser: User) => {
    localStorage.setItem(TOKEN_KEY, token)
    setStartupError('')
    setUser(currentUser)
  }

  const login = async (email: string, password: string) => {
    const { data } = await api.post<{ token: string; user: User }>('/auth/login', {
      email,
      password,
    })
    saveSession(data.token, data.user)
  }

  const register = async (name: string, email: string, password: string) => {
    const { data } = await api.post<{ token: string; user: User }>(
      '/auth/register',
      { name, email, password },
    )
    saveSession(data.token, data.user)
  }

  const logout = () => {
    localStorage.removeItem(TOKEN_KEY)
    setStartupError('')
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, startupError, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

function RequireAuth() {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return <LoadingPage label="Loading your workspace…" />
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  return <Outlet />
}

function LandingPage() {
  const { user } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const features = [
    { title: 'Projects that stay clear', description: 'Keep each goal, description, and task list together.', Icon: FolderKanban },
    { title: 'Tasks with direction', description: 'Track task status and make the next step easy to see.', Icon: Check },
    { title: 'Priorities at a glance', description: 'Mark work low, medium, or high priority.', Icon: ListFilter },
    { title: 'Due dates that matter', description: 'Add dates and spot overdue work in your workspace.', Icon: CalendarDays },
    { title: 'Progress you can see', description: 'Follow completion across projects and tasks.', Icon: CircleCheck },
    { title: 'Private workspaces', description: 'Your projects are scoped to your signed-in account.', Icon: ShieldCheck },
  ]
  const steps = [
    { number: '01', title: 'Create a project', description: 'Give a goal a name and a place to live.' },
    { number: '02', title: 'Add the next tasks', description: 'Break the work into clear, manageable steps.' },
    { number: '03', title: 'See your progress', description: 'Update status and keep momentum visible.' },
  ]
  const plans = [
    {
      name: 'Spark',
      price: '₹199 / month · ₹1,990 / year',
      description: 'A focused plan for individual workspaces.',
      features: ['5 projects', '50 tasks per project', 'Core project and task features'],
    },
    {
      name: 'Momentum',
      price: '₹499 / month · ₹4,990 / year',
      description: 'More room for independent work.',
      features: ['25 projects', '500 tasks per project', 'Core project and task features'],
    },
    {
      name: 'Summit',
      price: '₹999 / month · ₹9,990 / year',
      description: 'Higher project and task limits.',
      features: ['Unlimited projects', 'Unlimited tasks', 'Core project and task features'],
    },
  ]

  return (
    <>
      <header className="site-header landing-header">
        <div className="site-header-inner">
          <Link className="brand" to="/" aria-label="WorkSphere home">
            <img className="brand-image" src="/worksphere-logo.png" alt="" />
          </Link>
          <button
            className={`menu-toggle${menuOpen ? ' is-open' : ''}`}
            type="button"
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={menuOpen}
            aria-controls="landing-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span />
            <span />
            <span className="sr-only">{menuOpen ? 'Close menu' : 'Open menu'}</span>
          </button>
          <div className={`landing-header-menu${menuOpen ? ' is-open' : ''}`}>
            <nav className="landing-nav" id="landing-navigation" aria-label="Landing page navigation">
              <a href="#features" onClick={() => setMenuOpen(false)}>Features</a>
              <a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a>
              <a href="#pricing" onClick={() => setMenuOpen(false)}>Pricing</a>
            </nav>
            <div className="landing-header-actions">
              <Link className="landing-login" to="/login">Log in</Link>
              <Link className="button button-primary" to="/register">Get started <ChevronRight size={15} /></Link>
            </div>
          </div>
        </div>
      </header>

      <main className="landing-main">
        <div className="landing-container">
          <section className="landing-hero">
            <div className="landing-hero-copy">
              <p className="landing-kicker">A CLEARER WAY TO WORK</p>
              <h1>Make space for <em>meaningful work.</em></h1>
              <p className="landing-hero-description">
                Plan projects, organize tasks, and see your progress in one thoughtful workspace.
              </p>
              <div className="landing-hero-actions">
                <Link className="button button-primary" to="/register">Get started <ChevronRight size={16} /></Link>
                <a className="button button-outline" href="#product-preview">View the workspace</a>
              </div>
              <Link className="landing-demo-link" to="/login?demo=1">
                Try the demo account <ChevronRight size={14} />
              </Link>
            </div>
            <div className="landing-hero-scene" aria-hidden="true">
              <div className="landing-scene-window" />
              <div className="landing-scene-sun" />
              <div className="landing-scene-table" />
              <div className="landing-scene-vase" />
            </div>
          </section>

          <section className="landing-section landing-features" id="features">
            <div className="landing-section-heading">
              <p className="landing-kicker">THE ESSENTIALS, IN ONE PLACE</p>
              <h2>Everything you need to move a project forward.</h2>
              <p>Simple tools for keeping the important work visible.</p>
            </div>
            <div className="landing-feature-grid">
              {features.map(({ title, description, Icon }) => (
                <article className="landing-feature" key={title}>
                  <span className="landing-feature-icon"><Icon size={20} strokeWidth={1.6} /></span>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="landing-how landing-section" id="how-it-works">
            <div className="landing-section-heading">
              <p className="landing-kicker">A SIMPLE RHYTHM</p>
              <h2>From first thought to finished task.</h2>
            </div>
            <div className="landing-steps">
              {steps.map((step) => (
                <article className="landing-step" key={step.number}>
                  <span>{step.number}</span>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="landing-preview-section landing-section" id="product-preview">
            <div className="landing-section-heading">
              <p className="landing-kicker">A LOOK INSIDE</p>
              <h2>Made to feel clear from the first click.</h2>
              <p>An illustrative preview of the workspace. Your dashboard uses your account’s real project and task data.</p>
            </div>
            <div className="landing-preview-stage">
              <div className="preview-dashboard" role="img" aria-label="Illustrative WorkSphere dashboard preview">
                <div className="preview-sidebar">
                  <img className="preview-brand-mark" src="/worksphere-symbol.png" alt="" />
                  <span className="preview-sidebar-line active" />
                  <span className="preview-sidebar-line" />
                  <span className="preview-sidebar-line short" />
                </div>
                <div className="preview-main">
                  <div className="preview-topline">
                    <span />
                    <span />
                  </div>
                  <div className="preview-title-line" />
                  <div className="preview-stats">
                    <span /><span /><span />
                  </div>
                  <div className="preview-content-grid">
                    <div className="preview-panel">
                      <span className="preview-panel-heading" />
                      <span className="preview-row" />
                      <span className="preview-row" />
                      <span className="preview-row short" />
                    </div>
                    <div className="preview-panel preview-panel-narrow">
                      <span className="preview-panel-heading" />
                      <span className="preview-task-row" />
                      <span className="preview-task-row" />
                      <span className="preview-task-row" />
                    </div>
                  </div>
                </div>
              </div>
              <div className="preview-mobile" role="img" aria-label="Illustrative mobile WorkSphere preview">
                <span className="preview-mobile-top" />
                <span className="preview-mobile-title" />
                <span className="preview-mobile-card" />
                <span className="preview-mobile-card short" />
                <span className="preview-mobile-bottom" />
              </div>
            </div>
          </section>

          <section className="landing-benefits" id="about">
            <p className="landing-kicker">WORK, WITH MORE ROOM TO BREATHE</p>
            <div className="landing-benefits-grid">
              <p>One place for your projects</p>
              <p>Clear priorities and due dates</p>
              <p>Progress that stays in view</p>
            </div>
          </section>

          <section className="landing-testimonials landing-section" aria-labelledby="stories-title">
            <p className="landing-kicker">A WORK IN PROGRESS</p>
            <h2 id="stories-title">Good work deserves a little space.</h2>
            <p>WorkSphere is growing. Real customer stories will be added here as people use the product.</p>
          </section>

          <section className="landing-pricing landing-section" id="pricing">
            <div className="landing-section-heading">
              <p className="landing-kicker">SIMPLE TO BEGIN</p>
              <h2>Choose room to grow.</h2>
              <p>These are proposed prices, not live checkout rates. Start with a six-month Momentum trial; after it ends, the Free plan includes 20 projects and 30 tasks per project.</p>
            </div>
            <div className="landing-pricing-grid">
              {plans.map((plan) => (
                <article className={`landing-plan${plan.name === 'Momentum' ? ' featured' : ''}`} key={plan.name}>
                  <p className="landing-plan-status">PROPOSED</p>
                  <h3>{plan.name}</h3>
                  <p className="landing-plan-price">{plan.price}</p>
                  <p className="landing-plan-description">{plan.description}</p>
                  <ul>
                    {plan.features.map((feature) => <li key={feature}><Check size={15} />{feature}</li>)}
                  </ul>
                  <Link className="button button-primary" to={user ? '/billing' : '/register'}>
                    {user ? 'Billing details' : 'Start free trial'} <ChevronRight size={15} />
                  </Link>
                </article>
              ))}
            </div>
          </section>

          <section className="landing-faq landing-section" id="faq">
            <div className="landing-section-heading">
              <p className="landing-kicker">A FEW GOOD QUESTIONS</p>
              <h2>Frequently asked.</h2>
            </div>
            <div className="landing-faq-list">
              <details>
                <summary>What can I manage in WorkSphere?</summary>
                <p>Create projects and tasks, set status, priority, and due dates, then see workspace progress on your dashboard.</p>
              </details>
              <details>
                <summary>Can I use WorkSphere with a team?</summary>
                <p>Not yet. The current workspace is personal; shared projects and team roles are future roadmap items.</p>
              </details>
              <details>
                <summary>Can I buy a plan now?</summary>
                <p>Not yet. Checkout stays disabled until merchant UPI and admin settings are configured. The listed prices are proposed amounts and should be reviewed before enabling payments.</p>
              </details>
              <details>
                <summary>How do I try the product?</summary>
                <p>Create an account to start the six-month Momentum trial. Manual UPI plans will not renew automatically.</p>
              </details>
            </div>
          </section>

          <section className="landing-final-cta" id="get-started">
            <p className="landing-kicker">YOUR NEXT STEP STARTS HERE</p>
            <h2>Bring your next project into focus.</h2>
            <p>Start with a project, add the tasks that matter, and watch the plan take shape.</p>
            <Link className="button button-light" to="/register">Get started <ChevronRight size={16} /></Link>
          </section>
        </div>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <Link className="brand" to="/" aria-label="WorkSphere home">
            <img className="brand-image" src="/worksphere-logo.png" alt="" />
          </Link>
          <nav aria-label="Footer navigation">
            <a href="#about">About</a>
            <a href="#features">Features</a>
            <a href="#faq">FAQ</a>
            <Link to="/login">Log in</Link>
            <Link to="/register">Get started</Link>
          </nav>
          <p>© {CURRENT_YEAR} WorkSphere</p>
        </div>
      </footer>
    </>
  )
}

function AppShell() {
  const { user, logout } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="site-header-inner">
          <Link className="brand" to="/dashboard" aria-label="WorkSphere home">
            <img className="brand-image" src="/worksphere-logo.png" alt="" />
          </Link>
          <button
            className={`menu-toggle${menuOpen ? ' is-open' : ''}`}
            type="button"
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={menuOpen}
            aria-controls="primary-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span />
            <span />
            <span className="sr-only">{menuOpen ? 'Close menu' : 'Open menu'}</span>
          </button>
          <div className={`header-menu${menuOpen ? ' is-open' : ''}`}>
            <nav className="site-nav" id="primary-navigation" aria-label="Main navigation">
              <NavLink to="/dashboard" end onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                Overview
              </NavLink>
              <NavLink to="/projects" onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                Projects
              </NavLink>
              <NavLink to="/billing" onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                Billing
              </NavLink>
            </nav>
            <div className="header-account">
              <span className="header-account-name">{user?.name}</span>
              <button className="logout-link" type="button" onClick={logout}>
                <LogOut size={15} /> Log out
              </button>
            </div>
          </div>
        </div>
      </header>
      <main className="main-content">
        <BillingBanner />
        <Outlet />
      </main>
    </div>
  )
}

function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { user, startupError, login, register } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const isRegister = mode === 'register'
  const isDemoSignIn = new URLSearchParams(location.search).get('demo') === '1'
  const [name, setName] = useState('')
  const [email, setEmail] = useState(() => (
    isDemoSignIn ? 'worksphere.demo.20261202@example.test' : ''
  ))
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const destination = (location.state as { from?: string } | null)?.from || '/dashboard'

  if (user) return <Navigate to="/dashboard" replace />

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (isRegister) {
        await register(name.trim(), email.trim(), password)
      } else {
        await login(email.trim(), password)
      }
      navigate(destination, { replace: true })
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not sign in. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <section className="auth-story">
        <div className="auth-brand" role="img" aria-label="WorkSphere">
          <img className="brand-image" src="/worksphere-logo.png" alt="" />
        </div>
        <div className="auth-story-copy">
          <p className="eyebrow">A THOUGHTFUL SPACE FOR YOUR WORK</p>
          <h2>Make room for <em>meaningful work.</em></h2>
          <p>Bring projects, priorities, and progress into clear focus.</p>
        </div>
        <p className="auth-footnote">Plan with purpose. Move forward with clarity.</p>
      </section>
      <section className="auth-card">
        <div className="auth-icon"><ShieldCheck size={22} /></div>
        <p className="eyebrow">{isRegister ? 'GET STARTED' : 'WELCOME BACK'}</p>
        <h1>{isRegister ? 'Create your account' : 'Sign in to WorkSphere'}</h1>
        <p className="auth-subtitle">
          {isRegister
            ? 'A calmer place to plan projects and get work done.'
            : 'Your projects and tasks are right where you left them.'}
        </p>

        {(error || (!isRegister && startupError)) && <StatusMessage kind="error" message={error || startupError} />}
        {isDemoSignIn && !isRegister && (
          <p className="demo-signin-note">Demo email filled in. Enter the demo password to continue.</p>
        )}

        <form className="auth-form" onSubmit={submit}>
          {isRegister && (
            <label>
              Full name
              <input
                autoComplete="name"
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Your name"
              />
            </label>
          )}
          <label>
            Email address
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
            />
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              minLength={isRegister ? 8 : undefined}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={isRegister ? 'At least 8 characters' : 'Enter your password'}
            />
          </label>
          <button className="button button-primary auth-submit" type="submit" disabled={busy}>
            {busy ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}
            {!busy && <ChevronRight size={17} />}
          </button>
        </form>

        <p className="auth-switch">
          {isRegister ? 'Already have an account?' : 'New to WorkSphere?'}{' '}
          <Link to={isRegister ? '/login' : '/register'}>
            {isRegister ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
      </section>
    </div>
  )
}

function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    api
      .get<DashboardData>('/dashboard/summary')
      .then(({ data: response }) => {
        if (!active) return
        setError('')
        setData(response)
      })
      .catch((requestError: unknown) => {
        if (active) setError(getErrorMessage(requestError, 'Could not load your dashboard.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [refreshKey])

  return (
    <div className="page-wrap">
      <section className="dashboard-hero">
        <div className="dashboard-hero-copy">
          <p className="hero-eyebrow">WORKSPACE / OVERVIEW</p>
          <h1>Make room for <em>good work.</em></h1>
          <p>Bring your projects, priorities, and progress into clear focus.</p>
          <Link className="button button-light" to="/projects">
            <Plus size={16} /> Start a project
          </Link>
        </div>
        <div className="dashboard-hero-art" aria-hidden="true">
          <span className="hero-window" />
          <span className="hero-sun" />
          <span className="hero-plant" />
        </div>
      </section>

      {error && <StatusMessage kind="error" message={error} />}
      {loading ? (
        <LoadingPage label="Loading your dashboard…" compact />
      ) : data ? (
        <>
          <section className="stats-grid" aria-label="Workspace summary">
            <StatCard label="Total projects" value={data.summary.totalProjects} icon={FolderKanban} tint="violet" />
            <StatCard label="Total tasks" value={data.summary.totalTasks} icon={ListFilter} tint="blue" />
            <StatCard label="Completed" value={data.summary.completedTasks} icon={CircleCheck} tint="green" />
            <StatCard label="Pending" value={data.summary.pendingTasks} icon={Clock3} tint="blue" />
            <StatCard label="Overdue" value={data.summary.overdueTasks} icon={CircleAlert} tint="amber" />
          </section>

          <div className="dashboard-grid">
            <section className="panel recent-projects">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">KEEP THE MOMENTUM</p>
                  <h2>Recent projects</h2>
                </div>
                <Link className="text-link" to="/projects">All projects <ChevronRight size={15} /></Link>
              </div>
              {data.recentProjects.length === 0 ? (
                <EmptyState
                  title="Your first project starts here"
                  message="Create a project to organize its tasks and track progress."
                  action={<Link className="button button-secondary" to="/projects"><Plus size={16} /> Create a project</Link>}
                />
              ) : (
                <div className="recent-project-list">
                  {data.recentProjects.map((project) => (
                    <Link className="recent-project" to={`/projects/${project.id}`} key={project.id}>
                      <span className="project-icon"><FolderKanban size={19} /></span>
                      <span className="recent-project-copy">
                        <strong>{project.name}</strong>
                        <small>{Number(project.task_count ?? 0)} tasks · Created {formatDate(project.created_at)}</small>
                      </span>
                      <ChevronRight size={17} />
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <section className="panel recent-tasks">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">THE LATEST</p>
                  <h2>Recent tasks</h2>
                </div>
              </div>
              {data.recentTasks.length === 0 ? (
                <EmptyState title="No tasks yet" message="Tasks from your projects will show up here." />
              ) : (
                <div className="recent-task-list">
                  {data.recentTasks.map((task) => (
                    <Link className="recent-task" to={`/projects/${task.project_id}`} key={task.id}>
                      <StatusIcon status={task.status} />
                      <span className="recent-task-copy">
                        <strong className={task.status === 'completed' ? 'is-completed' : ''}>{task.title}</strong>
                        <small>{task.project_name}</small>
                      </span>
                      <PriorityBadge priority={task.priority} />
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="focus-banner">
            <div className="focus-icon"><Sparkles size={21} /></div>
            <div>
              <strong>Small steps add up.</strong>
              <p>{data.summary.pendingTasks} pending tasks are ready for your attention.</p>
            </div>
            <Link to="/projects" className="text-link">View your projects <ChevronRight size={15} /></Link>
          </section>
        </>
      ) : (
        <EmptyState title="Dashboard unavailable" message="Try loading the dashboard again." action={<button className="button button-secondary" onClick={() => { setLoading(true); setRefreshKey((key) => key + 1) }}>Try again</button>} />
      )}
    </div>
  )
}

function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [editing, setEditing] = useState<Project | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    api
      .get<{ projects: Project[] }>('/projects')
      .then(({ data }) => {
        if (!active) return
        setError('')
        setProjects(data.projects)
      })
      .catch((requestError: unknown) => {
        if (active) setError(getErrorMessage(requestError, 'Could not load projects.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [refreshKey])

  const saveProject = async (values: { name: string; description: string }) => {
    if (editing) {
      await api.patch(`/projects/${editing.id}`, values)
      setMessage('Project updated.')
      setEditing(null)
    } else {
      await api.post('/projects', values)
      setMessage('Project created.')
      setShowCreate(false)
    }
    setRefreshKey((key) => key + 1)
  }

  const deleteProject = async (project: Project) => {
    if (!window.confirm(`Delete "${project.name}" and its tasks? This cannot be undone.`)) return
    setError('')
    setMessage('')
    try {
      await api.delete(`/projects/${project.id}`)
      setMessage('Project deleted.')
      setRefreshKey((key) => key + 1)
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not delete the project.'))
    }
  }

  return (
    <div className="page-wrap">
      <div className="page-heading">
        <div>
          <p className="eyebrow">PLAN AND BUILD</p>
          <h1>Projects</h1>
          <p className="page-subtitle">Keep goals, tasks, and progress together.</p>
        </div>
        <button className="button button-primary" type="button" onClick={() => { setEditing(null); setShowCreate((open) => !open) }}>
          {showCreate ? <X size={17} /> : <Plus size={17} />}
          {showCreate ? 'Close' : 'New project'}
        </button>
      </div>

      {message && <StatusMessage kind="success" message={message} />}
      {error && <StatusMessage kind="error" message={error} />}
      {(showCreate || editing) && (
        <section className="panel editor-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">{editing ? 'MAKE A CHANGE' : 'START SOMETHING NEW'}</p>
              <h2>{editing ? 'Edit project' : 'Create a project'}</h2>
            </div>
            <button className="icon-button" type="button" onClick={() => { setShowCreate(false); setEditing(null) }} aria-label="Close project form"><X size={18} /></button>
          </div>
          <ProjectEditor
            key={editing?.id ?? 'new'}
            project={editing}
            onSave={saveProject}
            onCancel={() => { setShowCreate(false); setEditing(null) }}
          />
        </section>
      )}

      {loading ? (
        <LoadingPage label="Loading projects…" compact />
      ) : error ? (
        <div className="panel">
          <EmptyState title="Projects unavailable" message="Check your connection and try loading your projects again." action={<button className="button button-secondary" type="button" onClick={() => { setLoading(true); setRefreshKey((key) => key + 1) }}>Try again</button>} />
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          title="No projects yet"
          message="Create your first project and give your next big idea a home."
          action={<button className="button button-primary" type="button" onClick={() => setShowCreate(true)}><Plus size={17} /> Create a project</button>}
        />
      ) : (
        <section className="project-grid">
          {projects.map((project, index) => (
            <article className="panel project-card" key={project.id}>
              <div className={`project-art project-art-${index % 4}`} aria-hidden="true" />
              <div className={`project-card-icon icon-tone-${index % 4}`}><FolderKanban size={21} /></div>
              <div className="project-card-title">
                <Link to={`/projects/${project.id}`}><h2>{project.name}</h2></Link>
                <span className="project-task-count">{Number(project.task_count ?? 0)} tasks</span>
              </div>
              <p className="project-description">{project.description || 'A space for this project’s goals and tasks.'}</p>
              <div className="project-card-footer">
                <span>Created {formatDate(project.created_at)}</span>
                <div className="card-actions">
                  <button className="icon-button" type="button" onClick={() => { setShowCreate(false); setEditing(project) }} aria-label={`Edit ${project.name}`} title="Edit project"><Pencil size={16} /></button>
                  <button className="icon-button danger-hover" type="button" onClick={() => void deleteProject(project)} aria-label={`Delete ${project.name}`} title="Delete project"><Trash2 size={16} /></button>
                  <Link className="icon-button" to={`/projects/${project.id}`} aria-label={`Open ${project.name}`}><ChevronRight size={17} /></Link>
                </div>
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  )
}

function ProjectEditor({
  project,
  onSave,
  onCancel,
}: {
  project: Project | null
  onSave: (values: { name: string; description: string }) => Promise<void>
  onCancel: () => void
}) {
  const [name, setName] = useState(project?.name ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      await onSave({ name: name.trim(), description: description.trim() })
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not save this project.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="editor-form" onSubmit={submit}>
      {error && <StatusMessage kind="error" message={error} />}
      <label>Project name<input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Website redesign" /></label>
      <label>Description <span className="optional-label">Optional</span><textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What are you working toward?" /></label>
      <div className="form-actions">
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : project ? 'Save changes' : 'Create project'}</button>
        <button className="button button-quiet" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

function ProjectDetailPage() {
  const { projectId } = useParams()
  const navigate = useNavigate()
  const [project, setProject] = useState<Project | null>(null)
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [showTaskForm, setShowTaskForm] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [editingProject, setEditingProject] = useState(false)
  const [statusFilter, setStatusFilter] = useState('all')
  const [priorityFilter, setPriorityFilter] = useState('all')
  const [busyTaskId, setBusyTaskId] = useState<number | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    Promise.all([
      api.get<{ project: Project }>(`/projects/${projectId}`),
      api.get<{ tasks: Task[] }>(`/projects/${projectId}/tasks`),
    ])
      .then(([projectResponse, taskResponse]) => {
        if (!active) return
        setError('')
        setProject(projectResponse.data.project)
        setTasks(taskResponse.data.tasks)
      })
      .catch((requestError: unknown) => {
        if (active) setError(getErrorMessage(requestError, 'Could not load this project.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [projectId, refreshKey])

  const saveProject = async (values: { name: string; description: string }) => {
    await api.patch(`/projects/${projectId}`, values)
    setEditingProject(false)
    setMessage('Project updated.')
    setRefreshKey((key) => key + 1)
  }

  const deleteProject = async () => {
    if (!project || !window.confirm(`Delete "${project.name}" and all its tasks? This cannot be undone.`)) return
    try {
      await api.delete(`/projects/${project.id}`)
      navigate('/projects', { replace: true })
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not delete the project.'))
    }
  }

  const saveTask = async (values: TaskInput, task?: Task) => {
    if (task) {
      await api.patch(`/tasks/${task.id}`, values)
      setMessage('Task updated.')
      setEditingTask(null)
    } else {
      await api.post(`/projects/${projectId}/tasks`, values)
      setMessage('Task created.')
      setShowTaskForm(false)
    }
    setRefreshKey((key) => key + 1)
  }

  const toggleTask = async (task: Task) => {
    setBusyTaskId(task.id)
    setError('')
    try {
      await api.patch(`/tasks/${task.id}`, {
        status: task.status === 'completed' ? 'pending' : 'completed',
      })
      setMessage(task.status === 'completed' ? 'Task marked as pending.' : 'Task completed.')
      setRefreshKey((key) => key + 1)
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not update this task.'))
    } finally {
      setBusyTaskId(null)
    }
  }

  const deleteTask = async (task: Task) => {
    if (!window.confirm(`Delete "${task.title}"? This cannot be undone.`)) return
    setError('')
    try {
      await api.delete(`/tasks/${task.id}`)
      setMessage('Task deleted.')
      setRefreshKey((key) => key + 1)
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not delete this task.'))
    }
  }

  const visibleTasks = tasks.filter((task) => (
    (statusFilter === 'all' || task.status === statusFilter) &&
    (priorityFilter === 'all' || task.priority === priorityFilter)
  ))
  const completedCount = tasks.filter((task) => task.status === 'completed').length

  if (loading) return <div className="page-wrap"><LoadingPage label="Loading project…" compact /></div>
  if (!project) {
    const projectNotFound = error === 'Project not found'
    return (
      <div className="page-wrap">
        {error && <StatusMessage kind="error" message={error} />}
        <EmptyState
          title={projectNotFound ? 'Project not found' : error ? 'Project unavailable' : 'Project not found'}
          message={projectNotFound ? 'It may have been deleted, or you may not have access to it.' : error ? 'Check your connection and try again, or return to your projects.' : 'It may have been deleted, or you may not have access to it.'}
          action={error
            ? <button className="button button-secondary" type="button" onClick={() => { setLoading(true); setRefreshKey((key) => key + 1) }}>Try again</button>
            : <Link className="button button-secondary" to="/projects"><ArrowLeft size={16} /> Back to projects</Link>}
        />
      </div>
    )
  }

  return (
    <div className="page-wrap">
      <Link to="/projects" className="back-link"><ArrowLeft size={16} /> All projects</Link>
      {error && <StatusMessage kind="error" message={error} />}
      {message && <StatusMessage kind="success" message={message} />}

      {editingProject ? (
        <section className="panel editor-panel project-edit-panel">
          <div className="panel-heading"><div><p className="eyebrow">PROJECT DETAILS</p><h2>Edit project</h2></div><button className="icon-button" type="button" onClick={() => setEditingProject(false)} aria-label="Close project editor"><X size={18} /></button></div>
          <ProjectEditor project={project} onSave={saveProject} onCancel={() => setEditingProject(false)} />
        </section>
      ) : (
        <section className="project-detail-heading">
          <div className="project-detail-icon"><FolderKanban size={23} /></div>
          <div className="project-detail-copy">
            <p className="eyebrow">PROJECT</p>
            <h1>{project.name}</h1>
            <p>{project.description || 'Keep this project moving, one task at a time.'}</p>
          </div>
          <div className="project-detail-actions">
            <button className="button button-secondary" type="button" onClick={() => setEditingProject(true)}><Pencil size={16} /> Edit project</button>
            <button className="icon-button danger-hover" type="button" onClick={() => void deleteProject()} aria-label="Delete project" title="Delete project"><Trash2 size={17} /></button>
          </div>
        </section>
      )}

      <section className="project-progress panel">
        <div className="progress-copy">
          <div><strong>Project progress</strong><span>{completedCount} of {tasks.length} tasks complete</span></div>
          <strong>{tasks.length ? Math.round((completedCount / tasks.length) * 100) : 0}%</strong>
        </div>
        <div className="progress-track"><span style={{ width: `${tasks.length ? (completedCount / tasks.length) * 100 : 0}%` }} /></div>
      </section>

      <section className="task-section">
        <div className="panel-heading task-heading">
          <div><p className="eyebrow">MAKE IT HAPPEN</p><h2>Tasks <span className="count-pill">{tasks.length}</span></h2></div>
          <button className="button button-primary" type="button" onClick={() => { setEditingTask(null); setShowTaskForm((open) => !open) }}>
            {showTaskForm ? <X size={17} /> : <Plus size={17} />}{showTaskForm ? 'Close' : 'Add task'}
          </button>
        </div>

        {showTaskForm && (
          <section className="panel editor-panel">
            <div className="panel-heading"><div><p className="eyebrow">NEW TASK</p><h2>Add to your list</h2></div></div>
            <TaskEditor onSave={(values) => saveTask(values)} onCancel={() => setShowTaskForm(false)} />
          </section>
        )}

        <div className="task-toolbar">
          <span className="task-total">{tasks.length} {tasks.length === 1 ? 'task' : 'tasks'}</span>
          <div className="filter-controls">
            <label><ListFilter size={15} /><span className="sr-only">Filter by status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="pending">Pending</option><option value="in_progress">In progress</option><option value="completed">Completed</option></select></label>
            <label><CircleDot size={15} /><span className="sr-only">Filter by priority</span><select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}><option value="all">All priorities</option><option value="high">High priority</option><option value="medium">Medium priority</option><option value="low">Low priority</option></select></label>
          </div>
        </div>

        {tasks.length === 0 ? (
          <div className="panel">
            <EmptyState title="A fresh start" message="Add the first task to this project and turn the plan into action." action={<button className="button button-secondary" type="button" onClick={() => setShowTaskForm(true)}><Plus size={16} /> Add your first task</button>} />
          </div>
        ) : visibleTasks.length === 0 ? (
          <div className="panel"><EmptyState title="No tasks match those filters" message="Try another status or priority." action={<button className="button button-quiet" type="button" onClick={() => { setStatusFilter('all'); setPriorityFilter('all') }}>Clear filters</button>} /></div>
        ) : (
          <div className="task-list">
            {visibleTasks.map((task) => (
              <article className={`panel task-card${task.status === 'completed' ? ' task-card-done' : ''}`} key={task.id}>
                <label className="task-check">
                  <input type="checkbox" checked={task.status === 'completed'} disabled={busyTaskId === task.id} onChange={() => void toggleTask(task)} aria-label={`Mark ${task.title} ${task.status === 'completed' ? 'pending' : 'completed'}`} />
                  <span className="custom-check"><Check size={13} /></span>
                </label>
                <div className="task-main">
                  <strong className={task.status === 'completed' ? 'is-completed' : ''}>{task.title}</strong>
                  {task.description && <p>{task.description}</p>}
                  <div className="task-metadata">
                    <StatusBadge status={task.status} />
                    <PriorityBadge priority={task.priority} />
                    {task.due_date && <span className={`due-date${isOverdue(task) ? ' overdue' : ''}`}><CalendarDays size={14} />{formatDate(task.due_date)}</span>}
                  </div>
                  {editingTask?.id === task.id && (
                    <div className="task-inline-editor">
                      <TaskEditor task={task} onSave={(values) => saveTask(values, task)} onCancel={() => setEditingTask(null)} />
                    </div>
                  )}
                </div>
                <div className="task-actions">
                  <button className="icon-button" type="button" onClick={() => { setShowTaskForm(false); setEditingTask(editingTask?.id === task.id ? null : task) }} aria-label={`Edit ${task.title}`} title="Edit task"><Pencil size={16} /></button>
                  <button className="icon-button danger-hover" type="button" onClick={() => void deleteTask(task)} aria-label={`Delete ${task.title}`} title="Delete task"><Trash2 size={16} /></button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function ProjectDetailRoute() {
  const { projectId } = useParams()
  return <ProjectDetailPage key={projectId} />
}

type TaskInput = {
  title: string
  description: string
  priority: TaskPriority
  due_date: string | null
  status?: TaskStatus
}

function TaskEditor({
  task,
  onSave,
  onCancel,
}: {
  task?: Task
  onSave: (values: TaskInput) => Promise<void>
  onCancel: () => void
}) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'medium')
  const [dueDate, setDueDate] = useState(task?.due_date?.slice(0, 10) ?? '')
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'pending')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      await onSave({
        title: title.trim(),
        description: description.trim(),
        priority,
        due_date: dueDate || null,
        ...(task ? { status } : {}),
      })
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not save this task.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="editor-form task-editor-form" onSubmit={submit}>
      {error && <StatusMessage kind="error" message={error} />}
      <label className="task-title-field">Task title<input required maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="What needs to get done?" /></label>
      <label className="task-description-field">Description <span className="optional-label">Optional</span><textarea rows={2} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Add a few details" /></label>
      <div className="task-fields-row">
        <label>Priority<select value={priority} onChange={(event) => setPriority(event.target.value as TaskPriority)}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
        <label>Due date<input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
        {task && <label>Status<select value={status} onChange={(event) => setStatus(event.target.value as TaskStatus)}><option value="pending">Pending</option><option value="in_progress">In progress</option><option value="completed">Completed</option></select></label>}
      </div>
      <div className="form-actions">
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : task ? 'Save task' : 'Add task'}</button>
        <button className="button button-quiet" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

function StatCard({ label, value, icon: Icon, tint }: { label: string; value: number; icon: LucideIcon; tint: string }) {
  return (
    <article className="panel stat-card">
      <div className={`stat-icon tint-${tint}`}><Icon size={20} /></div>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      <span className="stat-note">Across your workspace</span>
    </article>
  )
}

function EmptyState({ title, message, action }: { title: string; message: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <div className="empty-state-icon"><FolderKanban size={21} /></div>
      <h3>{title}</h3>
      <p>{message}</p>
      {action && <div className="empty-action">{action}</div>}
    </div>
  )
}

function StatusMessage({ kind, message }: { kind: 'success' | 'error'; message: string }) {
  const Icon = kind === 'success' ? CircleCheck : CircleAlert
  return <div className={`status-message ${kind}`} role={kind === 'error' ? 'alert' : 'status'}><Icon size={17} />{message}</div>
}

function StatusIcon({ status }: { status: TaskStatus }) {
  if (status === 'completed') return <CircleCheck className="status-icon completed-icon" size={18} />
  if (status === 'in_progress') return <Clock3 className="status-icon in-progress-icon" size={18} />
  return <CircleDot className="status-icon pending-icon" size={18} />
}

function StatusBadge({ status }: { status: TaskStatus }) {
  const label = status === 'in_progress' ? 'In progress' : status[0].toUpperCase() + status.slice(1)
  return <span className={`status-badge status-${status}`}><StatusIcon status={status} />{label}</span>
}

function PriorityBadge({ priority }: { priority: TaskPriority }) {
  return <span className={`priority-badge priority-${priority}`}><span />{priority}</span>
}

function LoadingPage({ label, compact = false }: { label: string; compact?: boolean }) {
  return <div className={`loading-state${compact ? ' compact' : ''}`} role="status"><span className="spinner" />{label}</div>
}

function formatDate(value: string) {
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date)
}

function isOverdue(task: Task) {
  return Boolean(task.due_date && task.status !== 'completed' && task.due_date.slice(0, 10) < new Date().toISOString().slice(0, 10))
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route element={<RequireAuth />}>
            <Route element={<AppShell />}>
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="projects" element={<ProjectsPage />} />
              <Route path="projects/:projectId" element={<ProjectDetailRoute />} />
              <Route path="billing" element={<BillingPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
