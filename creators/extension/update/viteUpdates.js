/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');

const SCRIPTS = [
  [/vue-cli-service serve\b/, 'vite'],
  [/vue-cli-service build\b/, 'vite build'],
];

const VUE_CLI_DEPENDENCIES = ['@vue/cli-plugin-babel', '@vue/cli-service', '@vue/cli-plugin-typescript'];

const APP_VUE_CONFIG = /^const config = require\('@rancher\/shell\/vue\.config'\);[^\n]*\n+module\.exports = config\(__dirname, \{\s*excludes: (\[[^\]]*\]),?\s*(\/\/[^\n]*\s*)?\}\);?\s*$/;
const PKG_VUE_CONFIG = /^module\.exports = require\('(\.\/\.shell|@rancher\/shell)\/pkg\/vue\.config(\.js)?'\)\(__dirname\);?\s*$/;
const PKG_BABEL_CONFIG = /^module\.exports = require\('(\.\/\.shell|@rancher\/shell)\/pkg\/babel\.config(\.js)?'\);?\s*$/;
const WEBPACK_ENV_TYPES = /,\s*"(@types\/)?webpack-env"(?=\s*\])|\s*"(@types\/)?webpack-env",?/;
const TSCONFIG_INCLUDE = /("include"\s*:\s*\[)(\s*)(\])?/;
const TSCONFIG_FILES = /("files"\s*:\s*\[)(\s*)(\])?/;
const TSCONFIG_ROOT = /(\{)(\s*)(\})?/;
const VITE_ENV_TYPES = '../../node_modules/@rancher/shell/types/vite-env.d.ts';

function addViteEnvTypes(content) {
  if (content.includes(VITE_ENV_TYPES)) {
    return content;
  }

  const insertInArray = (_, open, space, close) => `${ open }${ space }${ JSON.stringify(VITE_ENV_TYPES) }${ close ? `${ space }]` : `,${ space }` }`;

  if (TSCONFIG_INCLUDE.test(content)) {
    return content.replace(TSCONFIG_INCLUDE, insertInArray);
  }

  if (TSCONFIG_FILES.test(content)) {
    return content.replace(TSCONFIG_FILES, insertInArray);
  }

  return content.replace(TSCONFIG_ROOT, (_, open, space, close) => `${ open }${ space }"include": ["**/*", ${ JSON.stringify(VITE_ENV_TYPES) }]${ close ? `${ space }}` : `,${ space }` }`);
}

const viteConfig = (excludes) => `import config from '@rancher/shell/vite.config.mjs';

export default config(import.meta.dirname, {
  excludes: ${ excludes },
  // excludes: ['fleet', 'example']
});
`;

function writeFile(file, content, message) {
  fs.writeFileSync(file, content);
  console.log(`${ message }: ${ file }`);
}

function removeFile(file) {
  fs.rmSync(file);
  console.log(`Removing: ${ file }`);
}

function updateJson(file, update) {
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));

  if (update(json)) {
    writeFile(file, `${ JSON.stringify(json, null, 2) }\n`, 'Updating for Vite');
  }
}

/**
 * Moves an extension built with Vue CLI (webpack) onto the shell's Vite build, in the current folder:
 * - the app's dev and build scripts run vite, and its vue.config.js becomes vite.config.mjs
 * - packages no longer need a vue.config.js, babel.config.js or the Vue CLI dependencies
 * Configuration that was customized is left in place, with a warning to move it to vite.config.mjs
 */
const viteUpdates = () => {
  if (fs.existsSync('package.json')) {
    updateJson('package.json', (pkg) => {
      const names = Object.keys(pkg.scripts || {}).filter((name) => SCRIPTS.some(([re]) => re.test(pkg.scripts[name])));

      names.forEach((name) => {
        const [from, to] = SCRIPTS.find(([re]) => re.test(pkg.scripts[name]));

        pkg.scripts[name] = pkg.scripts[name].replace(from, to);
      });

      return names.length;
    });
  }

  if (fs.existsSync('vue.config.js')) {
    const content = fs.readFileSync('vue.config.js', 'utf8');
    const match = content.match(APP_VUE_CONFIG);

    if (!fs.existsSync('vite.config.mjs')) {
      writeFile('vite.config.mjs', viteConfig(match ? match[1] : '[]'), 'Adding');
    }

    if (match) {
      removeFile('vue.config.js');
    } else {
      console.warn('vue.config.js has been customized and is no longer used: move its configuration to vite.config.mjs');
    }
  }

  const pkgFolder = 'pkg';

  if (!fs.existsSync(pkgFolder)) {
    return;
  }

  fs.readdirSync(pkgFolder).forEach((name) => {
    const dir = path.join(pkgFolder, name);
    const file = (fileName) => path.join(dir, fileName);

    if (fs.existsSync(file('package.json'))) {
      updateJson(file('package.json'), (pkg) => {
        const removed = VUE_CLI_DEPENDENCIES.filter((dependency) => pkg.devDependencies?.[dependency]);

        removed.forEach((dependency) => delete pkg.devDependencies[dependency]);

        if (removed.length && !Object.keys(pkg.devDependencies).length) {
          delete pkg.devDependencies;
        }

        return removed.length;
      });
    }

    if (fs.existsSync(file('tsconfig.json'))) {
      const originalContent = fs.readFileSync(file('tsconfig.json'), 'utf8');
      const withoutWebpack = originalContent.replace(WEBPACK_ENV_TYPES, '');
      const content = addViteEnvTypes(withoutWebpack);

      if (content !== originalContent) {
        writeFile(file('tsconfig.json'), content, [withoutWebpack !== originalContent && 'Removing webpack-env types', content !== withoutWebpack && 'Adding Vite client types'].filter(Boolean).join(', '));
      }
    }

    [['vue.config.js', PKG_VUE_CONFIG], ['babel.config.js', PKG_BABEL_CONFIG]].forEach(([fileName, generated]) => {
      if (!fs.existsSync(file(fileName))) {
        return;
      }

      if (generated.test(fs.readFileSync(file(fileName), 'utf8'))) {
        removeFile(file(fileName));
      } else if (fileName === 'vue.config.js') {
        console.warn(`${ file(fileName) } has been customized and is no longer used: move its configuration to ${ file('vite.config.mjs') }`);
      } else {
        console.warn(`${ file(fileName) } has been customized and is no longer used: packages are built with Vite, which does not read it`);
      }
    });
  });
};

module.exports = viteUpdates;
