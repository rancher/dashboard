# Quickstart

## Running for Development

To get started running the UI for development:

Prerequisites:

* Node, at the version pinned in [`.nvmrc`](https://github.com/rancher/dashboard/blob/master/.nvmrc)

* Corepack enabled, so that it runs the Yarn version pinned in `package.json`:
  ```corepack enable```

  If `yarn` fails with `This project's package.json defines "packageManager": "yarn@4…". However the current global version of Yarn is 1.22.22`, a global Yarn Classic (for example from `npm install --global yarn`) is running instead of the pinned version. Run `corepack enable` as above.

  Node 25 and later no longer include Corepack. Install it first with `npm install --global corepack`. If a global Yarn Classic is already installed, that install fails with `EEXIST`; remove Yarn Classic first (for example `npm uninstall --global yarn`).

Run:

```bash
# Install dependencies
yarn install

# For development, serve with hot reload at https://localhost:8005
# using the endpoint for your Rancher API
API=https://your-rancher yarn dev
# or put the variable into a .env file
# Goto https://localhost:8005
```

> Note: `API` is the URL of a deployed Rancher environment (backend API)

## Troubleshooting 

If `yarn dev` fails with the following error:

```
Error: error:0308010C:digital envelope routines::unsupported
    at new Hash (node:internal/crypto/hash:71:19)
    at Object.createHash (node:crypto:130:10)

...

    at FSReqCallback.readFileAfterClose [as oncomplete] (node:internal/fs/read_file_context:68:3) {
  opensslErrorStack: [ 'error:03000086:digital envelope routines::initialization error' ],
  library: 'digital envelope routines',
  reason: 'unsupported',
  code: 'ERR_OSSL_EVP_UNSUPPORTED'
}
```

You can force Node to use the legacy openssl provider via:

```
export NODE_OPTIONS=--openssl-legacy-provider
```

The need for this option will be removed as soon as later Node versions get supported.
