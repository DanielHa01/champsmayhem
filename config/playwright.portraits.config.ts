import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir:'../tests/editor',fullyParallel:false,workers:1,
  use:{baseURL:'http://127.0.0.1:4174',browserName:'chromium',channel:process.env.PLAYWRIGHT_CHANNEL||undefined,trace:'retain-on-failure'},
  projects:[{name:'desktop',use:{viewport:{width:1500,height:1000}}},{name:'mobile',use:{viewport:{width:360,height:800},isMobile:true,hasTouch:true}}],
  webServer:{cwd:'..',command:'npm run portraits:edit',url:'http://127.0.0.1:4174',reuseExistingServer:!process.env.CI},
});
