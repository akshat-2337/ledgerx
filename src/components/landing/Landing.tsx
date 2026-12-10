import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import '@fontsource-variable/bricolage-grotesque/opsz.css';
import './Landing.css';
import { Footer } from '../Footer';
import { Icon } from '../Icon';
import { LogoMark } from '../Logo';
import CursorGrid from '../reactbits/CursorGrid';
import StarBorder from '../reactbits/StarBorder';
import { useMediaQuery } from '../../lib/hooks';
import { APP_PATH, HOME_PATH, isPlainLeftClick, navigate } from '../../lib/route';

type Theme = 'light' | 'dark';

/** Follows the document theme (set by theme-init.js / the app's settings). */
function useDocumentTheme(): Theme {
  const read = (): Theme => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
  const [theme, setTheme] = useState<Theme>(read);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(read()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return theme;
}

/** Counts up to `to` once visible. */
function CountUp({ to, decimals = 0, duration = 1600, locale = 'en-IN' }: { to: number; decimals?: number; duration?: number; locale?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)');
  const format = (n: number) =>
    n.toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const [value, setValue] = useState(reduce ? to : 0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (reduce || typeof IntersectionObserver === 'undefined') {
      setValue(to);
      return undefined;
    }
    let raf = 0;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        io.disconnect();
        const start = performance.now();
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - t, 4);
          setValue(to * eased);
          if (t < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [to, duration, reduce]);

  return <span ref={ref}>{format(value)}</span>;
}

const HEADLINE: string[][] = [['Know', 'where', 'your'], ['money', 'actually'], ['goes.']];

const FEATURES: { title: string; body: string }[] = [
  {
    title: 'Your data never leaves your device',
    body: 'Everything is stored in your browser’s own database. There is no server, no analytics and no sign-up, and nothing is ever uploaded.',
  },
  {
    title: 'Balance at a glance',
    body: 'Green when you’re up, red when you’re down, and always with a clear sign and label.',
  },
  {
    title: 'Spending, sorted',
    body: 'Every month splits into Food, Travel and Miscellaneous automatically.',
  },
  {
    title: 'Export anytime',
    body: 'Download a CSV file, or an Excel workbook with a summary sheet.',
  },
  {
    title: 'Always in sync',
    body: 'Open it in two tabs and changes show up in both, instantly.',
  },
  {
    title: 'Day or night',
    body: 'Light and dark themes that follow your system from the first visit.',
  },
];

const STEPS = [
  { title: 'Add a transaction', body: 'Enter a title, an amount, who it was with and a category.' },
  { title: 'Watch it add up', body: 'Your balance and this month’s categories update the moment you save.' },
  { title: 'Take it with you', body: 'Export everything to CSV or Excel whenever you want a copy.' },
];

const MOCK_CATS = [
  { emoji: '🍔', label: 'Food', amount: 3240, share: 62, tone: 'food' },
  { emoji: '🚌', label: 'Travel', amount: 1180, share: 34, tone: 'travel' },
  { emoji: '🎒', label: 'Misc', amount: 860, share: 22, tone: 'misc' },
];

const MOCK_TX = [
  { title: 'Freelance gig', who: 'From Studio Nine', amount: '+₹2,500.00', credit: true },
  { title: 'Chai & samosa', who: 'To Campus canteen', amount: '−₹180.00', credit: false },
  { title: 'Metro card top-up', who: 'To City Metro', amount: '−₹500.00', credit: false },
];

export function Landing() {
  const tiltRef = useRef<HTMLDivElement>(null);
  const theme = useDocumentTheme();
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)');
  const finePointer = useMediaQuery('(hover: hover) and (pointer: fine)');
  const [scrolled, setScrolled] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const month = new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' });

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // A short exit animation, then the tracker. Modified clicks keep normal link behaviour (new tab etc.).
  const start = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    if (leaving) return;
    if (reduce) {
      navigate(APP_PATH);
      return;
    }
    setLeaving(true);
    window.setTimeout(() => navigate(APP_PATH), 420);
  };

  // In-page links glide to their section (instant when the user prefers reduced motion).
  const scrollToSection = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    const id = e.currentTarget.hash.slice(1);
    const target = id ? document.getElementById(id) : null;
    e.preventDefault();
    if (target) {
      target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      target.focus({ preventScroll: true });
      window.history.replaceState(null, '', `#${id}`);
    } else {
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      window.history.replaceState(null, '', HOME_PATH);
    }
  };

  const onTilt = (e: PointerEvent<HTMLDivElement>) => {
    const el = tiltRef.current;
    if (!el || reduce || !finePointer) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--ry', `${(x * 10).toFixed(2)}deg`);
    el.style.setProperty('--rx', `${(-y * 8).toFixed(2)}deg`);
  };
  const resetTilt = () => {
    const el = tiltRef.current;
    if (!el) return;
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--rx', '0deg');
  };

  const dark = theme === 'dark';
  const ctaProps = {
    color: '#FFFFFF',
    trailColor: '#FFFFFF',
    duration: 3.6,
    stars: 2,
    trailLength: 0.32,
    thickness: 1.5,
    radius: 999,
    glow: 0.9,
    sparkle: false,
    hover: 'lap' as const,
    clickPulse: true,
    theme: 'dark' as const,
    backgroundColor: dark ? '#1c1c21' : '#1b1b1f',
    textColor: dark ? '#f2f1ed' : '#f4f5f7',
    borderColor: 'rgba(255, 122, 26, 0.32)',
  };

  let wordIndex = 0;

  return (
    <div className="landing" data-leaving={leaving}>
      <a className="skip-link" href="#landing-main">
        Skip to main content
      </a>

      {/* Fixed, interactive background: reacts to the pointer everywhere on the page */}
      <CursorGrid
        className="l-grid"
        cellSize={56}
        color={dark ? '#3fbf78' : '#2f9e5b'}
        gridColor={dark ? '#f2f1ed' : '#1b1b1f'}
        highlight="area"
        gridStyle="lines"
        radius={150}
        holdTime={380}
        fadeDuration={900}
        fillOpacity={dark ? 0.08 : 0.1}
        gridOpacity={dark ? 0.06 : 0.07}
        maxOpacity={dark ? 0.85 : 0.75}
        spotlight={0.6}
        ambient={0.12}
        edgeFade={0.12}
        clickPulse
      />

      <header className="l-nav" data-scrolled={scrolled}>
        <div className="l-nav-inner">
          <a className="l-brand" href={HOME_PATH} onClick={scrollToSection} aria-label="LedgerX home">
            <LogoMark size={30} />
            <span className="logo-word">LedgerX</span>
          </a>
          <nav className="l-links" aria-label="Sections">
            <a href="#features" onClick={scrollToSection}>
              Features
            </a>
            <a href="#how" onClick={scrollToSection}>
              How it works
            </a>
          </nav>
          <a className="btn btn-secondary l-nav-cta" href={APP_PATH} onClick={start}>
            Open app
          </a>
        </div>
      </header>

      <main id="landing-main" className="l-main" tabIndex={-1}>
        {/* ───────── Hero ───────── */}
        <section className="l-hero" aria-labelledby="hero-title">
          <div className="l-hero-copy">
            <h1 id="hero-title" className="l-hero-title">
              {HEADLINE.map((line, li) => (
                <span className="l-line" key={li}>
                  {line.map((word) => {
                    const i = wordIndex++;
                    return (
                      <Fragment key={word}>
                        <span className="l-word" style={{ '--i': i } as CSSProperties}>
                          {word}
                        </span>{' '}
                      </Fragment>
                    );
                  })}
                </span>
              ))}
            </h1>

            <p className="l-hero-sub l-in" style={{ '--d': '600ms' } as CSSProperties}>
              LedgerX is a private money tracker that lives entirely in your browser. Log what comes in and what goes
              out, see your balance instantly, and watch your month take shape, with no account, no cloud and no tracking.
            </p>

            <div className="l-hero-ctas l-in" style={{ '--d': '750ms' } as CSSProperties}>
              <StarBorder as="a" href={APP_PATH} onClick={start} className="l-cta" {...ctaProps}>
                Start tracking
              </StarBorder>
              <a className="l-ghost" href="#how" onClick={scrollToSection}>
                See how it works
              </a>
            </div>

            <ul className="l-proof l-in" style={{ '--d': '900ms' } as CSSProperties} aria-label="Highlights">
              {['No login', 'Works offline', 'CSV & Excel export'].map((t) => (
                <li key={t}>
                  <Icon name="check" size={16} />
                  {t}
                </li>
              ))}
            </ul>
          </div>

          {/* Live-looking preview of the dashboard */}
          <div
            className="l-hero-visual l-in"
            style={{ '--d': '450ms' } as CSSProperties}
            onPointerMove={onTilt}
            onPointerLeave={resetTilt}
          >
            <div ref={tiltRef} className="l-tilt" role="img" aria-label="Preview of the LedgerX dashboard">
              <div className="l-mock" aria-hidden="true">
                <div className="l-mock-bar">
                  <span />
                  <span />
                  <span />
                  <em>LedgerX dashboard</em>
                </div>

                <div className="l-mock-balance">
                  <div className="l-mock-head">
                    <div>
                      <span className="l-mock-label">Current balance</span>
                      <div className="l-mock-amount">
                        ₹<CountUp to={12480.5} decimals={2} />
                      </div>
                      <span className="l-mock-status">
                        <Icon name="up" size={14} /> In the green
                      </span>
                    </div>
                    <div className="l-mock-month">
                      <span className="l-mock-label">This month</span>
                      <strong>{month}</strong>
                    </div>
                  </div>

                  <ul className="l-mock-cats">
                    {MOCK_CATS.map((c, i) => (
                      <li key={c.label} data-tone={c.tone} style={{ '--w': `${c.share}%`, '--k': i } as CSSProperties}>
                        <span className="l-mock-cat-title">
                          <span>{c.emoji}</span> {c.label}
                        </span>
                        <strong>
                          ₹<CountUp to={c.amount} duration={1300 + i * 200} />
                        </strong>
                        <span className="l-mock-meter">
                          <span />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <ul className="l-mock-tx">
                  {MOCK_TX.map((t, i) => (
                    <li key={t.title} style={{ '--k': i } as CSSProperties}>
                      <span className="l-mock-tx-dot" data-credit={t.credit} />
                      <span className="l-mock-tx-text">
                        <strong>{t.title}</strong>
                        <small>{t.who}</small>
                      </span>
                      <span className="l-mock-tx-amt" data-credit={t.credit}>
                        {t.amount}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ───────── Features ───────── */}
        <section id="features" className="l-section" tabIndex={-1} aria-labelledby="features-title">
          <header className="l-section-head">
            <h2 id="features-title" className="l-h2">
              Track your spending without handing your data to anyone.
            </h2>
            <p className="l-lede">A focused tracker for students and young adults who want their numbers to make sense.</p>
          </header>

          <ul className="l-features">
            {FEATURES.map((f) => (
              <li key={f.title} className="l-feature">
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* ───────── How it works ───────── */}
        <section id="how" className="l-section" tabIndex={-1} aria-labelledby="how-title">
          <header className="l-section-head">
            <h2 id="how-title" className="l-h2">
              Getting started takes three steps.
            </h2>
          </header>

          <ol className="l-steps">
            {STEPS.map((s) => (
              <li key={s.title}>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ───────── Final CTA ───────── */}
        <section className="l-final" aria-labelledby="final-title">
          <h2 id="final-title" className="l-final-title">
            Keep your finances on your own device.
          </h2>
          <p className="l-lede">There’s nothing to sign up for, so you can start right away.</p>
          <StarBorder as="a" href={APP_PATH} onClick={start} className="l-cta l-cta--lg" {...ctaProps}>
            Get started for free
          </StarBorder>
        </section>
      </main>

      <div className="l-footer">
        <Footer />
      </div>
    </div>
  );
}
