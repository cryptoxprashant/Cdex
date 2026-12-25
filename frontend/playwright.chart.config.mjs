import {defineConfig,devices} from '@playwright/test';
export default defineConfig({
 testDir:'./e2e',testMatch:['chart.spec.mjs','chart-rendering.spec.mjs','compact-workspace.spec.mjs','history-pagination.spec.mjs','terminal-readability.spec.mjs'],workers:1,fullyParallel:false,timeout:90000,
 outputDir:process.env.CDEX_CHART_TEST_OUTPUT||'/tmp/cdex-chart-test-results',
 use:{baseURL:'http://127.0.0.1:3100',trace:'retain-on-failure'},
 projects:[{name:'desktop',use:{viewport:{width:1440,height:900}}},{name:'tablet',testMatch:['chart-rendering.spec.mjs','compact-workspace.spec.mjs','history-pagination.spec.mjs','terminal-readability.spec.mjs'],use:{viewport:{width:768,height:1024}}},{name:'mobile',use:{...devices['iPhone 13'],defaultBrowserType:'chromium'}}],
 webServer:{command:'npm run dev -- --hostname 127.0.0.1 --port 3100',url:'http://127.0.0.1:3100',reuseExistingServer:!process.env.CI,timeout:120000}
});
