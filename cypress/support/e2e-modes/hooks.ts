import { SpecClock } from './clock';
import {
  E2E_MODE_CONTROL_PATH, E2EModeControl, E2EModeControlAction, E2EModeControlResult, E2EModeTestEndResult, NO_RECORDING
} from './modes';

if (['generate', 'integration'].includes(Cypress.expose('e2eMode'))) {
  const clock = new SpecClock(window, Cypress.expose('e2eMode') === 'integration');
  const url = (action: E2EModeControlAction) => `${ Cypress.expose('api') }/${ E2E_MODE_CONTROL_PATH }/${ action }`;
  const titleOf = (test?: { titlePath(): string[] }) => (test ? test.titlePath().join(' > ') : '');
  const control = (action: E2EModeControlAction, body: Omit<E2EModeControl, 'spec'> = {}) => cy.request({
    method: 'POST',
    url:    url(action),
    body:   { spec: Cypress.spec.relative, ...body },
    log:    false,
  }).then((res) => {
    clock.set((res.body as E2EModeControlResult)?.clock);

    return res;
  });

  // The spec's module code runs before a hook can make a request, so the clock it reads is asked for synchronously
  try {
    const xhr = new XMLHttpRequest();

    xhr.open('POST', url('spec-load'), false);
    xhr.setRequestHeader('content-type', 'application/json');
    xhr.send(JSON.stringify({ spec: Cypress.spec.relative }));
    clock.set(JSON.parse(xhr.responseText)?.clock);
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('[e2e mode] no clock for the spec load, it reads the real time', e);
  }

  Cypress.on('window:before:load', (win) => clock.app(win));

  // A page can get further than the recorded one did before the test moved on, and read what the recording never
  // read. Failing that read is the replay's doing, not the app's, so it fails no test when nothing catches it
  if (Cypress.expose('e2eMode') === 'integration') {
    Cypress.on('uncaught:exception', (err) => {
      if (err.message.includes(`${ NO_RECORDING } GET `)) {
        return false;
      }
    });
  }

  before(() => {
    control('spec-start');
  });

  beforeEach(function() {
    control('test-start', { title: titleOf(this.currentTest) });
  });

  afterEach(function() {
    control('test-end', { title: titleOf(this.currentTest), passed: this.currentTest?.state === 'passed' }).then(({ body }: { body: E2EModeTestEndResult }) => {
      if (body.misses.length) {
        cy.log(`**${ body.misses.length } request(s) had no recording to replay**`);
        body.misses.slice(0, 25).forEach((miss) => cy.log(miss));
      }
    });
  });

  after(() => {
    control('spec-end');
  });
}
