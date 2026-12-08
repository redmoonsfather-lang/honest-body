'use strict';
const path = require('node:path');
const {chromium} = require('playwright-core');

const demo = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(__dirname, '..', '..', 'assistant.html');
const launchOptions = process.env.CHROME_PATH
  ? {headless:true, executablePath:process.env.CHROME_PATH}
  : {headless:true, channel:'chrome'};

module.exports = {chromium, launchOptions, demo};
