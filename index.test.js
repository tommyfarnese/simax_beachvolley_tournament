const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync(require.resolve('./index.html'), 'utf8');
const syncCode = html.slice(html.indexOf('  function syncTournamentStatusConfig('), html.indexOf('  function renderTournamentInfoGrid('));
const statusCode = html.slice(html.indexOf('  function normalizeStatus('), html.indexOf('  /* ---------- Modal (Google Form)'));

function button(single, waitlistUrl) {
  const classes = new Set(single ? ['btn-single-register'] : ['js-register-btn']);
  return {
    dataset: {
      tournamentId: '16', title: 'Team', singleTitle: 'Individual',
      formUrl: 'team-form', singleFormUrl: 'single-form',
      waitlistFormUrl: single ? '' : waitlistUrl,
      singleWaitlistFormUrl: single ? waitlistUrl : ''
    },
    classList: {
      contains: name => classes.has(name),
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); }
    },
    setAttribute(name, value) { this[name] = value; }
  };
}

function site(state, teamUrl = 'team-waitlist', singleUrl = 'single-waitlist') {
  const team = button(false, teamUrl);
  const single = button(true, singleUrl);
  const modals = [];
  const note = button(false, '');
  const label = button(false, '');
  const context = vm.createContext({
    TOURNAMENT_STATUS_FALLBACK: {},
    tournamentStatusMap: {},
    T: (key, fallback) => fallback,
    escapeHtml: value => value,
    openModal: (title, url) => modals.push({ title, url }),
    document: {
      querySelectorAll(selector) {
        if (selector.includes(', .btn-single-register')) return [team, single];
        if (selector === '.js-register-btn[data-tournament-id]') return [team];
        if (selector === '.btn-single-register[data-tournament-id]') return [single];
        if (selector === '.js-waitlist-note[data-tournament-id]') return [note];
        if (selector === '.js-waitlist-count[data-tournament-id]') return [label];
        return [];
      },
      getElementById: () => null
    }
  });
  vm.runInContext(syncCode + statusCode, context);
  context.syncTournamentStatusConfig([{
    tournaments: [{ id: '16', defaultStatus: state.status || 'OPEN', ...state }]
  }]);
  return { context, team, single, modals, note, label };
}

test('team and individual waitlist modes route independently and display distinct labels', () => {
  for (const [teamWaitlistEnabled, singleWaitlistEnabled] of [[false, true], [true, false], [true, true], [false, false]]) {
    const { context, team, single, modals, note } = site({ teamWaitlistEnabled, singleWaitlistEnabled });
    context.applyTournamentStatuses();
    context.handleRegisterClick(team);
    context.handleSingleRegisterClick(single);
    assert.equal(modals[0].url, teamWaitlistEnabled ? 'team-waitlist' : 'team-form');
    assert.equal(modals[1].url, singleWaitlistEnabled ? 'single-waitlist' : 'single-form');
    assert.equal(team.innerHTML.includes('Lista d\'Attesa'), teamWaitlistEnabled);
    assert.equal(single.innerHTML.includes('lista d\'attesa singola'), singleWaitlistEnabled);
    assert.equal(note.classList.contains('hidden'), !teamWaitlistEnabled && !singleWaitlistEnabled);
    assert.equal(context.isTournamentSoldOut('16'), teamWaitlistEnabled && singleWaitlistEnabled);
  }
});

test('a missing waiting-list URL disables only the closed registration, never opens its normal form', () => {
  for (const singleClosed of [false, true]) {
    const { context, team, single, modals, note } = site({
      teamWaitlistEnabled: !singleClosed,
      singleWaitlistEnabled: singleClosed
    }, singleClosed ? 'team-waitlist' : '', singleClosed ? '' : 'single-waitlist');
    context.applyTournamentStatuses();
    assert.equal(singleClosed ? single.disabled : team.disabled, true);
    context.handleRegisterClick(team);
    context.handleSingleRegisterClick(single);
    assert.equal(modals.length, 1);
    assert.equal(modals[0].url, singleClosed ? 'team-form' : 'single-form');
    assert.equal(note.classList.contains('hidden'), true);
  }
});

test('legacy tournament sold out still closes both registration paths', () => {
  const { context, team, single, modals } = site({ status: 'SOLD_OUT' });
  context.applyTournamentStatuses();
  context.handleRegisterClick(team);
  context.handleSingleRegisterClick(single);
  assert.equal(modals[0].url, 'team-waitlist');
  assert.equal(modals[1].url, 'single-waitlist');
  assert.equal(context.isTournamentSoldOut('16'), true);
});

test('team queue counts are not shown as individual queue counts', () => {
  const { context, label } = site({ singleWaitlistEnabled: true, waitlistCount: 5 });
  context.applyTournamentStatuses();
  assert.equal(label.textContent, 'Lista d\'Attesa attiva');
  assert.equal(label.classList.contains('hidden'), false);
});
