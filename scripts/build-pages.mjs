import fs from 'node:fs';
import path from 'node:path';

const dest = 'build';

const copyEntry = src => {
    fs.cpSync(src, path.join(dest, path.basename(src)), {recursive: true});
};

fs.mkdirSync(dest, {recursive: true});

for (const entry of fs.readdirSync('public')) {
    if (entry !== 'index.html') {
        copyEntry(path.join('public', entry));
    }
}

for (const entry of fs.readdirSync('dist')) {
    if (entry.startsWith('mini-tokyo-3d.min.')) {
        copyEntry(path.join('dist', entry));
    }
}

copyEntry('dist/assets');

// License notices of this app and of the map library in the bundle
copyEntry('LICENSE');
fs.copyFileSync('node_modules/maplibre-gl/LICENSE.txt', path.join(dest, 'LICENSE-maplibre-gl.txt'));

// Tells GitHub Pages to serve the files as they are
fs.writeFileSync(path.join(dest, '.nojekyll'), '');

console.log(`Assembled pages in ${dest}/`);
