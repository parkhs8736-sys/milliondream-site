export default {
  testMatch: 'menu.spec.mjs',
  use: { channel: 'chrome', baseURL: 'http://127.0.0.1:8767' },
  webServer: { command: 'node tests/menu-ui-mock.mjs', url: 'http://127.0.0.1:8767' }
};
