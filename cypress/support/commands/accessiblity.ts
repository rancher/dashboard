import type {
  AxeResults as AxeCoreResults, ElementContext, ImpactValue, NodeResult, Result
} from 'axe-core';
import type { A11yTableRow } from '@/cypress/support/plugins/accessibility';
import { LONG_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';

// Custom violation callback function that prints a list of violations
// Used when logging to the Cypress log
const severityIndicators: Record<NonNullable<ImpactValue>, string> = {
  minor:    '⚪',
  moderate: '🟡',
  serious:  '🟠',
  critical: '🔴',
};

// Used to track where multiple checks are done in a test to ensure we save
// the screenshots for them to unique filenames
const screenshotIndexes: {[key: string]: number} = {};

const MARKER_DIV_ID = 'a11y_violation_marker_cypress';

type AxeResults = Pick<AxeCoreResults, 'violations' | 'incomplete' | 'passes' | 'inapplicable'> & {
  // Every rule axe knows about, whether or not it produced a result. Lets us tell "the rule ran and
  // found nothing" apart from "the rule never ran".
  availableRules: string[];
};

// Path of the screenshot taken for the node, added for the a11y report
type ViolationNode = NodeResult & { screenshot?: string };

const summarize = ({
  id, impact, description, nodes
}: Result): A11yTableRow => ({
  id,
  impact,
  description,
  nodes: nodes.length
});

/**
 * Run axe directly instead of going through `cy.checkA11y`.
 *
 * `cy.checkA11y` only ever hands its callback `results.violations` (see `violationCallback` in
 * cypress-axe's `dist/index.js`). That means axe's `incomplete` results were being discarded
 * before they reached the report - and `incomplete` is exactly where `color-contrast` lands
 * whenever axe can't resolve the background colour with certainty (background images, gradients,
 * overlapping elements, alpha transparency, elements outside the viewport - 15 documented reasons
 * in axe-core's `lib/checks/color/color-contrast.json`). Calling `axe.run` ourselves gives us the
 * full results object.
 *
 * As before, nothing here fails the test - we only record.
 *
 * Finite animations and transitions are allowed to finish first. axe blends a fading element's
 * colours with whatever is behind it, so checking a popover mid fade-in reports a contrast failure
 * that a user never sees. Only running, time-based animations are awaited: infinite animations
 * (spinners), paused animations and scroll-driven animations (the nav's scroll shadows) would
 * never finish.
 */
function runAxe(context?: ElementContext): Cypress.Chainable<AxeResults> {
  return cy.window({ log: false }).then(LONG_TIMEOUT_OPT, (win) => {
    const finishing = win.document.getAnimations()
      .filter((animation: Animation) => animation.playState === 'running' &&
        animation.timeline === win.document.timeline &&
        animation.effect?.getComputedTiming().endTime !== Infinity)
      .map((animation: Animation) => animation.finished.catch(() => undefined));

    return Promise.all(finishing)
      .then(() => win.axe.run(context || win.document, {}))
      .then((results): AxeResults => ({
        ...results,
        availableRules: win.axe.getRules().map((rule) => rule.ruleId),
      }));
  });
}

// Log violations to the terminal
function terminalLog(violations: Result[]) {
  const suiteTitle = Cypress.currentTest.titlePath.slice(0, -1).join(' > ');
  const testTitle = Cypress.currentTest.titlePath.slice(-1)[0];

  cy.task('log', `\n📝 Test Suite: ${ suiteTitle }`);
  cy.task('log', `📌 Test Case: ${ testTitle }`);
  cy.task('log', `❌ ${ violations.length } accessibility violation(s) detected\n`);

  // pluck specific keys to keep the table readable
  cy.task('table', violations.map(summarize));
}

/**
 * Log the violations in several ways:
 * 1. Log to the terminal
 * 2. Log to a file
 * 3. Log to the Cypress log
 * 4. Save screenshot of the violations
 */
function getAccessibilityViolationsCallback(description?: string) {
  return function printAccessibilityViolations(violations: Result[]) {
    terminalLog(violations); // Log to the console

    const title = Cypress.currentTest.titlePath.join(', ');
    let index = screenshotIndexes[title] || 1;
    const testPath = Cypress.currentTest.titlePath;
    const lastName = Cypress.currentTest.titlePath[Cypress.currentTest.titlePath.length - 1];

    testPath.push(description || `${ lastName } (#${ index })`);

    // Log in Cypress
    violations.forEach((violation) => {
      const nodes = Cypress.$(violation.nodes.map((item) => item.target).join(','));

      Cypress.log({
        name:         `${ violation.impact ? severityIndicators[violation.impact] : '' } A11y`,
        consoleProps: () => violation,
        $el:          nodes,
        message:      `[${ violation.help }][${ violation.helpUrl }]`
      });

      violation.nodes.forEach((node: ViolationNode) => {
        const { target } = node;

        Cypress.log({
          name:         `🔨`,
          consoleProps: () => violation,
          $el:          Cypress.$(target.join(',')),
          message:      target
        });

        // Scroll the element with the violation into view - ensure there's some content above
        cy.get(target.join(', ')).scrollIntoView({ offset: { top: -200, left: 0 } });

        // Add a border - for most cases we can just add a border
        // For v-select elements, we need to use a child element with a border
        cy.document().then((doc) => {
          cy.get(target.join(', ')).then(($el) => {
            cy.get(target.join(', ')).invoke('attr', 'class').then((classes) => {
              cy.get(target.join(', ')).invoke('css', 'border').then((border) => {
                const useElement = (classes || '').includes('v-select');
                const divDisplay = useElement ? 'flex' : 'none';
                const borderWidth = useElement ? 0 : 2;
                const elem = doc.createElement('div');

                elem.style.border = '2px solid red';
                elem.style.width = '100%';
                elem.style.height = '100%';
                elem.style.position = 'absolute';
                elem.style.display = divDisplay;

                elem.id = MARKER_DIV_ID;
                $el[0].insertBefore(elem, $el[0].firstChild);

                // Store the existing border and change it to clearly show the elements with violations
                const existingBorder = $el.data('border');

                // If we have the original border, don't store again = covers a case an element has multiple violations
                // and we would lose the original border
                if (!existingBorder) {
                  $el.data('border', border);
                }

                $el.css('border', `${ borderWidth }px solid red`);
              });
            });
          });
        });

        node.screenshot = `screenshots/a11y_${ Cypress.currentTest.title }_${ index }.png`;

        cy.screenshot(`a11y_${ Cypress.currentTest.title }_${ index }`, { capture: 'viewport' });
        index++;

        // Remove the marker element
        cy.get(`#${ MARKER_DIV_ID }`).then(($el) => {
          $el[0].remove();
        });

        // Remove the border
        cy.get(target.join(', ')).then(($el) => {
          const border = $el.data('border') || '';

          if (!border.startsWith('0px none')) {
            $el.css('border', $el.data('border'));
          } else {
            $el.css('border', '');
          }

          if ($el.attr('style')?.length === 0) {
            $el.removeAttr('style');
          }
        });
      });
    });

    // Register violations after we've got the bounding boxes
    cy.task('a11y', {
      violations,
      titlePath: testPath,
    });

    screenshotIndexes[title] = index + 1;
  };
}

/**
 * Log the 'needs review' (incomplete) results.
 *
 * Deliberately lighter than the violation path - no screenshots and no DOM marking. Incomplete
 * results are high volume by nature (axe files everything it can't be certain about here) and they
 * are a triage queue rather than failures, so screenshotting every node would balloon both the run
 * time and the artifact size for little benefit.
 */
function reportIncomplete(incomplete: Result[], description?: string) {
  const suiteTitle = Cypress.currentTest.titlePath.slice(0, -1).join(' > ');
  const testTitle = Cypress.currentTest.titlePath.slice(-1)[0];

  cy.task('log', `\n📝 Test Suite: ${ suiteTitle }`);
  cy.task('log', `📌 Test Case: ${ testTitle }`);
  cy.task('log', `🔍 ${ incomplete.length } accessibility check(s) need manual review\n`);

  cy.task('table', incomplete.map(summarize));

  incomplete.forEach((item) => {
    Cypress.log({
      name:         '🔍 A11y review',
      consoleProps: () => item,
      $el:          Cypress.$(item.nodes.map((node) => node.target).join(',')),
      message:      `[${ item.help }][${ item.helpUrl }]`
    });
  });

  // The violation path appends `<test name> (#n)` because that segment is keyed to the screenshot
  // index. We take no screenshots, so incomplete results group under the plain test name.
  const testPath = [...Cypress.currentTest.titlePath];

  testPath.push(description || testPath[testPath.length - 1]);

  cy.task('a11yIncomplete', { incomplete, titlePath: testPath });
}

function reportResults(results: AxeResults, description?: string) {
  const violations = Array.isArray(results?.violations) ? results.violations : [];
  const incomplete = Array.isArray(results?.incomplete) ? results.incomplete : [];

  if (violations.length) {
    getAccessibilityViolationsCallback(description)(violations);
  }

  if (incomplete.length) {
    reportIncomplete(incomplete, description);
  }

  // Hand every bucket to the plugin. The two paths above own their own reporting (screenshots, DOM
  // marking, the per-test tree); this is what feeds the run-level rule summary and the `passes` and
  // `inapplicable` reports. The plugin does the summarising so all four buckets are treated the same
  // way in one place.
  cy.task('a11yResults', {
    titlePath:      [...Cypress.currentTest.titlePath],
    availableRules: results?.availableRules,
    violations,
    incomplete,
    passes:         results?.passes,
    inapplicable:   results?.inapplicable,
  });
}

/**
 * Checks accessibility of the entire page
 */
Cypress.Commands.add('checkPageAccessibility', (description?: string): void => {
  runAxe().then((results) => reportResults(results, description));
});

/**
 * Checks accessibility of a specific element
 */
Cypress.Commands.add('checkElementAccessibility', (subject: Element | Cypress.JQueryWithSelector, description?: string): void => {
  const $el = Cypress.$(subject);

  cy.log(`✅ Found ${ $el.length } elements matching`);

  runAxe($el.toArray()).then((results) => reportResults(results, description));
});
