import { Fragment, useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { CLI_COMMANDS, CLI_KEYS, CLI_TROUBLESHOOTING, SETUP_STEPS, tokenize } from '../lib/cliGuide';

/** Copies text, falling back to a hidden textarea where the async Clipboard API is unavailable (plain http). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** A terminal-styled, syntax-highlighted command with a copy button. `command` may hold several lines. */
export function CommandBlock({ command, label }: { command: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const lines = command.split('\n');

  const onCopy = async () => {
    const ok = await copyText(command);
    setState(ok ? 'copied' : 'failed');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), 2000);
  };

  return (
    <figure className="cmd-block">
      <figcaption className="cmd-bar">
        <span className="cmd-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="cmd-label">{label ?? 'Command Prompt'}</span>
        <button
          type="button"
          className="cmd-copy"
          data-state={state}
          onClick={onCopy}
          aria-label={state === 'copied' ? 'Copied' : `Copy command: ${command.replace(/\n/g, ' then ')}`}
        >
          <Icon name={state === 'copied' ? 'check' : 'copy'} size={16} />
          <span aria-hidden="true">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Press Ctrl+C' : 'Copy'}</span>
        </button>
      </figcaption>
      <pre className="cmd-code" tabIndex={0} aria-label={`Command: ${command.replace(/\n/g, ', then ')}`}>
        <code>
          {lines.map((line, i) => (
            <Fragment key={i}>
              {i > 0 && '\n'}
              <span className="tok-prompt" aria-hidden="true">
                {'C:\\>'}
              </span>
              {tokenize(line).map((t, j) => (
                <span key={j} className={`tok-${t.kind}`}>
                  {t.text}
                </span>
              ))}
            </Fragment>
          ))}
        </code>
      </pre>
      <span className="sr-only" role="status">
        {state === 'copied' ? 'Command copied to the clipboard' : state === 'failed' ? 'Could not copy. Select the command and press Ctrl+C.' : ''}
      </span>
    </figure>
  );
}

/** A still of the interactive app, so people know what they are installing. */
function TerminalPreview() {
  return (
    <div className="cli-preview" role="img" aria-label="Preview of the LedgerX app running in Windows cmd: a balance box, spending bars by category and a menu bar.">
      <div className="cmd-bar">
        <span className="cmd-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="cmd-label">LedgerX — Command Prompt</span>
      </div>
      <pre className="cli-preview-screen" aria-hidden="true">
        <span className="pv-head">
          <span className="pv-logo">{'┬  ┌─┐┌┬┐┌─┐┌─┐┬─┐─┐ ┬\n│  ├┤  │││ ┬├┤ ├┬┘┌┴┬┘\n┴─┘└─┘─┴┘└─┘└─┘┴└─┴ └─'}</span>
          <span className="pv-hello">
            <b>Hi, Riya</b>
            {'\n'}
            <span className="pv-dim">Tue, 8 Dec 2026</span>
            {'\n'}
            <span className="pv-dim">your money, in your terminal</span>
          </span>
        </span>
        {'\n'}
        <span className="pv-pos">{'╭─ '}</span>
        <b>Balance</b>
        <span className="pv-pos">{' ──────────────────────────╮'}</span>
        {'\n'}
        <span className="pv-pos">{'│ '}</span>
        <b className="pv-pos">₹4,430.00</b>
        <span className="pv-pos">{'   ▲ in credit            │'}</span>
        {'\n'}
        <span className="pv-pos">{'╰─────────────────────────────────────╯'}</span>
        {'\n\n'}
        <b>December 2026</b>
        <span className="pv-pos">{'  +₹5,000'}</span>
        <span className="pv-dim"> in </span>
        <span className="pv-neg">{' −₹570'}</span>
        <span className="pv-dim"> out</span>
        {'\n'}
        <span className="pv-travel">●</span>
        {' Travel  '}
        <span className="pv-travel">{'████████████████████'}</span>
        <span className="pv-dim">{'·····'}</span>
        {'  ₹450.00\n'}
        <span className="pv-food">●</span>
        {' Food    '}
        <span className="pv-food">{'█████▍'}</span>
        <span className="pv-dim">{'···················'}</span>
        {'  ₹120.00\n\n'}
        <span className="pv-menu-on"> Add </span>
        <span className="pv-dim">│</span>
        {' '}
        <span className="pv-key">T</span>
        {'ransactions '}
        <span className="pv-dim">│</span>
        {' a'}
        <span className="pv-key">N</span>
        {'alytics '}
        <span className="pv-dim">│</span>
        {' '}
        <span className="pv-key">E</span>
        {'xport '}
        <span className="pv-dim">│</span>
        {' '}
        <span className="pv-key">Q</span>
        {'uit'}
        <span className="pv-cursor"> </span>
      </pre>
    </div>
  );
}

export function CliGuidePage() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className="page cli-page">
      <section className="panel panel-enter cli-hero" aria-labelledby="cli-title">
        <div className="cli-hero-text">
          <p className="cli-eyebrow">
            <Icon name="terminal" size={18} /> LedgerX CLI
          </p>
          <h1 id="cli-title" ref={heading} tabIndex={-1} className="page-title">
            LedgerX in your terminal
          </h1>
          <p className="cli-lead">
            Track money without opening a browser. LedgerX runs in the Windows Command Prompt as a full-screen app you drive with the
            keyboard, or as one-line commands you can put in a script.
          </p>
          <ul className="cli-chips" aria-label="Requirements">
            <li>Windows 10 or 11 · cmd</li>
            <li>Node.js 24+</li>
            <li>Works offline</li>
            <li>No account</li>
          </ul>
        </div>
        <TerminalPreview />
      </section>

      <section className="panel panel-enter" aria-labelledby="cli-setup">
        <h2 id="cli-setup" className="section-title">
          Set it up
        </h2>
        <ol className="cli-steps">
          {SETUP_STEPS.map((s, i) => (
            <li key={s.title} className="cli-step">
              <span className="cli-step-num" aria-hidden="true">
                {i + 1}
              </span>
              <div className="cli-step-body">
                <h3 className="cli-h3">{s.title}</h3>
                <p className="help">{s.text}</p>
                <CommandBlock command={s.command} />
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel panel-enter" aria-labelledby="cli-keys">
        <h2 id="cli-keys" className="section-title">
          The interactive app
        </h2>
        <p className="help cli-section-intro">
          Type <code className="cli-inline">ledgerx</code> on its own. You get your dashboard with a menu along the bottom: move with the arrow
          keys and press Enter, or press a shortcut letter.
        </p>
        <dl className="cli-keys">
          {CLI_KEYS.map((k) => (
            <div key={k.text} className="cli-key-row">
              <dt>
                {k.keys.map((key) => (
                  <kbd key={key}>{key}</kbd>
                ))}
              </dt>
              <dd>{k.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="panel panel-enter" aria-labelledby="cli-commands">
        <h2 id="cli-commands" className="section-title">
          Commands
        </h2>
        <p className="help cli-section-intro">Each command does one job and exits, so you can use them in batch files and Task Scheduler.</p>
        <div className="cli-legend" aria-label="Colour key">
          <span className="tok-program">program</span>
          <span className="tok-command">command</span>
          <span className="tok-arg">argument</span>
          <span className="tok-string">"text"</span>
          <span className="tok-flag">--option</span>
          <span className="tok-value">value</span>
          <span className="tok-variable">%VARIABLE%</span>
        </div>
        <nav className="cli-toc" aria-label="Commands on this page">
          {CLI_COMMANDS.map((c) => (
            <a key={c.id} href={`#cli-cmd-${c.id}`}>
              {c.title}
            </a>
          ))}
        </nav>
        <div className="cli-commands">
          {CLI_COMMANDS.map((c) => (
            <article key={c.id} id={`cli-cmd-${c.id}`} className="cli-command" aria-labelledby={`cli-cmd-${c.id}-title`}>
              <h3 id={`cli-cmd-${c.id}-title`} className="cli-h3">
                {c.title}
              </h3>
              <p className="help">{c.summary}</p>
              <p className="cli-usage">
                <span className="cli-usage-label">Usage</span>
                <code className="cli-inline">{c.usage}</code>
              </p>
              {c.examples.map((ex) => (
                <CommandBlock key={ex.command} command={ex.command} label={ex.note ?? 'Example'} />
              ))}
              {c.options && (
                <dl className="cli-options">
                  {c.options.map((o) => (
                    <div key={o.flag}>
                      <dt>
                        <code className="tok-flag">{o.flag}</code>
                      </dt>
                      <dd>{o.text}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="panel panel-enter" aria-labelledby="cli-data">
        <h2 id="cli-data" className="section-title">
          Your data in the CLI
        </h2>
        <div className="cli-data">
          <p>
            Your browser keeps this web app’s data to itself, so the CLI keeps its own private ledger on your PC at{' '}
            <code className="cli-inline">%APPDATA%\LedgerX\ledger.json</code>. Back it up by copying that file. Nothing is ever uploaded.
          </p>
          <ol className="cli-flow" aria-label="Move your data from the web app to the CLI">
            <li>
              <Icon name="download" size={20} />
              <span>
                Here, on the <strong>Dashboard</strong>, choose <strong>Export → Download CSV</strong>.
              </span>
            </li>
            <li>
              <Icon name="arrowRight" size={20} />
              <span>In cmd, import that file. Drag it onto the window to paste its path.</span>
            </li>
          </ol>
          <CommandBlock command={'ledgerx import "%USERPROFILE%\\Downloads\\ledgerx-transactions.csv"'} label="Import from the web app" />
        </div>
      </section>

      <section className="panel panel-enter" aria-labelledby="cli-trouble">
        <h2 id="cli-trouble" className="section-title">
          If something goes wrong
        </h2>
        <div className="cli-trouble">
          {CLI_TROUBLESHOOTING.map((t) => (
            <details key={t.problem} className="cli-faq">
              <summary>{t.problem}</summary>
              <p className="help">{t.fix}</p>
              {t.command && <CommandBlock command={t.command} />}
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
