import { LoginPagePo } from '@/cypress/e2e/po/pages/login-page.po';
import { CreateUserParams, CreateAmazonRke2ClusterParams, CreateAmazonRke2ClusterWithoutMachineConfigParams, UserPreferences } from '@/cypress/globals';
import { CypressChainable } from '~/cypress/e2e/po/po.types';
import { MEDIUM_API_DELAY, USERS_BASE_URL } from '@/cypress/support/utils/api-endpoints';
import { MEDIUM_TIMEOUT_OPT } from '@/cypress/support/utils/timeouts';
import { base64Encode } from '@/cypress/support/utils/shell';

// This file contains commands which makes API requests to the rancher API.
// It includes the `login` command to store the `token` to use

let token: any;
let rancherVersion: Cypress.RancherVersion | undefined;

const minorOf = (version?: string): number[] | undefined => version?.match(/^"?v?(\d+)\.(\d+)/)?.slice(1, 3).map(Number);

/**
 * The welcome modal opens after login on a new minor version and would cover the page under test. Mark it as read,
 * unless a spec opts in with `Cypress.expose('showReleaseWelcome', true)`.
 *
 * Call it with the login page open and before the browser logs in. Any other page would make requests without a session,
 * and the dashboard saves back all the preferences it read while loading, which would undo this. Don't log its token
 * out: that also clears the browser's session cookie.
 */
const markReleaseWelcomeRead = (username: string, password: string) => {
  if (Cypress.expose('showReleaseWelcome')) {
    return;
  }

  const api = Cypress.expose('api');

  cy.getRancherVersion().then(({ Version }) => {
    const running = minorOf(Version);

    if (!running) {
      return;
    }

    cy.request({
      method:  'POST',
      url:     `${ api }/v1-public/login`,
      headers: { Accept: 'application/json' },
      body:    {
        type: 'localProvider', username, password, description: 'Cypress preferences', responseType: 'json'
      },
      failOnStatusCode: false,
      log:              false,
    }).then(({ status, body }) => {
      if (status >= 400) {
        return;
      }

      const headers = { Accept: 'application/json', Authorization: `Bearer ${ body.token }` };

      cy.request({ url: `${ api }/v1/userpreferences`, headers }).then((resp) => {
        const preferences = resp.body?.data?.[0];
        const read = minorOf(preferences?.data?.['read-whatsnew']);

        if (!preferences || (read && (read[0] > running[0] || (read[0] === running[0] && read[1] >= running[1])))) {
          return;
        }

        delete preferences.links;
        preferences.data = { ...preferences.data, 'read-whatsnew': `"${ running[0] }.${ running[1] }"` };

        // Rancher sets this cookie on the read above and refuses a write that sends it without the header
        cy.getCookie('CSRF').then((csrf) => {
          cy.request({
            method:  'PUT',
            url:     `${ api }/v1/userpreferences/${ preferences.id }`,
            headers: { ...headers, ...(csrf && { 'x-api-csrf': csrf.value }) },
            body:    preferences
          });
        });
      });
    });
  });
};

/**
 * Login local authentication, including first login and bootstrap if not cached
 */
Cypress.Commands.add('login', (
  username = Cypress.expose('username'),
  password?: string,
  cacheSession = true,
  skipNavigation = false,
  acceptConfirmation = '', // Use when we expect the confirmation dialog to be present (expected button text)
) => {
  if (password === undefined) {
    return cy.env(['password']).then((env) => {
      if (env.password === undefined) {
        throw new Error('No password configured, provide CATTLE_BOOTSTRAP_PASSWORD or TEST_PASSWORD');
      }

      return cy.login(username, env.password, cacheSession, skipNavigation, acceptConfirmation);
    });
  }

  const login = () => {
    // Note - `loginReq` has been used outside here....
    const loginReqAlias = cacheSession ? `loginReq_${ Date.now() }` : 'loginReq';

    cy.intercept('POST', '/v1-public/login*').as(loginReqAlias);

    if (!skipNavigation) {
      LoginPagePo.goTo(); // Needs to happen before the page element is created/located
    }

    markReleaseWelcomeRead(username, password);

    const loginPage = new LoginPagePo();

    // Guard the shared login flow against the login page hanging on its loading spinner (see
    // LoginPagePo.ensureFormReady - rancher/dashboard#19320). No-op on the happy path.
    loginPage.ensureFormReady();

    // Match on the path, not the whole URL: the login page can carry query params such as
    // timed-out or logged-out, and an exact match would reject those.
    loginPage.checkIsCurrentPage(false);

    if (!skipNavigation) {
      cy.getRancherVersion().then((version) => {
        const expectedMessage = version.RancherPrime === 'true' ? 'Login' : 'Welcome to Rancher';

        loginPage.isWelcomeMessage('Rancher', expectedMessage);
      });
    }

    if (!!acceptConfirmation) {
      loginPage.confirmationAcceptButton().shouldContainText(acceptConfirmation);
      loginPage.confirmationAcceptButton().self().click();
    }

    loginPage.switchToLocal();

    // Wait for the button to become enabled, so a form that is a moment from ready isn't failed.
    loginPage.submitButton().expectToBeEnabled();

    loginPage.username()
      .set(username);

    loginPage.password()
      .set(password);

    loginPage.submitButton().expectToBeEnabled();
    loginPage.submit();

    cy.wait(`@${ loginReqAlias }`).then((interception) => {
      expect(interception.request.body).to.deep.equal({
        username,
        password,
        configName:   'local',
        description:  'UI session',
        type:         'localProvider',
        responseType: 'cookie'
      });

      if (interception.response?.statusCode && interception.response.statusCode < 400) {
        cy.getCookie('CSRF').then((c) => {
          token = c;
        });
      }
    });
  };

  if (cacheSession) {
    (cy as any).session([username, password], login, {
      // Guard against reusing a stale/expired cached session: ping a protected
      // endpoint and force a fresh login if it doesn't return 200.
      validate: () => cy.request({
        method:           'GET',
        url:              `${ Cypress.expose('api') }${ USERS_BASE_URL }?pagesize=1`,
        failOnStatusCode: false
      }).its('status').should('eq', 200)
    });
    cy.getCookie('CSRF').then((c) => {
      token = c;
    });
  } else {
    login();
  }
});

/**
 * Refresh the cached CSRF token used by the api-request commands from the current CSRF cookie.
 * Useful when authentication was established without the standard cy.login() flow.
 */
Cypress.Commands.add('refreshCsrfToken', () => {
  return cy.getCookie('CSRF').then((c) => {
    token = c;
  });
});

/**
 * Create user via api request
 */
Cypress.Commands.add('createUser', (params: CreateUserParams, options = { }) => {
  const {
    username, globalRole, clusterRole, projectRole, password
  } = params;

  return cy.createE2EResourceName(username, options?.createNameOptions)
    .then((e2eName) => {
      cy.createRancherResource('v1', 'management.cattle.io.users', {
        type:               'user',
        enabled:            true,
        mustChangePassword: false,
        username:           e2eName
      }).then((resp: any) => {
        if (resp.status !== 201) {
          cy.log('ERROR: User creation failed', { status: resp.status, body: resp.body });
          // eslint-disable-next-line no-console
          console.error('ERROR: User creation failed', { status: resp.status, body: resp.body });
        }
        expect(resp.status).to.eq(201);

        // The create response has no principalIds, a controller adds them to the user afterwards. They are needed to set the role bindings
        cy.waitForRancherResource<any>('v1', 'management.cattle.io.users', resp.body.id, (userResp) => !!userResp.body.principalIds?.length, 100, { returnResource: true, retryDelay: 200 })
          .then((userDataResp) => {
            const userPrincipalId = userDataResp.body.principalIds[0];

            return cy.env(['password'])
              .then((env) => cy.createUserPasswordAsSecret(resp.body.id, password || env.password))
              .then(() => {
                if (globalRole) {
                  return cy.setGlobalRoleBinding(resp.body.id, globalRole.role)
                    .then(() => {
                      if (clusterRole) {
                        const { clusterId, role } = clusterRole;

                        return cy.setClusterRoleBinding(clusterId, userPrincipalId, role);
                      }
                    })
                    .then(() => {
                      if (projectRole) {
                        const { clusterId, projectName, role } = projectRole;

                        return cy.setProjectRoleBinding(clusterId, userPrincipalId, projectName, role);
                      }
                    })
                    .then(() => {
                      // return response of original user
                      return resp;
                    });
                } else {
                  return resp;
                }
              });
          });
      });
    });
});

/**
 * Create user password as Secret via api request
 */
Cypress.Commands.add('createUserPasswordAsSecret', (userId, password) => {
  return cy.request({
    method:  'POST',
    url:     `${ Cypress.expose('api') }/v1/secrets`,
    headers: {
      'x-api-csrf': token.value,
      Accept:       'application/json'
    },
    body: {
      type:     'secret',
      metadata: {
        namespace: 'cattle-local-user-passwords',
        name:      userId
      },
      data: { password: base64Encode(password) }
    }
  })
    .then((resp) => {
      expect(resp.status).to.eq(201);
    });
});

/**
 * Set global role binding for user via api request
 */
Cypress.Commands.add('setGlobalRoleBinding', (userId, role) => {
  return cy.request({
    method:  'POST',
    url:     `${ Cypress.expose('api') }/v3/globalrolebindings`,
    headers: {
      'x-api-csrf': token.value,
      Accept:       'application/json'
    },
    body: {
      type:         'globalRoleBinding',
      globalRoleId: role,
      userId
    }
  })
    .then((resp) => {
      expect(resp.status).to.eq(201);
    });
});

/**
 * Set cluster role binding for user via api request
 *
 */
Cypress.Commands.add('setClusterRoleBinding', (clusterId, userPrincipalId, role) => {
  return cy.request({
    method:  'POST',
    url:     `${ Cypress.expose('api') }/v3/clusterroletemplatebindings`,
    headers: {
      'x-api-csrf': token.value,
      Accept:       'application/json'
    },
    body: {
      type:           'clusterRoleTemplateBinding',
      clusterId,
      roleTemplateId: role,
      userPrincipalId
    }
  })
    .then((resp) => {
      expect(resp.status).to.eq(201);
    });
});

/**
 * Set project role binding for user via api request
 *
 */
Cypress.Commands.add('setProjectRoleBinding', (clusterId, userPrincipalId, projectName, role) => {
  return cy.getProjectByName(clusterId, projectName)
    .then((project: any) => cy.request({
      method:  'POST',
      url:     `${ Cypress.expose('api') }/v3/projectroletemplatebindings`,
      headers: {
        'x-api-csrf': token.value,
        Accept:       'application/json'
      },
      body: {
        type:           'projectroletemplatebinding',
        roleTemplateId: role,
        userPrincipalId,
        projectId:      project.id
      }
    }))
    .then((resp) => {
      expect(resp.status).to.eq(201);
    });
});

/**
 * Get the project with the given name
 */
Cypress.Commands.add('getProjectByName', (clusterId, projectName) => {
  return cy.request({
    method:  'GET',
    url:     `${ Cypress.expose('api') }/v3/projects?name=${ projectName }&clusterId=${ clusterId }`,
    headers: {
      'x-api-csrf': token.value,
      Accept:       'application/json'
    },
  })
    .then((resp) => {
      expect(resp.status).to.eq(200);
      expect(resp.body?.data?.length).to.eq(1);

      return resp.body.data[0];
    });
});

/**
 * create a project
 */
Cypress.Commands.add('createProject', (projName, clusterId, userId) => {
  return cy.request({
    method:  'POST',
    url:     `${ Cypress.expose('api') }/v3/projects`,
    headers: {
      'x-api-csrf': token.value,
      Accept:       'application/json'
    },
    body: {
      type:                          'project',
      name:                          projName,
      annotations:                   {},
      labels:                        {},
      clusterId,
      creatorId:                     `${ clusterId }://${ userId }`,
      containerDefaultResourceLimit: {},
      resourceQuota:                 {},
      namespaceDefaultResourceQuota: {}
    }
  })
    .then((resp) => {
      expect(resp.status).to.eq(201);
    });
});

/**
 * create a namespace in project
 */
Cypress.Commands.add('createNamespaceInProject', (nsName, projId) => {
  return cy.request({
    method:  'POST',
    url:     `${ Cypress.expose('api') }/v1/namespaces`,
    headers: {
      'x-api-csrf': token.value,
      Accept:       'application/json'
    },
    body: {
      metadata: {
        annotations: {
          'field.cattle.io/containerDefaultResourceLimit': '{}',
          'field.cattle.io/projectId':                     projId
        },
        labels: {
          'field.cattle.io/projectId':                  projId.split(':')[1],
          'pod-security.kubernetes.io/enforce':         'privileged',
          'pod-security.kubernetes.io/enforce-version': 'latest'
        },
        name: nsName
      },
      disableOpenApiValidation: false
    }
  })
    .then((resp) => {
      expect(resp.status).to.eq(201);
    });
});

/**
 * create a namespace
 */
Cypress.Commands.add('createNamespace', (nsName) => {
  return cy.request({
    method:  'POST',
    url:     `${ Cypress.expose('api') }/v1/namespaces`,
    headers: {
      'x-api-csrf': token.value,
      Accept:       'application/json'
    },
    body: {
      type:     'namespace',
      metadata: {
        annotations: { 'field.cattle.io/containerDefaultResourceLimit': '{}' },
        name:        nsName
      },
      disableOpenApiValidation: false
    }
  })
    .then((resp) => {
      expect(resp.status).to.eq(201);
    });
});

/**
 * Create pod
 */
Cypress.Commands.add('createPod', (nsName, podName, image, failOnStatusCode = true, options = { }) => {
  return cy.createE2EResourceName(podName, options?.createNameOptions)
    .then((e2eName) => {
      return cy.request({
        method:  'POST',
        url:     `${ Cypress.expose('api') }/v1/pods`,
        headers: {
          'x-api-csrf': token.value,
          Accept:       'application/json'
        },
        failOnStatusCode,
        body: {
          type:     'pod',
          metadata: {
            namespace: nsName, labels: { 'workload.user.cattle.io/workloadselector': `${ e2eName }` }, name: `${ e2eName }`, annotations: {}
          },
          spec: {
            selector:   { matchLabels: { 'workload.user.cattle.io/workloadselector': `${ e2eName }` } },
            containers: [{
              imagePullPolicy: 'Always', name: 'container-0', _init: false, volumeMounts: [], env: [], envFrom: [], image: `${ image }`, __active: true
            }],
            initContainers:   [],
            imagePullSecrets: [],
            volumes:          [],
            affinity:         {}
          }
        }
      });
    })
    .then((resp) => {
      if (failOnStatusCode) {
        expect(resp.status).to.eq(201);
      }

      return resp;
    });
});

/**
 * create aws cloud credentials
 */
Cypress.Commands.add('createAwsCloudCredentials', (nsName, cloudCredName, defaultRegion, accessKey, secretKey) => {
  return cy.request({
    method:  'POST',
    url:     `${ Cypress.expose('api') }/v3/cloudcredentials`,
    headers: {
      'x-api-csrf': token.value,
      Accept:       'application/json'
    },
    body: {
      type:                      'provisioning.cattle.io/cloud-credential',
      metadata:                  { generateName: 'cc-', namespace: `${ nsName }` },
      _name:                     `${ cloudCredName }`,
      annotations:               { 'provisioning.cattle.io/driver': 'aws' },
      amazonec2credentialConfig: {
        defaultRegion: `${ defaultRegion }`, accessKey: `${ accessKey }`, secretKey: `${ secretKey }`
      },
      _type: 'provisioning.cattle.io/cloud-credential',
      name:  `${ cloudCredName }`
    }
  })
    .then((resp) => {
      expect(resp.status).to.eq(201);
    });
});

/**
 * Override user preferences to default values, allowing to pass custom preferences for a deterministic scenario
 */
// eslint-disable-next-line no-undef
Cypress.Commands.add('userPreferences', (preferences: Partial<UserPreferences> = {}) => {
  return cy.intercept('/v1/userpreferences*', (req) => {
    req.reply({
      statusCode: 201,
      body:       {
        data: [{
          type: 'userpreference',
          data: {
            'after-login-route': '\"home\"',
            cluster:             'local',
            'group-by':          'none',
            'home-page-cards':   '',
            'last-namespace':    'default',
            'last-visited':      '',
            'ns-by-cluster':     '',
            provisioner:         '',
            'read-whatsnew':     '"99.99.99"',
            'seen-whatsnew':     '"99.99.99"',
            theme:               '',
            ...preferences,
          },
        }]
      },
    });
  });
});

Cypress.Commands.add('requestBase64Image', (url: string) => {
  return cy.request({
    url,
    method:   'GET',
    encoding: 'binary',
    headers:  { Accept: 'image/png; charset=UTF-8' },
  })
    .its('body')
    .then((favicon) => {
      const blob = Cypress.Blob.binaryStringToBlob(favicon);

      return Cypress.Blob.blobToBase64String(blob);
    });
});

/**
 * Get Rancher version info from /rancherversion (includes RancherPrime for product type).
 * @param forceRefresh Bypass the cached response, for example after mocking /rancherversion.
 */
Cypress.Commands.add('getRancherVersion', (forceRefresh = false): Cypress.Chainable<Cypress.RancherVersion> => {
  if (rancherVersion && !forceRefresh) {
    return cy.wrap<Cypress.RancherVersion>(rancherVersion);
  }

  return cy.request({
    method:           'GET',
    url:              `${ Cypress.expose('api') }/rancherversion`,
    headers:          { Accept: 'application/json' },
    failOnStatusCode: false
  }).then<Cypress.RancherVersion>((resp) => {
    expect(resp.status).to.eq(200);

    const version: Cypress.RancherVersion = JSON.parse(resp.body);

    rancherVersion = version;

    return version;
  });
});

/**
 * Get a v3 / v1 resource
 * url is constructed based if resourceId is supplied or not
 */

Cypress.Commands.add('getRancherResource', (prefix, resourceType, resourceId?, expectedStatusCode = 200) => {
  let url = `${ Cypress.expose('api') }/${ prefix }/${ resourceType }`;

  if (resourceId) {
    url += `/${ resourceId }`;
  }

  const requestData: any = {
    method:  'GET',
    url,
    headers: {
      'x-api-csrf': token.value,
      Accept:       'application/json'
    },
  };

  if (resourceType === 'ext.cattle.io.selfuser') {
    requestData.method = 'POST';
    requestData.body = {};
    expectedStatusCode = 201;
  }

  return cy.request(requestData)
    .then((resp) => {
      if (expectedStatusCode) {
        expect(resp.status).to.eq(expectedStatusCode);
      }

      return cy.wrap(resp);
    });
});

/**
 * set a v3 / v1 resource
 */
Cypress.Commands.add('setRancherResource', (prefix, resourceType, resourceId, body) => {
  return cy.request({
    method:  'PUT',
    url:     `${ Cypress.expose('api') }/${ prefix }/${ resourceType }/${ resourceId }`,
    headers: {
      'x-api-csrf': token.value,
      Accept:       'application/json'
    },
    body
  })
    .then((resp) => {
      expect(resp.status).to.eq(200);

      return resp;
    });
});

/**
 * delete a v3 / v1 resource
 *
 * @param failOnStatusCode true to fail on anything other than 2XX and 3XX
 * @param config.explicitFailOnStatusCodes Array of explicit status codes to assert against when failOnStatusCode is false
*/
Cypress.Commands.add('deleteRancherResource', (prefix, resourceType, resourceId, failOnStatusCode = true, { explicitFailOnStatusCodes } = { explicitFailOnStatusCodes: undefined }) => {
  return cy.request({
    method:  'DELETE',
    url:     `${ Cypress.expose('api') }/${ prefix }/${ resourceType }/${ resourceId }`,
    headers: {
      'x-api-csrf': token.value,
      Accept:       'application/json'
    },
    failOnStatusCode,
  })
    .then((resp) => {
      if (failOnStatusCode) {
        expect(resp.status).to.be.oneOf([200, 204]);
      }

      if (explicitFailOnStatusCodes?.length) {
        expect(resp.status).to.be.oneOf(explicitFailOnStatusCodes);
      }
    });
});

/**
 * create a v3 / v1 resource
 */
Cypress.Commands.add('createRancherResource', (prefix, resourceType, body, failOnStatusCode = true) => {
  return cy.request({
    method:  'POST',
    url:     `${ Cypress.expose('api') }/${ prefix }/${ resourceType }`,
    headers: {
      'x-api-csrf': token.value,
      Accept:       'application/json'
    },
    body,
    failOnStatusCode
  })
    .then((resp) => {
      if (failOnStatusCode) {
      // Expect 200 or 201, Created HTTP status code
        expect(resp.status).to.be.oneOf([200, 201]);
      }
    });
});

Cypress.Commands.add('waitForRancherResource', (prefix, resourceType, resourceId, testFn, retries = 20, config): Cypress.Chainable => {
  const url = `${ Cypress.expose('api') }/${ prefix }/${ resourceType }/${ resourceId }`;

  const retry = (): Cypress.Chainable => {
    cy.log('waitForRancherResource: ', retries, url);

    return cy.request({
      method:  'GET',
      url,
      headers: {
        'x-api-csrf': token.value,
        Accept:       'application/json'
      },
      failOnStatusCode:      config?.failOnStatusCode === undefined ? true : config?.failOnStatusCode,
      retryOnNetworkFailure: config?.retryOnNetworkFailure === undefined ? true : config?.retryOnNetworkFailure,
      timeout:               config?.timeout
    })
      .then((resp) => {
        if (!testFn(resp)) {
          retries = retries - 1;
          if (retries === 0) {
            cy.log(`waitForRancherResource: Failed to wait for updated state for ${ url }`);

            return Promise.resolve(false);
          }
          cy.wait(config?.retryDelay ?? 1500); // eslint-disable-line cypress/no-unnecessary-waiting

          return retry();
        }

        return Promise.resolve(config?.returnResource ? resp : true);
      });
  };

  return retry();
});

Cypress.Commands.add('waitForRancherResources', (prefix, resourceType, expectedResourcesTotal, greaterThan = undefined, config = { requestTimeout: MEDIUM_TIMEOUT_OPT.timeout }): Cypress.Chainable => {
  const url = `${ Cypress.expose('api') }/${ prefix }/${ resourceType }`;
  let retries = 20;

  let _token: { value: string };

  const retry = (): Cypress.Chainable => {
    cy.log('Using Token: ', _token);

    return cy.request({
      method:  'GET',
      url,
      headers: {
        'x-api-csrf': _token.value,
        Accept:       'application/json'
      },
      timeout: config?.requestTimeout
    })
      .then((resp) => {
        if (greaterThan) {
          if (resp.body.count > expectedResourcesTotal) {
            return Promise.resolve(resp);
          }
        } else if (resp.body.count === expectedResourcesTotal) {
          return Promise.resolve(resp);
        }

        retries = retries - 1;
        if (retries === 0) return Promise.resolve(resp);
        // eslint-disable-next-line cypress/no-unnecessary-waiting
        cy.wait(1000);

        return retry();
      });
  };

  return cy.getCookie('CSRF').then((c) => {
    cy.log('Original Token: ', token);
    cy.log('Current Token: ', c);
    _token = token || c;

    return retry();
  });
});

/**
 * Resolve the number of resources of `resourceType` that live in `namespaces`, waiting until that
 * filtered count is STABLE across consecutive reads before returning it.
 *
 * Deriving an expected list total from a single `waitForRancherResources` snapshot is racy:
 * that command returns as soon as the cluster-wide total crosses a threshold, which does not mean
 * every resource the test created in the filtered namespaces has propagated yet. The client-side
 * filter then reads a premature snapshot (e.g. 23) while the list, querying with the namespace
 * filter a moment later, renders the fully-propagated set (e.g. 24) - so the pagination-text
 * assertion disagrees. Waiting for the filtered count to settle closes that window and also absorbs
 * a transient extra resource that later disappears.
 */
Cypress.Commands.add('waitForStableFilteredResourceCount', (prefix, resourceType, namespaces, config): Cypress.Chainable => {
  const url = `${ Cypress.expose('api') }/${ prefix }/${ resourceType }`;
  const requiredStableReads = config?.stableReads ?? 2;
  const maxReads = config?.maxReads ?? 30;
  const intervalMs = config?.intervalMs ?? 1500;
  // Do not accept a "stable" count until at least this many resources are present in the filtered
  // namespaces. The collection list is indexed separately from single-resource GETs, so it can read
  // low (e.g. 23) and hold there for a couple of polls before the last-created resource appears -
  // which then stabilises at the wrong value while the UI list, querying a moment later, renders the
  // full set (24). Requiring the minimum first closes that premature-stabilisation gap.
  const minCount = config?.minCount ?? 0;

  let _token: { value: string };

  const readCount = (): Cypress.Chainable<number> => cy.request({
    method:  'GET',
    url,
    headers: {
      'x-api-csrf': _token.value,
      Accept:       'application/json'
    }
  }).then((resp) => (resp.body?.data || []).filter(
    (r: any) => namespaces.includes(r.metadata?.namespace)
  ).length);

  const poll = (prev: number, stable: number, reads: number): Cypress.Chainable<number> => readCount().then((n) => {
    // Only count consecutive-equal reads as "stable" once the minimum has been reached.
    const nextStable = (n === prev && n >= minCount) ? stable + 1 : 0;

    if (nextStable >= requiredStableReads || reads + 1 >= maxReads) {
      return cy.wrap(n, { log: false });
    }

    cy.wait(intervalMs); // eslint-disable-line cypress/no-unnecessary-waiting

    return poll(n, nextStable, reads + 1);
  });

  return cy.getCookie('CSRF').then((c) => {
    _token = token || c;

    return poll(-1, 0, 0);
  });
});

/**
 * Wait for an intercepted request to complete with the expected status code.
 * If the response is a 409 Conflict (or another retryable status), waits for one automatic retry before asserting success.
 */
// `alias` is typed as `@${string}` (not plain `string`) because Cypress 15.10+ narrowed
// the `cy.wait()` alias overload to that template literal type.
Cypress.Commands.add('waitForInterceptWithConflictRetry', (alias: `@${ string }`, successStatusCode = 200, retryStatusCodes = [409], options = MEDIUM_TIMEOUT_OPT) => {
  return cy.wait(alias).then((interception) => {
    const statusCode = interception.response?.statusCode;

    if (statusCode === successStatusCode) {
      return cy.wrap(interception);
    }

    if (statusCode && retryStatusCodes.includes(statusCode)) {
      return cy.wait(alias, options);
    }

    return cy.wrap(interception);
  }).then((interception) => {
    expect(interception.response?.statusCode).to.eq(successStatusCode);

    return interception;
  });
});

/**
 * Wait for repository to be downloaded and ready
 */
Cypress.Commands.add('waitForRepositoryDownload', (prefix, resourceType, resourceId, retries = 20) => {
  return cy.waitForRancherResource(prefix, resourceType, resourceId, (resp) => {
    const conditions = resp.body.status?.conditions || [];

    return conditions.some((condition: { type: string; status: string }) => condition.type === 'Downloaded' && condition.status === 'True'
    );
  }, retries);
});

/**
 * Wait for repository to be state
 */
Cypress.Commands.add('waitForResourceState', (prefix, resourceType, resourceId, resourceState = 'active', retries = 20, failOnStatusCode = false) => {
  return cy.waitForRancherResource(prefix, resourceType, resourceId, (resp) => {
    // The resource may not exist yet (404) right after creation or update, so we should return false to retry instead of failing immediately
    if (resp.status === 404) {
      return false;
    }

    const state = resp.body.metadata?.state;

    return state && state.transitioning === false && state.name === resourceState;
  }, retries, { failOnStatusCode });
});

/**
 * delete a node template
 */
Cypress.Commands.add('deleteNodeTemplate', (nodeTemplateId, timeout = 30000, failOnStatusCode = false): Cypress.Chainable => {
  let retries = 10;

  const retry = (): Cypress.Chainable => {
    return cy.request({
      method:  'DELETE',
      url:     `${ Cypress.expose('api') }/v3/nodetemplate/${ nodeTemplateId }`,
      failOnStatusCode,
      headers: {
        'x-api-csrf': token.value,
        Accept:       'application/json'
      },
    }).then((resp) => {
      if (resp.status === 200 || resp.status === 204) return resp;
      else {
        cy.log(`error message: ${ resp.body.message }. Lets retry node deletion after ${ timeout } milliseconds`);
        cy.wait(timeout); // eslint-disable-next-line cypress/no-unnecessary-waiting

        retries = retries - 1;
        if (retries === 0) return resp;

        return retry();
      }
    });
  };

  return retry();
});

Cypress.Commands.add('getKubernetesReleases', (rkeType: 'rke2' | 'k3s') => {
  return cy.request({
    method:  'GET',
    url:     `${ Cypress.expose('api') }/v1-${ rkeType }-release/releases`,
    headers: {
      'x-api-csrf': token.value,
      Accept:       'application/json'
    },
  })
    .then((resp) => {
      expect(resp.status).to.eq(200);

      return resp;
    });
});

/**
 * Create RKE2 cluster with Amazon EC2 cloud provider
 */
Cypress.Commands.add('createAmazonRke2Cluster', (params: CreateAmazonRke2ClusterParams) => {
  const {
    machineConfig, rke2ClusterAmazon, cloudCredentialsAmazon, metadata
  } = params;

  return cy.getKubernetesReleases('rke2').then((resp: Cypress.Response<any>) => {
    // Get the latest kubernetes version
    const kubernetesVersion = resp.body.data[resp.body.data.length - 1].id;

    cy.log(`kubernetesVersion: ${ kubernetesVersion }`);

    return cy.createAwsCloudCredentials(cloudCredentialsAmazon.workspace, cloudCredentialsAmazon.name, cloudCredentialsAmazon.region, cloudCredentialsAmazon.accessKey, cloudCredentialsAmazon.secretKey)
      .then((resp: Cypress.Response<any>) => {
        const cloudCredentialId = resp.body.id;

        return cy.createAmazonMachineConfig(
          machineConfig.instanceType, machineConfig.region, machineConfig.vpcId, machineConfig.zone, machineConfig.type, machineConfig.clusterName, machineConfig.namespace)
          .then((resp: Cypress.Response<any>) => {
            const machineConfigId = resp.body.id.split('/');

            return cy.request({
              method:           'POST',
              url:              `${ Cypress.expose('api') }/v1/provisioning.cattle.io.clusters`,
              failOnStatusCode: true,
              headers:          {
                'x-api-csrf': token.value,
                Accept:       'application/json'
              },
              body: {
                type:     'provisioning.cattle.io.cluster',
                metadata: {
                  namespace:   rke2ClusterAmazon.namespace,
                  annotations: {
                    'field.cattle.io/description': `${ rke2ClusterAmazon.clusterName }-description`,
                    ...(metadata?.annotations || {}),
                  },
                  labels: metadata?.labels || {},
                  name:   rke2ClusterAmazon.clusterName
                },
                spec: {
                  rkeConfig: {
                    chartValues:     { 'rke2-calico': {} },
                    upgradeStrategy: {
                      controlPlaneConcurrency:  '1',
                      controlPlaneDrainOptions: {
                        deleteEmptyDirData:              true,
                        disableEviction:                 false,
                        enabled:                         false,
                        force:                           false,
                        gracePeriod:                     -1,
                        ignoreDaemonSets:                true,
                        skipWaitForDeleteTimeoutSeconds: 0,
                        timeout:                         120
                      },
                      workerConcurrency:  '1',
                      workerDrainOptions: {
                        deleteEmptyDirData:              true,
                        disableEviction:                 false,
                        enabled:                         false,
                        force:                           false,
                        gracePeriod:                     -1,
                        ignoreDaemonSets:                true,
                        skipWaitForDeleteTimeoutSeconds: 0,
                        timeout:                         120
                      }
                    },
                    dataDirectories: {
                      systemAgent:  '',
                      provisioning: '',
                      k8sDistro:    ''
                    },
                    machineGlobalConfig: {
                      cni:                   'calico',
                      'disable-kube-proxy':  false,
                      'etcd-expose-metrics': false,
                      'ingress-controller':  'ingress-nginx'
                    },
                    machineSelectorConfig: [
                      { config: { 'protect-kernel-defaults': false } }
                    ],
                    etcd: {
                      disableSnapshots:     false,
                      s3:                   null,
                      snapshotRetention:    5,
                      snapshotScheduleCron: '0 */5 * * *'
                    },
                    registries: {
                      configs: {},
                      mirrors: {}
                    },
                    machinePools: [
                      {
                        name:                 'pool1',
                        etcdRole:             true,
                        controlPlaneRole:     true,
                        workerRole:           true,
                        hostnamePrefix:       '',
                        labels:               {},
                        quantity:             3,
                        unhealthyNodeTimeout: '0m',
                        machineConfigRef:     {
                          kind: 'Amazonec2Config',
                          name: machineConfigId[1]
                        },
                        drainBeforeDelete: true
                      }
                    ]
                  },
                  machineSelectorConfig: [
                    { config: {} }
                  ],
                  kubernetesVersion,
                  defaultPodSecurityAdmissionConfigurationTemplateName: '',
                  cloudCredentialSecretName:                            cloudCredentialId,
                  localClusterAuthEndpoint:                             {
                    enabled: false,
                    caCerts: '',
                    fqdn:    ''
                  }
                }
              }
            })
              .then((resp: Cypress.Response<any>) => {
                expect(resp.status).to.eq(201);
              });
          });
      });
  });
});

/**
 * Create RKE2 cluster with Amazon EC2 cloud provider without machine config
 */
Cypress.Commands.add('createAmazonRke2ClusterWithoutMachineConfig', (params: CreateAmazonRke2ClusterWithoutMachineConfigParams) => {
  const { rke2ClusterAmazon, cloudCredentialsAmazon } = params;

  return cy.createAwsCloudCredentials(cloudCredentialsAmazon.workspace, cloudCredentialsAmazon.name, cloudCredentialsAmazon.region, cloudCredentialsAmazon.accessKey, cloudCredentialsAmazon.secretKey)
    .then((resp: Cypress.Response<any>) => {
      const cloudCredentialId = resp.body.id;

      return cy.request({
        method:           'POST',
        url:              `${ Cypress.expose('api') }/v1/provisioning.cattle.io.clusters`,
        failOnStatusCode: true,
        headers:          {
          'x-api-csrf': token.value,
          Accept:       'application/json'
        },
        body: {
          type:     'provisioning.cattle.io.cluster',
          metadata: {
            namespace:   rke2ClusterAmazon.namespace,
            annotations: { 'field.cattle.io/description': `${ rke2ClusterAmazon.clusterName }-description` },
            name:        rke2ClusterAmazon.clusterName
          },
          spec: {
            rkeConfig: {
              chartValues:     { 'rke2-calico': {} },
              upgradeStrategy: {
                controlPlaneConcurrency:  '1',
                controlPlaneDrainOptions: {
                  deleteEmptyDirData:              true,
                  disableEviction:                 false,
                  enabled:                         false,
                  force:                           false,
                  gracePeriod:                     -1,
                  ignoreDaemonSets:                true,
                  skipWaitForDeleteTimeoutSeconds: 0,
                  timeout:                         120
                },
                workerConcurrency:  '1',
                workerDrainOptions: {
                  deleteEmptyDirData:              true,
                  disableEviction:                 false,
                  enabled:                         false,
                  force:                           false,
                  gracePeriod:                     -1,
                  ignoreDaemonSets:                true,
                  skipWaitForDeleteTimeoutSeconds: 0,
                  timeout:                         120
                }
              },
              dataDirectories: {
                systemAgent:  '',
                provisioning: '',
                k8sDistro:    ''
              },
              machineGlobalConfig: {
                cni:                   'calico',
                'disable-kube-proxy':  false,
                'etcd-expose-metrics': false,
                'ingress-controller':  'ingress-nginx'
              },
              machineSelectorConfig: [
                { config: { 'protect-kernel-defaults': false } }
              ],
              etcd: {
                disableSnapshots:     false,
                s3:                   null,
                snapshotRetention:    5,
                snapshotScheduleCron: '0 */5 * * *'
              },
              registries: {
                configs: {},
                mirrors: {}
              },
              machinePools: [
                {
                  name:                 'pool1',
                  etcdRole:             true,
                  controlPlaneRole:     true,
                  workerRole:           true,
                  hostnamePrefix:       '',
                  labels:               {},
                  quantity:             3,
                  unhealthyNodeTimeout: '0m',
                  machineConfigRef:     {},
                  drainBeforeDelete:    true
                }
              ]
            },
            machineSelectorConfig: [
              { config: {} }
            ],
            kubernetesVersion:                                    'v1.29.4+rke2r1',
            defaultPodSecurityAdmissionConfigurationTemplateName: '',
            cloudCredentialSecretName:                            cloudCredentialId,
            localClusterAuthEndpoint:                             {
              enabled: false,
              caCerts: '',
              fqdn:    ''
            }
          }
        }
      })
        .then((resp: Cypress.Response<any>) => {
          expect(resp.status).to.eq(201);
        });
    });
});

/**
 * Create Amazon Machine config
 */
Cypress.Commands.add('createAmazonMachineConfig', (instanceType, region, vpcId, zone, type, clusterName, namespace) => {
  return cy.request({
    method:  'POST',
    url:     `${ Cypress.expose('api') }/v1/rke-machine-config.cattle.io.amazonec2configs/${ namespace }`,
    headers: {
      'x-api-csrf': token.value,
      Accept:       'application/json'
    },
    body: {
      instanceType,
      metadata: {
        annotations: {}, generateName: `nc-${ clusterName }-pool1-`, labels: {}, namespace
      },
      region,
      securityGroup:         ['rancher-nodes'],
      securityGroupReadonly: false,
      subnetId:              null,
      vpcId,
      zone,
      type
    }
  })
    .then((resp) => {
      expect(resp.status).to.eq(201);
    });
});

/**
 * Update existing preferences
 */
const updateUserPreferences = ({
  preferences = {},
  logName,
  iteration = 0,
  verify = true,
  retries = 3,
  waits = 5,
  delay = false,
}: {
   preferences: Partial<UserPreferences>,
   logName: string,
   iteration?: number
   /**
    * whether to check the end result matches the desired result
    */
   verify?: boolean,
   /**
    * how many times shall we retry the setting
    */
   retries?: number,
   /**
    * how many iterations should we wait for desired result to be true
    */
   waits?: number,
   /**
    * Is this command immediately following cy.login?
    */
   delay?: boolean,
}): Cypress.Chainable<any> => {
  if (delay) {
    // There's some kind of strangeness with k3s --> login --> changing a preference
    // In theory updateUserPreferences should wait for an API response containing the required changes
    // However afterwards when loading a page it doesn't apply
    // There's a better solution than this, but not in the timeframe
    cy.wait(2000); // eslint-disable-line cypress/no-unnecessary-waiting
  }

  return cy.getRancherResource('v1', 'userpreferences').then((resp: Cypress.Response<any>) => {
    const payload = resp.body.data[0];

    payload.data = {
      ...payload.data,
      ...preferences
    };

    delete payload.links;

    cy.log(`${ logName }: /v1/userpreferences. Payload: ${ JSON.stringify(payload) }`);

    return cy.setRancherResource('v1', 'userpreferences', payload.id, payload).then((resp: Cypress.Response<any>) => {
      if (!verify) {
        return cy.wrap(resp);
      }

      return cy.waitForRancherResource('v1', 'userpreferences', payload.id, (resp: any) => {
        const actual = resp?.body.data;
        const expected = payload.data;

        const res = Object.entries(expected).every(([key, value]) => {
          const expected = actual[key];

          return String(expected) === String(value);
        });

        if (res) {
          cy.log(`${ logName }: Compare Succeeded: Result: Expected Sub-state ${ JSON.stringify(expected) }`);
        } else {
          cy.log(`${ logName }: Compare Failed: Result: Actual State ${ JSON.stringify(actual) }`);
          cy.log(`${ logName }: Compare Failed: Result: Expected Sub-state ${ JSON.stringify(expected) }`);
        }

        return res;
      }, waits)
        .then((res) => {
          if (res) {
            cy.log(`${ logName }: Success!`);

            return cy.wrap(resp);
          } else {
            if (iteration < retries) {
              cy.log(`${ logName }: Failed! Going to retry...`);

              return updateUserPreferences({
                preferences,
                logName,
                iteration: iteration + 1,
                retries,
                waits,
                verify,
                delay:     false,
              });
            }

            cy.log(`${ logName }: Failed! Giving up...`);

            return Promise.reject(new Error(`${ logName } failed`));
          }
        });
    });
  });
};

/**
 * update resource list view preference
 */
Cypress.Commands.add('updateNamespaceFilter', (clusterName: string, groupBy:string, namespaceFilter: string, config = { delay: false }): Cypress.Chainable<any> => {
  return updateUserPreferences({
    logName:     'updateNamespaceFilter',
    preferences: {
      cluster:         clusterName,
      'group-by':      groupBy,
      'ns-by-cluster': namespaceFilter,
    },
    delay: config?.delay || false
  });
});

/**
 * Create token (API Keys)
 */
Cypress.Commands.add('createToken', (description: string, ttl = 3600000, failOnStatusCode = true, clusterId?: string) => {
  return cy.request({
    method:  'POST',
    url:     `${ Cypress.expose('api') }/v3/tokens`,
    headers: {
      'x-api-csrf': token.value,
      Accept:       'application/json'
    },
    failOnStatusCode,
    body: {
      type:     'token',
      metadata: {},
      description,
      clusterId,
      ttl
    }
  })
    .then((resp) => {
      if (failOnStatusCode) {
        expect(resp.status).to.eq(201);
      }

      return resp;
    });
});

/**
 * Create global role
 */
Cypress.Commands.add('createGlobalRole', (name, apiGroups: string[], resourceNames: string[], resources: string[], verbs: string[], newUserDefault = false, failOnStatusCode = true, options = { }) => {
  return cy.createE2EResourceName(name, options?.createNameOptions)
    .then((e2eName) => {
      return cy.request({
        method:  'POST',
        url:     `${ Cypress.expose('api') }/v3/globalroles`,
        headers: {
          'x-api-csrf': token.value,
          Accept:       'application/json'
        },
        failOnStatusCode,
        body: {
          type:  'globalRole',
          name:  e2eName,
          rules: [{
            apiGroups,
            resourceNames,
            resources,
            verbs
          }],
          newUserDefault
        }
      });
    })
    .then((resp) => {
      if (failOnStatusCode) {
        expect(resp.status).to.eq(201);
      }

      return resp;
    });
});

/**
* Create fleet workspace
*/
Cypress.Commands.add('createFleetWorkspace', (name: string, description?: string, failOnStatusCode = true, options = { }) => {
  return cy.createE2EResourceName(name, options?.createNameOptions)
    .then((e2eName) => {
      return cy.request({
        method:  'POST',
        url:     `${ Cypress.expose('api') }/v3/fleetworkspaces`,
        headers: {
          'x-api-csrf': token.value,
          Accept:       'application/json'
        },
        failOnStatusCode,
        body: {
          type:        'fleetworkspace',
          name:        e2eName,
          annotations: { 'field.cattle.io/description': description },
          labels:      {}
        }
      });
    })
    .then((resp) => {
      if (failOnStatusCode) {
        expect(resp.status).to.eq(201);
      }

      return resp;
    });
});

/**
 * Fetch the steve `revision` / timestamp of request
 */
Cypress.Commands.add('fetchRevision', () => {
  return cy.getRancherResource('v1', 'management.cattle.io.settings', undefined, 200)
    .then((res) => {
      return res.body.revision;
    });
});

Cypress.Commands.add('tableRowsPerPageAndPreferences', (rows: number, preferences: { clusterName: string, groupBy: string, namespaceFilter: string, allNamespaces?: string}, config?: { delay: boolean }) => {
  const {
    clusterName, groupBy, namespaceFilter, allNamespaces
  } = preferences;

  return updateUserPreferences({
    logName:     'tableRowsPerPageAndPreferences',
    preferences: {
      cluster:          clusterName,
      'per-page':       `${ rows }`,
      'group-by':       groupBy,
      'ns-by-cluster':  namespaceFilter,
      'all-namespaces': allNamespaces,
    },
    delay: config?.delay || false
  });
});

Cypress.Commands.add('tableRowsPerPageAndNamespaceFilter', (rows: number, clusterName: string, groupBy: string, namespaceFilter: string, config?: { delay: boolean }) => {
  return cy.tableRowsPerPageAndPreferences(rows, {
    clusterName, groupBy, namespaceFilter
  }, { delay: config?.delay || false });
});

/**
 * Update the user preferences by over-writing the given preference
 * If verify is true, the command will wait for the preferences to be updated and verify that the values are correct
 */
Cypress.Commands.add('setUserPreference', (prefs: any, verify = false, retries = 5) => {
  return updateUserPreferences({
    logName:     'setUserPreference',
    preferences: prefs,
    verify,
    waits:       retries // yes this is intentional, someone messed up the plumbing before this refactor
  });
});

/**
 * Create a secret via api request
 */
Cypress.Commands.add('createSecret', (namespace: string, name: string, options: { type?: string; metadata?: any; data?: any } = {}) => {
  const defaultData = {
    'tls.crt': Buffer.from('MOCKCERT').toString('base64'),
    'tls.key': Buffer.from('MOCKPRIVATEKEY').toString('base64')
  };

  const body = {
    type:     options.type || 'kubernetes.io/tls',
    metadata: {
      namespace,
      name,
      ...(options.metadata || {})
    },
    data: options.data || defaultData
  };

  return cy.createRancherResource('v1', 'secrets', body).then((resp) => {
    return resp.body.metadata.name;
  });
});

/**
 * Create a configmap via api request
 */
Cypress.Commands.add('createConfigMap', (namespace: string, name: string, options: { metadata?: any; data?: any } = {}) => {
  const defaultData = { foo: 'bar' };

  const body = {
    metadata: {
      namespace,
      name,
      ...(options.metadata || {})
    },
    data: options.data || defaultData
  };

  return cy.createRancherResource('v1', 'configmaps', body).then((resp) => {
    return resp.body.metadata.name;
  });
});

/**
 * Create a service via api request
 */
Cypress.Commands.add('createService', (namespace: string, name: string, options: { type?: string; ports?: any[]; spec?: any; metadata?: any } = {}) => {
  const defaultSpec = {
    ports: options.ports || [{
      name:       'myport',
      port:       8080,
      protocol:   'TCP',
      targetPort: 80
    }],
    sessionAffinity: 'None',
    type:            options.type || 'ClusterIP'
  };

  const body = {
    type:     'service',
    metadata: {
      namespace,
      name,
      ...(options.metadata || {})
    },
    spec: options.spec || defaultSpec
  };

  return cy.createRancherResource('v1', 'services', body).then((resp) => {
    return resp.body.metadata.name;
  });
});

Cypress.Commands.add('createManyNamespacedResources', ({
  namespace, context, createResource, count = 22, wait = MEDIUM_API_DELAY
}: {
  /**
   * Used to create the namespace
   */
  context?: string,
  namespace?: string,
  createResource: ({ ns, i }: { ns: string, i: number }) => CypressChainable
  count?: number,
  wait?: number,
}): Cypress.Chainable<{ ns: string, workloadNames: string[]}> => {
  const dynamicNs = namespace ? cy.wrap(namespace) : cy.createE2EResourceName(context || '').then((ns) => {
    // create namespace
    cy.createNamespace(ns);

    return cy.wrap(ns);
  });

  return dynamicNs
    .then((ns) => {
      // create workloads
      const workloadNames: string[] = [];

      cy.loopProcessWait({
        iterables: Array.from({ length: count }, () => 0),
        process:   ({ iteration }) => {
          return createResource({ ns, i: iteration }).then((resp) => {
            workloadNames.push(resp.body.metadata.name);
          });
        },
        wait
      });

      // finish off with result
      return cy.wrap({
        ns,
        workloadNames
      });
    });
});

Cypress.Commands.add('deleteNamespace', (namespaces: string[]) => {
  const toDelete = namespaces.filter((ns) => !!ns);

  if (toDelete.length < namespaces.length) {
    cy.log('deleteNamespace command supplied an undefined namespace, skipping');
  }

  toDelete.forEach((ns) => cy.deleteRancherResource('v1', 'namespaces', ns));
  toDelete.forEach((ns) => cy.waitForRancherResource('v1', 'namespaces', ns, (resp) => resp.status === 404, 20, { failOnStatusCode: false }));
});

Cypress.Commands.add('deleteManyResources', <T = any>({ toDelete, deleteFn, wait = MEDIUM_API_DELAY }: {
  toDelete: T[],
  deleteFn: (arg0: T) => CypressChainable,
  wait?: number
}) => {
  return cy.loopProcessWait({
    iterables: toDelete,
    process:   ({ entry }) => deleteFn(entry),
    wait
  });
});

Cypress.Commands.add('loopProcessWait', <T = any>({ iterables, process, wait = MEDIUM_API_DELAY }: {
  iterables: T[],
  process: ({ entry, iteration }: {entry: T, iteration: number}) => CypressChainable
  wait?: number
}) => {
  for (let i = 0; i < iterables.length; i++) {
    process({ entry: iterables[i], iteration: i });
    if (wait && i % 5 === 0) {
      cy.wait(wait); // eslint-disable-line cypress/no-unnecessary-waiting
    }
  }
});

/**
 * Get cluster ID by cluster name
 */
Cypress.Commands.add('getClusterIdByName', (clusterName: string) => {
  return cy.getRancherResource('v3', 'clusters').then((resp: Cypress.Response<any>) => {
    const body = resp.body;
    const cluster = body.data.find((item: any) => item.name === clusterName);

    if (cluster) {
      return cluster.id;
    } else {
      throw new Error(`Cluster with name '${ clusterName }' not found`);
    }
  });
});

/**
 * Cypress custom command: applyDefaultTestTheme
 *
 * Sets the Rancher UI to use the modern branding theme and applies the light (white) theme for the current user.
 *
 * Steps performed:
 * 1. Updates the Rancher "ui-brand" setting via the v3 API to "modern".
 * 2. Sets the user's UI preference theme to "ui-light".
 *
 * Usage:
 *    cy.applyDefaultTestTheme();
 *
 * Notes:
 * - Requires that cy.setRancherResource and cy.setUserPreference commands are defined.
 * - Uses the v3 Rancher API, which avoids conflicts with resourceVersion.
 * - Ideal for automation tests where a consistent UI theme is needed.
 */
Cypress.Commands.add('applyDefaultTestTheme', () => {
  // Step 1: Set Rancher branding
  cy.setRancherResource('v3', 'settings', 'ui-brand', { value: 'modern' })
    .then((response) => {
      Cypress.log({
        name:    'setRancherResource',
        message: `Rancher UI brand set to: ${ response.value || 'MODERN' }`
      });
    });

  // Step 2: Set user preference for light theme
  cy.setUserPreference({ theme: 'ui-light' })
    .then((response) => {
      Cypress.log({
        name:    'setUserPreference',
        message: `User theme preference set to: ${ response.theme || 'ui-light' }`
      });
    });
});

/**
 * Restores `ui-brand` to the product default: suse for Rancher Prime, modern for Community.
 * Clears the forced `ui-light` user preference so the session matches normal defaults.
 */
Cypress.Commands.add('restoreProductDefaultTestTheme', () => {
  cy.getRancherVersion().then((version: { RancherPrime?: string }) => {
    const uiBrand = version.RancherPrime === 'true' ? 'suse' : 'modern';

    cy.setRancherResource('v3', 'settings', 'ui-brand', { value: uiBrand })
      .then((response: Cypress.Response<{ value?: string }>) => {
        Cypress.log({
          name:    'setRancherResource',
          message: `Rancher UI brand restored to: ${ response.body?.value || uiBrand }`
        });
      });

    cy.setUserPreference({ theme: '' })
      .then(() => {
        Cypress.log({
          name:    'setUserPreference',
          message: 'User theme preference cleared (product default)'
        });
      });
  });
});
const CATALOG_TYPE = 'catalog.cattle.io/type';
const CLUSTER_TOOL = 'cluster-tool';
const EXPERIMENTAL = 'catalog.cattle.io/experimental';

/**
 * Returns the expected number of cluster tool charts for the cluster tools page.
 * Counts charts from the filtered rancher-charts index that have the cluster-tool type,
 * are not experimental, and are not deprecated (matching the UI's filterAndArrangeCharts logic).
 */
Cypress.Commands.add('getClusterToolsChartCount', (repoName = 'rancher-charts') => {
  const baseUrl = `${ Cypress.expose('api') }/v1/catalog.cattle.io.clusterrepos/${ repoName }`;

  const headers = {
    'x-api-csrf': token.value,
    Accept:       'application/json',
  };

  return cy.request({
    method: 'GET',
    url:    `${ baseUrl }?link=index`,
    headers,
  }).then((resp) => {
    const entries = resp.body?.entries || {};
    let count = 0;

    for (const [, versions] of Object.entries(entries)) {
      const chart = Array.isArray(versions) ? versions[0] : versions;

      if (!chart?.annotations) {
        continue;
      }

      const isClusterTool = chart.annotations[CATALOG_TYPE] === CLUSTER_TOOL;
      const isExperimental = !!chart.annotations[EXPERIMENTAL];
      const isDeprecated = !!chart.deprecated;

      if (isClusterTool && !isExperimental && !isDeprecated) {
        count++;
      }
    }

    return count;
  });
});

/**
 * Checks whether a chart is present in the filtered catalog index (what the UI uses).
 *
 * `link=index` => Rancher applies catalog filtering based on chart annotations/constraints
 * `skipFilter=true` => bypasses Rancher filtering so we can confirm the chart exists in the index at all.
 */
Cypress.Commands.add('checkChartPresence', (repoName: string, chartKey: string) => {
  const baseUrl = `${ Cypress.expose('api') }/v1/catalog.cattle.io.clusterrepos/${ repoName }`;

  const headers = {
    'x-api-csrf': token.value,
    Accept:       'application/json',
  };

  return cy.request({
    method: 'GET',
    url:    `${ baseUrl }?link=index`,
    headers,
  }).then((filteredResp) => {
    const inFiltered = Boolean(filteredResp.body?.entries?.[chartKey]);

    return cy.request({
      method: 'GET',
      url:    `${ baseUrl }?link=index&skipFilter=true`,
      headers,
    }).then((unfilteredResp) => {
      const inUnfiltered = Boolean(unfilteredResp.body?.entries?.[chartKey]);

      return { inFiltered, inUnfiltered };
    });
  });
});

/**
 * Get the list of available versions for a chart from the filtered catalog index for a given repo.
 * Versions are returned in the order Rancher reports them (newest first).
 * Callers can pick whichever version they need (e.g. `versions[0]` for latest).
 */
Cypress.Commands.add('getChartVersions', (repo: string, chartId: string) => {
  const baseUrl = `${ Cypress.expose('api') }/v1/catalog.cattle.io.clusterrepos/${ repo }`;

  const headers = {
    'x-api-csrf': token.value,
    Accept:       'application/json',
  };

  return cy.request({
    method: 'GET',
    url:    `${ baseUrl }?link=index`,
    headers,
  }).then((resp) => {
    const versions = resp.body?.entries?.[chartId];

    return versions.map((v: any) => v.version as string);
  });
});

/**
 * Install a Helm chart via the Rancher API (bypassing the install wizard UI).
 * Useful for test setup where the install flow itself is not under test.
 */
Cypress.Commands.add('installChart', (repo: string, chartId: string, chartName: string, chartVersion: string, namespace: string) => {
  return cy.createRancherResource('v1', `catalog.cattle.io.clusterrepos/${ repo }?action=install`, {
    charts: [
      {
        chartName:   chartId,
        version:     chartVersion,
        releaseName: chartId,
        description: chartName,
        annotations: {
          'catalog.cattle.io/ui-source-repo-type': 'cluster',
          'catalog.cattle.io/ui-source-repo':      repo
        },
        values: {}
      }
    ],
    noHooks:                  false,
    timeout:                  '1000s',
    wait:                     true,
    namespace,
    projectId:                '',
    disableOpenAPIValidation: false,
    skipCRDs:                 false,
  });
});

/**
 * Runs `callback` when `chartKey` is present in the filtered catalog index (the list the Charts UI uses).
 * Throws error if the chart is missing from the unfiltered index — that points to catalog publish or sync, not compatibility filtering.
 * Pass `allowMissingFromCatalog` for charts that are legitimately not shipped on every chart branch; those skip instead of failing.
 * If the chart is in the unfiltered index but not the filtered index, skips when Cypress env `allowFilteredCatalogSkip`
 * is enabled; otherwise throws error.
 */
export function runTestWhenChartAvailable(
  repo: string,
  chartKey: string,
  mochaContext: { skip: () => void },
  callback: () => void,
  options: { allowMissingFromCatalog?: boolean } = {}
) {
  cy.checkChartPresence(repo, chartKey).then(({ inFiltered, inUnfiltered }) => {
    if (!inUnfiltered) {
      if (options.allowMissingFromCatalog) {
        cy.log(`Skipping: chart '${ chartKey }' is not published to this environment's chart branch`);

        return mochaContext.skip();
      }

      throw new Error(`Chart '${ chartKey }' is missing from the unfiltered catalog index. This looks like a publishing/sync issue, not due to version compatibility filtering.`);
    }

    if (!inFiltered) {
      if (String(Cypress.expose('allowFilteredCatalogSkip')).toLowerCase() === 'true') {
        cy.log(`Skipping: chart '${ chartKey }' is intentionally hidden from the filtered catalog index`);

        return mochaContext.skip();
      }

      throw new Error(`Failing: chart '${ chartKey }' is not in the filtered catalog index, so it does not appear in the Charts/Tools UI for this environment.`);
    }

    callback();
  });
}
