'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const output = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(root, '..', 'assistant.html');
const text = name => fs.readFileSync(path.join(root, name), 'utf8').replace(/\r\n?/g, '\n');

function embed(file, mime) {
  const bytes = fs.readFileSync(path.join(root, 'assets', file));
  return 'data:' + mime + ';base64,' + bytes.toString('base64');
}

function insert(source, marker, replacement) {
  if (source.split(marker).length !== 2) throw new Error('模板应包含一处 ' + marker);
  return source.replace(marker, () => replacement);
}

const css = insert(text('app/companion.css'), '__ORBIT__', embed('orbit.png', 'image/png')) +
  '\n' + text('app/stress-chart.css');
const view = text('app/stress-chart.js') + '\n' + text('app/stress-view.js');
let script = insert(text('app/companion.js'), '/* STRESS_VIEW */', view);
script = insert(script, '__RECORDER_AUDIO__', embed('audio/recorder.mp3', 'audio/mpeg'));
script = insert(script, '__BAND_AUDIO__', embed('audio/band.mp3', 'audio/mpeg'));

const markup = text('app/interface.fragment.html').replace(
  /<i data-lucide="([a-z0-9-]+)"><\/i>/g,
  (_, name) => text('assets/icons/' + name + '.svg').trim()
);
const component = '<style>\n' + css + '\n</style>\n' + markup + '\n<script>\n' + script + '\n</script>\n';
const license = text('assets/icons/LICENSE');
const licensedMarkup = '<template id="lucide-license"><pre>' +
  license.replaceAll('&', '&amp;').replaceAll('<','&lt;') + '</pre></template>';
const shell = insert(text('app/shell.html'), '<!-- COMPONENT -->', component);
fs.mkdirSync(path.dirname(output), {recursive:true});
fs.writeFileSync(output, insert(shell, '<!-- ICONS_LICENSE -->', licensedMarkup), 'utf8');
console.log(output);
