// Puts the built game into the iPhone project: npm run ios   (then open ios/CargaPreciosa.xcodeproj on a Mac)
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
rmSync('ios/Web', { recursive: true, force: true });
cpSync('dist', 'ios/Web', { recursive: true });
rmSync('ios/Web/share.jpg', { force: true }); // the picture for links on the web
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const f = 'ios/CargaPreciosa.xcodeproj/project.pbxproj';
writeFileSync(f, readFileSync(f, 'utf8').replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`));
console.log(`ios/Web holds v${version}`);
