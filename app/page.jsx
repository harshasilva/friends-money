import fs from 'node:fs';
import path from 'node:path';
import LegacyApp from './legacy-app';

export default function HomePage() {
  const source = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
  const body = source.match(/<body>([\s\S]*?)<\/body>/i)?.[1] || '';
  const markup = body.replace(/\s*<script[\s\S]*?<\/script>/gi, '');
  return <LegacyApp markup={markup} />;
}
