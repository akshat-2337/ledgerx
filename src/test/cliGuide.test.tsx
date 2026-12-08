import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CLI_COMMANDS, tokenize } from '../lib/cliGuide';
import { renderApp } from './helpers';

describe('CLI guide: tokenizer', () => {
  it('colours each part of a command and loses no characters', () => {
    const line = 'ledgerx add 120 "Masala chai" --to "Chai Point" --cat food';
    const tokens = tokenize(line);
    expect(tokens.map((t) => t.text).join('')).toBe(line);
    const words = tokens.filter((t) => t.kind !== 'space').map((t) => [t.text, t.kind]);
    expect(words).toEqual([
      ['ledgerx', 'program'],
      ['add', 'command'],
      ['120', 'arg'],
      ['"Masala chai"', 'string'],
      ['--to', 'flag'],
      ['"Chai Point"', 'string'],
      ['--cat', 'flag'],
      ['food', 'value'],
    ]);
  });

  it('spots environment variables and boolean flags', () => {
    const kinds = (s: string) => tokenize(s).filter((t) => t.kind !== 'space').map((t) => t.kind);
    expect(kinds('ledgerx export xlsx --out %USERPROFILE%\\Desktop')).toEqual(['program', 'command', 'arg', 'flag', 'variable']);
    expect(kinds('ledgerx list --all')).toEqual(['program', 'command', 'flag']);
    expect(kinds('node --version')).toEqual(['program', 'flag']);
  });

  it('every documented example starts with a real ledgerx command', () => {
    const known = ['add', 'summary', 'list', 'stats', 'export', 'import', 'categories', 'where', 'help'];
    for (const c of CLI_COMMANDS) {
      for (const ex of c.examples) {
        const [program, command] = tokenize(ex.command).filter((t) => t.kind !== 'space');
        expect(program?.text).toBe('ledgerx');
        expect(known).toContain(command?.text);
      }
    }
  });
});

describe('CLI guide: page', () => {
  it('opens from the sidebar and copies a command', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    renderApp();
    await screen.findByText(/no transactions yet/i);
    // userEvent installs its own clipboard stub; replace it after setup so we can inspect calls.
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    await user.click(screen.getByRole('button', { name: 'CLI' }));
    expect(screen.getByRole('button', { name: 'CLI' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { level: 1, name: 'LedgerX in your terminal' })).toHaveFocus();

    const commands = screen.getByRole('region', { name: 'Commands' });
    const addArticle = within(commands).getByRole('article', { name: 'Add a transaction' });
    const copy = within(addArticle).getAllByRole('button', { name: /^Copy command:/ })[0]!;
    await user.click(copy);
    expect(writeText).toHaveBeenCalledWith('ledgerx add 120 "Masala chai" --to "Chai Point" --cat food');
    expect(await within(addArticle).findByText('Command copied to the clipboard')).toBeInTheDocument();
    expect(within(addArticle).getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('copies multi-line setup steps without the prompt', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    renderApp();
    await screen.findByText(/no transactions yet/i);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(screen.getByRole('button', { name: 'CLI' }));

    const setup = screen.getByRole('region', { name: 'Set it up' });
    await user.click(within(setup).getByRole('button', { name: /cd C:\\path\\to\\ledgerx then npm install/ }));
    expect(writeText).toHaveBeenCalledWith('cd C:\\path\\to\\ledgerx\nnpm install');
  });
});
